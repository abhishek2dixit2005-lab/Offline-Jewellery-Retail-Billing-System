import { requireLogin } from "../core/auth.js";
import * as api from "../core/api.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderNavbar } from "../components/navbar.js";
const $ = (id) => document.getElementById(id);
const pick = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);
function call(a, keys, ...args) {
    const k = keys.find((k) => typeof a[k] === "function");
    if (!k) throw Error("API method missing: " + keys.join("/"));
    return a[k](...args);
}
function row(parent, values) {
    const tr = parent.insertRow();
    for (const v of values) {
        const td = tr.insertCell();
        if (v instanceof Node) td.append(v);
        else td.textContent = v ?? "Unavailable";
    }
}
import { formatCurrency, getTodayISO, createCSV } from "../core/utils.js";
import { validateDateRange } from "../core/validation.js";
const reports = api.reportAPI ?? api.reportsAPI ?? {};
const money = (n) => (Number.isSafeInteger(n) && n >= 0 ? formatCurrency(n) : "Unavailable");
let csvRows = [],
    range = "",
    busy = false;
const sales = [
    "totalSalesPaise",
    "total_sales_paise",
    "salesPaise",
    "sales_paise",
    "total_paise",
    "totalPaise",
    "netSalesPaise",
    "net_sales_paise",
];
const cash = [
    "cashPaise",
    "cash_paise",
    "cashReceivedPaise",
    "cash_received_paise",
    "totalCashPaise",
    "total_cash_paise",
    "cashCollectedPaise",
    "cash_collected_paise",
];
const upi = [
    "upiPaise",
    "upi_paise",
    "upiReceivedPaise",
    "upi_received_paise",
    "totalUpiPaise",
    "total_upi_paise",
    "upiCollectedPaise",
    "upi_collected_paise",
];
async function load() {
    if (busy) return;
    const q = { from: $("from").value, to: $("to").value };
    const v = validateDateRange(q.from, q.to);
    if (!v.valid) {
        $("message").textContent = v.errors.join(" · ");
        return;
    }
    busy = true;
    $("load").disabled = true;
    $("export").disabled = true;
    $("summary").replaceChildren();
    $("categories").replaceChildren();
    csvRows = [];
    try {
        const r = await call(
            reports,
            [
                "summary",
                "sales",
                "getSalesReport",
                "salesReport",
                "getSummary",
                "range",
                "getReport",
            ],
            q,
        );
        const d = r.data ?? r;
        const s = d.sales ?? d.summary ?? d;
        const c = d.collections ?? d.payments ?? s;
        const out = (await reports.dashboard()).outstanding;
        const rows = [
            ["Sales", money(pick(s, ...sales))],
            ["Cash collected", money(pick(c, ...cash))],
            ["UPI collected", money(pick(c, ...upi))],
            ["Total received", money(pick(c, "received_paise"))],
            ["Udhar recovered (included in received)", money(pick(c, "udhar_recovered_paise"))],
            [
                "Current outstanding",
                money(
                    typeof out === "number"
                        ? out
                        : pick(
                              out ?? d,
                              "total_due_paise",
                              "totalDuePaise",
                              "totalOutstandingPaise",
                              "total_outstanding_paise",
                              "balancePaise",
                          ),
                ),
            ],
        ];
        for (const x of rows) {
            row($("summary"), x);
            csvRows.push(x);
        }
        let cats = d.categorySales ?? d.categories;
        if (!Array.isArray(cats)) {
            const keys = ["categories", "categorySales", "categoryReport", "getCategoryReport"];
            if (keys.some((k) => typeof reports[k] === "function")) {
                const result = await call(reports, keys, q);
                cats = Array.isArray(result)
                    ? result
                    : (result.categories ?? result.rows ?? result.categorySales);
            }
        }
        if (Array.isArray(cats))
            for (const x of cats) {
                const r = [
                    x.category,
                    money(
                        pick(
                            x,
                            ...sales,
                            "amount_paise",
                            "amountPaise",
                            "gross_paise",
                            "grossPaise",
                        ),
                    ),
                ];
                row($("categories"), r);
                csvRows.push(r);
            }
        else row($("categories"), ["Unavailable", "Unavailable"]);
        range = q.from + "_" + q.to;
        $("export").disabled = false;
        $("message").textContent =
            "Report for " + q.from + " to " + q.to + ". Missing fields are marked Unavailable.";
    } catch (e) {
        $("message").textContent = e.message;
    } finally {
        busy = false;
        $("load").disabled = false;
    }
}
$("filters").onsubmit = (e) => {
    e.preventDefault();
    load();
};
function preset(month) {
    const d = getTodayISO();
    $("from").value = month ? d.slice(0, 7) + "-01" : d;
    $("to").value = d;
    load();
}
$("today").onclick = () => preset(false);
$("month").onclick = () => preset(true);
$("export").onclick = () => {
    const u = URL.createObjectURL(
        new Blob([createCSV(["Metric / Category", "Amount"], csvRows)], {
            type: "text/csv;charset=utf-8",
        }),
    );
    const a = document.createElement("a");
    a.href = u;
    a.download = "report-" + range + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
};
try {
    const admin = await requireLogin();
    if (admin) {
        renderNavbar({ title: "Reports", admin, sidebar: renderSidebar() });
        for (const id of ["load", "today", "month"]) $(id).disabled = false;
        preset(true);
    }
} catch (e) {
    $("message").textContent = e.message;
}
