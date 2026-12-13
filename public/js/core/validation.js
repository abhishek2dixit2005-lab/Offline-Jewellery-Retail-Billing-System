/**
 * DEMO BILLING SOFTWARE
 * Core Validation Engine
 */

import { APP_LIMITS } from "../config/shop-config.js";

import {
    calculateItem,
    calculateBill,
    calculateUdharPayment,
    assertSafeInteger,
} from "./calculations.js";

// ==========================================
// VALIDATION RESULT
// ==========================================

function result(errors, data = null) {
    return {
        valid: errors.length === 0,
        errors,
        data: errors.length === 0 ? data : null,
    };
}

// ==========================================
// CLEAN TEXT
// ==========================================

export function normalizeText(value) {
    if (value === undefined || value === null) {
        return "";
    }

    if (typeof value !== "string") {
        throw new Error("Invalid text value");
    }

    return value.trim();
}

// ==========================================
// TEXT VALIDATION
// ==========================================

export function validateText(value, fieldName, maxLength, required = false) {
    const errors = [];

    let text = "";

    try {
        text = normalizeText(value);
    } catch {
        errors.push(`${fieldName} must be text`);
        return result(errors);
    }

    if (required && !text) {
        errors.push(`${fieldName} is required`);
    }

    if (text.length > maxLength) {
        errors.push(`${fieldName} cannot exceed ${maxLength} characters`);
    }

    if (text.includes("\u0000")) {
        errors.push(`${fieldName} contains invalid characters`);
    }

    return result(errors, text);
}

// ==========================================
// INDIAN MOBILE NUMBER
// ==========================================

export function normalizePhone(value) {
    let phone = normalizeText(value);

    if (!phone) {
        return "";
    }

    phone = phone.replace(/[\s()-]/g, "");

    if (phone.startsWith("+91")) {
        phone = phone.slice(3);
    } else if (phone.length === 12 && phone.startsWith("91")) {
        phone = phone.slice(2);
    } else if (phone.length === 11 && phone.startsWith("0")) {
        phone = phone.slice(1);
    }

    if (!/^[6-9]\d{9}$/.test(phone)) {
        throw new Error("Enter a valid 10-digit Indian mobile number");
    }

    return phone;
}

export function validatePhone(value, required = false) {
    try {
        const phone = normalizePhone(value);

        if (required && !phone) {
            return result(["Mobile number is required"]);
        }

        return result([], phone);
    } catch (error) {
        return result([error.message]);
    }
}

// ==========================================
// DATE VALIDATION
// ==========================================

export function isValidDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    if (Number.isNaN(date.getTime())) {
        return false;
    }

    return date.toISOString().slice(0, 10) === value;
}

// ==========================================
// REQUEST ID VALIDATION
// ==========================================

export function validateRequestId(value) {
    if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{16,128}$/.test(value)) {
        return result(["Invalid request ID"]);
    }

    return result([], value);
}

// ==========================================
// DATABASE ID VALIDATION
// ==========================================

export function validateId(value, fieldName = "ID") {
    if (typeof value !== "number" && typeof value !== "string") {
        return result([`${fieldName} is invalid`]);
    }

    if (!/^[1-9]\d*$/.test(String(value))) {
        return result([`${fieldName} is invalid`]);
    }

    const id = Number(value);

    if (!Number.isSafeInteger(id)) {
        return result([`${fieldName} is invalid`]);
    }

    return result([], id);
}

// ==========================================
// CUSTOMER VALIDATION
// ==========================================

export function validateCustomer(customer, { requireName = true, requirePhone = false } = {}) {
    const errors = [];

    if (!customer || typeof customer !== "object" || Array.isArray(customer)) {
        return result(["Invalid customer details"]);
    }

    const name = validateText(
        customer.name,
        "Customer name",
        APP_LIMITS.maxCustomerNameLength,
        requireName,
    );

    const phone = validatePhone(customer.phone, requirePhone);

    const address = validateText(customer.address, "Customer address", APP_LIMITS.maxAddressLength);

    const notes = validateText(customer.notes, "Customer notes", APP_LIMITS.maxRemarksLength);

    errors.push(...name.errors, ...phone.errors, ...address.errors, ...notes.errors);

    let customerId = null;

    if (customer.id !== undefined && customer.id !== null && customer.id !== "") {
        const idResult = validateId(customer.id, "Customer ID");

        errors.push(...idResult.errors);

        customerId = idResult.data;
    }

    return result(errors, {
        id: customerId,
        name: name.data,
        phone: phone.data,
        address: address.data,
        notes: notes.data,
    });
}

// ==========================================
// BILL ITEM VALIDATION
// ==========================================

export function validateBillItem(item) {
    try {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
            throw new Error("Invalid item");
        }

        if (typeof item.itemName !== "string") {
            throw new Error("Item name must be text");
        }

        const calculated = calculateItem(item);

        return result([], calculated);
    } catch (error) {
        return result([error.message]);
    }
}

// ==========================================
// COMPLETE BILL VALIDATION
// ==========================================

export function validateBill(bill) {
    const errors = [];

    if (!bill || typeof bill !== "object" || Array.isArray(bill)) {
        return result(["Invalid bill data"]);
    }

    const request = validateRequestId(bill.requestId);

    errors.push(...request.errors);

    if (!isValidDate(bill.billDate)) {
        errors.push("Invalid bill date");
    }

    if (!Array.isArray(bill.items) || bill.items.length === 0) {
        errors.push("At least one item is required");
    } else if (bill.items.length > APP_LIMITS.maxItemsPerBill) {
        errors.push(`Maximum ${APP_LIMITS.maxItemsPerBill} items allowed`);
    } else {
        bill.items.forEach((item, index) => {
            const itemResult = validateBillItem(item);

            itemResult.errors.forEach((error) => {
                errors.push(`Item ${index + 1}: ${error}`);
            });
        });
    }

    const remarks = validateText(bill.remarks, "Bill remarks", APP_LIMITS.maxRemarksLength);

    const upiReference = validateText(bill.upiReference, "UPI reference", 100);

    errors.push(...remarks.errors, ...upiReference.errors);

    let calculation = null;

    if (errors.length === 0) {
        try {
            calculation = calculateBill({
                items: bill.items,
                discount: bill.discount ?? 0,
                cash: bill.cash ?? 0,
                upi: bill.upi ?? 0,
            });
        } catch (error) {
            errors.push(error.message);
        }
    }

    const customerResult = validateCustomer(bill.customer ?? {}, {
        requireName: calculation !== null && calculation.balancePaise > 0,

        requirePhone: false,
    });

    errors.push(...customerResult.errors);

    if (errors.length > 0) {
        return result(errors);
    }

    const customer = customerResult.data;

    if (!customer.name) {
        customer.name = "Walk-in Customer";
    }

    return result([], {
        requestId: request.data,
        billDate: bill.billDate,
        customer,
        remarks: remarks.data,
        upiReference: upiReference.data,
        ...calculation,
    });
}

// ==========================================
// UDHAR PAYMENT VALIDATION
// ==========================================

export function validateUdharPayment(payment, existingBill) {
    const errors = [];

    if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
        return result(["Invalid payment data"]);
    }

    if (!existingBill || existingBill.bill_status !== "ACTIVE") {
        return result(["Active bill was not found"]);
    }

    const billId = validateId(payment.billId, "Bill ID");

    const request = validateRequestId(payment.requestId);

    errors.push(...billId.errors, ...request.errors);

    if (billId.valid && billId.data !== Number(existingBill.id)) {
        errors.push("Bill ID does not match");
    }

    if (!isValidDate(payment.paymentDate)) {
        errors.push("Invalid payment date");
    } else if (
        isValidDate(existingBill.bill_date) &&
        payment.paymentDate < existingBill.bill_date
    ) {
        errors.push("Payment date cannot be before bill date");
    }

    const remarks = validateText(payment.remarks, "Payment remarks", APP_LIMITS.maxRemarksLength);

    const upiReference = validateText(payment.upiReference, "UPI reference", 100);

    errors.push(...remarks.errors, ...upiReference.errors);

    let calculation = null;

    if (errors.length === 0) {
        try {
            calculation = calculateUdharPayment({
                totalPaise: existingBill.total_paise,

                previousCashPaise: existingBill.cash_paid_paise,

                previousUpiPaise: existingBill.upi_paid_paise,

                cash: payment.cash ?? 0,

                upi: payment.upi ?? 0,
            });
        } catch (error) {
            errors.push(error.message);
        }
    }

    return result(errors, {
        billId: billId.data,
        requestId: request.data,
        paymentDate: payment.paymentDate,
        remarks: remarks.data,
        upiReference: upiReference.data,
        ...calculation,
    });
}

// ==========================================
// ADMIN USERNAME VALIDATION
// ==========================================

export function validateUsername(value) {
    const username = validateText(value, "Username", 40, true);

    if (!username.valid) {
        return username;
    }

    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username.data)) {
        return result(["Username must contain 3-40 valid characters"]);
    }

    return result([], username.data.toLowerCase());
}

// ==========================================
// ADMIN PASSWORD VALIDATION
// ==========================================

export function validatePassword(password) {
    if (typeof password !== "string") {
        return result(["Password is required"]);
    }

    const errors = [];

    if (password.length < 10) {
        errors.push("Password must contain at least 10 characters");
    }

    if (password.length > 128) {
        errors.push("Password cannot exceed 128 characters");
    }

    if (!/[a-zA-Z]/.test(password)) {
        errors.push("Password must contain a letter");
    }

    if (!/\d/.test(password)) {
        errors.push("Password must contain a number");
    }

    if (password.includes("\u0000")) {
        errors.push("Password contains invalid characters");
    }

    return result(errors);
}

// ==========================================
// DATE RANGE VALIDATION
// ==========================================

export function validateDateRange(from, to) {
    const errors = [];

    if (!isValidDate(from)) {
        errors.push("Invalid start date");
    }

    if (!isValidDate(to)) {
        errors.push("Invalid end date");
    }

    if (isValidDate(from) && isValidDate(to) && from > to) {
        errors.push("Start date cannot be after end date");
    }

    return result(errors, { from, to });
}

// ==========================================
// PAGINATION VALIDATION
// ==========================================

export function validatePagination(page = 1, limit = APP_LIMITS.historyPageSize) {
    const pageResult = validateId(page, "Page");

    const limitResult = validateId(limit, "Limit");

    const errors = [...pageResult.errors, ...limitResult.errors];

    if (errors.length > 0) {
        return result(errors);
    }

    try {
        assertSafeInteger(limitResult.data, "Page size", 1, 100);

        const offset = (pageResult.data - 1) * limitResult.data;

        assertSafeInteger(offset, "Offset");

        return result([], {
            page: pageResult.data,
            limit: limitResult.data,
            offset,
        });
    } catch (error) {
        return result([error.message]);
    }
}
