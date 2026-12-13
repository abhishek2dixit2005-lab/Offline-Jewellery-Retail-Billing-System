import { api } from "../core/api.js";
import { formatCurrency, formatDate, formatDateTime, createCSV } from "../core/utils.js";
export function downloadCSV(headers, rows, name) {
    const u = URL.createObjectURL(
        new Blob([createCSV(headers, rows)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = u;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
}
export function mountLedger(root, options = {}) {
    root.innerHTML = `<h2>${options.kind === "settled" ? "Settled credit bills / चुकता खाते" : "Transaction ledger / लेन-देन"}</h2><form class="table-toolbar"><label>Type <select name="kind"><option value="all">All transactions</option><option value="sale">Sales bills</option><option value="udhar">Udhar receipts</option><option value="pending">Pending bills</option><option value="settled">Settled credit bills</option></select></label><label>Search <input name="search" placeholder="Name / mobile / bill / receipt"></label><label>From <input name="from" type="date"></label><label>To <input name="to" type="date"></label><button class="btn btn-primary">Search</button><button type="reset" class="btn btn-outline">Clear</button></form><p data-summary role="status"></p><div class="table-wrap"><table><thead><tr>${["Type", "Receipt / Bill", "Original bill", "Date", "Recorded (IST)", "Customer", "Sale", "Cash", "UPI", "Received", "Previous due / bill total", "Due after transaction", "Current due", "Current status", "Actions"].map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody></tbody></table></div><div class="pagination"><button type="button" data-prev class="btn btn-outline">Previous</button><span data-page></span><button type="button" data-next class="btn btn-outline">Next</button><button type="button" data-export class="btn btn-outline">Export page CSV</button></div>`;
    const q = (s) => root.querySelector(s),
        form = q("form"),
        kind = form.elements.kind;
    kind.value = options.kind || "all";
    if (options.kind) kind.disabled = true;
    let page = 1,
        version = 0,
        rows = [];
    const money = formatCurrency;
    const values = (r) => [
        r.kind === "sale" ? "Sale" : "Udhar payment",
        r.document_number,
        r.bill_number,
        formatDate(r.transaction_date),
        formatDateTime(r.recorded_at),
        r.customer_name,
        money(r.sales),
        money(r.cash_paise),
        money(r.upi_paise),
        money(r.cash_paise + r.upi_paise),
        money(r.balance_before),
        money(r.balance_after),
        money(r.current_due),
        r.bill_status === "CANCELLED" ? "CANCELLED" : r.payment_status,
    ];
    const link = (label, url) => {
        const a = document.createElement("a");
        a.className = "btn btn-outline";
        a.textContent = label;
        a.href = url;
        return a;
    };
    async function load() {
        const token = ++version;
        rows = [];
        q("tbody").replaceChildren();
        q("[data-export]").disabled = q("[data-prev]").disabled = q("[data-next]").disabled = true;
        q("[data-summary]").textContent = "Loading…";
        try {
            const params = {
                ...Object.fromEntries(new FormData(form)),
                kind: kind.value,
                page,
                limit: 25,
                ...options,
            };
            const r = await api.get("/payments/transactions", params);
            if (token !== version || !root.contains(form)) return;
            rows = r.rows;
            for (const x of rows) {
                const tr = q("tbody").insertRow();
                for (const v of values(x)) tr.insertCell().textContent = v;
                const td = tr.insertCell();
                td.append(
                    link(
                        "View / Print",
                        `/${x.kind === "sale" ? "receipt" : "payment-receipt"}.html?id=${encodeURIComponent(x.document_id)}`,
                    ),
                );
                if (x.kind === "udhar")
                    td.append(
                        link("Original bill", `/receipt.html?id=${encodeURIComponent(x.bill_id)}`),
                    );
                const a = document.createElement("button");
                a.type = "button";
                a.className = "btn btn-outline";
                a.textContent = "Bill ledger";
                a.onclick = () => {
                    form.elements.search.value = x.bill_number;
                    kind.value = options.kind || "all";
                    page = 1;
                    load();
                };
                td.append(a);
            }
            const s = r.summary;
            q("[data-summary]").textContent =
                `Matching records: ${s.total} | Sales: ${money(s.sales)} | Cash: ${money(s.cash)} | UPI: ${money(s.upi)} | Received: ${money(s.cash + s.upi)} | Udhar recovered: ${money(s.recovered)} (included in received). Totals reflect selected transaction filters.`;
            q("[data-page]").textContent = `Page ${page} / ${Math.max(1, r.pagination.totalPages)}`;
            q("[data-prev]").disabled = page <= 1;
            q("[data-next]").disabled = page >= r.pagination.totalPages;
            q("[data-export]").disabled = !rows.length;
        } catch (e) {
            if (token === version) q("[data-summary]").textContent = e.message;
        }
    }
    form.onsubmit = (e) => {
        e.preventDefault();
        page = 1;
        load();
    };
    form.onreset = () =>
        setTimeout(() => {
            kind.value = options.kind || "all";
            page = 1;
            load();
        }, 0);
    kind.onchange = () => {
        page = 1;
        load();
    };
    q("[data-prev]").onclick = () => {
        if (page > 1) {
            page--;
            load();
        }
    };
    q("[data-next]").onclick = () => {
        page++;
        load();
    };
    q("[data-export]").onclick = () =>
        downloadCSV(
            [
                "Type",
                "Document",
                "Original bill",
                "Date",
                "Recorded (IST)",
                "Customer",
                "Sale",
                "Cash",
                "UPI",
                "Received",
                "Previous due / bill total",
                "Due after",
                "Current due",
                "Status",
            ],
            rows.map(values),
            "transaction-ledger.csv",
        );
    load();
}
