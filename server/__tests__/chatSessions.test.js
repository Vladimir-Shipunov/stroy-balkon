const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const SqliteDatabase = require('better-sqlite3');

const BalconyDatabase = require('../config/database');

test('chat API creates a session and exchanges messages', async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balcony-chat-api-'));
    const child = spawn(process.execPath, [
        '-e',
        "const app = require(process.argv[1]); const server = app.listen(0, '127.0.0.1', () => process.send(server.address().port));",
        path.resolve(__dirname, '../server.js'),
    ], {
        cwd: dir,
        env: {
            ...process.env,
            PORT: '0',
            HOST: '127.0.0.1',
            NODE_ENV: 'test',
            DB_PATH: path.join(dir, 'test.db'),
            ADMIN_API_TOKEN: 'test-admin-token',
            ANTHROPIC_API_KEY: '',
            TELEGRAM_ENABLED: 'false',
            TELEGRAM_BOT_TOKEN: '',
            TELEGRAM_CHAT_ID: '',
            EMAIL_USER: '',
            EMAIL_PASS: '',
        },
        stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) {
            await new Promise((resolve) => {
                child.once('exit', resolve);
                child.kill();
            });
        }
        fs.rmSync(dir, { recursive: true, force: true });
    });
    const port = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Chat API did not start')), 10000);
        child.once('message', (value) => {
            clearTimeout(timer);
            resolve(value);
        });
        child.once('error', (error) => {
            clearTimeout(timer);
            reject(error);
        });
        child.once('exit', (code) => {
            clearTimeout(timer);
            reject(new Error(`Chat API exited before startup: ${code}`));
        });
    });
    const base = `http://127.0.0.1:${port}`;
    const createdResponse = await fetch(`${base}/api/chat/sessions`, { method: 'POST' });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    const cookie = createdResponse.headers.get('set-cookie').split(';')[0];

    const sent = await fetch(`${base}/api/chat/sessions/${created.sessionId}/messages`, {
        method: 'POST',
        headers: { Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Вопрос' }),
    });
    assert.equal(sent.status, 201);
    const reply = await fetch(`${base}/api/admin/chat-sessions/${created.sessionId}/messages`, {
        method: 'POST',
        headers: { Authorization: 'Bearer test-admin-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Ответ' }),
    });
    assert.equal(reply.status, 200);
    const messages = await fetch(`${base}/api/chat/sessions/${created.sessionId}/messages`, {
        headers: { Cookie: cookie },
    });
    assert.equal(messages.status, 200);
    assert.deepEqual((await messages.json()).messages.map(({ role, content }) => ({ role, content })), [
        { role: 'user', content: 'Вопрос' },
        { role: 'manager', content: 'Ответ' },
    ]);
});

test('chat sessions count unread visitor messages and mark them read', (t) => {
    const dbPath = path.join(os.tmpdir(), `balcony-chat-${crypto.randomBytes(8).toString('hex')}.db`);
    const db = new BalconyDatabase(dbPath);
    db.initialize();
    t.after(() => {
        db.close();
        for (const suffix of ['', '-wal', '-shm']) {
            try {
                fs.unlinkSync(dbPath + suffix);
            } catch {
                // already removed
            }
        }
    });

    const firstChat = db.createChatSession({
        id: 'chat-1',
        visitorId: 'visitor-1',
        visitorName: null,
        visitorPhone: null,
        page: '/',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
    });
    const secondChat = db.createChatSession({
        id: 'chat-2',
        visitorId: 'visitor-2',
        visitorName: null,
        visitorPhone: null,
        page: '/',
        createdAt: '2025-01-02T00:00:00.000Z',
        updatedAt: '2025-01-02T00:00:00.000Z',
    });
    assert.equal(firstChat.chatNumber, 1);
    assert.equal(secondChat.chatNumber, 2);

    const unreadCount = (id) => db.getChatSessions({ limit: 100 }).data.find((chat) => chat.id === id).unreadCount;
    const addMessage = db.db.prepare(`
        INSERT INTO chat_messages (id, sessionId, role, content, createdAt)
        VALUES (?, ?, ?, ?, ?)
    `);
    addMessage.run('message-1', 'chat-1', 'user', 'Вопрос', '2025-01-01T00:01:00.000Z');
    addMessage.run('message-2', 'chat-1', 'manager', 'Ответ', '2025-01-01T00:02:00.000Z');
    addMessage.run('message-3', 'chat-1', 'user', 'Уточнение', '2025-01-01T00:03:00.000Z');

    assert.equal(unreadCount('chat-1'), 2);
    assert.equal(db.markChatSessionRead('chat-1'), true);
    assert.equal(unreadCount('chat-1'), 0);

    addMessage.run('message-4', 'chat-1', 'user', 'Новое сообщение', '2025-01-01T00:04:00.000Z');
    assert.equal(unreadCount('chat-1'), 1);
    assert.equal(db.markChatSessionRead('missing-chat'), false);
});

test('legacy chat databases migrate existing visitor messages as read', (t) => {
    const dbPath = path.join(os.tmpdir(), `balcony-chat-legacy-${crypto.randomBytes(8).toString('hex')}.db`);
    const legacy = new SqliteDatabase(dbPath);
    legacy.exec(`
        CREATE TABLE chat_sessions (
            id TEXT PRIMARY KEY, visitorName TEXT, visitorPhone TEXT, page TEXT,
            status TEXT DEFAULT 'new', createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
        );
        CREATE TABLE chat_messages (
            id TEXT PRIMARY KEY, sessionId TEXT NOT NULL, role TEXT NOT NULL,
            content TEXT NOT NULL, createdAt TEXT NOT NULL
        );
        INSERT INTO chat_sessions (id, createdAt, updatedAt)
        VALUES
            ('legacy-chat-2', '2025-02-01T00:00:00.000Z', '2025-02-01T00:00:00.000Z'),
            ('legacy-chat-1', '2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z');
        INSERT INTO chat_messages (id, sessionId, role, content, createdAt)
        VALUES ('legacy-message', 'legacy-chat-1', 'user', 'Старое сообщение', '2025-01-01T00:01:00.000Z');
    `);
    legacy.close();

    const db = new BalconyDatabase(dbPath);
    db.initialize();
    t.after(() => {
        db.close();
        for (const suffix of ['', '-wal', '-shm']) {
            try {
                fs.unlinkSync(dbPath + suffix);
            } catch {
                // already removed
            }
        }
    });

    const migratedChats = db.getChatSessions({ limit: 100 }).data;
    assert.equal(migratedChats.find((chat) => chat.id === 'legacy-chat-1').chatNumber, 1);
    assert.equal(migratedChats.find((chat) => chat.id === 'legacy-chat-2').chatNumber, 2);
    assert.equal(migratedChats.find((chat) => chat.id === 'legacy-chat-1').unreadCount, 0);
    assert.equal(migratedChats.find((chat) => chat.id === 'legacy-chat-1').lastAdminReadAt, '2025-01-01T00:01:00.000Z');

    const nextChat = db.createChatSession({
        id: 'new-chat',
        visitorId: 'visitor-new',
        visitorName: null,
        visitorPhone: null,
        page: '/',
        createdAt: '2025-03-01T00:00:00.000Z',
        updatedAt: '2025-03-01T00:00:00.000Z',
    });
    assert.equal(nextChat.chatNumber, 3);
});

test('chat search includes client, linked order and call numbers with the visitor contacts', (t) => {
    const dbPath = path.join(os.tmpdir(), `balcony-chat-search-${crypto.randomBytes(8).toString('hex')}.db`);
    const db = new BalconyDatabase(dbPath);
    db.initialize();
    t.after(() => {
        db.close();
        for (const suffix of ['', '-wal', '-shm']) {
            try {
                fs.unlinkSync(dbPath + suffix);
            } catch {
                // already removed
            }
        }
    });

    db.createChatSession({
        id: 'other-chat',
        visitorId: 'other-visitor',
        visitorName: 'Другой посетитель',
        visitorPhone: '+7 900 000-00-11',
        page: '/',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
    });
    const chat = db.createChatSession({
        id: 'linked-chat',
        visitorId: 'linked-visitor',
        visitorName: 'Мария Тест',
        visitorPhone: null,
        page: '/contacts',
        createdAt: '2025-01-02T00:00:00.000Z',
        updatedAt: '2025-01-02T00:00:00.000Z',
    });
    db.saveChatMessage({
        id: 'other-message',
        sessionId: 'other-chat',
        role: 'user',
        content: 'В сообщении упоминается номер 11',
        attachments: null,
        createdAt: '2025-01-01T00:01:00.000Z',
    });
    db.saveOrder({
        id: 'linked-order',
        visitorId: 'linked-visitor',
        clientName: 'Мария Тест',
        clientPhone: '+7 900 000-01-23',
        clientEmail: 'maria@example.test',
        clientAddress: 'Москва, Тестовая улица, 1',
        comment: null,
        balconyType: 'лоджия',
        balconySize: 0,
        balconyShape: 'straight',
        materials: [],
        materialsPrice: 0,
        workPrice: 0,
        totalPrice: 0,
        screenshot: null,
        metadata: {},
        status: 'new',
        createdAt: '2025-01-02T00:00:00.000Z',
        updatedAt: '2025-01-02T00:00:00.000Z',
    });
    db.saveCallRequest({
        id: 'linked-call',
        name: 'Мария Тест',
        phone: '+7 901 555-66-77',
        visitorId: 'linked-visitor',
        status: 'pending',
        createdAt: '2025-01-02T00:00:00.000Z',
    });
    for (let number = 3; number <= 10; number += 1) {
        const visitorId = `filler-visitor-${number}`;
        db.createChatSession({
            id: `filler-chat-${number}`,
            visitorId,
            visitorName: `Посетитель ${number}`,
            visitorPhone: null,
            page: '/',
            createdAt: `2025-01-${String(number).padStart(2, '0')}T00:00:00.000Z`,
            updatedAt: `2025-01-${String(number).padStart(2, '0')}T00:00:00.000Z`,
        });
        db.getClientNumber(visitorId);
    }
    db.getClientNumber('filler-visitor-10-extra');
    const chatNumberEleven = db.createChatSession({
        id: 'chat-number-11',
        visitorId: 'visitor-number-11',
        visitorName: 'Номер одиннадцать',
        visitorPhone: null,
        page: '/',
        createdAt: '2025-01-11T00:00:00.000Z',
        updatedAt: '2025-01-11T00:00:00.000Z',
    });
    db.getClientNumber(chatNumberEleven.visitorId);
    const clientNumberElevenChat = db.createChatSession({
        id: 'client-number-11-chat',
        visitorId: chatNumberEleven.visitorId,
        visitorName: 'Номер клиента одиннадцать',
        visitorPhone: null,
        page: '/',
        createdAt: '2025-01-12T00:00:00.000Z',
        updatedAt: '2025-01-12T00:00:00.000Z',
    });
    db.db.prepare('UPDATE orders SET orderNumber = 11, orderId = ? WHERE id = ?').run('ORD-000011', 'linked-order');
    db.db.prepare('UPDATE call_requests SET callNumber = 11 WHERE id = ?').run('linked-call');

    const matchingIds = (search, filters = {}) =>
        db.getChatSessions({ search, ...filters }).data.map((session) => session.id);
    const numberElevenChats = new Set([chat.id, chatNumberEleven.id, clientNumberElevenChat.id]);
    assert.deepEqual(new Set(matchingIds('11')), numberElevenChats);
    assert.deepEqual(new Set(matchingIds('№11')), numberElevenChats);
    assert.deepEqual(new Set(matchingIds('000011')), numberElevenChats);
    assert.deepEqual(matchingIds('ORD-000011'), [chat.id]);
    assert.deepEqual(matchingIds('CALL-000011'), [chat.id]);
    assert.ok(!matchingIds('11').includes('other-chat'));
    assert.ok(matchingIds('упоминается').includes('other-chat'));
    assert.ok(matchingIds('9000000123').includes(chat.id));
    assert.ok(matchingIds('+7 (900) 000-01-23').includes(chat.id));
    assert.ok(matchingIds('900000').includes(chat.id));
    assert.ok(matchingIds('Мария').includes(chat.id));
    assert.ok(matchingIds('maria@example.test').includes(chat.id));
    assert.ok(matchingIds('Москва, Тестовая улица').includes(chat.id));
    assert.ok(matchingIds('9015556677').includes(chat.id));
    assert.deepEqual(matchingIds('ORD-000011', {
        status: 'new',
        dateFrom: '2025-01-02',
        dateTo: '2025-01-02',
    }), [chat.id]);
});
