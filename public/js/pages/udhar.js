import { mountLedger, downloadCSV } from "../components/ledger.js";
import { requireLogin } from "../core/auth.js";
import * as api from "../core/api.js";
import {
    formatCurrency,
    getTodayISO,
    generateRequestId,
    formatDate,
    formatDateTime,
} from "../core/utils.js";
import { validateUdharPayment } from "../core/validation.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderNavbar } from "../components/navbar.js";
const $ = (id) => document.getElementById(id),
    val = (id) => $(id).value.trim();
const pick = (o, ...ks) => ks.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);
const money = (n) => (Number.isSafeInteger(n) && n >= 0 ? formatCurrency(n) : "Unavailable");
const payment = api.paymentAPI ?? api.paymentsAPI ?? {};
const billing = api.billingAPI ?? {};
function call(a, ks, ...args) {
    const k = ks.find((k) => typeof a[k] === "function");
    if (!k) throw Error("API method missing: " + ks.join("/"));
    return a[k](...args);
}
function list(r, k) {
    const a = Array.isArray(r) ? r : (r?.[k] ?? r?.rows ?? r?.items ?? r?.data);
    if (!Array.isArray(a)) throw Error("Unexpected " + k + " response");
    return a;
}
function row(parent, values) {
    const tr = parent.insertRow();
    for (const v of values) {
        const td = tr.insertCell();
        if (v instanceof Node) td.append(v);
        else td.textContent = v ?? "—";
    }
}
function btn(t, f) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn btn-outline";
    b.textContent = t;
    b.onclick = f;
    return b;
}
function link(id) {
    const a = document.createElement("a");
    a.textContent = "Receipt";
    a.href = "/payment-receipt.html?id=" + encodeURIComponent(id);
    return a;
}
function fail(e) {
    $("message").textContent = e.message;
}
let page = 1,
    loading = false,
    busy = false,
    selected = null,
    frozen = null,
    requestId = null;
async function load() {
    if (loading) return;
    loading = true;
    $("prev").disabled = $("next").disabled = true;
    $("rows").replaceChildren();
    $("message").textContent = "Loading…";
    try {
        const query = { search: val("search"), page, limit: 25 };
        const names = [
            "pending",
            "listPending",
            "pendingBills",
            "getPending",
            "getPendingBills",
            "listOutstanding",
            "getOutstanding",
            "udhar",
        ];
        let r;
        if (names.some((k) => typeof payment[k] === "function"))
            r = await call(payment, names, query);
        else if (names.some((k) => typeof billing[k] === "function"))
            r = await call(billing, names, query);
        else throw Error("Pending bills API method missing; check core/api.js");
        const rows = list(r, "bills");
        for (const b of rows) {
            const id = pick(b, "id", "bill_id", "billId");
            const due = pick(b, "balance_paise", "balancePaise");
            if (!Number.isSafeInteger(due) || due <= 0) continue;
            const actions = document.createElement("div");
            actions.append(
                btn("Receive", () => open(id)),
                btn("Payments", () => history(id).catch(fail)),
            );
            row($("rows"), [
                pick(b, "bill_number", "billNumber"),
                pick(b, "customer_name", "customerName"),
                money(pick(b, "total_paise", "totalPaise")),
                money(pick(b, "paid_paise", "paidPaise")),
                money(due),
                actions,
            ]);
        }
        const total = pick(
            r.summary ?? r,
            "total_due_paise",
            "totalDuePaise",
            "totalOutstandingPaise",
            "total_outstanding_paise",
            "total_balance_paise",
            "totalBalancePaise",
        );
        $("total").textContent = money(total);
        $("page").textContent = "Page " + page;
        $("prev").disabled = page === 1;
        $("next").disabled = rows.length < 25;
        $("message").textContent = rows.length ? "Pending bills loaded" : "No pending bills found";
    } catch (e) {
        fail(e);
    } finally {
        loading = false;
    }
}
let historyPage = 1,
    historyVersion = 0,
    historyRows = [];
async function history(id) {
    if (id !== undefined) {
        const b = await billing.get(id);
        $("history-search").value = b.bill_number;
        historyPage = 1;
    }
    const version = ++historyVersion;
    try {
        const r = await api.api.get("/payments/history", {
            search: val("history-search"),
            from: val("history-from"),
            to: val("history-to"),
            page: historyPage,
            limit: 25,
        });
        if (version !== historyVersion) return;
        historyRows = r.payments;
        $("payments").replaceChildren();
        for (const p of r.payments)
            row($("payments"), [
                p.payment_number,
                formatDate(p.payment_date),
                formatDateTime(p.recorded_at),
                p.bill_number,
                p.customer_name,
                money(p.cash_paise),
                money(p.upi_paise),
                money(p.amount_paise),
                money(p.balance_before_paise),
                money(p.balance_after_paise),
                link(p.id),
            ]);
        $("received").textContent = money(r.totalReceivedPaise);
        $("history-page").textContent = "Page " + historyPage;
        $("history-prev").disabled = historyPage <= 1;
        $("history-next").disabled = historyPage >= r.pagination.totalPages;
        $("history-message").textContent = r.payments.length
            ? "Saved udhar payments"
            : "No udhar payments found";
    } catch (e) {
        if (version === historyVersion) $("history-message").textContent = e.message;
    }
}
$("history-filter").onreset = () =>
    setTimeout(() => {
        historyPage = 1;
        history();
    }, 0);
$("history-export").onclick = () =>
    downloadCSV(
        [
            "Receipt",
            "Date",
            "Recorded (IST)",
            "Bill",
            "Customer",
            "Cash INR",
            "UPI INR",
            "Received INR",
            "Previous due INR",
            "Remaining INR",
        ],
        historyRows.map((p) => [
            p.payment_number,
            p.payment_date,
            formatDateTime(p.recorded_at),
            p.bill_number,
            p.customer_name,
            p.cash_paise / 100,
            p.upi_paise / 100,
            p.amount_paise / 100,
            p.balance_before_paise / 100,
            p.balance_after_paise / 100,
        ]),
        "udhar-payments.csv",
    );
$("history-filter").onsubmit = (e) => {
    e.preventDefault();
    historyPage = 1;
    history();
};
$("history-prev").onclick = () => {
    if (historyPage > 1) {
        historyPage--;
        history();
    }
};
$("history-next").onclick = () => {
    historyPage++;
    history();
};
async function open(id) {
    if (busy || frozen) return;
    try {
        const r = await call(billing, ["getById", "get", "detail", "getBill"], id);
        const b = r.bill ?? r;
        selected = {
            id: Number(id),
            bill_status: pick(b, "bill_status", "billStatus"),
            bill_date: pick(b, "bill_date", "billDate"),
            total_paise: pick(b, "total_paise", "totalPaise"),
            cash_paid_paise: pick(b, "cash_paid_paise", "cashPaidPaise"),
            upi_paid_paise: pick(b, "upi_paid_paise", "upiPaidPaise"),
        };
        requestId = generateRequestId();
        HTMLFormElement.prototype.reset.call($("payment-form"));
        $("date").value = getTodayISO();
        $("date").max = getTodayISO();
        $("date").min = selected.bill_date;
        $("selected").textContent =
            pick(b, "bill_number", "billNumber") + " · " + pick(b, "customer_name", "customerName");
        $("fields").disabled = false;
        $("save").disabled = false;
        $("save").textContent = "Receive payment";
        $("saved-payment").hidden = true;
        $("collection").hidden = false;
        preview();
    } catch (e) {
        fail(e);
    }
}
function payload() {
    return {
        billId: selected.id,
        requestId,
        paymentDate: val("date"),
        cash: val("cash") || "0",
        upi: val("upi") || "0",
        remarks: val("remarks"),
        upiReference: val("reference"),
    };
}
function preview() {
    if (!selected || frozen) return;
    const v = validateUdharPayment(payload(), selected);
    $("balance").textContent = v.valid
        ? "After payment: " + money(v.data.balanceAfterPaise)
        : v.errors.join(" · ");
    $("save").disabled = !v.valid;
}
$("payment-form").oninput = preview;
$("payment-form").onsubmit = async (e) => {
    e.preventDefault();
    if (busy || !selected) return;
    const p = frozen ?? payload();
    const v = validateUdharPayment(p, selected);
    if (!v.valid) {
        fail(Error(v.errors.join(" · ")));
        return;
    }
    if (!frozen && !window.confirm("Receive " + money(v.data.amountPaise) + "?")) return;
    busy = true;
    frozen = p;
    $("fields").disabled = true;
    $("save").disabled = true;
    $("close").disabled = true;
    try {
        const r = await call(
            payment,
            ["create", "receive", "receivePayment", "addPayment", "recordPayment"],
            p,
        );
        const saved = r.payment ?? r;
        const id = pick(saved, "id", "paymentId", "payment_id") ?? r.paymentId;
        $("message").textContent =
            "Payment saved. " +
            (pick(saved, "payment_number", "paymentNumber") ?? "Check payment history.");
        if (!id) throw Error("Missing saved payment ID");
        $("receipt-link").href = link(id).href;
        $("saved-message").textContent =
            saved.payment_number +
            " | Received: " +
            money(saved.amount_paise) +
            " | Remaining: " +
            money(saved.balance_after_paise);
        $("saved-payment").hidden = false;
        $("collection").hidden = true;
        frozen = null;
        selected = null;
        page = 1;
        historyPage = 1;
        $("history-search").value = "";
        await load();
        await history();
        $("saved-payment").scrollIntoView({ block: "center" });
    } catch (e) {
        fail(
            Error(
                "Payment not confirmed: " +
                    e.message +
                    ". Retry the identical request; check history before making another payment.",
            ),
        );
        $("save").textContent = "Retry same payment";
        $("save").disabled = false;
    } finally {
        busy = false;
        $("close").disabled = !!frozen;
    }
};
$("close").onclick = () => {
    if (!busy && !frozen) {
        $("collection").hidden = true;
        selected = null;
    }
};
$("filters").onsubmit = (e) => {
    e.preventDefault();
    page = 1;
    load();
};
$("prev").onclick = () => {
    if (!loading && page > 1) {
        page--;
        load();
    }
};
$("next").onclick = () => {
    if (!loading) {
        page++;
        load();
    }
};
try {
    const admin = await requireLogin();
    if (admin) {
        renderNavbar({ title: "Udhar Khata", admin, sidebar: renderSidebar() });
        await load();
        await history();
        mountLedger($("settled-ledger"), { kind: "settled" });
    }
} catch (e) {
    fail(e);
}
