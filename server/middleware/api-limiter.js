const rateLimit = require('express-rate-limit');

const ADMIN_API_PATH = /^\/api\/admin(?:\/|$)/;
const CHAT_SESSION_PATH = '/api/chat/session';
const CHAT_MESSAGES_PATH = /^\/api\/chat\/sessions\/[^/]+\/messages$/;

function createApiLimiter({ windowMs = 15 * 60 * 1000, max = 100 } = {}) {
    return createLimiter({
        windowMs,
        max,
        skip: (req) => {
            const path = req.originalUrl.split('?')[0];
            return ADMIN_API_PATH.test(path) || isChatPollingRequest(req.method, path);
        }
    });
}

function createAdminApiLimiter({ windowMs = 15 * 60 * 1000, max = 600 } = {}) {
    return createLimiter({ windowMs, max });
}

function createChatPollingLimiter({ windowMs = 15 * 60 * 1000, max = 600 } = {}) {
    return createLimiter({ windowMs, max });
}

function isChatPollingRequest(method, path) {
    return method === 'GET' && (
        path === CHAT_SESSION_PATH ||
        CHAT_MESSAGES_PATH.test(path)
    );
}

function createLimiter({ windowMs, max, skip }) {
    return rateLimit({
        windowMs,
        max,
        message: { success: false, error: 'Слишком много запросов. Попробуйте позже.' },
        standardHeaders: true,
        legacyHeaders: false,
        ...(skip ? { skip } : {})
    });
}

module.exports = {
    createAdminApiLimiter,
    createApiLimiter,
    createChatPollingLimiter
};
