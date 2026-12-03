const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const createAdminAuthRouter = require('../routes/admin-auth');
const { createAdminGuard, createAdminSessionValue, verifyAdminSession } = require('../middleware/admin-auth');
const { createAdminLoginLimiter } = require('../middleware/admin-login-limiter');

test('admin login issues an HttpOnly signed cookie that persists, enforces Origin, and logs out', async (t) => {
    const token = 'unit-test-admin-token';
    const adminGuard = createAdminGuard({ token });
    const app = express();
    app.use(express.json());
    app.use('/api/admin', createAdminAuthRouter({ token, adminGuard, secure: false }));
    app.get('/api/private', adminGuard, (_req, res) => res.json({ success: true }));
    app.post('/api/private', adminGuard, (_req, res) => res.json({ success: true }));

    const server = app.listen(0);
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await new Promise((resolve) => server.once('listening', resolve));
    const origin = new URL(process.env.SITE_URL || 'http://localhost:3000').origin;
    const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

    const rejectedLogin = await fetch(`${baseUrl}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ token: 'wrong-token' }),
    });
    assert.equal(rejectedLogin.status, 401);

    const login = await fetch(`${baseUrl}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ token }),
    });
    assert.equal(login.status, 200);
    const setCookie = login.headers.get('set-cookie') || '';
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    assert.match(setCookie, /Max-Age=604800/i);
    assert.doesNotMatch(setCookie, new RegExp(token));
    const cookieHeader = setCookie.split(';', 1)[0];
    assert.ok(cookieHeader.startsWith('balkon_admin_session='));

    const session = await fetch(`${baseUrl}/admin/session`, { headers: { Cookie: cookieHeader } });
    assert.equal(session.status, 200);
    assert.deepEqual(await session.json(), { success: true, authenticated: true });

    const csrfRejected = await fetch(`${baseUrl}/private`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, 'Content-Type': 'application/json' },
        body: '{}',
    });
    assert.equal(csrfRejected.status, 403);

    const mutation = await fetch(`${baseUrl}/private`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, Origin: origin, 'Content-Type': 'application/json' },
        body: '{}',
    });
    assert.equal(mutation.status, 200);

    const logout = await fetch(`${baseUrl}/admin/logout`, {
        method: 'POST',
        headers: { Cookie: cookieHeader, Origin: origin },
    });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get('set-cookie') || '', /Max-Age=0/i);

    const afterLogout = await fetch(`${baseUrl}/private`);
    assert.equal(afterLogout.status, 401);

    const bearer = await fetch(`${baseUrl}/private`, {
        headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(bearer.status, 200);
});

test('signed admin sessions reject tampering, expiry, and invalid signatures', () => {
    const token = 'another-test-admin-token';
    const now = Date.UTC(2026, 0, 1);
    const session = createAdminSessionValue(token, now);
    assert.equal(verifyAdminSession(session, token, now), true);
    assert.equal(verifyAdminSession(session, 'wrong-token', now), false);
    assert.equal(verifyAdminSession(session, token, now + 8 * 24 * 60 * 60 * 1000), false);
    assert.equal(verifyAdminSession(`${session}x`, token, now), false);
});

test('admin login limiter counts failed attempts but not successful logins', async (t) => {
    const token = 'unit-test-admin-token';
    const app = express();
    app.use(express.json());
    app.use('/api/admin', createAdminAuthRouter({
        token,
        loginLimiter: createAdminLoginLimiter({ windowMs: 60_000, max: 2 }),
        secure: false,
    }));

    const server = app.listen(0);
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await new Promise((resolve) => server.once('listening', resolve));
    const origin = new URL(process.env.SITE_URL || 'http://localhost:3000').origin;
    const url = `http://127.0.0.1:${server.address().port}/api/admin/login`;
    const login = (value) => fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ token: value }),
    });

    assert.equal((await login('wrong-token')).status, 401);
    assert.equal((await login(token)).status, 200);
    assert.equal((await login('wrong-token')).status, 401);
    const rateLimited = await login('wrong-token');
    assert.equal(rateLimited.status, 429);
    assert.match((await rateLimited.json()).error, /Слишком много попыток входа/);
});
