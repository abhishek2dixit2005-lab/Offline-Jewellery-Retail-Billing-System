import { requireLogin } from "../core/auth.js";
import { reportAPI } from "../core/api.js";
import { formatCurrency, formatDate, getStatusLabel, getStatusClass } from "../core/utils.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderNavbar } from "../components/navbar.js";
import { showToast } from "../components/toast.js";
const $ = (id) => document.getElementById(id);
const charts = {};
// Accept snake_case SQLite aliases and camelCase service fields; never invent missing values.
function number(obj, ...keys) {
    for (const key of keys) {
        const v = obj?.[key];
        if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
    }
    return null;
}
const money = (v) => (v === null ? "Unavailable" : formatCurrency(v));
function metric(id, obj, keys) {
    $(id).textContent = money(number(obj, ...keys));
}
const salesKeys = [
    "totalSalesPaise",
    "total_sales_paise",
    "salesPaise",
    "sales_paise",
    "total_paise",
    "totalPaise",
    "total_amount_paise",
    "totalAmountPaise",
    "sales_total_paise",
    "net_sales_paise",
    "netSalesPaise",
    "total_sales",
    "totalSales",
];
const cashKeys = [
    "cashPaise",
    "cash_paise",
    "cashReceivedPaise",
    "cash_received_paise",
    "cash_collected_paise",
    "cashCollectedPaise",
    "total_cash_paise",
    "totalCashPaise",
    "cash_paid_paise",
    "cashPaidPaise",
];
const upiKeys = [
    "upiPaise",
    "upi_paise",
    "upiReceivedPaise",
    "upi_received_paise",
    "upi_collected_paise",
    "upiCollectedPaise",
    "total_upi_paise",
    "totalUpiPaise",
    "upi_paid_paise",
    "upiPaidPaise",
];
function chart(id, rows, labels, values, type) {
    charts[id]?.destroy();
    delete charts[id];
    const note = $(id + "-note");
    if (!Array.isArray(rows) || !rows.length || values.some((v) => v === null)) {
        note.textContent = "No chart data available.";
        return;
    }
    if (!globalThis.Chart) {
        note.textContent = "Chart.js could not load.";
        return;
    }
    if (values.every((v) => v === 0)) {
        note.textContent = "No sales recorded for this period.";
        return;
    }
    note.textContent = labels.map((l, i) => `${l}: ${money(values[i])}`).join(" · ");
    charts[id] = new Chart($(id), {
        type,
        data: {
            labels,
            datasets: [
                {
                    label: "Sales (₹)",
                    data: values.map((v) => v / 100),
                    backgroundColor:
                        type === "doughnut" ? ["#D4AF37", "#94A3B8", "#101B2D"] : "#101B2D",
                    borderRadius: 4,
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: type === "doughnut" } },
            ...(type === "bar" ? { scales: { y: { beginAtZero: true } } } : {}),
        },
    });
}
function recent(rows) {
    const body = $("recent");
    body.replaceChildren();
    if (!Array.isArray(rows) || !rows.length) {
        const tr = body.insertRow();
        const td = tr.insertCell();
        td.colSpan = 5;
        td.textContent = "No recent bills available.";
        return;
    }
    for (const bill of rows) {
        const tr = body.insertRow();
        for (const value of [
            bill.bill_number ?? bill.billNumber ?? "—",
            formatDate(bill.bill_date ?? bill.billDate),
            bill.customer_name ?? bill.customerName ?? "—",
            money(number(bill, "total_paise", "totalPaise")),
        ]) {
            tr.insertCell().textContent = value;
        }
        tr.cells[3].className = "numeric";
        const status =
            bill.bill_status === "CANCELLED" || bill.billStatus === "CANCELLED"
                ? "CANCELLED"
                : (bill.payment_status ?? bill.paymentStatus);
        const badge = document.createElement("span");
        badge.className = "status-badge " + getStatusClass(status);
        badge.textContent = getStatusLabel(status);
        tr.insertCell().append(badge);
    }
}
async function refresh() {
    const button = $("refresh");
    button.disabled = true;
    $("dashboard-status").textContent = "Loading business data…";
    try {
        const d = await reportAPI.dashboard();
        const today = d.today ?? {},
            month = d.month ?? {},
            outstanding = d.outstanding ?? {};
        $("dashboard-date").textContent = d.date ? formatDate(d.date) : "Business dashboard";
        metric("sales", today, salesKeys);
        metric("cash", today.collections ?? today, cashKeys);
        metric("upi", today.collections ?? today, upiKeys);
        $("due").textContent = money(
            typeof outstanding === "number"
                ? outstanding
                : number(
                      outstanding,
                      "total_due_paise",
                      "totalDuePaise",
                      "balance_paise",
                      "balancePaise",
                      "total_balance_paise",
                      "totalBalancePaise",
                      "outstanding_paise",
                      "outstandingPaise",
                      "pending_paise",
                      "pendingPaise",
                      "due_paise",
                      "duePaise",
                      "total_outstanding_paise",
                      "totalOutstandingPaise",
                  ),
        );
        metric("month", month, salesKeys);
        $("customers").textContent =
            typeof d.customerCount === "number" ? String(d.customerCount) : "Unavailable";
        const weekly = Array.isArray(d.weeklySales) ? d.weeklySales : [];
        chart(
            "weekly",
            weekly,
            weekly.map((r) => r.date ?? r.bill_date ?? r.billDate ?? r.day ?? "—"),
            weekly.map((r) => number(r, ...salesKeys)),
            "bar",
        );
        const categories = Array.isArray(d.categorySales) ? d.categorySales : [];
        chart(
            "category",
            categories,
            categories.map((r) => r.category ?? "—"),
            categories.map((r) =>
                number(r, ...salesKeys, "amount_paise", "amountPaise", "gross_paise", "grossPaise"),
            ),
            "doughnut",
        );
        recent(d.recentBills);
        $("dashboard-status").textContent = [...document.querySelectorAll(".stat-value")].some(
            (el) => el.textContent === "Unavailable",
        )
            ? "Some report fields are unavailable. Check the dashboard API response."
            : "Business data updated.";
    } catch (e) {
        $("dashboard-status").textContent = "Could not refresh data: " + e.message;
        showToast(e.message, "error");
    } finally {
        button.disabled = false;
    }
}
try {
    const admin = await requireLogin();
    if (admin) {
        const sidebar = renderSidebar();
        renderNavbar({ title: "Dashboard", admin, sidebar });
        $("refresh").addEventListener("click", refresh);
        await refresh();
    }
} catch (e) {
    $("dashboard-status").textContent = e.message;
    showToast(e.message, "error");
}
