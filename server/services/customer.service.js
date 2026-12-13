/**
 * DEMO BILLING SOFTWARE
 * Customer Management Service
 */

import { getDatabase, withTransaction } from "../database/connection.js";

import {
    validateCustomer,
    validateId,
    validatePagination,
} from "../../public/js/core/validation.js";

import { AppError } from "../middleware/error.middleware.js";

// ==========================================
// GET CUSTOMER
// ==========================================

export function getCustomerById(id, db = getDatabase()) {
    const validation = validateId(id, "Customer ID");

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    const customer = db
        .prepare(
            `
        SELECT *
        FROM customers
        WHERE id = ?
    `,
        )
        .get(validation.data);

    if (!customer) {
        throw new AppError("Customer not found", 404);
    }

    return customer;
}

// ==========================================
// CREATE CUSTOMER
// ==========================================

export function createCustomer(input, db = getDatabase()) {
    const validation = validateCustomer(input);

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    const customer = validation.data;

    const result = db
        .prepare(
            `
        INSERT INTO customers (
            name,
            phone,
            address,
            notes
        )
        VALUES (?, ?, ?, ?)
    `,
        )
        .run(customer.name, customer.phone, customer.address, customer.notes);

    return getCustomerById(Number(result.lastInsertRowid), db);
}

// ==========================================
// UPDATE CUSTOMER
// ==========================================

export function updateCustomer(id, input, db = getDatabase()) {
    return withTransaction((connection) => {
        const existing = getCustomerById(id, connection);

        const validation = validateCustomer({
            name: input.name ?? existing.name,
            phone: input.phone ?? existing.phone,
            address: input.address ?? existing.address,
            notes: input.notes ?? existing.notes,
        });

        if (!validation.valid) {
            throw new AppError(validation.errors.join("; "));
        }

        const customer = validation.data;

        connection
            .prepare(
                `
            UPDATE customers
            SET
                name = ?,
                phone = ?,
                address = ?,
                notes = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `,
            )
            .run(customer.name, customer.phone, customer.address, customer.notes, existing.id);

        return getCustomerById(existing.id, connection);
    }, db);
}

// ==========================================
// FIND OR CREATE CUSTOMER FOR BILL
// MUST BE CALLED INSIDE BILL TRANSACTION
// ==========================================

export function resolveBillCustomer(customer, balancePaise, db = getDatabase()) {
    if (customer.id) {
        const existing = getCustomerById(customer.id, db);

        if (!existing.is_active) {
            throw new AppError("Selected customer is inactive");
        }

        return existing;
    }

    const isWalkIn = !customer.name || customer.name === "Walk-in Customer";

    if (isWalkIn) {
        if (balancePaise > 0) {
            throw new AppError("Customer details are required for udhar");
        }

        return {
            id: null,
            name: "Walk-in Customer",
            phone: customer.phone || "",
            address: customer.address || "",
        };
    }

    // Do not merge customers automatically by name
    // or phone because different people may share them.

    return createCustomer(customer, db);
}

// ==========================================
// CUSTOMER LIST WITH SEARCH
// ==========================================

export function listCustomers(query = {}, db = getDatabase()) {
    const pagination = validatePagination(query.page ?? 1, query.limit ?? 25);

    if (!pagination.valid) {
        throw new AppError(pagination.errors.join("; "));
    }

    const search = String(query.search ?? "")
        .trim()
        .slice(0, 100);

    const pattern = `%${search}%`;

    const { page, limit, offset } = pagination.data;

    const customers = db
        .prepare(
            `
        SELECT *
        FROM customer_summary
        WHERE is_active = 1
        AND (
            name LIKE ?
            OR phone LIKE ?
            OR address LIKE ?
        )
        ORDER BY name COLLATE NOCASE, id
        LIMIT ? OFFSET ?
    `,
        )
        .all(pattern, pattern, pattern, limit, offset);

    const total = db
        .prepare(
            `
        SELECT COUNT(*) AS count
        FROM customer_summary
        WHERE is_active = 1
        AND (
            name LIKE ?
            OR phone LIKE ?
            OR address LIKE ?
        )
    `,
        )
        .get(pattern, pattern, pattern).count;

    return {
        customers,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

// ==========================================
// CUSTOMER LEDGER
// ==========================================

export function getCustomerLedger(id, db = getDatabase()) {
    const customer = getCustomerById(id, db);

    const summary = db
        .prepare(
            `
        SELECT *
        FROM customer_summary
        WHERE id = ?
    `,
        )
        .get(customer.id);

    const bills = db
        .prepare(
            `
        SELECT
            id,
            bill_number,
            bill_date,
            total_paise,
            paid_paise,
            balance_paise,
            payment_status,
            bill_status
        FROM bills
        WHERE customer_id = ?
        ORDER BY bill_date DESC, id DESC
    `,
        )
        .all(customer.id);

    const payments = db
        .prepare(
            `
        SELECT
            p.*,
            b.bill_number,
            b.bill_status
        FROM payments p
        JOIN bills b ON b.id = p.bill_id
        WHERE b.customer_id = ?
        ORDER BY p.payment_date DESC, p.id DESC
    `,
        )
        .all(customer.id);

    return {
        customer,
        summary,
        bills,
        payments,
    };
}
