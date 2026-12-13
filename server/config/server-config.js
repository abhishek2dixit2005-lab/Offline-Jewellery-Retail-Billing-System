/**
 * DEMO BILLING SOFTWARE
 * Local Server Configuration
 */

import path from "node:path";

import { fileURLToPath } from "node:url";

// ==========================================
// PROJECT ROOT DIRECTORY
// ==========================================

const currentFile = fileURLToPath(import.meta.url);

const currentDirectory = path.dirname(currentFile);

const ROOT_DIR = path.resolve(currentDirectory, "../..");

// ==========================================
// SERVER CONFIGURATION
// ==========================================

export const SERVER_CONFIG = Object.freeze({
    // Local server
    HOST: "127.0.0.1",

    PORT: 3000,

    // Project directories
    ROOT_DIR: ROOT_DIR,

    PUBLIC_DIR: path.join(ROOT_DIR, "public"),

    DATA_DIR: path.join(ROOT_DIR, "data"),

    DATABASE_PATH: path.join(ROOT_DIR, "data", "mushkan.db"),

    BACKUP_DIR: path.join(ROOT_DIR, "backups"),

    EXPORT_DIR: path.join(ROOT_DIR, "exports"),

    // Authentication
    SESSION_COOKIE_NAME: "mushkan_session",

    SESSION_DURATION_MS: 8 * 60 * 60 * 1000,

    MAX_LOGIN_ATTEMPTS: 5,

    LOGIN_WINDOW_MS: 15 * 60 * 1000,

    // Backup settings
    BACKUP_RETENTION_DAYS: 30,

    // Regional settings
    TIMEZONE: "Asia/Kolkata",

    // API settings
    JSON_BODY_LIMIT: "1mb",
});
