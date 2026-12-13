/**
 * DEMO BILLING SOFTWARE
 * SQLite Database Connection
 */

import { DatabaseSync } from "node:sqlite";

import fs from "node:fs";

import path from "node:path";

import { SERVER_CONFIG } from "../config/server-config.js";

// ==========================================
// DATABASE INSTANCE
// ==========================================

let database = null;

// ==========================================
// CREATE DATABASE CONNECTION
// ==========================================

export function openDatabase(databasePath = SERVER_CONFIG.DATABASE_PATH) {
    if (databasePath !== ":memory:") {
        const databaseDirectory = path.dirname(databasePath);

        fs.mkdirSync(databaseDirectory, {
            recursive: true,
        });
    }

    const db = new DatabaseSync(databasePath);

    try {
        // Enable foreign key protection

        db.exec(`
            PRAGMA foreign_keys = ON;
        `);

        // Wait if database is temporarily busy

        db.exec(`
            PRAGMA busy_timeout = 5000;
        `);

        // Enable WAL for file-based database

        if (databasePath !== ":memory:") {
            db.exec(`
                PRAGMA journal_mode = WAL;
            `);
        }

        // Prioritize database durability

        db.exec(`
            PRAGMA synchronous = FULL;
        `);

        // Enable recursive triggers

        db.exec(`
            PRAGMA recursive_triggers = ON;
        `);

        // Verify foreign keys

        const foreignKeys = db
            .prepare(
                `
            PRAGMA foreign_keys
        `,
            )
            .get();

        if (foreignKeys.foreign_keys !== 1) {
            throw new Error("Foreign key protection could not be enabled");
        }

        return db;
    } catch (error) {
        db.close();

        throw error;
    }
}

// ==========================================
// GET SHARED DATABASE CONNECTION
// ==========================================

export function getDatabase() {
    if (database === null) {
        database = openDatabase();
    }

    return database;
}

// ==========================================
// EXECUTE SAFE DATABASE TRANSACTION
// ==========================================

export function withTransaction(callback, db = getDatabase()) {
    if (typeof callback !== "function") {
        throw new TypeError("Transaction callback must be a function");
    }

    if (callback.constructor.name === "AsyncFunction") {
        throw new TypeError("Database transactions must be synchronous");
    }

    db.exec("BEGIN IMMEDIATE");

    try {
        const result = callback(db);

        if (result && typeof result.then === "function") {
            throw new TypeError("Async transaction results are not supported");
        }

        db.exec("COMMIT");

        return result;
    } catch (error) {
        try {
            db.exec("ROLLBACK");
        } catch (rollbackError) {
            throw new AggregateError([error, rollbackError], "Transaction and rollback failed");
        }

        throw error;
    }
}

// ==========================================
// DATABASE HEALTH CHECK
// ==========================================

export function checkDatabaseHealth(db = getDatabase()) {
    const integrity = db
        .prepare(
            `
        PRAGMA quick_check
    `,
        )
        .all();

    const foreignKeyErrors = db
        .prepare(
            `
        PRAGMA foreign_key_check
    `,
        )
        .all();

    const version = db
        .prepare(
            `
        PRAGMA user_version
    `,
        )
        .get();

    const isHealthy =
        integrity.length === 1 &&
        integrity[0].quick_check === "ok" &&
        foreignKeyErrors.length === 0;

    return {
        healthy: isHealthy,

        integrity,

        foreignKeyErrors,

        schemaVersion: version.user_version,
    };
}

// ==========================================
// CLOSE DATABASE CONNECTION
// ==========================================

export function closeDatabase() {
    if (database !== null) {
        database.close();

        database = null;
    }
}
