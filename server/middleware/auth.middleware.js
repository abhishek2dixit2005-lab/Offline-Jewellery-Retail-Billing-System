/**
 * DEMO BILLING SOFTWARE
 * Authentication and CSRF Middleware
 */

import { SERVER_CONFIG } from "../config/server-config.js";

import { getSession, verifyCsrfToken } from "../services/auth.service.js";

import { AppError } from "./error.middleware.js";

const COOKIE_NAME = SERVER_CONFIG.SESSION_COOKIE_NAME;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// ==========================================
// READ SESSION COOKIE
// ==========================================

export function readSessionCookie(req) {
    const cookieHeader = req.headers.cookie;

    if (!cookieHeader) {
        return null;
    }

    const matches = [];

    for (const cookie of cookieHeader.split(";")) {
        const separator = cookie.indexOf("=");

        if (separator === -1) {
            continue;
        }

        const name = cookie.slice(0, separator).trim();

        const value = cookie.slice(separator + 1).trim();

        if (name === COOKIE_NAME) {
            matches.push(value);
        }
    }

    if (matches.length !== 1) {
        return null;
    }

    const token = matches[0];

    if (!/^[a-f0-9]{64}$/.test(token)) {
        return null;
    }

    return token;
}

// ==========================================
// COOKIE OPTIONS
// ==========================================

const COOKIE_OPTIONS = Object.freeze({
    httpOnly: true,
    sameSite: "strict",
    secure: false,
    path: "/",
});

// ==========================================
// SET SESSION COOKIE
// ==========================================

export function setSessionCookie(res, sessionToken, expiresAt) {
    res.cookie(COOKIE_NAME, sessionToken, {
        ...COOKIE_OPTIONS,

        maxAge: Math.max(0, expiresAt - Date.now()),
    });
}

// ==========================================
// CLEAR SESSION COOKIE
// ==========================================

export function clearSessionCookie(res) {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
}

// ==========================================
// LOCAL HOST PROTECTION
// ==========================================

export function requireLocalHost(req, res, next) {
    const allowedHost = `${SERVER_CONFIG.HOST}:${SERVER_CONFIG.PORT}`;

    if (req.headers.host !== allowedHost) {
        return next(new AppError("Invalid application host", 403));
    }

    next();
}

// ==========================================
// SAME ORIGIN PROTECTION
// ==========================================

export function requireSameOrigin(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
        return next();
    }

    const expectedOrigin = `http://${SERVER_CONFIG.HOST}:${SERVER_CONFIG.PORT}`;

    const origin = req.get("Origin");

    if (origin !== expectedOrigin) {
        return next(new AppError("Request origin is not allowed", 403));
    }

    const fetchSite = req.get("Sec-Fetch-Site");

    if (fetchSite && fetchSite !== "same-origin") {
        return next(new AppError("Cross-origin request blocked", 403));
    }

    next();
}

// ==========================================
// REQUIRE JSON REQUEST
// ==========================================

export function requireJson(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
        return next();
    }

    if (!req.is("application/json")) {
        return next(new AppError("Content-Type must be application/json", 415));
    }

    next();
}

// ==========================================
// REQUIRE AUTHENTICATION
// ==========================================

export function requireAuth(req, res, next) {
    const sessionToken = readSessionCookie(req);

    const session = getSession(sessionToken);

    if (!session) {
        clearSessionCookie(res);

        return next(new AppError("Please login to continue", 401));
    }

    req.admin = session.admin;

    req.authSession = session;

    req.sessionToken = sessionToken;

    next();
}

// ==========================================
// REQUIRE CSRF TOKEN
// ==========================================

export function requireCsrf(req, res, next) {
    if (SAFE_METHODS.has(req.method)) {
        return next();
    }

    const suppliedToken = req.get("X-CSRF-Token");

    if (!req.sessionToken || !verifyCsrfToken(req.sessionToken, suppliedToken)) {
        return next(new AppError("Invalid or missing CSRF token", 403));
    }

    next();
}

// ==========================================
// PROTECT HTML PAGES
// ==========================================

export function requirePageAuth(req, res, next) {
    const sessionToken = readSessionCookie(req);

    const session = getSession(sessionToken);

    res.setHeader("Cache-Control", "no-store");

    if (!session) {
        clearSessionCookie(res);

        return res.redirect(302, "/index.html");
    }

    req.admin = session.admin;

    next();
}
