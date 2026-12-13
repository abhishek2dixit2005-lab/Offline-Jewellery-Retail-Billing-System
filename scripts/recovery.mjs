import { DatabaseSync, backup } from "node:sqlite";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { SERVER_CONFIG as C } from "../server/config/server-config.js";
import { checkDatabaseHealth } from "../server/database/connection.js";
import { SCHEMA_VERSION } from "../server/database/initialize.js";
import { createInterface } from "node:readline/promises";
import net from "node:net";
const inspect = async (file) => {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
        const h = checkDatabaseHealth(db);
        if (!h.healthy || h.schemaVersion !== SCHEMA_VERSION)
            throw Error("Invalid or incompatible database");
        const counts = {};
        for (const t of [
            "bills",
            "bill_items",
            "payments",
            "customers",
            "admins",
            "settings",
            "counters",
            "sessions",
        ])
            counts[t] = db.prepare(`SELECT count(*) n FROM ${t}`).get().n;
        if (!counts.admins || !counts.settings) throw Error("Missing admin or settings");
        return counts;
    } finally {
        db.close();
    }
};
async function snapshot(src, dest) {
    const db = new DatabaseSync(src, { readOnly: true });
    try {
        await backup(db, dest);
    } finally {
        db.close();
    }
    await inspect(dest);
}
const rl = createInterface({ input: process.stdin, output: process.stdout });
let stage;
try {
    const source = path.resolve(
        process.argv[2] ||
            (await rl.question("Enter full backup .db path: ")).trim().replace(/^"|"$/g, ""),
    );
    console.table(await inspect(source));
    if (process.argv.includes("--preview")) {
        console.log("Preview only; no live data changed.");
    } else {
        console.log(
            "STOP billing server and close all billing windows. Restore replaces records and counters with older snapshot. Later transactions may be lost.",
        );
        if ((await rl.question("Type RESTORE to proceed: ")) !== "RESTORE")
            throw Error("Cancelled");
        // Hold the configured port throughout recovery to prevent normal server startup.
        const guard = net.createServer();
        await new Promise((resolve, reject) => {
            guard.once("error", reject);
            guard.listen(C.PORT, C.HOST, resolve);
        });
        try {
            const live = C.DATABASE_PATH;
            await fs.mkdir(C.DATA_DIR, { recursive: true });
            await fs.mkdir(C.BACKUP_DIR, { recursive: true });
            stage = path.join(C.DATA_DIR, "recovery-" + randomUUID() + ".db");
            await snapshot(source, stage);
            const staged = new DatabaseSync(stage);
            try {
                staged.exec("DELETE FROM sessions;");
            } finally {
                staged.close();
            }
            await inspect(stage);
            let exists = true;
            try {
                await fs.access(live);
            } catch (e) {
                if (e.code !== "ENOENT") throw e;
                exists = false;
            }
            if (exists) {
                const safety = path.join(
                    C.BACKUP_DIR,
                    "mushkan-backup-before-restore-" + randomUUID() + ".db",
                );
                await snapshot(live, safety);
                console.log("Verified safety backup:", safety);
                const db = new DatabaseSync(live);
                try {
                    const result = db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();
                    if (result.busy) throw Error("Database busy");
                    db.exec("PRAGMA journal_mode=DELETE");
                } finally {
                    db.close();
                }
            }
            for (const suffix of ["-wal", "-shm", "-journal"]) {
                try {
                    await fs.access(live + suffix);
                    throw Error("Database sidecar remains; recovery stopped: " + suffix);
                } catch (e) {
                    if (e.code !== "ENOENT") throw e;
                }
            }
            // Rename is same-volume; on failure the original remains intact.
            await fs.rename(stage, live);
            stage = null;
            console.table(await inspect(live));
            console.log("Recovery complete. Start software and sign in again.");
        } finally {
            await new Promise((resolve) => guard.close(resolve));
        }
    }
} catch (e) {
    console.error("Recovery not confirmed:", e.message);
    process.exitCode = 1;
} finally {
    rl.close();
    if (stage) await fs.rm(stage, { force: true });
}
