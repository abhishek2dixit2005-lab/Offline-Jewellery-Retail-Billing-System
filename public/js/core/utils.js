/**
 * DEMO BILLING SOFTWARE
 * Common Utility Functions
 */

import { SHOP_CONFIG, NUMBER_CONFIG, UNIT_LABELS } from "../config/shop-config.js";

import { assertSafeInteger, paiseToRupees, milliToQuantity } from "./calculations.js";

// ==========================================
// INDIAN CURRENCY FORMAT
// ==========================================

const currencyFormatter = new Intl.NumberFormat(SHOP_CONFIG.locale, {
    style: "currency",
    currency: SHOP_CONFIG.currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

export function formatCurrency(paise) {
    return currencyFormatter.format(paiseToRupees(paise));
}

export function formatAmount(paise) {
    return new Intl.NumberFormat("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(paiseToRupees(paise));
}

// ==========================================
// QUANTITY FORMAT
// ==========================================

export function formatQuantity(quantityMilli, unit = "") {
    const quantity = milliToQuantity(quantityMilli);

    const formatted = new Intl.NumberFormat("en-IN", {
        maximumFractionDigits: 3,
    }).format(quantity);

    const unitLabel = UNIT_LABELS[unit] ?? unit;

    return unitLabel ? `${formatted} ${unitLabel}` : formatted;
}

// ==========================================
// DATE HELPERS
// ==========================================

function toValidDate(value) {
    const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error("Invalid date");
    }

    return date;
}

// ==========================================
// CURRENT INDIAN DATE
// ==========================================

export function getTodayISO(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: SHOP_CONFIG.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(toValidDate(date));

    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

    return `${values.year}-${values.month}-${values.day}`;
}

// ==========================================
// FORMAT DATE
// ==========================================

export function formatDate(value) {
    if (!value) {
        return "-";
    }

    let input = value;

    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        input = `${value}T00:00:00+05:30`;
    }

    return new Intl.DateTimeFormat("en-GB", {
        timeZone: SHOP_CONFIG.timezone,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    }).format(toValidDate(input));
}

// ==========================================
// FORMAT SQLITE UTC TIMESTAMP
// ==========================================

export function formatDateTime(value) {
    if (!value) {
        return "-";
    }

    let input = value;

    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
        input = value.replace(" ", "T") + "Z";
    }

    return new Intl.DateTimeFormat("en-IN", {
        timeZone: SHOP_CONFIG.timezone,
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }).format(toValidDate(input));
}

// ==========================================
// INDIAN FINANCIAL YEAR
// ==========================================

export function getFinancialYear(date = getTodayISO()) {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error("Invalid financial year date");
    }

    const parsed = new Date(`${date}T00:00:00.000Z`);

    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
        throw new Error("Invalid financial year date");
    }

    const year = Number(date.slice(0, 4));

    const month = Number(date.slice(5, 7));

    const startYear = month >= NUMBER_CONFIG.financialYearStartMonth ? year : year - 1;

    const endYear = String(startYear + 1).slice(-2);

    return `${startYear}-${endYear}`;
}

// ==========================================
// NUMBER TO WORDS
// INDIAN NUMBERING SYSTEM
// ==========================================

const ONES = [
    "Zero",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
];

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(number) {
    if (number < 20) {
        return ONES[number];
    }

    const tens = Math.floor(number / 10);

    const remainder = number % 10;

    return TENS[tens] + (remainder ? ` ${ONES[remainder]}` : "");
}

export function numberToWords(number) {
    assertSafeInteger(number, "Number", 0, 999999999);

    if (number === 0) {
        return "Zero";
    }

    const parts = [];

    let remaining = number;

    const groups = [
        [10000000, "Crore"],
        [100000, "Lakh"],
        [1000, "Thousand"],
        [100, "Hundred"],
    ];

    for (const [divisor, label] of groups) {
        const count = Math.floor(remaining / divisor);

        if (count > 0) {
            parts.push(`${numberToWords(count)} ${label}`);

            remaining %= divisor;
        }
    }

    if (remaining > 0) {
        parts.push(belowHundred(remaining));
    }

    return parts.join(" ");
}

// ==========================================
// AMOUNT IN WORDS
// ==========================================

export function amountInWords(paise) {
    assertSafeInteger(paise, "Amount", 0, 99999999999);

    const rupees = Math.floor(paise / 100);

    const remainingPaise = paise % 100;

    const rupeeLabel = rupees === 1 ? "Rupee" : "Rupees";

    let words = `${rupeeLabel} ${numberToWords(rupees)}`;

    if (remainingPaise > 0) {
        words += ` and ${numberToWords(remainingPaise)} Paise`;
    }

    return `${words} Only`;
}

// ==========================================
// UNIQUE REQUEST ID
// ==========================================

export function generateRequestId() {
    if (typeof globalThis.crypto?.randomUUID !== "function") {
        throw new Error("Secure request ID generation is unavailable");
    }

    return globalThis.crypto.randomUUID();
}

// ==========================================
// SAFE HTML TEXT
// ==========================================

export function escapeHTML(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        (character) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            })[character],
    );
}

// ==========================================
// CSV CELL FORMATTING
// ==========================================

export function escapeCSV(value) {
    let text = String(value ?? "");

    // Reduce spreadsheet formula injection risk.

    if (/^\s*[=+\-@]/.test(text)) {
        text = "'" + text;
    }

    if (/^[\t\r\n]/.test(text)) {
        text = "'" + text;
    }

    return `"${text.replace(/"/g, '""')}"`;
}

export function createCSV(headers, rows) {
    if (!Array.isArray(headers) || !Array.isArray(rows)) {
        throw new Error("Invalid CSV data");
    }

    const lines = [headers.map(escapeCSV).join(",")];

    for (const row of rows) {
        if (!Array.isArray(row) || row.length !== headers.length) {
            throw new Error("Invalid CSV row");
        }

        lines.push(row.map(escapeCSV).join(","));
    }

    return "\uFEFF" + lines.join("\r\n");
}

// ==========================================
// PAYMENT STATUS LABELS
// ==========================================

export function getStatusLabel(status) {
    const labels = {
        PAID: "Paid",
        PARTIAL: "Partially Paid",
        UNPAID: "Unpaid",
        ACTIVE: "Active",
        CANCELLED: "Cancelled",
    };

    return labels[status] ?? "Unknown";
}

// ==========================================
// PAYMENT STATUS CSS CLASS
// ==========================================

export function getStatusClass(status) {
    const classes = {
        PAID: "status-paid",
        PARTIAL: "status-partial",
        UNPAID: "status-unpaid",
        ACTIVE: "status-active",
        CANCELLED: "status-cancelled",
    };

    return classes[status] ?? "status-unknown";
}

// ==========================================
// DEBOUNCE FUNCTION
// ==========================================

export function debounce(callback, delay = 300) {
    let timeoutId;

    return function (...args) {
        clearTimeout(timeoutId);

        timeoutId = setTimeout(() => {
            callback.apply(this, args);
        }, delay);
    };
}
