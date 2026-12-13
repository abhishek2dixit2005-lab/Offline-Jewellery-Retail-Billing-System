/**
 * DEMO BILLING SOFTWARE
 * Database Initialization
 */

import fs from "node:fs";

import path from "node:path";

import { fileURLToPath } from "node:url";

import { getDatabase, withTransaction, checkDatabaseHealth, closeDatabase } from "./connection.js";

import { SERVER_CONFIG } from "../config/server-config.js";

import {
    SHOP_CONFIG,
    APP_CONFIG,
    NUMBER_CONFIG,
    RECEIPT_CONFIG,
} from "../../public/js/config/shop-config.js";

// ==========================================
// DATABASE SCHEMA VERSION
// ==========================================

export const SCHEMA_VERSION = 2;

// ==========================================
// SCHEMA FILE PATH
// ==========================================

const schemaPath = fileURLToPath(new URL("./schema.sql", import.meta.url));

// ==========================================
// CREATE REQUIRED DIRECTORIES
// ==========================================

export function createRequiredDirectories() {
    const directories = [
        SERVER_CONFIG.DATA_DIR,

        SERVER_CONFIG.BACKUP_DIR,

        SERVER_CONFIG.EXPORT_DIR,
    ];

    for (const directory of directories) {
        fs.mkdirSync(directory, {
            recursive: true,
        });
    }
}

// ==========================================
// INSERT DEFAULT SETTINGS
// ==========================================

export function seedDefaultSettings(db) {
    const settings = {
        shop: SHOP_CONFIG,

        application: APP_CONFIG,

        receipt: RECEIPT_CONFIG,

        numbering: NUMBER_CONFIG,

        backup: {
            enabled: true,

            retentionDays: SERVER_CONFIG.BACKUP_RETENTION_DAYS,
        },
    };

    const statement = db.prepare(`

        INSERT INTO settings (
            key,
            value
        )

        VALUES (?, ?)

        ON CONFLICT(key) DO NOTHING

    `);

    for (const [key, value] of Object.entries(settings)) {
        statement.run(
            key,

            JSON.stringify(value),
        );
    }
}

// ==========================================
// INITIALIZE DATABASE
// ==========================================

export function initializeDatabase(db = getDatabase()) {
    const currentVersion = db
        .prepare(
            `
        PRAGMA user_version
    `,
        )
        .get().user_version;

    if (currentVersion > SCHEMA_VERSION) {
        throw new Error("Database version is newer than this application");
    }

    if (currentVersion !== 0 && currentVersion !== 1 && currentVersion !== SCHEMA_VERSION) {
        throw new Error("Database migration is required");
    }

    if (currentVersion === 0) {
        const schema = fs.readFileSync(schemaPath, "utf8");

        withTransaction((connection) => {
            connection.exec(schema);

            seedDefaultSettings(connection);

            connection.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
        }, db);
    } else {
        withTransaction((connection) => {
            if (currentVersion === 1) {
                connection.exec(`ALTER TABLE bill_items ADD COLUMN purity TEXT NOT NULL DEFAULT '';
ALTER TABLE bill_items ADD COLUMN gross_weight_milli INTEGER CHECK (gross_weight_milli IS NULL OR gross_weight_milli > 0);
ALTER TABLE bill_items ADD COLUMN stone_weight_milli INTEGER CHECK (stone_weight_milli IS NULL OR stone_weight_milli >= 0);
ALTER TABLE bill_items ADD COLUMN net_weight_milli INTEGER CHECK (net_weight_milli IS NULL OR net_weight_milli > 0);
ALTER TABLE bill_items ADD COLUMN huid TEXT NOT NULL DEFAULT '';`);
                connection.exec("PRAGMA user_version = 2");
            }
            seedDefaultSettings(connection);
        }, db);
    }

    // Verify all required tables

    const requiredTables = [
        "admins",

        "sessions",

        "customers",

        "bills",

        "bill_items",

        "payments",

        "counters",

        "settings",
    ];

    const existingTables = db
        .prepare(
            `

        SELECT name

        FROM sqlite_master

        WHERE type = 'table'

        AND name NOT LIKE 'sqlite_%'

    `,
        )
        .all()
        .map((table) => table.name);

    for (const table of requiredTables) {
        if (!existingTables.includes(table)) {
            throw new Error(`Required table missing: ${table}`);
        }
    }

    // Verify database integrity

    const health = checkDatabaseHealth(db);

    if (!health.healthy) {
        throw new Error("Database integrity check failed");
    }

    return {
        success: true,

        schemaVersion: SCHEMA_VERSION,

        tables: requiredTables,

        health,
    };
}

// ==========================================
// RUN INITIALIZATION FROM TERMINAL
// ==========================================

const isMainModule =
    process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
    try {
        console.log("");

        console.log("========================================");

        console.log(" DEMO BILLING SOFTWARE");

        console.log(" SQLite Database Initialization");

        console.log("========================================");

        createRequiredDirectories();

        const result = initializeDatabase();

        console.log("");

        console.log("Database initialized successfully!");

        console.log("Schema Version:", result.schemaVersion);

        console.log("Database Location:", SERVER_CONFIG.DATABASE_PATH);

        console.log("");

        console.log("Database Tables:");

        for (const table of result.tables) {
            console.log(`  [OK] ${table}`);
        }

        console.log("");

        console.log("Database Health:", result.health.healthy ? "HEALTHY" : "FAILED");

        console.log("Default settings saved successfully.");

        console.log("========================================");
    } catch (error) {
        console.error("");

        console.error("Database initialization failed:");

        console.error(error.message);

        process.exitCode = 1;
    } finally {
        closeDatabase();
    }
}
