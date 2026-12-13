import { mountLedger } from "../components/ledger.js";
import { requireLogin } from "../core/auth.js";
import { billingAPI, customerAPI } from "../core/api.js";
import { formatCurrency, formatDate, createCSV } from "../core/utils.js";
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
import { validateCustomer } from "../core/validation.js";
let editing = null,
    saving = false;
function filters() {
    return { search: val("search") };
}
function amounts(c) {
    return [
        money(pick(c, "total_purchase_paise", "totalPurchasePaise")),
        money(pick(c, "total_paid_paise", "totalPaidPaise")),
        money(pick(c, "total_due_paise", "totalDuePaise")),
    ];
}
async function profile(c) {
    try {
        const r = await method(customerAPI, ["getById", "get", "detail", "getCustomer"], c.id);
        const d = r.customer ?? r;
        $("profile-name").textContent = d.name ?? c.name;
        $("profile-info").textContent = [d.phone, d.address, d.notes, ...amounts({ ...c, ...d })]
            .filter(Boolean)
            .join(" · ");
        $("purchase").href =
            "/history.html?search=" + encodeURIComponent(d.phone || d.name || c.name);
        $("profile").hidden = false;
        mountLedger($("customer-ledger"), { customerId: c.id });
    } catch (e) {
        fail(e);
    }
}
function edit(c = null) {
    editing = c;
    $("edit-title").textContent = c ? "Edit customer" : "Add customer";
    for (const k of ["name", "phone", "address", "notes"]) $(k).value = c?.[k] ?? "";
    $("edit-error").textContent = "";
    $("editor").showModal();
}
async function load() {
    if (busy) return;
    busy = true;
    $("rows").replaceChildren();
    $("message").textContent = "Loading customers…";
    try {
        const r = await method(customerAPI, ["list", "getAll"], { ...query, page, limit });
        rows = unpack(r, "customers");
        for (const c of rows) {
            const tr = node("tr");
            [c.name, c.phone, ...amounts(c)].forEach((v) => cell(tr, v));
            const a = node("div");
            if (c.id)
                a.append(
                    button("Profile", () => profile(c)),
                    button("Edit", async () => {
                        try {
                            const r = await method(
                                customerAPI,
                                ["getById", "get", "detail", "getCustomer"],
                                c.id,
                            );
                            edit({ ...c, ...(r.customer ?? r) });
                        } catch (e) {
                            fail(e);
                        }
                    }),
                );
            cell(tr, a);
            $("rows").append(tr);
        }
        pagination(r);
        $("message").textContent = rows.length
            ? rows.length + " customers on this page"
            : "No customers found";
    } catch (e) {
        fail(e);
    } finally {
        busy = false;
    }
}
$("edit").onsubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    const v = validateCustomer(
        Object.fromEntries(["name", "phone", "address", "notes"].map((k) => [k, val(k)])),
    );
    if (!v.valid) {
        $("edit-error").textContent = v.errors.join(" · ");
        return;
    }
    const { id, ...data } = v.data;
    saving = true;
    $("save").disabled = true;
    try {
        if (editing) await method(customerAPI, ["update", "updateCustomer"], editing.id, data);
        else await method(customerAPI, ["create", "createCustomer"], data);
        $("editor").close();
        showToast("Customer saved", "success");
        $("profile").hidden = true;
        await load();
    } catch (e) {
        $("edit-error").textContent =
            e.message + " — check customer list before retrying an unconfirmed save.";
    } finally {
        saving = false;
        $("save").disabled = false;
    }
};
$("close").onclick = () => {
    if (!saving) $("editor").close();
};
$("editor").oncancel = (e) => {
    if (saving) e.preventDefault();
};
try {
    const admin = await requireLogin();
    if (admin) {
        renderNavbar({ title: "Customers", admin, sidebar: renderSidebar() });
        $("add").onclick = () => edit();
        query = filters();
        wire();
        await load();
    }
} catch (e) {
    fail(e);
}
