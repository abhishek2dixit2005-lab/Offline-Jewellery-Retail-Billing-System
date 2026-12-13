/**
 * DEMO BILLING SOFTWARE
 * Dashboard and Reporting Service
 */

import { getDatabase } from "../database/connection.js";

import { getTodayISO } from "../../public/js/core/utils.js";

import { validateDateRange } from "../../public/js/core/validation.js";

import { AppError } from "../middleware/error.middleware.js";

// ==========================================
// DATE RANGE
// ==========================================

function resolveDateRange(query = {}) {
    const today = getTodayISO();

    const from = query.from ?? `${today.slice(0, 7)}-01`;

    const to = query.to ?? today;

    const validation = validateDateRange(from, to);

    if (!validation.valid) {
        throw new AppError(validation.errors.join("; "));
    }

    return { from, to };
}

// ==========================================
// SALES SUMMARY
// ==========================================

export function getSalesSummary(from, to, db = getDatabase()) {
    const range = resolveDateRange({
        from,
        to,
    });

    const sales = db
        .prepare(
            `
        SELECT
            COUNT(*) AS bill_count,

            COALESCE(SUM(subtotal_paise), 0)
                AS subtotal_paise,

            COALESCE(SUM(making_charges_paise), 0)
                AS making_charges_paise,

            COALESCE(SUM(discount_paise), 0)
                AS discount_paise,

            COALESCE(SUM(total_paise), 0)
                AS sales_paise,

            COALESCE(SUM(initial_balance_paise), 0)
                AS credit_sales_paise,

            COALESCE(SUM(balance_paise), 0)
                AS current_due_paise

        FROM bills

        WHERE bill_status = 'ACTIVE'
        AND bill_date BETWEEN ? AND ?
    `,
        )
        .get(range.from, range.to);

    const collections = db
        .prepare(
            `
        SELECT

            COALESCE(SUM(p.cash_paise), 0)
                AS cash_paise,

            COALESCE(SUM(p.upi_paise), 0)
                AS upi_paise,

            COALESCE(SUM(p.amount_paise), 0)
                AS received_paise,

            COALESCE(SUM(
                CASE
                    WHEN p.payment_type = 'UDHAR'
                    THEN p.amount_paise
                    ELSE 0
                END
            ), 0) AS udhar_recovered_paise

        FROM payments p
        JOIN bills b ON b.id = p.bill_id

        WHERE b.bill_status = 'ACTIVE'
        AND p.payment_date BETWEEN ? AND ?
    `,
        )
        .get(range.from, range.to);

    return {
        from: range.from,
        to: range.to,
        ...sales,
        ...collections,
    };
}

// ==========================================
// DAILY SALES CHART
// ==========================================

export function getDailySales(from, to, db = getDatabase()) {
    const range = resolveDateRange({
        from,
        to,
    });

    return db
        .prepare(
            `
        SELECT
            bill_date AS date,
            COUNT(*) AS bill_count,
            SUM(total_paise) AS sales_paise
        FROM bills
        WHERE bill_status = 'ACTIVE'
        AND bill_date BETWEEN ? AND ?
        GROUP BY bill_date
        ORDER BY bill_date
    `,
        )
        .all(range.from, range.to);
}

// ==========================================
// DAILY PAYMENT COLLECTIONS
// ==========================================

export function getDailyCollections(from, to, db = getDatabase()) {
    const range = resolveDateRange({
        from,
        to,
    });

    return db
        .prepare(
            `
        SELECT
            p.payment_date AS date,
            SUM(p.cash_paise) AS cash_paise,
            SUM(p.upi_paise) AS upi_paise,
            SUM(p.amount_paise) AS received_paise
        FROM payments p
        JOIN bills b ON b.id = p.bill_id
        WHERE b.bill_status = 'ACTIVE'
        AND p.payment_date BETWEEN ? AND ?
        GROUP BY p.payment_date
        ORDER BY p.payment_date
    `,
        )
        .all(range.from, range.to);
}

// ==========================================
// CATEGORY-WISE SALES
// ==========================================

export function getCategorySales(from, to, db = getDatabase()) {
    const range = resolveDateRange({
        from,
        to,
    });

    const rows = db
        .prepare(
            `
        SELECT
            i.category,
            COUNT(*) AS item_count,
            SUM(i.base_amount_paise) AS subtotal_paise,
            SUM(i.making_charges_paise)
                AS making_charges_paise,
            SUM(i.total_paise) AS gross_paise
        FROM bill_items i
        JOIN bills b ON b.id = i.bill_id
        WHERE b.bill_status = 'ACTIVE'
        AND b.bill_date BETWEEN ? AND ?
        GROUP BY i.category
    `,
        )
        .all(range.from, range.to);

    return ["Gold", "Silver", "Utensils"].map(
        (category) =>
            rows.find((row) => row.category === category) ?? {
                category,
                item_count: 0,
                subtotal_paise: 0,
                making_charges_paise: 0,
                gross_paise: 0,
            },
    );
}

// ==========================================
// COMPLETE SALES REPORT
// ==========================================

export function getSalesReport(query = {}, db = getDatabase()) {
    const { from, to } = resolveDateRange(query);

    return {
        summary: getSalesSummary(from, to, db),
        dailySales: getDailySales(from, to, db),
        dailyCollections: getDailyCollections(from, to, db),
        categorySales: getCategorySales(from, to, db),
    };
}

// ==========================================
// DASHBOARD STATISTICS
// ==========================================

export function getDashboard(db = getDatabase()) {
    const today = getTodayISO();

    const monthStart = `${today.slice(0, 7)}-01`;

    const weekDate = new Date(`${today}T00:00:00Z`);

    weekDate.setUTCDate(weekDate.getUTCDate() - 6);

    const weekStart = weekDate.toISOString().slice(0, 10);

    const outstanding = db
        .prepare(
            `
        SELECT
            COUNT(*) AS pending_bills,
            COUNT(DISTINCT customer_id)
                AS credit_customers,
            COALESCE(SUM(balance_paise), 0)
                AS total_due_paise
        FROM pending_udhar
    `,
        )
        .get();

    const customerCount = db
        .prepare(
            `
        SELECT COUNT(*) AS count
        FROM customers
        WHERE is_active = 1
    `,
        )
        .get().count;

    const recentBills = db
        .prepare(
            `
        SELECT
            id,
            bill_number,
            bill_date,
            customer_name,
            total_paise,
            paid_paise,
            balance_paise,
            payment_status,
            bill_status
        FROM bills
        ORDER BY id DESC
        LIMIT 5
    `,
        )
        .all();

    const salesRows = getDailySales(weekStart, today, db);

    const weeklySales = [];

    for (let index = 0; index < 7; index++) {
        const date = new Date(`${weekStart}T00:00:00Z`);

        date.setUTCDate(date.getUTCDate() + index);

        const key = date.toISOString().slice(0, 10);

        weeklySales.push(
            salesRows.find((row) => row.date === key) ?? {
                date: key,
                bill_count: 0,
                sales_paise: 0,
            },
        );
    }

    return {
        date: today,

        today: getSalesSummary(today, today, db),

        month: getSalesSummary(monthStart, today, db),

        outstanding,

        customerCount,

        recentBills,

        weeklySales,

        categorySales: getCategorySales(monthStart, today, db),
    };
}
