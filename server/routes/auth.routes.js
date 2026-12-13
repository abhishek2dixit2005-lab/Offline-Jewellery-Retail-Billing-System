/**
 * DEMO BILLING SOFTWARE
 * Authentication API Routes
 */

import { Router } from "express";

import { rateLimit } from "express-rate-limit";

import { SERVER_CONFIG } from "../config/server-config.js";

import { loginAdmin, logoutAdmin } from "../services/auth.service.js";

import {
    requireAuth,
    requireCsrf,
    setSessionCookie,
    clearSessionCookie,
} from "../middleware/auth.middleware.js";

const router = Router();

// ==========================================
// LOGIN RATE LIMITER
// ==========================================

const loginLimiter = rateLimit({
    windowMs: SERVER_CONFIG.LOGIN_WINDOW_MS,

    limit: SERVER_CONFIG.MAX_LOGIN_ATTEMPTS,

    standardHeaders: "draft-8",

    legacyHeaders: false,

    skipSuccessfulRequests: true,

    handler: (req, res) => {
        res.status(429).json({
            success: false,

            message: "Too many login attempts. Please try again after 15 minutes.",
        });
    },
});

// ==========================================
// DISABLE AUTH RESPONSE CACHING
// ==========================================

router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");

    next();
});

// ==========================================
// POST /api/auth/login
// ==========================================

router.post(
    "/login",
    loginLimiter,

    async (req, res) => {
        const result = await loginAdmin(req.body);

        setSessionCookie(res, result.sessionToken, result.expiresAt);

        res.json({
            success: true,

            message: "Login successful",

            data: {
                admin: result.admin,

                csrfToken: result.csrfToken,

                expiresAt: result.expiresAt,
            },
        });
    },
);

// ==========================================
// GET /api/auth/me
// ==========================================

router.get(
    "/me",
    requireAuth,

    (req, res) => {
        res.json({
            success: true,

            data: {
                admin: req.admin,

                csrfToken: req.authSession.csrfToken,

                expiresAt: req.authSession.expiresAt,
            },
        });
    },
);

// ==========================================
// POST /api/auth/logout
// ==========================================

router.post(
    "/logout",
    requireAuth,
    requireCsrf,

    (req, res) => {
        logoutAdmin(req.sessionToken);

        clearSessionCookie(res);

        res.json({
            success: true,

            message: "Logout successful",
        });
    },
);

export default router;
