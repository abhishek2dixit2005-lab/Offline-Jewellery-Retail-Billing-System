/**
 * DEMO BILLING SOFTWARE
 * SQLite Backup Service
 */

import fs from "node:fs/promises";

import path from "node:path";

import { randomUUID } from "node:crypto";

import { backup, DatabaseSync } from "node:sqlite";

import { SERVER_CONFIG } from "../config/server-config.js";

import { getDatabase, checkDatabaseHealth } from "../database/connection.js";

import { AppError } from "../middleware/error.middleware.js";

// ==========================================
// BACKUP DIRECTORY
// ==========================================

const BACKUP_DIR = SERVER_CONFIG.BACKUP_DIR;

let backupInProgress = false;

// ==========================================
// VALIDATE BACKUP FILE NAME
// ==========================================

function validateFilename(filename) {
    if (typeof filename !== "string" || !/^mushkan-backup-[a-zA-Z0-9-]+\.db$/.test(filename)) {
        throw new AppError("Invalid backup filename");
    }

    return filename;
}

// ==========================================
// CREATE DATABASE BACKUP
// ==========================================

export async function createBackup(db = getDatabase(), type = "manual") {
    if (backupInProgress) {
        throw new AppError("Another backup is already running", 409);
    }

    backupInProgress = true;

    let temporaryPath = null;

    try {
        const health = checkDatabaseHealth(db);

        if (!health.healthy) {
            throw new AppError("Database health check failed", 500);
        }

        await fs.mkdir(BACKUP_DIR, {
            recursive: true,
        });

        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");

        const filename = `mushkan-backup-${type === "daily" ? "daily-" : ""}${timestamp}-${randomUUID()}.db`;

        const destination = path.join(BACKUP_DIR, filename);

        temporaryPath = `${destination}.partial`;

        // Consistent SQLite online backup.

        await backup(db, temporaryPath);

        // Verify backup before publishing it.

        const backupDb = new DatabaseSync(temporaryPath, { readOnly: true });

        try {
            const backupHealth = checkDatabaseHealth(backupDb);

            if (!backupHealth.healthy || backupHealth.schemaVersion !== health.schemaVersion) {
                throw new Error("Backup verification failed");
            }
        } finally {
            backupDb.close();
        }

        await fs.rename(temporaryPath, destination);

        temporaryPath = null;

        const stats = await fs.stat(destination);

        return {
            filename,
            sizeBytes: stats.size,
            createdAt: stats.mtime.toISOString(),
            verified: true,
        };
    } finally {
        try {
            if (temporaryPath) {
                await fs.rm(temporaryPath, { force: true });
            }
        } finally {
            backupInProgress = false;
        }
    }
}

// ==========================================
// LIST AVAILABLE BACKUPS
// ==========================================

export async function listBackups() {
    await fs.mkdir(BACKUP_DIR, {
        recursive: true,
    });

    const entries = await fs.readdir(BACKUP_DIR, { withFileTypes: true });

    const backups = [];

    for (const entry of entries) {
        if (!entry.isFile()) {
            continue;
        }

        if (!/^mushkan-backup-[a-zA-Z0-9-]+\.db$/.test(entry.name)) {
            continue;
        }

        const filePath = path.join(BACKUP_DIR, entry.name);

        const stats = await fs.stat(filePath);

        backups.push({
            filename: entry.name,
            sizeBytes: stats.size,
            createdAt: stats.mtime.toISOString(),
        });
    }

    return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ==========================================
// GET BACKUP FOR DOWNLOAD
// ==========================================

export async function getBackupPath(filename) {
    const safeName = validateFilename(filename);

    const filePath = path.join(BACKUP_DIR, safeName);

    try {
        const stats = await fs.lstat(filePath);

        if (!stats.isFile() || stats.isSymbolicLink()) {
            throw new AppError("Backup file not found", 404);
        }

        return filePath;
    } catch (error) {
        if (error.code === "ENOENT") {
            throw new AppError("Backup file not found", 404);
        }

        throw error;
    }
}

// Verify a stored snapshot without changing the live database.
export async function verifyBackup(filename) {
    const file = await getBackupPath(filename);
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        const health = checkDatabaseHealth(db);
        if (!health.healthy || health.schemaVersion !== checkDatabaseHealth().schemaVersion)
            throw new AppError("Backup integrity or schema check failed", 400);
        const counts = {};
        for (const table of [
            "bills",
            "bill_items",
            "payments",
            "customers",
            "admins",
            "settings",
            "counters",
            "sessions",
        ])
            counts[table] = db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
        return { verified: true, schemaVersion: health.schemaVersion, counts };
    } finally {
        db.close();
    }
}

let dailyRunning = false;
export async function dailyBackup() {
    if (dailyRunning) return;
    dailyRunning = true;
    try {
        const day = (date) =>
            new Intl.DateTimeFormat("en-CA", {
                timeZone: "Asia/Kolkata",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
            }).format(date);
        const today = day(new Date());
        const files = await listBackups();
        if (
            !files.some(
                (f) =>
                    f.filename.startsWith("mushkan-backup-daily-") &&
                    day(new Date(f.createdAt)) === today,
            )
        )
            await createBackup(getDatabase(), "daily");
    } finally {
        dailyRunning = false;
    }
}
