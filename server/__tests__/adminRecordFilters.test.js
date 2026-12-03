const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const SqliteDatabase = require('better-sqlite3');

const BalconyDatabase = require('../config/database');
const createOrdersRouter = require('../routes/orders');

function createTempDatabase(t) {
    const dbPath = path.join(os.tmpdir(), `balcony-records-${crypto.randomBytes(8).toString('hex')}.db`);
    const db = new BalconyDatabase(dbPath);
    t.after(() => {
        db.close();
        for (const suffix of ['', '-wal', '-shm']) {
            try { fs.unlinkSync(dbPath + suffix); } catch { /* already removed */ }
        }
    });
    return { db, dbPath };
}

function orderRecord(overrides = {}) {
    const now = new Date().toISOString();
    return {
        id: crypto.randomUUID(),
        orderId: '',
        visitorId: null,
        clientName: 'Анна Клиент',
        clientPhone: '+7 900 000-00-01',
        clientEmail: 'anna@example.test',
        clientAddress: 'Москва, улица Тестовая',
        comment: 'Нужен замер',
        balconyType: 'лоджия',
        balconySize: 4,
        balconyShape: 'straight',
        materials: ['стекло'],
        materialsPrice: 100,
        workPrice: 200,
        totalPrice: 300,
        screenshot: null,
        metadata: { summary: [{ label: 'Цвет', value: 'Белый' }] },
        status: 'new',
        createdAt: now,
        updatedAt: now,
        ...overrides,
    };
}

test('legacy orders and calls receive sequential numbers and unambiguous visitor links', (t) => {
    const dbPath = path.join(os.tmpdir(), `balcony-legacy-records-${crypto.randomBytes(8).toString('hex')}.db`);
    const legacy = new SqliteDatabase(dbPath);
    legacy.exec(`
        CREATE TABLE orders (
            id TEXT PRIMARY KEY, orderId TEXT UNIQUE NOT NULL, clientName TEXT NOT NULL,
            clientPhone TEXT NOT NULL, clientEmail TEXT, clientAddress TEXT, comment TEXT,
            balconyType TEXT NOT NULL, balconySize REAL NOT NULL, balconyShape TEXT,
            materials TEXT, materialsPrice REAL, workPrice REAL, totalPrice REAL,
            screenshot TEXT, metadata TEXT, status TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
        );
        CREATE TABLE call_requests (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, status TEXT,
            createdAt TEXT NOT NULL, processedAt TEXT
        );
        CREATE TABLE chat_sessions (
            id TEXT PRIMARY KEY, visitorId TEXT, visitorName TEXT, visitorPhone TEXT, page TEXT,
            status TEXT, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
        );
        CREATE TABLE chat_messages (
            id TEXT PRIMARY KEY, sessionId TEXT NOT NULL, role TEXT NOT NULL,
            content TEXT NOT NULL, createdAt TEXT NOT NULL
        );
        INSERT INTO orders (id, orderId, clientName, clientPhone, balconyType, balconySize, status, createdAt, updatedAt)
        VALUES ('old-order', 'ORD-OLD', 'Legacy Client', '+7 (900) 000-00-02', 'лоджия', 3, 'new', '2025-01-02T00:00:00.000Z', '2025-01-02T00:00:00.000Z');
        INSERT INTO call_requests (id, name, phone, status, createdAt)
        VALUES ('old-call', 'Legacy Client', '79000000002', 'pending', '2025-01-03T00:00:00.000Z');
        INSERT INTO orders (id, orderId, clientName, clientPhone, balconyType, balconySize, status, createdAt, updatedAt)
        VALUES ('unlinked-order', 'ORD-UNLINKED', 'Unlinked Client', '+7 900 000-00-99', 'лоджия', 2, 'new', '2025-01-04T00:00:00.000Z', '2025-01-04T00:00:00.000Z');
        INSERT INTO call_requests (id, name, phone, status, createdAt)
        VALUES ('unlinked-call', 'Unlinked Client', '79000000099', 'pending', '2025-01-05T00:00:00.000Z');
        INSERT INTO chat_sessions (id, visitorId, visitorPhone, page, createdAt, updatedAt)
        VALUES ('old-chat', 'visitor-legacy', '+79000000002', '/contacts', '2025-01-01T00:00:00.000Z', '2025-01-01T00:00:00.000Z');
    `);
    legacy.close();

    const db = new BalconyDatabase(dbPath);
    db.initialize();
    t.after(() => {
        db.close();
        for (const suffix of ['', '-wal', '-shm']) {
            try { fs.unlinkSync(dbPath + suffix); } catch { /* already removed */ }
        }
    });

    const clientNumber = db.getClientNumber('visitor-legacy');
    const oldOrder = db.getOrderById('old-order');
    const oldCall = db.getCallRequests({ search: 'CALL-000001' }).data[0];
    assert.equal(oldOrder.orderId, 'ORD-OLD');
    assert.equal(oldOrder.orderNumber, 1);
    assert.equal(oldOrder.visitorId, 'visitor-legacy');
    assert.equal(oldOrder.clientNumber, clientNumber);
    assert.equal(oldCall.callNumber, 1);
    assert.equal(oldCall.visitorId, 'visitor-legacy');
    assert.equal(oldCall.clientNumber, clientNumber);
    assert.equal(db.getOrderById('unlinked-order').visitorId, null);
    assert.equal(db.getCallRequests({ search: 'unlinked-call' }).data[0].visitorId, null);
    assert.equal(db.getOrders({ clientNumber }).data.length, 1);
    assert.equal(db.getCallRequests({ clientNumber }).data.length, 1);
    assert.equal(db.getOrders({ search: `№${clientNumber}` }).data.length, 1);
    assert.equal(db.getCallRequests({ search: `№${clientNumber}` }).data.length, 1);
    assert.equal(db.getOrders({ search: '79000000002' }).data.length, 1);
    assert.equal(db.getCallRequests({ search: '79000000002' }).data.length, 1);
    assert.equal(db.getOrders({ page: 1, limit: 1 }).total, 2);
    assert.equal(db.getChatSessions({ clientNumber }).total, 1);
    assert.equal(db.getChatSessions({ search: '/contacts' }).total, 1);

    const nextOrder = db.saveOrder(orderRecord({ visitorId: 'visitor-legacy' }));
    const nextCall = db.saveCallRequest({
        name: 'Анна Клиент', phone: '79000000001', visitorId: 'visitor-legacy',
        status: 'pending', createdAt: new Date().toISOString(),
    });
    assert.equal(nextOrder.orderNumber, 3);
    assert.equal(nextOrder.orderId, 'ORD-000003');
    assert.equal(nextCall.callNumber, 3);
    assert.equal(db.getClientNumber('visitor-legacy'), clientNumber);
    assert.equal(db.getOrdersByVisitor('visitor-legacy').length, 2);
    assert.equal(db.getCallRequestsByVisitor('visitor-legacy').length, 2);
    assert.equal(db.getOrders({ search: 'Белый' }).data.length, 1);
    assert.equal(db.getCallRequests({ search: 'Анна' }).data.length, 1);

    db.saveOrder(orderRecord({ visitorId: 'visitor-second' }));
    db.saveCallRequest({
        name: 'Второй клиент', phone: '79000000004', visitorId: 'visitor-second',
        status: 'pending', createdAt: new Date().toISOString(),
    });
    assert.equal(db.getOrders({ search: '№2' }).data[0].clientNumber, 2);
    assert.equal(db.getCallRequests({ search: '№2' }).data[0].clientNumber, 2);
});

test('orders API creates a numbered visitor-linked record and filters it by client number', async (t) => {
    const { db } = createTempDatabase(t);
    db.initialize();
    const app = express();
    app.use(express.json());
    app.use('/api/orders', createOrdersRouter({
        db,
        adminGuard: (_req, _res, next) => next(),
        ensureVisitorId: () => 'visitor-api-test',
        emailService: { sendOrderConfirmation: async () => ({ success: true }) },
        telegramBot: { sendNewOrder: async () => ({ success: true }) },
    }));
    const server = app.listen(0);
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await new Promise((resolve) => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/orders`;

    const createdResponse = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientName: 'API Клиент', clientPhone: '+7 900 000-00-03', balconyType: 'лоджия' }),
    });
    const created = await createdResponse.json();
    assert.equal(createdResponse.status, 201);
    assert.equal(created.order.orderId, 'ORD-000001');
    const clientNumber = db.getClientNumber('visitor-api-test');

    const listResponse = await fetch(`${baseUrl}?search=%E2%84%96${clientNumber}&status=new&dateFrom=${new Date().toISOString().slice(0, 10)}&dateTo=${new Date().toISOString().slice(0, 10)}`);
    const list = await listResponse.json();
    assert.equal(listResponse.status, 200);
    assert.equal(list.orders.length, 1);
    assert.equal(list.orders[0].orderNumber, 1);
    assert.equal(list.orders[0].clientNumber, clientNumber);
    assert.equal(list.pagination.total, 1);
    assert.equal(list.pagination.pages, 1);
});

test('orders API search finds order 11 by number, display number, and zero-padded ID', async (t) => {
    const { db } = createTempDatabase(t);
    db.initialize();
    for (let number = 1; number <= 11; number += 1) {
        db.saveOrder(orderRecord({
            id: `numbered-order-${String(number + 20).padStart(2, '0')}`,
            clientName: 'Test customer',
            clientPhone: '+7 900 000-00-01',
            createdAt: '2025-01-02T00:00:00.000Z',
            updatedAt: '2025-01-02T00:00:00.000Z',
            visitorId: null,
        }));
    }

    const app = express();
    app.use('/api/orders', createOrdersRouter({
        db,
        adminGuard: (_req, _res, next) => next(),
        emailService: {},
        telegramBot: {},
    }));
    const server = app.listen(0);
    t.after(() => new Promise((resolve) => server.close(resolve)));
    await new Promise((resolve) => server.once('listening', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/orders`;

    for (const search of ['11', '№11', '№000011', 'ORD-000011']) {
        const query = new URLSearchParams({ search });
        const response = await fetch(`${baseUrl}?${query}`);
        const data = await response.json();
        assert.equal(response.status, 200, search);
        assert.equal(data.orders.some((order) => order.orderNumber === 11), true, search);
    }
});
