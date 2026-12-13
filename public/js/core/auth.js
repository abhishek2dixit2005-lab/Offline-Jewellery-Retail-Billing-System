/**
 * DEMO BILLING SOFTWARE
 * Frontend Authentication Manager
 */

import { authAPI, ApiError, setCsrfToken, clearCsrfToken } from "./api.js";

let currentAdmin = null;

let expiresAt = null;

let expirationTimer = null;

// ==========================================
// CLEAR AUTHENTICATION STATE
// ==========================================

export function clearAuthState() {
    currentAdmin = null;

    expiresAt = null;

    clearCsrfToken();

    if (expirationTimer) {
        clearTimeout(expirationTimer);

        expirationTimer = null;
    }
}

// ==========================================
// REDIRECT TO LOGIN
// ==========================================

export function redirectToLogin() {
    window.location.replace("/index.html");
}

// ==========================================
// SESSION EXPIRATION TIMER
// ==========================================

function scheduleExpiration() {
    if (expirationTimer) {
        clearTimeout(expirationTimer);
    }

    if (!expiresAt) {
        return;
    }

    const remaining = expiresAt - Date.now();

    if (remaining <= 0) {
        clearAuthState();

        redirectToLogin();

        return;
    }

    expirationTimer = setTimeout(() => {
        clearAuthState();

        redirectToLogin();
    }, remaining);
}

// ==========================================
// APPLY AUTHENTICATION STATE
// ==========================================

function applySession(data) {
    currentAdmin = data.admin;

    expiresAt = data.expiresAt;

    setCsrfToken(data.csrfToken);

    scheduleExpiration();

    return currentAdmin;
}

// ==========================================
// LOGIN
// ==========================================

export async function login(username, password) {
    const result = await authAPI.login(username, password);

    return applySession(result);
}

// ==========================================
// GET CURRENT ADMIN
// ==========================================

export function getCurrentAdmin() {
    return currentAdmin ? { ...currentAdmin } : null;
}

// ==========================================
// GET SESSION EXPIRATION
// ==========================================

export function getSessionExpiry() {
    return expiresAt;
}

// ==========================================
// VERIFY CURRENT SESSION
// ==========================================

export async function checkSession() {
    try {
        const result = await authAPI.me();

        return applySession(result);
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            clearAuthState();

            return null;
        }

        throw error;
    }
}

// ==========================================
// REQUIRE LOGIN ON PROTECTED PAGE
// ==========================================

export async function requireLogin() {
    const admin = await checkSession();

    if (!admin) {
        redirectToLogin();

        return null;
    }

    return admin;
}

// ==========================================
// REDIRECT ALREADY LOGGED-IN ADMIN
// ==========================================

export async function redirectIfAuthenticated() {
    const admin = await checkSession();

    if (admin) {
        window.location.replace("/dashboard.html");

        return true;
    }

    return false;
}

// ==========================================
// LOGOUT
// ==========================================

export async function logout() {
    try {
        await authAPI.logout();
    } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) {
            throw error;
        }
    }

    clearAuthState();

    redirectToLogin();
}

// ==========================================
// VERIFY SESSION AFTER PAGE RESTORE
// ==========================================

window.addEventListener(
    "pageshow",

    async (event) => {
        if (!event.persisted) {
            return;
        }

        const page = window.location.pathname;

        if (page === "/" || page === "/index.html") {
            return;
        }

        try {
            await requireLogin();
        } catch (error) {
            console.error("Session verification failed:", error.message);

            redirectToLogin();
        }
    },
);
