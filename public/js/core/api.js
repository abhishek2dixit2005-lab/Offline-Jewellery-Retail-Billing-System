/**
 * DEMO BILLING SOFTWARE
 * Frontend API Client
 */

import { APP_CONFIG } from "../config/shop-config.js";

const API_BASE = APP_CONFIG.apiBaseUrl;

let csrfToken = null;

let csrfRequest = null;

// ==========================================
// CUSTOM API ERROR
// ==========================================

export class ApiError extends Error {
    constructor(message, status = 0, details = null) {
        super(message);

        this.name = "ApiError";

        this.status = status;

        this.details = details;
    }
}

// ==========================================
// CSRF TOKEN MANAGEMENT
// ==========================================

export function setCsrfToken(token) {
    csrfToken = typeof token === "string" ? token : null;
}

export function clearCsrfToken() {
    csrfToken = null;
}

// ==========================================
// BUILD QUERY STRING
// ==========================================

export function buildQuery(params = {}) {
    const query = new URLSearchParams();

    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
            query.set(key, String(value));
        }
    }

    const result = query.toString();

    return result ? `?${result}` : "";
}

// ==========================================
// LOAD CURRENT CSRF TOKEN
// ==========================================

async function ensureCsrfToken() {
    if (csrfToken) {
        return csrfToken;
    }

    if (!csrfRequest) {
        csrfRequest = apiRequest("/auth/me", {
            method: "GET",
        })
            .then((data) => {
                setCsrfToken(data.csrfToken);

                return csrfToken;
            })
            .finally(() => {
                csrfRequest = null;
            });
    }

    return csrfRequest;
}

// ==========================================
// CORE API REQUEST
// ==========================================

export async function apiRequest(endpoint, options = {}) {
    if (
        typeof endpoint !== "string" ||
        !endpoint.startsWith("/") ||
        endpoint.startsWith("//") ||
        endpoint.includes("\\")
    ) {
        throw new ApiError("Invalid API endpoint");
    }

    const url = new URL(`${API_BASE}${endpoint}`, window.location.origin);

    if (url.origin !== window.location.origin || !url.pathname.startsWith(`${API_BASE}/`)) {
        throw new ApiError("Invalid API destination");
    }

    const method = String(options.method ?? "GET").toUpperCase();

    const isMutation = !["GET", "HEAD", "OPTIONS"].includes(method);

    const isLogin = endpoint === "/auth/login";

    const headers = new Headers({
        Accept: "application/json",
    });

    if (isMutation) {
        headers.set("Content-Type", "application/json");

        if (!isLogin) {
            const token = await ensureCsrfToken();

            headers.set("X-CSRF-Token", token);
        }
    }

    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, options.timeout ?? 30000);

    try {
        const response = await fetch(
            url.toString(),

            {
                method,

                headers,

                credentials: "same-origin",

                cache: "no-store",

                redirect: "error",

                signal: controller.signal,

                body: isMutation ? JSON.stringify(options.body ?? {}) : undefined,
            },
        );

        const contentType = response.headers.get("Content-Type") ?? "";

        if (!contentType.includes("application/json")) {
            throw new ApiError("Invalid response from server", response.status);
        }

        const result = await response.json();

        if (!response.ok || result.success !== true) {
            if (response.status === 401) {
                clearCsrfToken();

                if (!isLogin && options.redirectOnUnauthorized !== false) {
                    const page = window.location.pathname;

                    if (page !== "/" && page !== "/index.html") {
                        window.location.replace("/index.html");
                    }
                }
            }

            throw new ApiError(
                result.message ?? "Request failed",

                response.status,

                result,
            );
        }

        return result.data ?? result;
    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }

        if (error.name === "AbortError") {
            throw new ApiError(
                "Request timed out. Check whether the operation was saved before retrying.",
            );
        }

        throw new ApiError("Unable to connect to Demo Billing server");
    } finally {
        clearTimeout(timeout);
    }
}

// ==========================================
// COMMON HTTP METHODS
// ==========================================

export const api = Object.freeze({
    get(endpoint, params = {}) {
        return apiRequest(endpoint + buildQuery(params));
    },

    post(endpoint, body = {}) {
        return apiRequest(endpoint, {
            method: "POST",
            body,
        });
    },

    put(endpoint, body = {}) {
        return apiRequest(endpoint, {
            method: "PUT",
            body,
        });
    },

    patch(endpoint, body = {}) {
        return apiRequest(endpoint, {
            method: "PATCH",
            body,
        });
    },

    delete(endpoint, body = {}) {
        return apiRequest(endpoint, {
            method: "DELETE",
            body,
        });
    },
});

// ==========================================
// AUTHENTICATION API
// ==========================================

export const authAPI = Object.freeze({
    login(username, password) {
        return api.post("/auth/login", {
            username,
            password,
        });
    },

    me() {
        return apiRequest("/auth/me", {
            redirectOnUnauthorized: false,
        });
    },

    logout() {
        return api.post("/auth/logout");
    },
});

// ==========================================
// BILLING API
// ==========================================

export const billingAPI = Object.freeze({
    create(data) {
        return api.post("/bills", data);
    },

    list(params = {}) {
        return api.get("/bills", params);
    },

    get(id) {
        return api.get(`/bills/${encodeURIComponent(id)}`);
    },

    nextNumber(date) {
        return api.get("/bills/next-number", { date });
    },

    cancel(id, reason) {
        return api.post(`/bills/${encodeURIComponent(id)}/cancel`, { reason });
    },
});

// ==========================================
// CUSTOMER API
// ==========================================

export const customerAPI = Object.freeze({
    list(params = {}) {
        return api.get("/customers", params);
    },

    get(id) {
        return api.get(`/customers/${encodeURIComponent(id)}`);
    },

    create(data) {
        return api.post("/customers", data);
    },

    update(id, data) {
        return api.put(`/customers/${encodeURIComponent(id)}`, data);
    },
});

// ==========================================
// PAYMENT API
// ==========================================

export const paymentAPI = Object.freeze({
    pending(params = {}) {
        return api.get("/payments/pending", params);
    },

    receive(data) {
        return api.post("/payments", data);
    },

    get(id) {
        return api.get(`/payments/${encodeURIComponent(id)}`);
    },
});

// ==========================================
// REPORT API
// ==========================================

export const reportAPI = Object.freeze({
    dashboard() {
        return api.get("/reports/dashboard");
    },

    sales(params = {}) {
        return api.get("/reports/sales", params);
    },
});

// ==========================================
// SETTINGS API
// ==========================================

export const settingsAPI = Object.freeze({
    get() {
        return api.get("/settings");
    },

    updateShop(data) {
        return api.put("/settings/shop", data);
    },
});

// ==========================================
// BACKUP API
// ==========================================

export const backupAPI = Object.freeze({
    list() {
        return api.get("/backups");
    },

    create() {
        return apiRequest("/backups", {
            method: "POST",
            body: {},
            timeout: 120000,
        });
    },

    download(filename) {
        if (typeof filename !== "string" || !/^mushkan-backup-[a-zA-Z0-9-]+\.db$/.test(filename)) {
            throw new ApiError("Invalid backup filename");
        }

        const link = document.createElement("a");

        link.href = `${API_BASE}/backups/${encodeURIComponent(filename)}`;

        link.download = filename;

        document.body.appendChild(link);

        link.click();

        link.remove();
    },
});
