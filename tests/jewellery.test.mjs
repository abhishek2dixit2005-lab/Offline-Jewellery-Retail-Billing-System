import test from "node:test";
import assert from "node:assert/strict";
import { calculateItem } from "../public/js/core/calculations.js";
const item = {
    category: "Gold",
    itemName: "Ring",
    unit: "Gram",
    quantity: "10",
    rate: "7000",
    grossWeight: "10",
    stoneWeight: "1.5",
    purity: "22K",
    huid: "AB1234",
};
test("net weight and amount", () => {
    const r = calculateItem(item);
    assert.equal(r.quantityMilli, 8500);
    assert.equal(r.baseAmountPaise, 5950000);
    assert.equal(r.huid, "AB1234");
});
test("invalid weights and purity", () => {
    for (const patch of [
        { stoneWeight: "10" },
        { stoneWeight: "-1" },
        { purity: "925" },
        { huid: "X" },
    ])
        assert.throws(() => calculateItem({ ...item, ...patch }));
});
test("piece pricing remains quantity based", () =>
    assert.equal(calculateItem({ ...item, unit: "Piece", quantity: "2" }).quantityMilli, 2000));
import { openDatabase } from "../server/database/connection.js";
import { initializeDatabase } from "../server/database/initialize.js";
import { createBill } from "../server/services/billing.service.js";
import { getTodayISO } from "../public/js/core/utils.js";
import fs from "node:fs";
test("migration preserves existing rows and new bill persists metadata", () => {
    const db = openDatabase(":memory:");
    try {
        const schema = fs
            .readFileSync(new URL("../server/database/schema.sql", import.meta.url), "utf8")
            .replace(
                /^    (purity|gross_weight_milli|stone_weight_milli|net_weight_milli|huid) .*\n/gm,
                "",
            );
        db.exec(schema);
        db.exec("PRAGMA user_version=1");
        initializeDatabase(db);
        assert.equal(db.prepare("PRAGMA user_version").get().user_version, 2);
        const admin = Number(
            db
                .prepare(
                    "INSERT INTO admins(username,full_name,password_hash,password_salt) VALUES (?,?,?,?)",
                )
                .run("testadmin", "Test", "hash", "salt").lastInsertRowid,
        );
        const input = {
            requestId: "jewellery-test-000001",
            billDate: getTodayISO(),
            customer: { name: "Test Customer" },
            items: [item],
            cash: "59500",
        };
        const b = createBill(input, admin, db);
        const saved = db.prepare("SELECT * FROM bill_items").get();
        assert.equal(saved.purity, "22K");
        assert.equal(saved.net_weight_milli, 8500);
        assert.equal(saved.huid, "AB1234");
        createBill(input, admin, db);
        assert.equal(db.prepare("SELECT COUNT(*) n FROM bills").get().n, 1);
        assert.throws(() =>
            createBill({ ...input, items: [{ ...item, purity: "18K" }] }, admin, db),
        );
    } finally {
        db.close();
    }
});
