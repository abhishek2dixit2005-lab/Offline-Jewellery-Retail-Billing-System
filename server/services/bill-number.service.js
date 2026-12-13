/**
 * DEMO BILLING SOFTWARE
 * Unique Bill and Payment Number Service
 */

import { NUMBER_CONFIG } from "../../public/js/config/shop-config.js";

import { getFinancialYear, getTodayISO } from "../../public/js/core/utils.js";

import { getDatabase } from "../database/connection.js";

// ==========================================
// COUNTER TYPES
// ==========================================

export const COUNTER_TYPES = Object.freeze({
    BILL: "BILL",
    PAYMENT: "PAYMENT",
});

// ==========================================
// MAXIMUM SEQUENCE
// ==========================================

const MAX_SEQUENCE = Math.min(999999, 10 ** NUMBER_CONFIG.sequenceLength - 1);

// ==========================================
// VALIDATE COUNTER TYPE
// ==========================================

function validateCounterType(type) {
    if (type !== COUNTER_TYPES.BILL && type !== COUNTER_TYPES.PAYMENT) {
        throw new Error("Invalid counter type");
    }
}

// ==========================================
// GET PREFIX
// ==========================================

function getPrefix(type) {
    validateCounterType(type);

    return type === COUNTER_TYPES.BILL ? NUMBER_CONFIG.billPrefix : NUMBER_CONFIG.paymentPrefix;
}

// ==========================================
// FORMAT DOCUMENT NUMBER
// ==========================================

export function formatDocumentNumber(type, financialYear, sequence) {
    validateCounterType(type);

    if (typeof financialYear !== "string" || !/^\d{4}-\d{2}$/.test(financialYear)) {
        throw new Error("Invalid financial year");
    }

    const startYear = Number(financialYear.slice(0, 4));

    const expectedEnd = String(startYear + 1).slice(-2);

    if (financialYear.slice(-2) !== expectedEnd) {
        throw new Error("Invalid financial year");
    }

    if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > MAX_SEQUENCE) {
        throw new Error("Invalid document sequence");
    }

    const prefix = getPrefix(type);

    const formattedSequence = String(sequence).padStart(NUMBER_CONFIG.sequenceLength, "0");

    return `${prefix}-${financialYear}-${formattedSequence}`;
}

// ==========================================
// GET CURRENT SEQUENCE
// ==========================================

export function getCurrentSequence(type, date = getTodayISO(), db = getDatabase()) {
    validateCounterType(type);

    const financialYear = getFinancialYear(date);

    const row = db
        .prepare(
            `

        SELECT last_number

        FROM counters

        WHERE counter_type = ?

        AND financial_year = ?

    `,
        )
        .get(type, financialYear);

    return row?.last_number ?? 0;
}

// ==========================================
// PREVIEW NEXT DOCUMENT NUMBER
// DOES NOT RESERVE OR INCREMENT NUMBER
// ==========================================

export function previewNextNumber(type, date = getTodayISO(), db = getDatabase()) {
    const financialYear = getFinancialYear(date);

    const nextSequence = getCurrentSequence(type, date, db) + 1;

    return formatDocumentNumber(type, financialYear, nextSequence);
}

// ==========================================
// ALLOCATE NEXT DOCUMENT NUMBER
// MUST RUN INSIDE AN ACTIVE TRANSACTION
// ==========================================

export function allocateNextNumber(type, date = getTodayISO(), db = getDatabase()) {
    validateCounterType(type);

    if (db.isTransaction !== true) {
        throw new Error("Number allocation requires an active transaction");
    }

    const financialYear = getFinancialYear(date);

    const row = db
        .prepare(
            `

        INSERT INTO counters (
            counter_type,
            financial_year,
            last_number
        )

        VALUES (?, ?, 1)

        ON CONFLICT(
            counter_type,
            financial_year
        )

        DO UPDATE SET

            last_number = last_number + 1,

            updated_at = CURRENT_TIMESTAMP

        WHERE last_number < ?

        RETURNING last_number

    `,
        )
        .get(type, financialYear, MAX_SEQUENCE);

    if (!row) {
        throw new Error("Document number limit reached for financial year");
    }

    const sequence = row.last_number;

    return {
        type,
        financialYear,
        sequence,

        number: formatDocumentNumber(type, financialYear, sequence),
    };
}

// ==========================================
// GENERATE BILL NUMBER
// ==========================================

export function generateBillNumber(date = getTodayISO(), db = getDatabase()) {
    return allocateNextNumber(COUNTER_TYPES.BILL, date, db);
}

// ==========================================
// GENERATE PAYMENT RECEIPT NUMBER
// ==========================================

export function generatePaymentNumber(date = getTodayISO(), db = getDatabase()) {
    return allocateNextNumber(COUNTER_TYPES.PAYMENT, date, db);
}
