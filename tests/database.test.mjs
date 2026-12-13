/**
 * DEMO BILLING SOFTWARE
 * Automated SQLite Database Tests
 */

import { test, beforeEach, afterEach } from "node:test";

import assert from "node:assert/strict";

import {
    openDatabase,
    withTransaction,
    checkDatabaseHealth,
} from "../server/database/connection.js";

import { initializeDatabase } from "../server/database/initialize.js";

// ==========================================
// TEST DATABASE
// ==========================================

let db;

// ==========================================
// TEST SETUP
// ==========================================

beforeEach(() => {
    db = openDatabase(":memory:");

    initializeDatabase(db);
});

// ==========================================
// TEST CLEANUP
// ==========================================

afterEach(() => {
    if (db) {
        db.close();

        db = null;
    }
});

// ==========================================
// HELPER: CREATE TEST ADMIN
// ==========================================

function createAdmin() {
    const result = db
        .prepare(
            `

        INSERT INTO admins (

            username,

            full_name,

            password_hash,

            password_salt

        )

        VALUES (?, ?, ?, ?)

    `,
        )
        .run(
            "testadmin",

            "Test Admin",

            "test-only-hash",

            "test-only-salt",
        );

    return Number(result.lastInsertRowid);
}

// ==========================================
// HELPER: CREATE TEST CUSTOMER
// ==========================================

function createCustomer() {
    const result = db
        .prepare(
            `

        INSERT INTO customers (

            name,

            phone,

            address

        )

        VALUES (?, ?, ?)

    `,
        )
        .run(
            "Test Customer",

            "9999999999",

            "Test Address",
        );

    return Number(result.lastInsertRowid);
}

// ==========================================
// HELPER: CREATE TEST BILL
// ==========================================

function createBill({
    billNumber = "MJB-2026-27-000001",

    requestId = "test-bill-request-001",

    customerId = null,

    adminId,

    cash = 0,

    upi = 0,
}) {
    const result = db
        .prepare(
            `

        INSERT INTO bills (

            bill_number,

            request_id,

            financial_year,

            bill_date,

            customer_id,

            customer_name,

            shop_snapshot,

            subtotal_paise,

            making_charges_paise,

            discount_paise,

            total_paise,

            initial_cash_paise,

            initial_upi_paise,

            cash_paid_paise,

            upi_paid_paise,

            created_by

        )

        VALUES (

            ?, ?, ?, ?, ?, ?, ?, ?,

            ?, ?, ?, ?, ?, ?, ?, ?

        )

    `,
        )
        .run(
            billNumber,

            requestId,

            "2026-27",

            "2026-12-11",

            customerId,

            "Test Customer",

            JSON.stringify({
                name: "Test Shop",
            }),

            100000,

            0,

            0,

            100000,

            cash,

            upi,

            cash,

            upi,

            adminId,
        );

    return Number(result.lastInsertRowid);
}

// ==========================================
// TEST 1: DATABASE TABLES
// ==========================================

test("All eight database tables exist", () => {
    const tables = db
        .prepare(
            `

        SELECT name

        FROM sqlite_master

        WHERE type = 'table'

        AND name NOT LIKE 'sqlite_%'

    `,
        )
        .all();

    assert.equal(tables.length, 8);
});

// ==========================================
// TEST 2: DEFAULT SETTINGS
// ==========================================

test("Default settings are inserted", () => {
    const setting = db
        .prepare(
            `

        SELECT value

        FROM settings

        WHERE key = ?

    `,
        )
        .get("shop");

    assert.ok(setting);

    const shop = JSON.parse(setting.value);

    assert.equal(
        shop.name,

        "Demo Jewellers & Utensils",
    );
});

// ==========================================
// TEST 3: DATABASE HEALTH
// ==========================================

test("Database integrity is healthy", () => {
    const health = checkDatabaseHealth(db);

    assert.equal(health.healthy, true);

    assert.equal(health.schemaVersion, 2);
});

// ==========================================
// TEST 4: FOREIGN KEY PROTECTION
// ==========================================

test("Invalid foreign keys are rejected", () => {
    assert.throws(() => {
        db.prepare(
            `

            INSERT INTO sessions (

                admin_id,

                token_hash,

                expires_at

            )

            VALUES (?, ?, ?)

        `,
        ).run(
            999999,

            "invalid-token",

            Date.now() + 100000,
        );
    }, /FOREIGN KEY constraint failed/i);
});

// ==========================================
// TEST 5: DUPLICATE ADMIN
// ==========================================

test("Duplicate usernames are rejected", () => {
    createAdmin();

    assert.throws(() => {
        createAdmin();
    }, /UNIQUE constraint failed/i);
});

// ==========================================
// TEST 6: FULL PAYMENT
// ==========================================

test("Fully paid bill has zero balance", () => {
    const adminId = createAdmin();

    const billId = createBill({
        adminId,

        cash: 60000,

        upi: 40000,
    });

    const bill = db
        .prepare(
            `

        SELECT *

        FROM bills

        WHERE id = ?

    `,
        )
        .get(billId);

    assert.equal(bill.paid_paise, 100000);

    assert.equal(bill.balance_paise, 0);

    assert.equal(bill.payment_status, "PAID");
});

// ==========================================
// TEST 7: PARTIAL PAYMENT
// ==========================================

test("Partial payment calculates correct udhar", () => {
    const adminId = createAdmin();

    const customerId = createCustomer();

    const billId = createBill({
        adminId,

        customerId,

        cash: 30000,

        upi: 20000,
    });

    const bill = db
        .prepare(
            `

        SELECT *

        FROM bills

        WHERE id = ?

    `,
        )
        .get(billId);

    assert.equal(bill.paid_paise, 50000);

    assert.equal(bill.balance_paise, 50000);

    assert.equal(bill.payment_status, "PARTIAL");
});

// ==========================================
// TEST 8: UNPAID BILL
// ==========================================

test("Unpaid bill calculates complete balance", () => {
    const adminId = createAdmin();

    const customerId = createCustomer();

    const billId = createBill({
        adminId,

        customerId,
    });

    const bill = db
        .prepare(
            `

        SELECT *

        FROM bills

        WHERE id = ?

    `,
        )
        .get(billId);

    assert.equal(bill.balance_paise, 100000);

    assert.equal(bill.payment_status, "UNPAID");
});

// ==========================================
// TEST 9: OVERPAYMENT
// ==========================================

test("Overpayment is rejected", () => {
    const adminId = createAdmin();

    assert.throws(() => {
        createBill({
            adminId,

            cash: 120000,
        });
    }, /CHECK constraint failed/i);
});

// ==========================================
// TEST 10: UDHAR CUSTOMER REQUIREMENT
// ==========================================

test("Credit bill requires a customer", () => {
    const adminId = createAdmin();

    assert.throws(() => {
        createBill({
            adminId,

            cash: 20000,
        });
    }, /CHECK constraint failed/i);
});

// ==========================================
// TEST 11: UNIQUE BILL NUMBER
// ==========================================

test("Duplicate bill number is rejected", () => {
    const adminId = createAdmin();

    createBill({
        adminId,

        cash: 100000,
    });

    assert.throws(() => {
        createBill({
            adminId,

            requestId: "another-request",

            cash: 100000,
        });
    }, /UNIQUE constraint failed/i);
});

// ==========================================
// TEST 12: DUPLICATE REQUEST PROTECTION
// ==========================================

test("Duplicate bill request is rejected", () => {
    const adminId = createAdmin();

    createBill({
        adminId,

        cash: 100000,
    });

    assert.throws(() => {
        createBill({
            adminId,

            billNumber: "MJB-2026-27-000002",

            cash: 100000,
        });
    }, /UNIQUE constraint failed/i);
});

// ==========================================
// TEST 13: BILL ITEM CALCULATION
// ==========================================

test("Jewellery item amount is calculated correctly", () => {
    const adminId = createAdmin();

    const billId = createBill({
        adminId,

        cash: 100000,
    });

    const result = db
        .prepare(
            `

        INSERT INTO bill_items (

            bill_id,

            line_number,

            category,

            item_name,

            quantity_milli,

            unit,

            rate_paise,

            base_amount_paise,

            making_charges_paise

        )

        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)

    `,
        )
        .run(
            billId,

            1,

            "Silver",

            "Silver Payal",

            5000,

            "Gram",

            18000,

            90000,

            10000,
        );

    const item = db
        .prepare(
            `

        SELECT total_paise

        FROM bill_items

        WHERE id = ?

    `,
        )
        .get(result.lastInsertRowid);

    assert.equal(item.total_paise, 100000);
});

// ==========================================
// TEST 14: UTENSILS MAKING CHARGES
// ==========================================

test("Making charges on utensils are rejected", () => {
    const adminId = createAdmin();

    const billId = createBill({
        adminId,

        cash: 100000,
    });

    assert.throws(() => {
        db.prepare(
            `

            INSERT INTO bill_items (

                bill_id,

                line_number,

                category,

                item_name,

                quantity_milli,

                unit,

                rate_paise,

                base_amount_paise,

                making_charges_paise

            )

            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)

        `,
        ).run(
            billId,

            1,

            "Utensils",

            "Steel Plate",

            1000,

            "Piece",

            50000,

            50000,

            1000,
        );
    }, /CHECK constraint failed/i);
});

// ==========================================
// TEST 15: TRANSACTION ROLLBACK
// ==========================================

test("Failed transaction rolls back all changes", () => {
    assert.throws(() => {
        withTransaction((connection) => {
            connection
                .prepare(
                    `

                INSERT INTO customers (name)

                VALUES (?)

            `,
                )
                .run("Rollback Customer");

            throw new Error("Forced failure");
        }, db);
    }, /Forced failure/);

    const result = db
        .prepare(
            `

        SELECT COUNT(*) AS count

        FROM customers

    `,
        )
        .get();

    assert.equal(result.count, 0);
});

// ==========================================
// TEST 16: TRANSACTION COMMIT
// ==========================================

test("Successful transaction saves changes", () => {
    withTransaction((connection) => {
        connection
            .prepare(
                `

            INSERT INTO customers (name)

            VALUES (?)

        `,
            )
            .run("Committed Customer");
    }, db);

    const result = db
        .prepare(
            `

        SELECT COUNT(*) AS count

        FROM customers

    `,
        )
        .get();

    assert.equal(result.count, 1);
});

// ==========================================
// TEST 17: CUSTOMER SUMMARY
// ==========================================

test("Customer summary calculates total due", () => {
    const adminId = createAdmin();

    const customerId = createCustomer();

    createBill({
        adminId,

        customerId,

        cash: 40000,
    });

    const summary = db
        .prepare(
            `

        SELECT *

        FROM customer_summary

        WHERE id = ?

    `,
        )
        .get(customerId);

    assert.equal(summary.total_bills, 1);

    assert.equal(summary.total_purchase_paise, 100000);

    assert.equal(summary.total_paid_paise, 40000);

    assert.equal(summary.total_due_paise, 60000);
});

// ==========================================
// TEST 18: PREVENT BILL DELETION
// ==========================================

test("Saved bills cannot be permanently deleted", () => {
    const adminId = createAdmin();

    const billId = createBill({
        adminId,

        cash: 100000,
    });

    assert.throws(() => {
        db.prepare(
            `

            DELETE FROM bills

            WHERE id = ?

        `,
        ).run(billId);
    }, /Bills cannot be permanently deleted/i);
});

// ==========================================
// TEST 19: PREVENT BILL NUMBER CHANGE
// ==========================================

test("Saved bill number cannot be changed", () => {
    const adminId = createAdmin();

    const billId = createBill({
        adminId,

        cash: 100000,
    });

    assert.throws(() => {
        db.prepare(
            `

            UPDATE bills

            SET bill_number = ?

            WHERE id = ?

        `,
        ).run(
            "MJB-CHANGED",

            billId,
        );
    }, /Bill number cannot be changed/i);
});

// ==========================================
// TEST 20: SAFE REINITIALIZATION
// ==========================================

test("Reinitialization preserves existing records", () => {
    createCustomer();

    initializeDatabase(db);

    const result = db
        .prepare(
            `

        SELECT COUNT(*) AS count

        FROM customers

    `,
        )
        .get();

    assert.equal(result.count, 1);
});

// ==========================================
// TEST 21: LATER UDHAR PAYMENT
// ==========================================

test("Later payment preserves original balance", () => {
    const adminId = createAdmin();

    const customerId = createCustomer();

    const billId = createBill({
        adminId,

        customerId,

        cash: 30000,
    });

    withTransaction((connection) => {
        connection
            .prepare(
                `

            INSERT INTO payments (

                payment_number,

                request_id,

                bill_id,

                financial_year,

                payment_date,

                payment_type,

                cash_paise,

                upi_paise,

                balance_before_paise,

                balance_after_paise,

                received_by

            )

            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)

        `,
            )
            .run(
                "MJP-2026-27-000001",

                "test-payment-001",

                billId,

                "2026-27",

                "2026-12-11",

                "UDHAR",

                0,

                70000,

                70000,

                0,

                adminId,
            );

        connection
            .prepare(
                `

            UPDATE bills

            SET upi_paid_paise = upi_paid_paise + ?

            WHERE id = ?

        `,
            )
            .run(70000, billId);
    }, db);

    const bill = db
        .prepare(
            `

        SELECT *

        FROM bills

        WHERE id = ?

    `,
        )
        .get(billId);

    assert.equal(bill.initial_balance_paise, 70000);

    assert.equal(bill.balance_paise, 0);

    assert.equal(bill.payment_status, "PAID");
});

// ==========================================
// TEST 22: CANCELLED BILL EXCLUSION
// ==========================================

test("Cancelled bills are excluded from pending udhar", () => {
    const adminId = createAdmin();

    const customerId = createCustomer();

    const billId = createBill({
        adminId,

        customerId,
    });

    db.prepare(
        `

        UPDATE bills

        SET

            bill_status = 'CANCELLED',

            cancellation_reason = 'Test cancellation',

            cancelled_at = CURRENT_TIMESTAMP,

            cancelled_by = ?

        WHERE id = ?

    `,
    ).run(adminId, billId);

    const result = db
        .prepare(
            `

        SELECT COUNT(*) AS count

        FROM pending_udhar

        WHERE id = ?

    `,
        )
        .get(billId);

    assert.equal(result.count, 0);
});
