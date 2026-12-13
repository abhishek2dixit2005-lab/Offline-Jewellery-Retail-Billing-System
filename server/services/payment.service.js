/**
 * DEMO BILLING SOFTWARE
 * Udhar Payment Service
 */

import { getDatabase, withTransaction } from "../database/connection.js";

import {
    validateId,
    validateRequestId,
    validateUdharPayment,
    validatePagination,
    validateText,
    isValidDate,
} from "../../public/js/core/validation.js";

import { rupeesToPaise } from "../../public/js/core/calculations.js";

import { getTodayISO } from "../../public/js/core/utils.js";

import { generatePaymentNumber } from "./bill-number.service.js";

import { requireActiveAdmin } from "./billing.service.js";

import { AppError } from "../middleware/error.middleware.js";

// ==========================================
// GET PAYMENT RECEIPT
// ==========================================

export function getPaymentById(id, db = getDatabase()) {
    const validation = validateId(id, "Payment ID");

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    const payment = db
        .prepare(
            `
        SELECT
            p.*,
            b.bill_number,
            b.bill_date,
            b.customer_id,
            b.customer_name,
            b.customer_phone,
            b.customer_address,
            b.total_paise AS bill_total_paise,
            b.shop_snapshot,
            b.bill_status
        FROM payments p
        JOIN bills b ON b.id = p.bill_id
        WHERE p.id = ?
    `,
        )
        .get(validation.data);

    if (!payment) {
        throw new AppError("Payment receipt not found", 404);
    }

    return {
        ...payment,
        shop_snapshot: JSON.parse(payment.shop_snapshot),
    };
}

// ==========================================
// RECEIVE UDHAR PAYMENT
// ==========================================

export function receivePayment(input, adminId, db = getDatabase()) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new AppError("Invalid payment data");
    }

    const request = validateRequestId(input.requestId);

    if (!request.valid) {
        throw new AppError(request.errors.join("; "));
    }

    return withTransaction((connection) => {
        const admin = requireActiveAdmin(adminId, connection);

        // Check retry before validating current balance.

        const existing = connection
            .prepare(
                `
            SELECT *
            FROM payments
            WHERE request_id = ?
        `,
            )
            .get(request.data);

        if (existing) {
            const id = validateId(input.billId, "Bill ID");

            const remarks = validateText(input.remarks, "Remarks", 500);

            const reference = validateText(input.upiReference, "UPI reference", 100);

            let matches = false;

            try {
                matches =
                    id.valid &&
                    remarks.valid &&
                    reference.valid &&
                    existing.payment_type === "UDHAR" &&
                    existing.bill_id === id.data &&
                    existing.payment_date === input.paymentDate &&
                    existing.cash_paise === rupeesToPaise(input.cash ?? 0) &&
                    existing.upi_paise === rupeesToPaise(input.upi ?? 0) &&
                    existing.remarks === remarks.data &&
                    existing.upi_reference === reference.data;
            } catch {
                matches = false;
            }

            if (!matches) {
                throw new AppError("Request ID belongs to a different payment", 409);
            }

            return {
                duplicate: true,
                payment: getPaymentById(existing.id, connection),
            };
        }

        const billId = validateId(input.billId, "Bill ID");

        if (!billId.valid) {
            throw new AppError(billId.errors.join("; "));
        }

        const bill = connection
            .prepare(
                `
            SELECT *
            FROM bills
            WHERE id = ?
        `,
            )
            .get(billId.data);

        if (!bill) {
            throw new AppError("Bill not found", 404);
        }

        const validation = validateUdharPayment(input, bill);

        if (!validation.valid) {
            throw new AppError(validation.errors.join("; "));
        }

        const data = validation.data;

        if (data.paymentDate > getTodayISO()) {
            throw new AppError("Payment date cannot be in the future");
        }

        if (data.upiPaise === 0 && data.upiReference) {
            throw new AppError("UPI reference requires a UPI payment");
        }

        const lastPayment = connection
            .prepare(
                `
            SELECT MAX(payment_date) AS date
            FROM payments
            WHERE bill_id = ?
        `,
            )
            .get(bill.id);

        if (lastPayment.date && data.paymentDate < lastPayment.date) {
            throw new AppError("Payment date cannot precede the last recorded payment");
        }

        const document = generatePaymentNumber(data.paymentDate, connection);

        // Save immutable payment record.

        const result = connection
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
                document.number,
                data.requestId,
                bill.id,
                document.financialYear,
                data.paymentDate,
                "UDHAR",
                data.cashPaise,
                data.upiPaise,
                data.balanceBeforePaise,
                data.balanceAfterPaise,
                data.upiReference,
                data.remarks,
                admin.id,
            );

        // Update current bill balance.

        connection
            .prepare(
                `
            UPDATE bills
            SET
                cash_paid_paise = ?,
                upi_paid_paise = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `,
            )
            .run(data.cashPaidPaise, data.upiPaidPaise, bill.id);

        // Verify complete payment ledger.

        const ledger = connection
            .prepare(
                `
            SELECT
                COALESCE(SUM(cash_paise), 0) AS cash,
                COALESCE(SUM(upi_paise), 0) AS upi
            FROM payments
            WHERE bill_id = ?
        `,
            )
            .get(bill.id);

        if (ledger.cash !== data.cashPaidPaise || ledger.upi !== data.upiPaidPaise) {
            throw new Error("Payment ledger consistency check failed");
        }

        return {
            duplicate: false,
            payment: getPaymentById(Number(result.lastInsertRowid), connection),
        };
    }, db);
}

// ==========================================
// PENDING UDHAR LIST
// ==========================================

export function listPendingUdhar(query = {}, db = getDatabase()) {
    const pagination = validatePagination(query.page ?? 1, query.limit ?? 25);

    if (!pagination.valid) {
        throw new AppError(pagination.errors.join("; "));
    }

    const pattern = `%${String(query.search ?? "").slice(0, 100)}%`;

    const { page, limit, offset } = pagination.data;

    const where = `
        WHERE (
            customer_name LIKE ?
            OR customer_phone LIKE ?
            OR bill_number LIKE ?
        )
    `;

    const bills = db
        .prepare(
            `
        SELECT *
        FROM pending_udhar
        ${where}
        ORDER BY bill_date ASC, id ASC
        LIMIT ? OFFSET ?
    `,
        )
        .all(pattern, pattern, pattern, limit, offset);

    const summary = db
        .prepare(
            `
        SELECT
            COUNT(*) AS total,
            COALESCE(SUM(balance_paise), 0)
                AS total_due_paise
        FROM pending_udhar
        ${where}
    `,
        )
        .get(pattern, pattern, pattern);

    return {
        bills,
        totalDuePaise: summary.total_due_paise,
        pagination: {
            page,
            limit,
            total: summary.total,
            totalPages: Math.ceil(summary.total / limit),
        },
    };
}

// Read-only transaction ledger. Sales and collections are separate measures.
export function listTransactions(query = {}, db = getDatabase()) {
    const v = validatePagination(query.page ?? 1, query.limit ?? 25);
    if (!v.valid) throw new AppError(v.errors.join("; "));
    const { page, limit, offset } = v.data;
    const kind = query.kind || "all";
    if (!["all", "sale", "udhar", "pending", "settled"].includes(kind))
        throw new AppError("Invalid transaction type");
    const filters = [],
        args = [];
    const search = `%${String(query.search ?? "").slice(0, 100)}%`;
    filters.push(
        "(document_number LIKE ? OR bill_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)",
    );
    args.push(search, search, search, search);
    for (const [key, op] of [
        ["from", ">="],
        ["to", "<="],
    ])
        if (query[key]) {
            if (!isValidDate(query[key])) throw new AppError("Invalid date");
            filters.push(`transaction_date ${op} ?`);
            args.push(query[key]);
        }
    if (query.from && query.to && query.from > query.to) throw new AppError("Invalid date range");
    for (const [key, col] of [
        ["customerId", "customer_id"],
        ["billId", "bill_id"],
    ])
        if (query[key]) {
            const id = validateId(query[key]);
            if (!id.valid) throw new AppError("Invalid ID");
            filters.push(`${col} = ?`);
            args.push(id.data);
        }
    if (kind === "sale" || kind === "udhar") {
        filters.push("kind = ?");
        args.push(kind);
    }
    if (kind === "pending" || kind === "settled")
        filters.push(
            `kind='sale' AND bill_status='ACTIVE' AND current_due ${kind === "pending" ? ">" : "="} 0 ${kind === "settled" ? "AND balance_after > 0" : ""}`,
        );
    const cte = `WITH ledger AS (
 SELECT 'sale' AS kind,b.id AS document_id,b.id AS bill_id,b.bill_number AS document_number,b.bill_number,b.bill_date AS transaction_date,b.customer_id,b.customer_name,b.customer_phone,b.bill_status,b.payment_status,b.total_paise AS sales,b.initial_cash_paise AS cash_paise,b.initial_upi_paise AS upi_paise,b.initial_balance_paise AS balance_after,b.total_paise AS balance_before,b.balance_paise AS current_due,b.paid_paise AS current_paid,b.created_at AS recorded_at FROM bills b
 UNION ALL SELECT 'udhar',p.id,b.id,p.payment_number,b.bill_number,p.payment_date,b.customer_id,b.customer_name,b.customer_phone,b.bill_status,b.payment_status,0,p.cash_paise,p.upi_paise,p.balance_after_paise,p.balance_before_paise,b.balance_paise,b.paid_paise,p.created_at FROM payments p JOIN bills b ON b.id=p.bill_id WHERE p.payment_type='UDHAR')`;
    const where = " WHERE " + filters.join(" AND ");
    const rows = db
        .prepare(
            cte +
                " SELECT * FROM ledger" +
                where +
                " ORDER BY recorded_at DESC,kind DESC,document_id DESC LIMIT ? OFFSET ?",
        )
        .all(...args, limit, offset);
    const summary = db
        .prepare(
            cte +
                ` SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN bill_status='ACTIVE' THEN sales ELSE 0 END),0) AS sales,COALESCE(SUM(CASE WHEN bill_status='ACTIVE' THEN cash_paise ELSE 0 END),0) AS cash,COALESCE(SUM(CASE WHEN bill_status='ACTIVE' THEN upi_paise ELSE 0 END),0) AS upi,COALESCE(SUM(CASE WHEN bill_status='ACTIVE' AND kind='udhar' THEN cash_paise+upi_paise ELSE 0 END),0) AS recovered FROM ledger` +
                where,
        )
        .get(...args);
    return {
        rows,
        summary,
        pagination: {
            page,
            limit,
            total: summary.total,
            totalPages: Math.ceil(summary.total / limit),
        },
    };
}
export function listUdharPayments(query = {}, db = getDatabase()) {
    const r = listTransactions({ ...query, kind: "udhar" }, db);
    return {
        payments: r.rows.map((p) => ({
            ...p,
            id: p.document_id,
            payment_number: p.document_number,
            payment_date: p.transaction_date,
            amount_paise: p.cash_paise + p.upi_paise,
            balance_after_paise: p.balance_after,
            balance_before_paise: p.balance_before,
        })),
        totalReceivedPaise: r.summary.cash + r.summary.upi,
        pagination: r.pagination,
    };
}
