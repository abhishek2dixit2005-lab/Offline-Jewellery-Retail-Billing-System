/**
 * DEMO BILLING SOFTWARE
 * Automated Validation Tests
 */

import { test } from "node:test";

import assert from "node:assert/strict";

import {
    validateText,
    validatePhone,
    normalizePhone,
    isValidDate,
    validateId,
    validateRequestId,
    validateCustomer,
    validateBillItem,
    validateBill,
    validateUdharPayment,
    validateUsername,
    validatePassword,
    validateDateRange,
    validatePagination,
} from "../public/js/core/validation.js";

import { generateRequestId, escapeHTML, escapeCSV } from "../public/js/core/utils.js";

// ==========================================
// SAMPLE BILL
// ==========================================

function sampleBill(overrides = {}) {
    return {
        requestId: "test-request-000001",

        billDate: "2026-12-11",

        customer: {
            name: "Ramesh Kumar",
            phone: "9876543210",
            address: "Raebareli",
        },

        items: [
            {
                category: "Silver",
                itemName: "Silver Payal",
                quantity: "5",
                unit: "Gram",
                rate: "1000",
                makingCharges: "500",
            },
        ],

        discount: "0",

        cash: "2000",

        upi: "1000",

        remarks: "",

        ...overrides,
    };
}

// ==========================================
// TEXT AND PHONE VALIDATION
// ==========================================

test("Required text is validated", () => {
    assert.equal(validateText("", "Name", 100, true).valid, false);
});

test("Excess text length is rejected", () => {
    assert.equal(validateText("A".repeat(101), "Name", 100).valid, false);
});

test("Valid Indian mobile is accepted", () => {
    assert.equal(validatePhone("9876543210").valid, true);
});

test("Indian mobile prefix is normalized", () => {
    assert.equal(normalizePhone("+91 98765 43210"), "9876543210");
});

test("Invalid mobile number is rejected", () => {
    assert.equal(validatePhone("1234567890").valid, false);
});

test("Optional phone can be empty", () => {
    assert.equal(validatePhone("").valid, true);
});

// ==========================================
// DATE AND ID VALIDATION
// ==========================================

test("Valid calendar date is accepted", () => {
    assert.equal(isValidDate("2026-12-11"), true);
});

test("Invalid calendar date is rejected", () => {
    assert.equal(isValidDate("2026-02-30"), false);
});

test("Leap year dates are validated", () => {
    assert.equal(isValidDate("2028-02-29"), true);

    assert.equal(isValidDate("2027-02-29"), false);
});

test("Database ID must be a positive integer", () => {
    assert.equal(validateId(1).valid, true);

    assert.equal(validateId(0).valid, false);

    assert.equal(validateId(-1).valid, false);

    assert.equal(validateId(1.5).valid, false);
});

test("Secure request ID is accepted", () => {
    assert.equal(validateRequestId(generateRequestId()).valid, true);
});

test("Invalid request ID is rejected", () => {
    assert.equal(validateRequestId("123").valid, false);
});

// ==========================================
// CUSTOMER VALIDATION
// ==========================================

test("Valid customer is accepted", () => {
    const customer = validateCustomer({
        name: "Ramesh Kumar",
        phone: "9876543210",
        address: "Raebareli",
    });

    assert.equal(customer.valid, true);
});

test("Missing required customer name is rejected", () => {
    assert.equal(
        validateCustomer({
            name: "",
        }).valid,
        false,
    );
});

// ==========================================
// BILL VALIDATION
// ==========================================

test("Valid bill is accepted", () => {
    const bill = validateBill(sampleBill());

    assert.equal(bill.valid, true);

    assert.equal(bill.data.totalPaise, 550000);

    assert.equal(bill.data.balancePaise, 250000);
});

test("Empty bill items are rejected", () => {
    assert.equal(validateBill(sampleBill({ items: [] })).valid, false);
});

test("Invalid item name is rejected", () => {
    const item = {
        ...sampleBill().items[0],
        itemName: "",
    };

    assert.equal(validateBillItem(item).valid, false);
});

test("Credit bill requires customer name", () => {
    const bill = validateBill(
        sampleBill({
            customer: {},
            cash: "0",
            upi: "0",
        }),
    );

    assert.equal(bill.valid, false);
});

test("Paid walk-in bill is accepted", () => {
    const bill = validateBill(
        sampleBill({
            customer: {},
            cash: "5500",
            upi: "0",
        }),
    );

    assert.equal(bill.valid, true);

    assert.equal(bill.data.customer.name, "Walk-in Customer");
});

test("Bill overpayment is rejected", () => {
    assert.equal(
        validateBill(
            sampleBill({
                cash: "6000",
            }),
        ).valid,
        false,
    );
});

test("Bill with more than 50 items is rejected", () => {
    const items = Array.from({ length: 51 }, () => sampleBill().items[0]);

    assert.equal(validateBill(sampleBill({ items })).valid, false);
});

// ==========================================
// UDHAR PAYMENT VALIDATION
// ==========================================

function existingBill(overrides = {}) {
    return {
        id: 1,
        bill_status: "ACTIVE",
        bill_date: "2026-12-11",
        total_paise: 550000,
        cash_paid_paise: 200000,
        upi_paid_paise: 100000,
        ...overrides,
    };
}

function samplePayment(overrides = {}) {
    return {
        billId: 1,
        requestId: "payment-request-000001",
        paymentDate: "2026-12-12",
        cash: "1000",
        upi: "0",
        ...overrides,
    };
}

test("Valid udhar payment is accepted", () => {
    const payment = validateUdharPayment(samplePayment(), existingBill());

    assert.equal(payment.valid, true);

    assert.equal(payment.data.balanceAfterPaise, 150000);
});

test("Cancelled bill payment is rejected", () => {
    assert.equal(
        validateUdharPayment(
            samplePayment(),
            existingBill({
                bill_status: "CANCELLED",
            }),
        ).valid,
        false,
    );
});

test("Payment before bill date is rejected", () => {
    assert.equal(
        validateUdharPayment(
            samplePayment({
                paymentDate: "2026-12-10",
            }),
            existingBill(),
        ).valid,
        false,
    );
});

test("Zero payment is rejected", () => {
    assert.equal(
        validateUdharPayment(
            samplePayment({
                cash: "0",
                upi: "0",
            }),
            existingBill(),
        ).valid,
        false,
    );
});

// ==========================================
// AUTHENTICATION VALIDATION
// ==========================================

test("Valid username is accepted", () => {
    assert.equal(validateUsername("mushkan_admin").valid, true);
});

test("Invalid username is rejected", () => {
    assert.equal(validateUsername("admin user").valid, false);
});

test("Strong enough password is accepted", () => {
    assert.equal(validatePassword("ExamplePass123").valid, true);
});

test("Short password is rejected", () => {
    assert.equal(validatePassword("123").valid, false);
});

// ==========================================
// REPORT AND PAGINATION VALIDATION
// ==========================================

test("Valid report date range is accepted", () => {
    assert.equal(validateDateRange("2026-12-01", "2026-12-31").valid, true);
});

test("Reversed date range is rejected", () => {
    assert.equal(validateDateRange("2026-12-31", "2026-12-01").valid, false);
});

test("Pagination offset is correct", () => {
    const pagination = validatePagination(3, 25);

    assert.equal(pagination.valid, true);

    assert.equal(pagination.data.offset, 50);
});

test("Excessive pagination limit is rejected", () => {
    assert.equal(validatePagination(1, 1000).valid, false);
});

// ==========================================
// OUTPUT SAFETY TESTS
// ==========================================

test("HTML special characters are escaped", () => {
    assert.equal(escapeHTML("<script>"), "&lt;script&gt;");
});

test("CSV formula-like values are escaped", () => {
    assert.equal(escapeCSV("=1+1"), '"\'=1+1"');
});
