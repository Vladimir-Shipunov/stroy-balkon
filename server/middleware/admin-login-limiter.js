const rateLimit = require('express-rate-limit');

const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_LOGIN_MAX_FAILED_ATTEMPTS = 10;

function createAdminLoginLimiter(options = {}) {
    return rateLimit({
        windowMs: options.windowMs ?? ADMIN_LOGIN_WINDOW_MS,
        max: options.max ?? ADMIN_LOGIN_MAX_FAILED_ATTEMPTS,
        message: { success: false, error: 'Слишком много попыток входа. Попробуйте позже.' },
        standardHeaders: true,
        legacyHeaders: false,
        skipSuccessfulRequests: true
    });
}

module.exports = {
    ADMIN_LOGIN_MAX_FAILED_ATTEMPTS,
    ADMIN_LOGIN_WINDOW_MS,
    createAdminLoginLimiter
};
