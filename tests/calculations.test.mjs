/**
 * DEMO BILLING SOFTWARE
 * Calculation and Numbering Tests
 */

import { test } from "node:test";

import assert from "node:assert/strict";

import {
    rupeesToPaise,
    paiseToRupees,
    quantityToMilli,
    milliToQuantity,
    calculateBaseAmount,
    calculateItem,
    calculateBill,
    calculateUdharPayment,
    getPaymentStatus,
    getPaymentMode,
} from "../public/js/core/calculations.js";

import {
    formatCurrency,
    amountInWords,
    getFinancialYear,
    getTodayISO,
    formatQuantity,
} from "../public/js/core/utils.js";

import { openDatabase, withTransaction } from "../server/database/connection.js";

import { initializeDatabase } from "../server/database/initialize.js";

import {
    generateBillNumber,
    generatePaymentNumber,
    previewNextNumber,
    getCurrentSequence,
} from "../server/services/bill-number.service.js";

// ==========================================
// SAMPLE ITEM
// ==========================================

function sampleItem(overrides = {}) {
    return {
        category: "Silver",
        itemName: "Silver Payal",
        quantity: "5.250",
        unit: "Gram",
        rate: "1000",
        makingCharges: "500",
        ...overrides,
    };
}

// ==========================================
// CALCULATION TESTS
// ==========================================

test("Rupees convert to integer paise", () => {
    assert.equal(rupeesToPaise("125.50"), 12550);
});

test("Paise convert to rupees", () => {
    assert.equal(paiseToRupees(12550), 125.5);
});

test("Decimal money precision is preserved", () => {
    assert.equal(rupeesToPaise("0.29"), 29);
});

test("Excess money decimals are rejected", () => {
    assert.throws(() => {
        rupeesToPaise("10.123");
    });
});

test("Negative money is rejected", () => {
    assert.throws(() => {
        rupeesToPaise("-100");
    });
});

test("Invalid numeric values are rejected", () => {
    for (const value of ["", null, undefined, NaN, Infinity, "abc", "1e3"]) {
        assert.throws(() => {
            rupeesToPaise(value);
        });
    }
});

test("Quantity converts to milli units", () => {
    assert.equal(quantityToMilli("5.250"), 5250);
});

test("Milli units convert to quantity", () => {
    assert.equal(milliToQuantity(5250), 5.25);
});

test("Zero quantity is rejected", () => {
    assert.throws(() => {
        quantityToMilli(0);
    });
});

test("Excess quantity decimals are rejected", () => {
    assert.throws(() => {
        quantityToMilli("1.2345");
    });
});

test("Base amount rounds to nearest paise", () => {
    assert.equal(calculateBaseAmount(1500, 101), 152);
});

test("Silver item calculation is correct", () => {
    const item = calculateItem(sampleItem());

    assert.equal(item.baseAmountPaise, 525000);

    assert.equal(item.makingChargesPaise, 50000);

    assert.equal(item.totalPaise, 575000);
});

test("Utensils cannot have making charges", () => {
    assert.throws(() => {
        calculateItem(
            sampleItem({
                category: "Utensils",
                unit: "Piece",
                quantity: "2",
            }),
        );
    }, /Making charges/);
});

test("Fractional pieces are rejected", () => {
    assert.throws(() => {
        calculateItem(
            sampleItem({
                unit: "Piece",
                quantity: "1.5",
            }),
        );
    }, /whole quantities/);
});

test("Invalid category is rejected", () => {
    assert.throws(() => {
        calculateItem(
            sampleItem({
                category: "Diamond",
            }),
        );
    });
});

test("Invalid category unit is rejected", () => {
    assert.throws(() => {
        calculateItem(
            sampleItem({
                category: "Gold",
                unit: "Kg",
            }),
        );
    });
});

test("Complete bill calculation is correct", () => {
    const bill = calculateBill({
        items: [sampleItem()],
        discount: "250",
        cash: "2000",
        upi: "1000",
    });

    assert.equal(bill.subtotalPaise, 525000);

    assert.equal(bill.makingChargesPaise, 50000);

    assert.equal(bill.totalPaise, 550000);

    assert.equal(bill.paidPaise, 300000);

    assert.equal(bill.balancePaise, 250000);

    assert.equal(bill.paymentStatus, "PARTIAL");
});

test("Multiple bill items calculate correctly", () => {
    const bill = calculateBill({
        items: [
            sampleItem(),
            sampleItem({
                category: "Utensils",
                itemName: "Steel Plate",
                quantity: "2",
                unit: "Piece",
                rate: "100",
                makingCharges: "0",
            }),
        ],
    });

    assert.equal(bill.totalPaise, 595000);

    assert.equal(bill.itemCount, 2);
});

test("Excess discount is rejected", () => {
    assert.throws(() => {
        calculateBill({
            items: [sampleItem()],
            discount: "6000",
        });
    }, /Discount/);
});

test("Overpayment is rejected", () => {
    assert.throws(() => {
        calculateBill({
            items: [sampleItem()],
            cash: "6000",
        });
    }, /Received amount/);
});

test("Empty bill is rejected", () => {
    assert.throws(() => {
        calculateBill({
            items: [],
        });
    });
});

test("Payment statuses are correct", () => {
    assert.equal(getPaymentStatus(10000, 10000), "PAID");

    assert.equal(getPaymentStatus(10000, 5000), "PARTIAL");

    assert.equal(getPaymentStatus(10000, 0), "UNPAID");
});

test("Payment modes are correct", () => {
    assert.equal(getPaymentMode(100, 0), "Cash");

    assert.equal(getPaymentMode(0, 100), "UPI");

    assert.equal(getPaymentMode(100, 100), "Cash + UPI");

    assert.equal(getPaymentMode(0, 0), "Udhar");
});

test("Later udhar payment is calculated correctly", () => {
    const payment = calculateUdharPayment({
        totalPaise: 550000,
        previousCashPaise: 200000,
        previousUpiPaise: 100000,
        cash: "1500",
        upi: "1000",
    });

    assert.equal(payment.balanceBeforePaise, 250000);

    assert.equal(payment.amountPaise, 250000);

    assert.equal(payment.balanceAfterPaise, 0);

    assert.equal(payment.paymentStatus, "PAID");
});

test("Excess udhar payment is rejected", () => {
    assert.throws(() => {
        calculateUdharPayment({
            totalPaise: 10000,
            previousCashPaise: 5000,
            previousUpiPaise: 0,
            cash: "100",
        });
    });
});

// ==========================================
// UTILITY TESTS
// ==========================================

test("Indian currency formatting is correct", () => {
    assert.equal(formatCurrency(125050), "₹1,250.50");
});

test("Indian amount in words is correct", () => {
    assert.equal(
        amountInWords(125050),
        "Rupees One Thousand Two Hundred Fifty and Fifty Paise Only",
    );
});

test("Lakh and crore conversion is correct", () => {
    assert.equal(amountInWords(10000000), "Rupees One Lakh Only");

    assert.equal(amountInWords(1000000000), "Rupees One Crore Only");
});

test("Quantity formatting is correct", () => {
    assert.equal(formatQuantity(5250, "Gram"), "5.25 gm");
});

test("Financial year changes on April 1", () => {
    assert.equal(getFinancialYear("2027-03-31"), "2026-27");

    assert.equal(getFinancialYear("2027-04-01"), "2027-28");
});

test("Indian timezone date is correct", () => {
    const date = new Date("2026-12-11T20:00:00Z");

    assert.equal(getTodayISO(date), "2026-12-12");
});

// ==========================================
// NUMBERING TEST HELPERS
// ==========================================

function useTestDatabase(callback) {
    const db = openDatabase(":memory:");

    try {
        initializeDatabase(db);

        return callback(db);
    } finally {
        db.close();
    }
}

// ==========================================
// UNIQUE NUMBER TESTS
// ==========================================

test("Bill numbers increment correctly", () => {
    useTestDatabase((db) => {
        const first = withTransaction(
            (connection) => generateBillNumber("2026-12-11", connection),
            db,
        );

        const second = withTransaction(
            (connection) => generateBillNumber("2026-12-11", connection),
            db,
        );

        assert.equal(first.number, "MJB-2026-27-000001");

        assert.equal(second.number, "MJB-2026-27-000002");
    });
});

test("Payment counter is independent", () => {
    useTestDatabase((db) => {
        const documents = withTransaction(
            (connection) => ({
                bill: generateBillNumber("2026-12-11", connection),

                payment: generatePaymentNumber("2026-12-11", connection),
            }),
            db,
        );

        assert.equal(documents.bill.number, "MJB-2026-27-000001");

        assert.equal(documents.payment.number, "MJP-2026-27-000001");
    });
});

test("New financial year starts new sequence", () => {
    useTestDatabase((db) => {
        const documents = withTransaction(
            (connection) => ({
                old: generateBillNumber("2027-03-31", connection),

                next: generateBillNumber("2027-04-01", connection),
            }),
            db,
        );

        assert.equal(documents.old.number, "MJB-2026-27-000001");

        assert.equal(documents.next.number, "MJB-2027-28-000001");
    });
});

test("Preview does not increment counter", () => {
    useTestDatabase((db) => {
        const first = previewNextNumber("BILL", "2026-12-11", db);

        const second = previewNextNumber("BILL", "2026-12-11", db);

        assert.equal(first, second);

        assert.equal(getCurrentSequence("BILL", "2026-12-11", db), 0);
    });
});

test("Failed transaction rolls back number allocation", () => {
    useTestDatabase((db) => {
        assert.throws(() => {
            withTransaction((connection) => {
                generateBillNumber("2026-12-11", connection);

                throw new Error("Forced failure");
            }, db);
        }, /Forced failure/);

        assert.equal(getCurrentSequence("BILL", "2026-12-11", db), 0);
    });
});

test("Number allocation requires transaction", () => {
    useTestDatabase((db) => {
        assert.throws(() => {
            generateBillNumber("2026-12-11", db);
        }, /active transaction/);
    });
});
