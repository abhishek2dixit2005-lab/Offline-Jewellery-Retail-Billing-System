import { requireLogin } from "../core/auth.js";
import { billingAPI, customerAPI } from "../core/api.js";
import { CATEGORIES, APP_LIMITS } from "../config/shop-config.js";
import { calculateBill, calculateItem } from "../core/calculations.js";
import { validateBill } from "../core/validation.js";
import { formatCurrency, getTodayISO, generateRequestId } from "../core/utils.js";
import { renderSidebar } from "../components/sidebar.js";
import { renderNavbar } from "../components/navbar.js";
import { showToast } from "../components/toast.js";
import { confirmModal } from "../components/modal.js";
const $ = (id) => document.getElementById(id);
let requestId,
    selected = null,
    customers = [],
    busy = false,
    uncertain = false,
    frozen = null,
    previewVersion = 0;
const value = (id) => $(id).value.trim();
const money = (id) => value(id) || "0";
function field(label, key, options = {}) {
    const wrap = document.createElement("label");
    wrap.className = "form-group";
    wrap.textContent = label;
    const el = document.createElement(options.select ? "select" : "input");
    el.dataset.key = key;
    if (!options.select) {
        el.value = options.value ?? "";
        el.inputMode = options.mode ?? "text";
        if (options.max) el.maxLength = options.max;
    }
    wrap.append(el);
    return wrap;
}
function option(select, v, label = v) {
    select.add(new Option(label, v));
}
function addItem() {
    if ($("items").children.length >= APP_LIMITS.maxItemsPerBill) return;
    const row = document.createElement("section");
    row.className = "card";
    row.style.marginBottom = "12px";
    const head = document.createElement("div");
    head.className = "page-header";
    const title = document.createElement("strong");
    title.className = "item-title";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-outline";
    remove.textContent = "Remove";
    head.append(title, remove);
    row.append(head);
    const grid = document.createElement("div");
    grid.className = "payment-fields";
    grid.append(
        field("Category", "category", { select: true }),
        field("Item name / वस्तु", "itemName", { max: 120 }),
        field("Quantity / Weight", "quantity", { value: "1", mode: "decimal" }),
        field("Unit", "unit", { select: true }),
        field("Rate (₹)", "rate", { mode: "decimal" }),
        field("Making charges (₹)", "makingCharges", { value: "0", mode: "decimal" }),
    );
    grid.append(
        field("Purity / शुद्धता", "purity", { select: true }),
        field("Gross weight (g)", "grossWeight", { mode: "decimal" }),
        field("Stone weight (g)", "stoneWeight", { mode: "decimal", value: "0" }),
        field("HUID (optional)", "huid", { max: 6 }),
    );
    const net = document.createElement("p");
    net.className = "net-weight";
    row.append(grid, net);
    const total = document.createElement("p");
    total.className = "line-total";
    row.append(total);
    const category = row.querySelector("[data-key=category]"),
        unit = row.querySelector("[data-key=unit]"),
        making = row.querySelector("[data-key=makingCharges]");
    for (const c of CATEGORIES) option(category, c.id, c.label + " / " + c.hindiLabel);
    const get = (k) => row.querySelector("[data-key=" + k + "]");
    function units() {
        const c = CATEGORIES.find((c) => c.id === category.value);
        unit.replaceChildren();
        for (const u of c.units) option(unit, u);
        making.disabled = !c.makingChargesAllowed;
        if (making.disabled) making.value = "0";
        const p = get("purity");
        p.replaceChildren(new Option("Not specified", ""));
        for (const v of category.value === "Gold"
            ? ["24K", "23K", "22K", "20K", "18K", "14K", "9K"]
            : category.value === "Silver"
              ? ["999", "990", "970", "925", "900", "800"]
              : [])
            option(p, v);
        for (const k of ["purity", "grossWeight", "stoneWeight", "huid"]) {
            const e = get(k);
            e.parentElement.hidden = making.disabled;
            e.disabled = making.disabled;
            if (k !== "purity") e.value = k === "stoneWeight" ? "0" : "";
        }
        syncWeight(row);
    }
    category.addEventListener("change", () => {
        units();
        refresh();
    });
    units();
    unit.addEventListener("change", () => {
        syncWeight(row);
        refresh();
    });
    remove.onclick = () => {
        if ($("items").children.length > 1) {
            row.remove();
            refresh();
        }
    };
    $("items").append(row);
    refresh();
}
function syncWeight(row) {
    const g = (k) => row.querySelector("[data-key=" + k + "]");
    const gross = g("grossWeight").value.trim();
    const weighted =
        g("category").value !== "Utensils" &&
        ["Gram", "Kg", "Tola"].includes(g("unit").value) &&
        gross !== "";
    g("quantity").readOnly = weighted;
    const net = Number(gross) - Number(g("stoneWeight").value || 0);
    if (weighted && Number.isFinite(net) && net > 0)
        g("quantity").value = (
            net / (g("unit").value === "Kg" ? 1000 : g("unit").value === "Tola" ? 11.6638 : 1)
        ).toFixed(3);
    row.querySelector(".net-weight").textContent =
        gross && g("category").value !== "Utensils"
            ? net > 0
                ? "Net weight: " + net.toFixed(3) + " g"
                : "Invalid net weight"
            : "";
}
function rawItem(row) {
    return Object.fromEntries(
        [...row.querySelectorAll("[data-key]")].map((el) => [el.dataset.key, el.value.trim()]),
    );
}
function payload() {
    return {
        requestId,
        billDate: value("date"),
        customer: {
            ...(selected ? { id: selected.id } : {}),
            name: value("name"),
            phone: value("phone"),
            address: value("address"),
        },
        items: [...$("items").children].map(rawItem),
        discount: money("discount"),
        cash: money("cash"),
        upi: money("upi"),
        remarks: value("remarks"),
        upiReference: value("reference"),
    };
}
function refresh() {
    if (busy || uncertain) return;
    const rows = [...$("items").children];
    rows.forEach((row, i) => {
        syncWeight(row);
        row.querySelector(".item-title").textContent = `Item ${i + 1}`;
        row.querySelector("button").disabled = rows.length === 1;
        try {
            row.querySelector(".line-total").textContent =
                "Line total: " + formatCurrency(calculateItem(rawItem(row)).totalPaise);
        } catch {
            row.querySelector(".line-total").textContent = "Enter valid item details";
        }
    });
    $("add").disabled = rows.length >= APP_LIMITS.maxItemsPerBill;
    const p = payload();
    let calculation;
    try {
        calculation = calculateBill({ ...p, cash: 0, upi: 0 });
    } catch {}
    for (const [id, key] of [
        ["subtotal", "subtotalPaise"],
        ["making", "makingChargesPaise"],
        ["total", "totalPaise"],
    ])
        $(id).textContent = calculation ? formatCurrency(calculation[key]) : "—";
    for (const id of ["paid", "balance", "status"]) $(id).textContent = "—";
    try {
        const c = calculateBill(p);
        $("paid").textContent = formatCurrency(c.paidPaise);
        $("balance").textContent = formatCurrency(c.balancePaise);
        $("status").textContent = c.paymentStatus + " · " + c.paymentMode;
    } catch {}
    const v = validateBill(p);
    $("validation").textContent = v.valid ? "Ready to save" : v.errors.join(" · ");
    $("save").disabled = !v.valid;
}
async function preview() {
    const version = ++previewVersion;
    $("number").textContent = "Loading…";
    try {
        const r = await billingAPI.nextNumber(value("date"));
        if (version !== previewVersion) return;
        $("number").textContent =
            typeof r === "string"
                ? r
                : (r.number ?? r.billNumber ?? r.nextNumber ?? r.bill_number ?? "Assigned on save");
    } catch {
        if (version === previewVersion) $("number").textContent = "Assigned on save";
    }
}
async function search() {
    const button = $("find");
    button.disabled = true;
    try {
        const r = await customerAPI.list({ search: value("search"), page: 1, limit: 25 });
        const list = Array.isArray(r) ? r : (r.customers ?? r.rows ?? r.items ?? r.data);
        if (!Array.isArray(list)) throw Error("Customer list response not recognized");
        customers = list;
        $("customer-select").replaceChildren(new Option("New / walk-in customer", ""));
        for (const c of customers)
            if (c.id && c.is_active !== 0)
                option($("customer-select"), String(c.id), `${c.name} ${c.phone || ""}`);
        if (selected) {
            if (!customers.some((c) => c.id === selected.id)) {
                customers.push(selected);
                option($("customer-select"), String(selected.id), selected.name);
            }
            $("customer-select").value = String(selected.id);
        }
        showToast(`${list.length} customer records found`, "info");
    } catch (e) {
        showToast(e.message, "error");
    } finally {
        button.disabled = false;
    }
}
function selectCustomer() {
    selected = customers.find((c) => String(c.id) === $("customer-select").value) || null;
    for (const key of ["name", "phone", "address"]) {
        $(key).value = selected?.[key] ?? "";
        $(key).readOnly = !!selected;
    }
    refresh();
}
function startNew() {
    requestId = generateRequestId();
    selected = null;
    customers = [];
    uncertain = false;
    frozen = null;
    busy = false;
    HTMLFormElement.prototype.reset.call($("bill-form"));
    $("customer-select").replaceChildren(new Option("New / walk-in customer", ""));
    for (const key of ["name", "phone", "address"]) $(key).readOnly = false;
    $("date").value = getTodayISO();
    $("date").max = getTodayISO();
    $("items").replaceChildren();
    $("fields").disabled = false;
    for (const el of $("fields").querySelectorAll("input,select,textarea,button"))
        el.disabled = false;
    $("bill-form").hidden = false;
    $("saved").hidden = true;
    $("message").textContent = "Enter bill details. Number is finalized on save.";
    $("save").textContent = "Save Bill";
    addItem();
    preview();
}
async function save(e) {
    e.preventDefault();
    if (busy) return;
    const p = uncertain ? frozen : payload();
    const v = validateBill(p);
    if (!v.valid) {
        showToast(v.errors.join(" · "), "error");
        return;
    }
    busy = true;
    $("save").disabled = true;
    try {
        if (
            !uncertain &&
            !(await confirmModal({
                title: "Save bill?",
                message: `Total: ${formatCurrency(v.data.totalPaise)}\nUdhar: ${formatCurrency(v.data.balancePaise)}`,
                confirmText: "Save Bill",
            }))
        )
            return;
        frozen = p;
        $("fields").disabled = true;
        const r = await billingAPI.create(p);
        const bill = r?.bill ?? r;
        const id = bill?.id ?? bill?.billId ?? bill?.bill_id ?? r?.billId;
        const number = bill?.bill_number ?? bill?.billNumber ?? bill?.number ?? r?.billNumber;
        $("saved-number").textContent = number
            ? `Bill number: ${number}`
            : "Server confirmed bill saved. Check Bill History for its number.";
        $("receipt").hidden = !id;
        if (id) $("receipt").href = "/receipt.html?id=" + encodeURIComponent(id);
        $("bill-form").hidden = true;
        $("saved").hidden = false;
        $("message").textContent = "Bill saved successfully.";
        uncertain = false;
        frozen = null;
        showToast("Bill saved successfully", "success");
    } catch (err) {
        uncertain = true;
        $("message").textContent =
            "Save not confirmed: " +
            err.message +
            ". Retry the identical request or check bill history before creating another bill.";
        $("fields").disabled = false;
        for (const el of $("fields").querySelectorAll("input,select,textarea,button"))
            el.disabled = true;
        $("save").disabled = false;
        $("save").textContent = "Retry same bill";
        showToast(err.message, "error");
    } finally {
        busy = false;
        if (!uncertain && !$("bill-form").hidden) {
            $("fields").disabled = false;
            refresh();
        }
    }
}
try {
    const admin = await requireLogin();
    if (admin) {
        const sidebar = renderSidebar();
        renderNavbar({ title: "Create Bill", admin, sidebar });
        $("bill-form").addEventListener("input", refresh);
        $("date").addEventListener("change", preview);
        $("add").onclick = addItem;
        $("find").onclick = search;
        $("customer-select").onchange = selectCustomer;
        $("bill-form").onsubmit = save;
        $("reset").onclick = async () => {
            if (
                !busy &&
                !uncertain &&
                (await confirmModal({
                    title: "Clear bill?",
                    message: "Unsaved entries will be discarded.",
                    confirmText: "Clear",
                }))
            )
                startNew();
        };
        $("new").onclick = startNew;
        window.addEventListener("beforeunload", (e) => {
            if (uncertain || busy) {
                e.preventDefault();
                e.returnValue = "";
            }
        });
        startNew();
    }
} catch (e) {
    $("message").textContent = e.message;
    showToast(e.message, "error");
}
