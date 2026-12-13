import { mountLedger } from "../components/ledger.js";
import { requireLogin } from "../core/auth.js";
import { billingAPI, customerAPI } from "../core/api.js";
import { formatCurrency, formatDate, formatDateTime, createCSV } from "../core/utils.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderNavbar } from "../components/navbar.js";
import { showToast } from "../components/toast.js";
import { confirmModal } from "../components/modal.js";
const $ = (id) => document.getElementById(id),
    val = (id) => $(id).value.trim();
const pick = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);
const money = (v) => (Number.isSafeInteger(v) && v >= 0 ? formatCurrency(v) : "Unavailable");
const node = (tag, t) => {
    const n = document.createElement(tag);
    if (t !== undefined) n.textContent = String(t);
    return n;
};
function button(label, fn) {
    const b = node("button", label);
    b.type = "button";
    b.className = "btn btn-outline";
    b.onclick = fn;
    return b;
}
function link(label, url) {
    const a = node("a", label);
    a.className = "btn btn-outline";
    a.href = url;
    return a;
}
function method(api, names, ...args) {
    const k = names.find((k) => typeof api[k] === "function");
    if (!k) throw Error("API method missing: " + names.join("/"));
    return api[k](...args);
}
let page = 1,
    rows = [],
    busy = false,
    query = {};
const limit = 25;
function unpack(r, key) {
    const list = Array.isArray(r) ? r : (r?.[key] ?? r?.rows ?? r?.items ?? r?.data);
    if (!Array.isArray(list)) throw Error("Unrecognized list response");
    return list;
}
function pagination(r) {
    const total = pick(r?.pagination ?? r, "total", "totalCount", "totalRows");
    const pages = pick(r?.pagination ?? r, "totalPages", "pages");
    $("page").textContent = "Page " + page;
    $("prev").disabled = page <= 1;
    $("next").disabled = Number.isFinite(pages)
        ? page >= pages
        : Number.isFinite(total)
          ? page * limit >= total
          : rows.length < limit;
}
function cell(tr, v) {
    const td = node("td");
    if (v instanceof Node) td.append(v);
    else td.textContent = String(v ?? "—");
    tr.append(td);
}
function fail(e) {
    $("message").textContent = e.message;
    showToast(e.message, "error");
}
function wire() {
    $("filters").onsubmit = (e) => {
        e.preventDefault();
        page = 1;
        query = filters();
        load();
    };
    $("filters").onreset = () =>
        setTimeout(() => {
            page = 1;
            query = filters();
            load();
        }, 0);
    $("prev").onclick = () => {
        if (!busy && page > 1) {
            page--;
            load();
        }
    };
    $("next").onclick = () => {
        if (!busy) {
            page++;
            load();
        }
    };
}
function filters() {
    return {
        search: val("search"),
        ...(val("from") ? { from: val("from") } : {}),
        ...(val("to") ? { to: val("to") } : {}),
        ...(val("status") ? { paymentStatus: val("status") } : {}),
    };
}
function values(b) {
    return [
        pick(b, "bill_number", "billNumber"),
        formatDate(pick(b, "bill_date", "billDate")),
        formatDateTime(b.created_at),
        pick(b, "customer_name", "customerName"),
        money(pick(b, "total_paise", "totalPaise")),
        money(pick(b, "paid_paise", "paidPaise")),
        money(pick(b, "balance_paise", "balancePaise")),
        pick(b, "bill_status", "billStatus") === "CANCELLED"
            ? "CANCELLED"
            : pick(b, "payment_status", "paymentStatus"),
    ];
}
async function cancel(b) {
    const reason = window.prompt("Enter cancellation reason (unpaid bills only):");
    if (!reason?.trim()) return;
    if (
        !(await confirmModal({
            title: "Cancel bill?",
            message: "This retains the original record. " + reason,
            confirmText: "Cancel bill",
            danger: true,
        }))
    )
        return;
    try {
        await method(billingAPI, ["cancel", "cancelBill"], b.id, { reason: reason.trim() });
        showToast("Cancellation saved", "success");
        await load();
    } catch (e) {
        fail(e);
    }
}
async function load() {
    if (busy) return;
    busy = true;
    $("export").disabled = true;
    $("rows").replaceChildren();
    $("message").textContent = "Loading bills…";
    try {
        if (query.from && query.to && query.from > query.to) throw Error("Invalid date range");
        const r = await method(billingAPI, ["list", "getAll"], { ...query, page, limit });
        rows = unpack(r, "bills");
        for (const b of rows) {
            const tr = node("tr");
            values(b).forEach((v) => cell(tr, v));
            const actions = node("div");
            if (b.id)
                actions.append(link("Receipt", "/receipt.html?id=" + encodeURIComponent(b.id)));
            if (
                b.id &&
                pick(b, "bill_status", "billStatus") === "ACTIVE" &&
                pick(b, "paid_paise", "paidPaise") === 0
            )
                actions.append(button("Cancel", () => cancel(b)));
            cell(tr, actions);
            $("rows").append(tr);
        }
        pagination(r);
        $("export").disabled = !rows.length;
        $("message").textContent = rows.length
            ? rows.length + " bills on this page"
            : "No bills found";
    } catch (e) {
        rows = [];
        fail(e);
    } finally {
        busy = false;
    }
}
$("export").onclick = () => {
    const blob = new Blob(
        [
            createCSV(
                ["Bill", "Date", "Recorded (IST)", "Customer", "Total", "Paid", "Udhar", "Status"],
                rows.map(values),
            ),
        ],
        { type: "text/csv;charset=utf-8" },
    );
    const url = URL.createObjectURL(blob);
    const a = node("a");
    a.href = url;
    a.download = "bill-history-page-" + page + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
try {
    const admin = await requireLogin();
    if (admin) {
        renderNavbar({ title: "Bill History", admin, sidebar: renderSidebar() });
        $("search").value = new URLSearchParams(location.search).get("search") ?? "";
        query = filters();
        wire();
        await load();
        mountLedger($("ledger"));
    }
} catch (e) {
    fail(e);
}
