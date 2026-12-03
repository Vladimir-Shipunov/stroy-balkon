/**
 * ============================================
 * BALCONY PRO - admin authentication guard
 * ============================================
 * Admin requests may use the existing server-to-server bearer token or a
 * signed, HttpOnly browser session cookie issued after a successful login.
 */

const crypto = require('crypto');
const logger = require('../utils/logger');

const ADMIN_SESSION_COOKIE = 'balkon_admin_session';
const ADMIN_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

function safeEqual(provided, expected) {
    const a = Buffer.from(String(provided), 'utf8');
    const b = Buffer.from(String(expected), 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function createAdminSessionValue(token, now = Date.now()) {
    const expiresAt = Math.floor(now / 1000) + ADMIN_SESSION_TTL_SECONDS;
    const nonce = crypto.randomBytes(24).toString('base64url');
    const payload = `v1.${expiresAt}.${nonce}`;
    const signature = crypto.createHmac('sha256', token).update(payload).digest('base64url');
    return `${payload}.${signature}`;
}

function verifyAdminSession(value, token, now = Date.now()) {
    if (!value || !token) return false;
    const [version, expiryText, nonce, signature, ...extra] = String(value).split('.');
    if (version !== 'v1' || extra.length || !/^\d+$/.test(expiryText || '') || !nonce || !signature) return false;
    const expiresAt = Number(expiryText);
    const nowSeconds = Math.floor(now / 1000);
    if (!Number.isSafeInteger(expiresAt) || expiresAt <= nowSeconds || expiresAt > nowSeconds + ADMIN_SESSION_TTL_SECONDS) {
        return false;
    }
    const payload = `${version}.${expiryText}.${nonce}`;
    const expected = crypto.createHmac('sha256', token).update(payload).digest('base64url');
    return safeEqual(signature, expected);
}

function readCookie(req, name) {
    const prefix = `${name}=`;
    const part = String(req.headers.cookie || '')
        .split(';')
        .map((item) => item.trim())
        .find((item) => item.startsWith(prefix));
    if (!part) return '';
    try {
        return decodeURIComponent(part.slice(prefix.length));
    } catch {
        return '';
    }
}

function isTrustedAdminOrigin(req) {
    const origin = req.get('origin');
    if (!origin) return false;
    let parsedOrigin;
    try {
        parsedOrigin = new URL(origin).origin;
    } catch {
        return false;
    }

    const configuredSiteUrl = process.env.SITE_URL || 'http://localhost:3000';
    try {
        if (parsedOrigin === new URL(configuredSiteUrl).origin) return true;
    } catch {
        // An invalid SITE_URL must not make origin validation permissive.
    }

    if (process.env.NODE_ENV === 'production') return false;
    return /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|172\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(parsedOrigin);
}

function createAdminGuard(options = {}) {
    const token = options.token || process.env.ADMIN_API_TOKEN || '';
    const cookieName = options.cookieName || ADMIN_SESSION_COOKIE;

    if (!token) {
        logger.warn('ADMIN_API_TOKEN is not set — administrative API endpoints are disabled (fail closed).');
    }

    return function adminGuard(req, res, next) {
        if (!token) {
            return res.status(503).json({
                success: false,
                error: 'Административный доступ не настроен'
            });
        }

        const header = req.get('authorization') || '';
        const bearer = header.replace(/^Bearer\s+/i, '');
        const provided = (bearer || req.get('x-admin-token') || '').trim();
        if (provided) {
            if (!safeEqual(provided, token)) {
                logger.warn('Rejected unauthorized admin request', {
                    method: req.method,
                    path: req.originalUrl,
                    ip: req.ip
                });
                return res.status(401).json({
                    success: false,
                    error: 'Требуется авторизация администратора'
                });
            }
            return next();
        }

        const session = readCookie(req, cookieName);
        if (verifyAdminSession(session, token)) {
            if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase()) && !isTrustedAdminOrigin(req)) {
                return res.status(403).json({
                    success: false,
                    error: 'Недопустимый источник административного запроса'
                });
            }
            return next();
        }

        logger.warn('Rejected unauthorized admin request', {
            method: req.method,
            path: req.originalUrl,
            ip: req.ip
        });
        return res.status(401).json({
            success: false,
            error: 'Требуется авторизация администратора'
        });
    };
}

module.exports = {
    ADMIN_SESSION_COOKIE,
    ADMIN_SESSION_TTL_SECONDS,
    createAdminGuard,
    createAdminSessionValue,
    isTrustedAdminOrigin,
    safeEqual,
    verifyAdminSession
};
