import fs from "node:fs/promises";
import { DatabaseSync, backup } from "node:sqlite";
import { SERVER_CONFIG as C } from "../server/config/server-config.js";
import { checkDatabaseHealth } from "../server/database/connection.js";
import path from "node:path";
import { randomUUID } from "node:crypto";
try {
    await fs.access(C.DATABASE_PATH);
} catch (e) {
    if (e.code === "ENOENT") {
        console.log("No existing database.");
        process.exit(0);
    }
    throw e;
}
await fs.mkdir(C.BACKUP_DIR, { recursive: true });
const dest = path.join(C.BACKUP_DIR, `mushkan-backup-desktop-${Date.now()}-${randomUUID()}.db`);
const db = new DatabaseSync(C.DATABASE_PATH, { readOnly: true });
try {
    await backup(db, dest + ".partial");
    const copy = new DatabaseSync(dest + ".partial", { readOnly: true });
    try {
        if (!checkDatabaseHealth(copy).healthy) throw Error("Backup integrity failed");
    } finally {
        copy.close();
    }
    await fs.rename(dest + ".partial", dest);
    console.log("Verified backup:", dest);
} finally {
    db.close();
    await fs.rm(dest + ".partial", { force: true });
}
