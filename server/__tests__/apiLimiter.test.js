const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const { createAdminApiLimiter, createApiLimiter, createChatPollingLimiter } = require('../middleware/api-limiter');
const { createAdminGuard } = require('../middleware/admin-auth');

test('public APIs stay limited while admin routes and chat polling use their own limits', async (t) => {
    const token = 'api-limiter-test-token';
    const app = express();
    app.use('/api', createApiLimiter({ windowMs: 60_000, max: 1 }));
    app.use('/api/admin', createAdminApiLimiter({ windowMs: 60_000, max: 3 }));
    const chatPollingLimiter = createChatPollingLimiter({ windowMs: 60_000, max: 2 });
    const adminGuard = createAdminGuard({ token });
    app.get('/api/admin/protected', adminGuard, (_req, res) => res.sendStatus(200));
    app.get('/api/chat/session', chatPollingLimiter, (_req, res) => res.sendStatus(200));
    app.get('/api/chat/sessions/:id/messages', chatPollingLimiter, (_req, res) => res.sendStatus(200));
    app.get('/api/health', (_req, res) => res.sendStatus(200));

    const server = app.listen(0);
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await new Promise((resolve) => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/health`)).status, 429);

    assert.equal((await fetch(`${baseUrl}/api/admin/protected`)).status, 401);
    const adminHeaders = { Authorization: `Bearer ${token}` };
    assert.equal((await fetch(`${baseUrl}/api/admin/protected`, { headers: adminHeaders })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/admin/protected`, { headers: adminHeaders })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/admin/protected`, { headers: adminHeaders })).status, 429);

    assert.equal((await fetch(`${baseUrl}/api/chat/session`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/chat/sessions/chat-1/messages`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/chat/session`)).status, 429);
});
