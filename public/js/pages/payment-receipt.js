import { requireLogin } from "../core/auth.js";
import * as api from "../core/api.js";
import { formatCurrency, formatDate, amountInWords } from "../core/utils.js";
const $ = (id) => document.getElementById(id),
    pick = (o, ...ks) => ks.map((k) => o?.[k]).find((v) => v !== undefined && v !== null);
function el(tag, t, cls) {
    const n = document.createElement(tag);
    if (t !== undefined) n.textContent = t;
    if (cls) n.className = cls;
    return n;
}
function req(o, ...ks) {
    const v = pick(o, ...ks);
    if (v === undefined || v === "") throw Error("Missing " + ks[0]);
    return v;
}
function amt(o, ...ks) {
    const v = req(o, ...ks);
    if (!Number.isSafeInteger(v) || v < 0) throw Error("Invalid " + ks[0]);
    return v;
}
function call(a, ks, ...args) {
    const k = ks.find((k) => typeof a?.[k] === "function");
    if (!k) throw Error("API method missing: " + ks.join("/"));
    return a[k](...args);
}
function copy(p, b, s, label) {
    const c = el("article", undefined, "receipt-copy");
    c.append(el("div", label, "receipt-copy-label"));
    const h = el("header", undefined, "receipt-header");
    const logo = document.createElement("img");
    logo.src = "/assets/images/receipt-logo.svg";
    logo.alt = "Demo diamond";
    logo.className = "receipt-logo";
    h.append(logo);
    for (const [tag, t] of [
        ["h1", req(s, "name").toUpperCase()],
        ["h2", s.hindiName],
        ["div", s.owner],
        ["div", s.address],
        ["div", "Mob: " + [s.phone, s.secondaryPhone].filter(Boolean).join(" | ")],
        ["h2", "PAYMENT RECEIPT / उधार जमा रसीद"],
    ])
        if (t) h.append(el(tag, t));
    c.append(h);
    const meta = el("div", undefined, "receipt-meta");
    for (const [k, v] of [
        ["Receipt / रसीद नं.", req(p, "payment_number", "paymentNumber")],
        ["Date / दिनांक", formatDate(req(p, "payment_date", "paymentDate"))],
        ["Bill / बिल नं.", req(b, "bill_number", "billNumber")],
        ["Customer / ग्राहक", req(b, "customer_name", "customerName")],
        ["Mobile / मोबाइल", pick(b, "customer_phone", "customerPhone") ?? "—"],
    ])
        meta.append(el("div", k + ": " + v));
    c.append(meta);
    const cash = amt(p, "cash_paise", "cashPaise"),
        upi = amt(p, "upi_paise", "upiPaise"),
        before = amt(p, "balance_before_paise", "balanceBeforePaise"),
        after = amt(p, "balance_after_paise", "balanceAfterPaise"),
        total = amt(p, "amount_paise", "amountPaise");
    if (cash + upi !== total || before - total !== after || total <= 0)
        throw Error("Payment totals inconsistent");
    const totals = el("div", undefined, "receipt-totals");
    for (const [k, v] of [
        ["Previous balance / पिछला उधार", before],
        ["Cash / नकद", cash],
        ["UPI", upi],
        ["Received / प्राप्त", total],
        ["Remaining / शेष उधार", after],
    ]) {
        const r = el("div", undefined, "receipt-pair");
        r.append(el("span", k), el("strong", formatCurrency(v)));
        totals.append(r);
    }
    c.append(totals, el("p", amountInWords(total)));
    for (const [k, v] of [
        ["UPI reference", pick(p, "upi_reference", "upiReference")],
        ["Remarks / टिप्पणी", p.remarks],
    ])
        if (v) c.append(el("p", k + ": " + v));
    const sig = el("div", undefined, "receipt-signatures");
    sig.append(
        el("span", "Customer / ग्राहक हस्ताक्षर"),
        el("span", "Authorised / अधिकृत हस्ताक्षर"),
    );
    c.append(sig, el("div", "Thank You! / धन्यवाद!", "receipt-footer"));
    return c;
}
async function load() {
    $("print").disabled = true;
    $("receipt").replaceChildren();
    try {
        const id = Number(new URLSearchParams(location.search).get("id"));
        if (!Number.isSafeInteger(id) || id < 1) throw Error("Invalid payment ID");
        if (!(await requireLogin())) return;
        const r = await call(
            api.paymentAPI ?? api.paymentsAPI,
            ["getById", "get", "detail", "getPayment", "getReceipt"],
            id,
        );
        const p = r.payment ?? r;
        if (req(p, "payment_type", "paymentType") !== "UDHAR") throw Error("Not an udhar payment");
        let b = r.bill ?? p.bill;
        if (!b || !pick(b, "shop_snapshot", "shopSnapshot")) {
            const br = await call(
                api.billingAPI,
                ["getById", "get", "detail", "getBill"],
                req(p, "bill_id", "billId"),
            );
            b = br.bill ?? br;
        }
        let s = req(b, "shop_snapshot", "shopSnapshot");
        if (typeof s === "string") s = JSON.parse(s);
        s = s.shop ?? s;
        const sheet = el("section", undefined, "receipt-sheet");
        const a = copy(p, b, s, "CUSTOMER COPY / ग्राहक प्रति"),
            z = copy(p, b, s, "SHOP COPY / दुकान प्रति");
        sheet.append(a, el("hr", undefined, "cut-line"), z);
        $("receipt").append(sheet);
        await document.fonts.ready;
        await Promise.all(
            [...document.querySelectorAll(".receipt-logo")].map((img) => img.decode()),
        );
        sheet.classList.remove("long-receipt");
        document.title = req(p, "payment_number", "paymentNumber");
        $("message").textContent = "Saved payment receipt. Balance shown as of this payment.";
        $("print").disabled = false;
    } catch (e) {
        $("message").textContent = "Unable to load receipt: " + e.message;
    }
}
$("print").onclick = () => window.print();
$("reload").onclick = load;
await load();
