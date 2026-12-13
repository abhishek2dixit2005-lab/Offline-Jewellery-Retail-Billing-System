/**
 * DEMO BILLING SOFTWARE
 * Transactional Billing Service
 */

import { getDatabase, withTransaction } from "../database/connection.js";

import {
    validateBill,
    validateId,
    validateText,
    validatePagination,
    isValidDate,
} from "../../public/js/core/validation.js";

import { getTodayISO } from "../../public/js/core/utils.js";

import {
    generateBillNumber,
    generatePaymentNumber,
    previewNextNumber,
} from "./bill-number.service.js";

import { resolveBillCustomer } from "./customer.service.js";

import { getSetting } from "./settings.service.js";

import { AppError } from "../middleware/error.middleware.js";

// ==========================================
// VERIFY ACTIVE ADMIN
// ==========================================

export function requireActiveAdmin(adminId, db = getDatabase()) {
    const validation = validateId(adminId, "Admin ID");

    if (!validation.valid) {
        throw new AppError("Authentication required", 401);
    }

    const admin = db
        .prepare(
            `
        SELECT id, username, full_name
        FROM admins
        WHERE id = ?
        AND is_active = 1
    `,
        )
        .get(validation.data);

    if (!admin) {
        throw new AppError("Authentication required", 401);
    }

    return admin;
}

// ==========================================
// GET COMPLETE BILL
// ==========================================

export function getBillById(id, db = getDatabase()) {
    const validation = validateId(id, "Bill ID");

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    const bill = db
        .prepare(
            `
        SELECT *
        FROM bills
        WHERE id = ?
    `,
        )
        .get(validation.data);

    if (!bill) {
        throw new AppError("Bill not found", 404);
    }

    const items = db
        .prepare(
            `
        SELECT *
        FROM bill_items
        WHERE bill_id = ?
        ORDER BY line_number
    `,
        )
        .all(bill.id);

    const payments = db
        .prepare(
            `
        SELECT *
        FROM payments
        WHERE bill_id = ?
        ORDER BY id
    `,
        )
        .all(bill.id);

    return {
        ...bill,
        shop_snapshot: JSON.parse(bill.shop_snapshot),
        items,
        payments,
    };
}

// ==========================================
// CHECK IDEMPOTENT BILL RETRY
// ==========================================

function matchesOriginalBill(existing, data) {
    if (
        existing.bill_date !== data.billDate ||
        existing.total_paise !== data.totalPaise ||
        existing.discount_paise !== data.discountPaise ||
        existing.initial_cash_paise !== data.cashPaise ||
        existing.initial_upi_paise !== data.upiPaise ||
        existing.remarks !== data.remarks ||
        existing.items.length !== data.items.length
    ) {
        return false;
    }

    if (data.customer.id) {
        if (existing.customer_id !== data.customer.id) {
            return false;
        }
    } else if (
        existing.customer_name !== data.customer.name ||
        existing.customer_phone !== data.customer.phone ||
        existing.customer_address !== data.customer.address
    ) {
        return false;
    }

    const initialPayment = existing.payments.find((payment) => payment.payment_type === "INITIAL");

    if ((initialPayment?.upi_reference ?? "") !== data.upiReference) {
        return false;
    }

    return existing.items.every((item, index) => {
        const requested = data.items[index];

        return (
            item.category === requested.category &&
            item.item_name === requested.itemName &&
            item.unit === requested.unit &&
            item.purity === requested.purity &&
            item.huid === requested.huid &&
            item.gross_weight_milli === requested.grossWeightMilli &&
            item.stone_weight_milli === requested.stoneWeightMilli &&
            item.net_weight_milli === requested.netWeightMilli &&
            item.quantity_milli === requested.quantityMilli &&
            item.rate_paise === requested.ratePaise &&
            item.making_charges_paise === requested.makingChargesPaise
        );
    });
}

// ==========================================
// CREATE NEW BILL
// ==========================================

export function createBill(input, adminId, db = getDatabase()) {
    const validation = validateBill(input);

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    const data = validation.data;

    if (data.billDate > getTodayISO()) {
        throw new AppError("Bill date cannot be in the future");
    }

    if (data.upiPaise === 0 && data.upiReference) {
        throw new AppError("UPI reference requires a UPI payment");
    }

    return withTransaction((connection) => {
        const admin = requireActiveAdmin(adminId, connection);

        // Prevent duplicate bills from repeated requests.

        const existing = connection
            .prepare(
                `
            SELECT id
            FROM bills
            WHERE request_id = ?
        `,
            )
            .get(data.requestId);

        if (existing) {
            const savedBill = getBillById(existing.id, connection);

            if (!matchesOriginalBill(savedBill, data)) {
                throw new AppError("Request ID already belongs to a different bill", 409);
            }

            return {
                duplicate: true,
                bill: savedBill,
            };
        }

        // Resolve customer.

        const customer = resolveBillCustomer(data.customer, data.balancePaise, connection);

        // Generate unique bill number.

        const document = generateBillNumber(data.billDate, connection);

        // Preserve shop details for future reprints.

        const shop = getSetting("shop", connection);

        // Insert bill.

        const result = connection
            .prepare(
                `
            INSERT INTO bills (
                bill_number,
                request_id,
                financial_year,
                bill_date,
                customer_id,
                customer_name,
                customer_phone,
                customer_address,
                shop_snapshot,
                subtotal_paise,
                making_charges_paise,
                discount_paise,
                total_paise,
                initial_cash_paise,
                initial_upi_paise,
                cash_paid_paise,
                upi_paid_paise,
                remarks,
                created_by
            )
            VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?
            )
        `,
            )
            .run(
                document.number,
                data.requestId,
                document.financialYear,
                data.billDate,
                customer.id,
                customer.name,
                customer.phone,
                customer.address,
                JSON.stringify(shop),
                data.subtotalPaise,
                data.makingChargesPaise,
                data.discountPaise,
                data.totalPaise,
                data.cashPaise,
                data.upiPaise,
                data.cashPaise,
                data.upiPaise,
                data.remarks,
                admin.id,
            );

        const billId = Number(result.lastInsertRowid);

        // Insert all bill items.

        const itemStatement = connection.prepare(`
            INSERT INTO bill_items (
                bill_id,
                line_number,
                category,
                item_name,
                quantity_milli,
                unit,
                rate_paise,
                base_amount_paise,
                making_charges_paise, purity, huid, gross_weight_milli, stone_weight_milli, net_weight_milli
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const item of data.items) {
            itemStatement.run(
                billId,
                item.lineNumber,
                item.category,
                item.itemName,
                item.quantityMilli,
                item.unit,
                item.ratePaise,
                item.baseAmountPaise,
                item.makingChargesPaise,
                item.purity,
                item.huid,
                item.grossWeightMilli,
                item.stoneWeightMilli,
                item.netWeightMilli,
            );
        }

        // Record initial payment only if money is received.

        if (data.paidPaise > 0) {
            const paymentDocument = generatePaymentNumber(data.billDate, connection);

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
                    upi_reference,
                    remarks,
                    received_by
                )
                VALUES (
                    ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?
                )
            `,
                )
                .run(
                    paymentDocument.number,
                    `initial:${data.requestId}`,
                    billId,
                    paymentDocument.financialYear,
                    data.billDate,
                    "INITIAL",
                    data.cashPaise,
                    data.upiPaise,
                    data.totalPaise,
                    data.balancePaise,
                    data.upiReference,
                    "Initial bill payment",
                    admin.id,
                );
        }

        // Verify item totals before committing.

        const itemTotals = connection
            .prepare(
                `
            SELECT
                COALESCE(SUM(base_amount_paise), 0)
                    AS subtotal,
                COALESCE(SUM(making_charges_paise), 0)
                    AS making
            FROM bill_items
            WHERE bill_id = ?
        `,
            )
            .get(billId);

        if (
            itemTotals.subtotal !== data.subtotalPaise ||
            itemTotals.making !== data.makingChargesPaise
        ) {
            throw new Error("Bill item totals mismatch");
        }

        return {
            duplicate: false,
            bill: getBillById(billId, connection),
        };
    }, db);
}

// ==========================================
// PREVIEW NEXT BILL NUMBER
// ==========================================

export function getNextBillNumber(date = getTodayISO(), db = getDatabase()) {
    if (!isValidDate(date) || date > getTodayISO()) {
        throw new AppError("Invalid bill date");
    }

    return {
        billNumber: previewNextNumber("BILL", date, db),
    };
}

// ==========================================
// BILL HISTORY
// ==========================================

export function listBills(query = {}, db = getDatabase()) {
    const pagination = validatePagination(query.page ?? 1, query.limit ?? 25);

    if (!pagination.valid) {
        throw new AppError(pagination.errors.join("; "));
    }

    const conditions = ["1 = 1"];
    const params = [];

    if (query.search) {
        const pattern = `%${String(query.search).slice(0, 100)}%`;

        conditions.push(`
            (
                bill_number LIKE ?
                OR customer_name LIKE ?
                OR customer_phone LIKE ?
            )
        `);

        params.push(pattern, pattern, pattern);
    }

    if (query.from) {
        if (!isValidDate(query.from)) {
            throw new AppError("Invalid start date");
        }

        conditions.push("bill_date >= ?");
        params.push(query.from);
    }

    if (query.to) {
        if (!isValidDate(query.to)) {
            throw new AppError("Invalid end date");
        }

        conditions.push("bill_date <= ?");
        params.push(query.to);
    }

    if (query.from && query.to && query.from > query.to) {
        throw new AppError("Invalid date range");
    }

    if (query.paymentStatus) {
        if (!["PAID", "PARTIAL", "UNPAID"].includes(query.paymentStatus)) {
            throw new AppError("Invalid payment status");
        }

        conditions.push("payment_status = ?");
        params.push(query.paymentStatus);
    }

    if (query.billStatus) {
        if (!["ACTIVE", "CANCELLED"].includes(query.billStatus)) {
            throw new AppError("Invalid bill status");
        }

        conditions.push("bill_status = ?");
        params.push(query.billStatus);
    }

    const where = conditions.join(" AND ");

    const { page, limit, offset } = pagination.data;

    const bills = db
        .prepare(
            `
        SELECT
            id,
            bill_number,
            bill_date,
            created_at,
            customer_id,
            customer_name,
            customer_phone,
            total_paise,
            paid_paise,
            balance_paise,
            payment_status,
            bill_status
        FROM bills
        WHERE ${where}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?
    `,
        )
        .all(...params, limit, offset);

    const total = db
        .prepare(
            `
        SELECT COUNT(*) AS count
        FROM bills
        WHERE ${where}
    `,
        )
        .get(...params).count;

    return {
        bills,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

// ==========================================
// CANCEL UNPAID BILL
// ==========================================

export function cancelBill(id, reason, adminId, db = getDatabase()) {
    const validation = validateText(reason, "Cancellation reason", 500, true);

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    return withTransaction((connection) => {
        const admin = requireActiveAdmin(adminId, connection);

        const bill = getBillById(id, connection);

        if (bill.bill_status === "CANCELLED") {
            throw new AppError("Bill is already cancelled", 409);
        }

        if (bill.paid_paise > 0 || bill.payments.length > 0) {
            throw new AppError("A bill with payments cannot be cancelled directly");
        }

        connection
            .prepare(
                `
            UPDATE bills
            SET
                bill_status = 'CANCELLED',
                cancellation_reason = ?,
                cancelled_at = CURRENT_TIMESTAMP,
                cancelled_by = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `,
            )
            .run(validation.data, admin.id, bill.id);

        return getBillById(bill.id, connection);
    }, db);
}
