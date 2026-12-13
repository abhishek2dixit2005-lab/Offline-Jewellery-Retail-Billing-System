import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../server/database/connection.js";
import { initializeDatabase } from "../server/database/initialize.js";
import { createAdmin } from "../server/services/auth.service.js";
import { createBill } from "../server/services/billing.service.js";
import { resetBusinessData } from "../server/services/reset.service.js";
import { updateShopSettings } from "../server/services/settings.service.js";
import { getTodayISO } from "../public/js/core/utils.js";
test("Reset backs up data, requires password, preserves settings and protections", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mushkan-reset-"));
    const db = openDatabase(path.join(dir, "test.db"));
    try {
        initializeDatabase(db);
        const password = "Test-only-123456";
        const admin = await createAdmin(
            { username: "testadmin", fullName: "Test Admin", password },
            db,
        );
        const shop = updateShopSettings({ secondaryPhone: "9876543210" }, db);
        assert.equal(shop.secondaryPhone, "+91 9876543210");
        const raw = {
            requestId: "test-request-00000001",
            billDate: getTodayISO(),
            customer: { name: "Test customer", phone: "9999999999" },
            items: [
                { category: "Silver", itemName: "Ring", quantity: "1", unit: "Gram", rate: "100" },
            ],
            cash: "50",
        };
        const { bill } = createBill(raw, admin.id, db);
        assert.equal(bill.shop_snapshot.secondaryPhone, shop.secondaryPhone);
        const input = { confirmation: "RESET", testingOnly: true, password };
        await assert.rejects(resetBusinessData({ ...input, password: "wrong" }, admin.id, db, dir));
        assert.equal(db.prepare("SELECT count(*) n FROM bills").get().n, 1);
        const r = await resetBusinessData(input, admin.id, db, dir);
        const copy = new DatabaseSync(path.join(dir, r.backup), { readOnly: true });
        try {
            assert.equal(copy.prepare("SELECT count(*) n FROM bills").get().n, 1);
        } finally {
            copy.close();
        }
        for (const t of ["bills", "bill_items", "payments", "customers", "counters"])
            assert.equal(db.prepare("SELECT count(*) n FROM " + t).get().n, 0);
        assert.equal(db.prepare("SELECT count(*) n FROM admins").get().n, 1);
        assert.equal(
            JSON.parse(db.prepare("SELECT value FROM settings WHERE key='shop'").get().value)
                .secondaryPhone,
            shop.secondaryPhone,
        );
        const next = createBill({ ...raw, requestId: "test-request-00000002" }, admin.id, db).bill;
        assert.equal(next.bill_number, bill.bill_number);
        assert.ok(next.id > bill.id);
        assert.throws(
            () => db.prepare("DELETE FROM bills WHERE id=?").run(next.id),
            /cannot be permanently deleted/,
        );
    } finally {
        db.close();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
