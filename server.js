import { dailyBackup } from "./server/services/backup.service.js";

/**
 * DEMO BILLING SOFTWARE
 * Main Express Application
 */

import express from "express";

import helmet from "helmet";

import path from "node:path";

import { SERVER_CONFIG } from "./server/config/server-config.js";

import { getDatabase, closeDatabase, checkDatabaseHealth } from "./server/database/connection.js";

import { initializeDatabase } from "./server/database/initialize.js";

import { cleanupExpiredSessions } from "./server/services/auth.service.js";

import {
    requireLocalHost,
    requireSameOrigin,
    requireJson,
    requireAuth,
    requireCsrf,
    requirePageAuth,
    readSessionCookie,
} from "./server/middleware/auth.middleware.js";

import { getSession } from "./server/services/auth.service.js";

import { notFoundHandler, errorHandler } from "./server/middleware/error.middleware.js";

// ==========================================
// IMPORT API ROUTES
// ==========================================

import authRoutes from "./server/routes/auth.routes.js";

import billingRoutes from "./server/routes/billing.routes.js";

import customerRoutes from "./server/routes/customer.routes.js";

import paymentRoutes from "./server/routes/payment.routes.js";

import reportRoutes from "./server/routes/report.routes.js";

import settingsRoutes from "./server/routes/settings.routes.js";

import backupRoutes from "./server/routes/backup.routes.js";

// ==========================================
// INITIALIZE DATABASE
// ==========================================

const db = getDatabase();

initializeDatabase(db);

const health = checkDatabaseHealth(db);

if (!health.healthy) {
    closeDatabase();

    throw new Error("Database health check failed");
}

cleanupExpiredSessions(db);

// ==========================================
// CREATE EXPRESS APPLICATION
// ==========================================

const app = express();

app.disable("x-powered-by");

app.set("trust proxy", false);

app.set("case sensitive routing", true);

app.set("strict routing", true);

// ==========================================
// LOCAL HOST PROTECTION
// ==========================================

app.use(requireLocalHost);

// ==========================================
// SECURITY HEADERS
// ==========================================

app.use(
    helmet({
        contentSecurityPolicy: {
            useDefaults: false,

            directives: {
                defaultSrc: ["'self'"],

                scriptSrc: ["'self'"],

                scriptSrcAttr: ["'none'"],

                styleSrc: ["'self'"],

                styleSrcAttr: ["'unsafe-inline'"],

                imgSrc: ["'self'", "data:", "blob:"],

                fontSrc: ["'self'"],

                connectSrc: ["'self'"],

                objectSrc: ["'none'"],

                baseUri: ["'none'"],

                formAction: ["'self'"],

                frameAncestors: ["'none'"],

                workerSrc: ["'self'", "blob:"],
            },
        },

        strictTransportSecurity: false,

        crossOriginOpenerPolicy: {
            policy: "same-origin",
        },

        crossOriginResourcePolicy: {
            policy: "same-origin",
        },

        referrerPolicy: {
            policy: "no-referrer",
        },
    }),
);

// ==========================================
// API REQUEST MIDDLEWARE
// ==========================================

app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");

    next();
});

app.use("/api", requireSameOrigin);

app.use("/api", requireJson);

app.use(
    "/api",

    express.json({
        limit: SERVER_CONFIG.JSON_BODY_LIMIT,
        strict: true,
    }),
);

// ==========================================
// SERVER HEALTH ENDPOINT
// ==========================================

app.get("/api/health", (req, res) => {
    res.json({
        success: true,

        data: {
            status: "running",

            application: "Demo Billing",

            mode: "offline",
        },
    });
});

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);

// ==========================================
// PROTECTED BUSINESS API ROUTES
// ==========================================

app.use("/api/bills", requireAuth, requireCsrf, billingRoutes);

app.use("/api/customers", requireAuth, requireCsrf, customerRoutes);

app.use("/api/payments", requireAuth, requireCsrf, paymentRoutes);

app.use("/api/reports", requireAuth, requireCsrf, reportRoutes);

app.use("/api/settings", requireAuth, requireCsrf, settingsRoutes);

app.use("/api/backups", requireAuth, requireCsrf, backupRoutes);

// ==========================================
// UNKNOWN API ENDPOINTS
// ==========================================

app.use("/api", notFoundHandler);

// ==========================================
// PUBLIC LOGIN PAGE
// ==========================================

app.get(
    ["/", "/index.html"],

    (req, res) => {
        res.setHeader("Cache-Control", "no-store");

        const session = getSession(readSessionCookie(req));

        if (session) {
            return res.redirect(302, "/dashboard.html");
        }

        res.sendFile(path.join(SERVER_CONFIG.PUBLIC_DIR, "index.html"));
    },
);

// ==========================================
// PROTECTED HTML PAGES
// ==========================================

const protectedPages = [
    "/dashboard.html",

    "/billing.html",

    "/history.html",

    "/customers.html",

    "/udhar.html",

    "/reports.html",

    "/settings.html",

    "/receipt.html",

    "/payment-receipt.html",
];

app.get(
    protectedPages,

    requirePageAuth,

    (req, res) => {
        const filename = path.basename(req.path);

        res.sendFile(path.join(SERVER_CONFIG.PUBLIC_DIR, filename));
    },
);

// ==========================================
// STATIC FRONTEND ASSETS
// ==========================================

const staticOptions = {
    index: false,

    dotfiles: "deny",

    redirect: false,

    maxAge: 0,
};

app.use(
    "/css",

    express.static(path.join(SERVER_CONFIG.PUBLIC_DIR, "css"), staticOptions),
);

app.use(
    "/js",

    express.static(path.join(SERVER_CONFIG.PUBLIC_DIR, "js"), staticOptions),
);

app.use(
    "/assets",

    express.static(path.join(SERVER_CONFIG.PUBLIC_DIR, "assets"), staticOptions),
);

// ==========================================
// HTML 404 PAGE
// ==========================================

app.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") {
        return notFoundHandler(req, res);
    }

    res.status(404).sendFile(
        path.join(SERVER_CONFIG.PUBLIC_DIR, "404.html"),

        (error) => {
            if (error) {
                next(error);
            }
        },
    );
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use(errorHandler);

// ==========================================
// START LOCAL SERVER
// ==========================================

const server = app.listen(
    SERVER_CONFIG.PORT,

    SERVER_CONFIG.HOST,

    () => {
        console.log("");

        console.log("==========================================");

        console.log(" DEMO BILLING SOFTWARE");

        console.log("==========================================");

        console.log(" Status   : RUNNING");

        console.log(" Mode     : OFFLINE");

        console.log(" Database : SQLite");

        console.log(` Address  : http://${SERVER_CONFIG.HOST}:${SERVER_CONFIG.PORT}`);

        console.log("==========================================");

        console.log(" Press Ctrl+C to stop the server.");

        console.log("");
    },
);

// ==========================================
// SERVER TIMEOUTS
// ==========================================

server.requestTimeout = 30000;

server.headersTimeout = 15000;

server.keepAliveTimeout = 5000;

// ==========================================
// PERIODIC SESSION CLEANUP
// ==========================================

const runDailyBackup = () =>
    dailyBackup().catch((error) => console.error("[DAILY BACKUP]", error.message));
server.once("listening", runDailyBackup);
const dailyTimer = setInterval(runDailyBackup, 15 * 60 * 1000);
dailyTimer.unref();
const cleanupTimer = setInterval(
    () => {
        try {
            cleanupExpiredSessions(db);
        } catch (error) {
            console.error("[SESSION CLEANUP]", error.message);
        }
    },
    15 * 60 * 1000,
);

cleanupTimer.unref();

// ==========================================
// GRACEFUL SHUTDOWN
// ==========================================

let shuttingDown = false;

function shutdown(signal) {
    if (shuttingDown) {
        return;
    }

    shuttingDown = true;

    console.log("");

    console.log(`[${signal}] Shutting down server...`);

    clearInterval(cleanupTimer);
    clearInterval(dailyTimer);

    const forceExit = setTimeout(() => {
        console.error("Server shutdown timed out");

        process.exit(1);
    }, 10000);

    forceExit.unref();

    server.close((error) => {
        clearTimeout(forceExit);

        try {
            closeDatabase();
        } catch (databaseError) {
            console.error(databaseError.message);

            process.exit(1);
        }

        console.log("Database closed safely.");

        console.log("Demo Billing stopped.");

        process.exit(error ? 1 : 0);
    });
}

process.on("SIGINT", () => shutdown("SIGINT"));

process.on("SIGTERM", () => shutdown("SIGTERM"));

// ==========================================
// SERVER STARTUP ERROR
// ==========================================

server.on("error", (error) => {
    clearInterval(cleanupTimer);
    clearInterval(dailyTimer);

    if (error.code === "EADDRINUSE") {
        console.error(`Port ${SERVER_CONFIG.PORT} is already in use.`);
    } else {
        console.error("[SERVER ERROR]", error.message);
    }

    closeDatabase();

    process.exitCode = 1;
});
