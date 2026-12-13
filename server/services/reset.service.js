import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { SERVER_CONFIG } from "../config/server-config.js";
import { getDatabase, withTransaction, checkDatabaseHealth } from "../database/connection.js";
import { verifyPassword } from "./auth.service.js";
import { AppError } from "../middleware/error.middleware.js";
let running = false;
export async function resetBusinessData(
    input,
    adminId,
    db = getDatabase(),
    backupDir = SERVER_CONFIG.BACKUP_DIR,
) {
    if (input?.confirmation !== "RESET" || input.testingOnly !== true)
        throw new AppError("Explicit testing-only confirmation required", 400);
    if (running) throw new AppError("Reset already running", 409);
    running = true;
    try {
        const admin = db.prepare("SELECT * FROM admins WHERE id=? AND is_active=1").get(adminId);
        if (
            !admin ||
            !(await verifyPassword(input.password, admin.password_hash, admin.password_salt))
        )
            throw new AppError("Incorrect admin password", 403);
        if (!checkDatabaseHealth(db).healthy)
            throw new AppError("Database health check failed", 500);
        fs.mkdirSync(backupDir, { recursive: true });
        const filename = "mushkan-backup-reset-" + Date.now() + "-" + randomUUID() + ".db";
        const dest = path.join(backupDir, filename);
        // Synchronous backup and transaction: no other request can write between them in this single server process.
        db.prepare("VACUUM INTO ?").run(dest);
        const copy = new DatabaseSync(dest, { readOnly: true });
        try {
            if (!checkDatabaseHealth(copy).healthy) throw new Error("Backup verification failed");
        } finally {
            copy.close();
        }
        const deleted = withTransaction((c) => {
            const names = ["prevent_bill_delete", "prevent_payment_delete"];
            const triggers = names.map(
                (name) =>
                    c
                        .prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?")
                        .get(name)?.sql,
            );
            if (triggers.some((sql) => !sql))
                throw new Error("Expected protection triggers missing");
            c.exec("DROP TRIGGER prevent_bill_delete; DROP TRIGGER prevent_payment_delete;");
            const counts = {};
            for (const table of ["payments", "bill_items", "bills", "customers", "counters"])
                counts[table] = c.prepare("DELETE FROM " + table).run().changes;
            // Preserve internal row IDs to avoid old receipt URLs resolving to new records.
            for (const sql of triggers) c.exec(sql);
            if (!checkDatabaseHealth(c).healthy) throw new Error("Reset integrity check failed");
            return counts;
        }, db);
        return { backup: filename, deleted };
    } finally {
        running = false;
    }
}
