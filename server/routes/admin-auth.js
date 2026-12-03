const express = require('express');
const {
    ADMIN_SESSION_COOKIE,
    ADMIN_SESSION_TTL_SECONDS,
    createAdminGuard,
    createAdminSessionValue,
    isTrustedAdminOrigin,
    safeEqual
} = require('../middleware/admin-auth');

function sessionCookie(value, { secure = false } = {}) {
    return `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(value)}; Max-Age=${ADMIN_SESSION_TTL_SECONDS}; Path=/api; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

function expiredSessionCookie({ secure = false } = {}) {
    return `${ADMIN_SESSION_COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/api; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}

module.exports = function createAdminAuthRouter(options = {}) {
    const router = express.Router();
    const token = options.token || process.env.ADMIN_API_TOKEN || '';
    const adminGuard = options.adminGuard || createAdminGuard({ token });
    const requireSameOrigin = (req, res, next) => {
        if (!isTrustedAdminOrigin(req)) {
            return res.status(403).json({
                success: false,
                error: 'Недопустимый источник административного запроса'
            });
        }
        return next();
    };

    router.post('/login', options.loginLimiter || ((_req, _res, next) => next()), requireSameOrigin, (req, res) => {
        if (!token) {
            return res.status(503).json({
                success: false,
                error: 'Административный доступ не настроен'
            });
        }
        const provided = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
        if (!provided || !safeEqual(provided, token)) {
            return res.status(401).json({
                success: false,
                error: 'Неверный токен администратора'
            });
        }

        const value = createAdminSessionValue(token);
        res.append('Set-Cookie', sessionCookie(value, { secure: options.secure ?? process.env.NODE_ENV === 'production' }));
        return res.json({ success: true });
    });

    router.get('/session', adminGuard, (_req, res) => {
        return res.json({ success: true, authenticated: true });
    });

    router.post('/logout', requireSameOrigin, (_req, res) => {
        res.append('Set-Cookie', expiredSessionCookie({ secure: options.secure ?? process.env.NODE_ENV === 'production' }));
        return res.json({ success: true });
    });

    return router;
};
