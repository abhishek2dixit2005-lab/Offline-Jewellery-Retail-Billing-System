import { requireLogin } from "../core/auth.js";
import { billingAPI } from "../core/api.js";
import { formatCurrency, formatQuantity, formatDate, amountInWords } from "../core/utils.js";
const $ = (id) => document.getElementById(id);
const pick = (o, ...keys) => keys.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);
function el(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = String(text);
    if (cls) n.className = cls;
    return n;
}
function integer(o, ...keys) {
    const v = pick(o, ...keys);
    if (!Number.isSafeInteger(v) || v < 0)
        throw Error("Missing or invalid receipt field: " + keys[0]);
    return v;
}
function text(o, ...keys) {
    return String(pick(o, ...keys) ?? "");
}
function required(o, ...keys) {
    const v = text(o, ...keys);
    if (!v.trim()) throw Error("Missing receipt field: " + keys[0]);
    return v;
}
function snapshot(b) {
    let s = pick(b, "shop_snapshot", "shopSnapshot");
    if (typeof s === "string") s = JSON.parse(s);
    if (!s || typeof s !== "object") throw Error("Saved shop snapshot missing");
    return s.shop ?? s;
}
function normalize(r) {
    const b = r.bill ?? r;
    const items = r.items ?? b.items ?? r.billItems ?? b.bill_items;
    if (!Array.isArray(items) || !items.length) throw Error("Saved bill items missing");
    const shop = snapshot(b);
    const total = integer(b, "total_paise", "totalPaise"),
        cash = integer(b, "initial_cash_paise", "initialCashPaise"),
        upi = integer(b, "initial_upi_paise", "initialUpiPaise"),
        subtotal = integer(b, "subtotal_paise", "subtotalPaise"),
        making = integer(b, "making_charges_paise", "makingChargesPaise"),
        discount = integer(b, "discount_paise", "discountPaise");
    if (total !== subtotal + making - discount || cash + upi > total)
        throw Error("Saved bill totals inconsistent");
    const lines = items.map((i) => ({
        name: required(i, "item_name", "itemName"),
        purity: text(i, "purity"),
        huid: text(i, "huid"),
        gross: pick(i, "gross_weight_milli"),
        stone: pick(i, "stone_weight_milli"),
        net: pick(i, "net_weight_milli"),
        category: required(i, "category"),
        quantity: integer(i, "quantity_milli", "quantityMilli"),
        unit: required(i, "unit"),
        rate: integer(i, "rate_paise", "ratePaise"),
        base: integer(i, "base_amount_paise", "baseAmountPaise"),
        making: integer(i, "making_charges_paise", "makingChargesPaise"),
        total: integer(i, "total_paise", "totalPaise"),
    }));
    if (
        lines.some((i) => i.total !== i.base + i.making) ||
        lines.reduce((s, i) => s + i.base, 0) !== subtotal ||
        lines.reduce((s, i) => s + i.making, 0) !== making
    )
        throw Error("Saved item totals inconsistent");
    return {
        shop,
        number: required(b, "bill_number", "billNumber"),
        date: required(b, "bill_date", "billDate"),
        name: required(b, "customer_name", "customerName"),
        phone: text(b, "customer_phone", "customerPhone"),
        address: text(b, "customer_address", "customerAddress"),
        remarks: text(b, "remarks"),
        status: required(b, "bill_status", "billStatus"),
        total,
        cash,
        upi,
        subtotal,
        making,
        discount,
        balance: total - cash - upi,
        lines,
    };
}
function pair(parent, label, value) {
    const row = el("div", undefined, "receipt-pair");
    row.append(el("span", label), el("strong", value));
    parent.append(row);
}
function copy(b, label) {
    const c = el("article", undefined, "receipt-copy");
    c.append(el("div", label, "receipt-copy-label"));
    const h = el("header", undefined, "receipt-header");
    const logo = document.createElement("img");
    logo.src = "/assets/images/receipt-logo.svg";
    logo.alt = "Demo diamond";
    logo.className = "receipt-logo";
    h.append(logo);
    h.append(
        el("h1", required(b.shop, "name").toUpperCase()),
        el("h2", text(b.shop, "hindiName")),
        el("div", text(b.shop, "owner")),
        el("div", text(b.shop, "address")),
        el("div", "Mob: " + [b.shop.phone, b.shop.secondaryPhone].filter(Boolean).join(" | ")),
        el("h2", "CASH / CREDIT MEMO — नकद / उधार पर्ची"),
    );
    c.append(h);
    if (b.status === "CANCELLED") c.append(el("p", "CANCELLED / रद्द — NOT VALID", "cancelled"));
    const meta = el("div", undefined, "receipt-meta");
    for (const [k, v] of [
        ["Bill No. / बिल नं.", b.number],
        ["Date / दिनांक", formatDate(b.date)],
        ["Customer / ग्राहक", b.name],
        ["Mobile / मोबाइल", b.phone || "—"],
        ["Address / पता", b.address || "—"],
    ])
        meta.append(el("div", k + ": " + v));
    c.append(meta);
    const table = el("table", undefined, "receipt-table");
    const head = el("thead"),
        hr = el("tr");
    for (const k of [
        "#",
        "Item / वस्तु",
        "Qty / वजन",
        "Rate / दर",
        "Making / मजदूरी",
        "Amount / राशि",
    ])
        hr.append(el("th", k));
    head.append(hr);
    table.append(head);
    const body = el("tbody");
    b.lines.forEach((i, n) => {
        const tr = el("tr");
        for (const v of [
            n + 1,
            [
                i.name + " (" + i.category + ")",
                i.purity ? "Purity: " + i.purity : "",
                i.gross != null
                    ? "Gross: " +
                      i.gross / 1000 +
                      " g; Stone: " +
                      i.stone / 1000 +
                      " g; Net: " +
                      i.net / 1000 +
                      " g"
                    : "",
                i.huid ? "HUID: " + i.huid : "",
            ]
                .filter(Boolean)
                .join(" | "),
            formatQuantity(i.quantity, i.unit),
            formatCurrency(i.rate),
            formatCurrency(i.making),
            formatCurrency(i.total),
        ])
            tr.append(el("td", v));
        body.append(tr);
    });
    table.append(body);
    c.append(table);
    const totals = el("div", undefined, "receipt-totals");
    for (const [k, v] of [
        ["Subtotal / उप-योग", b.subtotal],
        ["Making / मजदूरी", b.making],
        ["Discount / छूट", b.discount],
        ["Total / कुल", b.total],
        ["Cash / नकद", b.cash],
        ["UPI", b.upi],
        ["Received / प्राप्त", b.cash + b.upi],
        ["Original Udhar / मूल उधार", b.balance],
    ])
        pair(totals, k, formatCurrency(v));
    c.append(
        totals,
        el("p", "Amount in words: " + amountInWords(b.total)),
        el(
            "p",
            "Payment at issue / बिल बनाते समय: " +
                (b.balance === 0
                    ? "PAID / भुगतान पूर्ण"
                    : b.cash + b.upi === 0
                      ? "UNPAID / उधार"
                      : "PARTIAL / आंशिक"),
        ),
    );
    if (b.remarks) c.append(el("p", "Remarks / टिप्पणी: " + b.remarks));
    const sig = el("div", undefined, "receipt-signatures");
    sig.append(
        el("span", "Customer / ग्राहक हस्ताक्षर"),
        el("span", "Authorised / अधिकृत हस्ताक्षर"),
    );
    c.append(
        sig,
        el(
            "div",
            [text(b.shop, "receiptFooter"), text(b.shop, "receiptFooterHindi")]
                .filter(Boolean)
                .join(" · "),
            "receipt-footer",
        ),
    );
    return c;
}
async function load() {
    $("print").disabled = true;
    $("receipt").replaceChildren();
    $("message").textContent = "Loading saved bill…";
    try {
        const id = new URLSearchParams(location.search).get("id");
        if (!id || !/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1)
            throw Error("Invalid bill ID");
        const admin = await requireLogin();
        if (!admin) return;
        const getter =
            billingAPI.getById ?? billingAPI.get ?? billingAPI.detail ?? billingAPI.getBill;
        if (typeof getter !== "function")
            throw Error("Billing API detail method not found; check core/api.js");
        const b = normalize(await getter.call(billingAPI, Number(id)));
        const a = copy(b, "CUSTOMER COPY / ग्राहक प्रति"),
            s = copy(b, "SHOP COPY / दुकान प्रति");
        const sheet = el("section", undefined, "receipt-sheet");
        sheet.append(a, el("hr", undefined, "cut-line"), s);
        $("receipt").append(sheet);
        await document.fonts.ready;
        await Promise.all(
            [...document.querySelectorAll(".receipt-logo")].map((img) => img.decode()),
        ); // measure at fixed A4 content width, not viewport width
        sheet.classList.remove("long-receipt");
        document.title = b.number + " | Demo Receipt";
        $("message").textContent =
            "Saved bill — original payment details. Later udhar payments have separate receipts.";
        $("print").disabled = false;
    } catch (e) {
        $("message").textContent = "Unable to load receipt: " + e.message;
    }
}
$("print").onclick = () => window.print();
$("reload").onclick = load;
await load();
