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
const settings = api.settingsAPI ?? api.settingAPI ?? {};
const backups = api.backupAPI ?? api.backupsAPI ?? {};
const fields = [
    "name",
    "hindiName",
    "owner",
    "phone",
    "secondaryPhone",
    "address",
    "receiptFooter",
    "receiptFooterHindi",
    "gstin",
];
let shop = null;
async function loadShop() {
    const r = await call(settings, ["getShop", "getShopSettings", "get", "getAll", "list"]);
    const d = r.data ?? r;
    shop = d.shop ?? d.settings?.shop ?? d;
    if (typeof shop.name !== "string" || typeof shop.owner !== "string")
        throw Error("Unexpected shop settings response");
    for (const k of fields) $(k).value = shop[k] ?? "";
    $("gstEnabled").checked = !!shop.gstEnabled;
    $("fields").disabled = false;
    $("save").disabled = false;
    $("message").textContent = "Shop profile loaded.";
}
$("shop-form").onsubmit = async (e) => {
    e.preventDefault();
    if (!shop) return;
    const next = { ...shop };
    for (const k of fields) next[k] = $(k).value.trim();
    next.gstEnabled = $("gstEnabled").checked;
    next.gstin = next.gstin.toUpperCase();
    if (!next.name || !next.owner || !next.address || !next.phone) {
        $("message").textContent = "Required shop details missing.";
        return;
    }
    if (next.gstEnabled && !/^[0-9A-Z]{15}$/.test(next.gstin)) {
        $("message").textContent = "Enter a valid 15-character GSTIN.";
        return;
    }
    if (!next.gstEnabled) next.gstin = "";
    next.phoneLink = next.phone.replace(/[^+0-9]/g, "");
    if (!window.confirm("Save shop profile for future bills?")) return;
    $("save").disabled = true;
    $("fields").disabled = true;
    try {
        await call(settings, ["updateShop", "saveShop", "updateShopSettings", "setShop"], next);
        await loadShop();
        $("message").textContent = "Shop settings saved and reloaded.";
    } catch (e) {
        $("message").textContent = "Save not confirmed: " + e.message;
    } finally {
        $("fields").disabled = false;
        $("save").disabled = false;
    }
};
async function list() {
    const r = await call(backups, ["list", "listBackups", "getAll"]);
    const a = Array.isArray(r) ? r : (r.backups ?? r.files ?? r.data);
    if (!Array.isArray(a)) throw Error("Unexpected backup list response");
    $("backups").replaceChildren();
    for (const b of a) {
        const name = pick(b, "filename", "fileName", "name");
        const button = document.createElement("button");
        button.textContent = "Download";
        button.type = "button";
        button.disabled = !name;
        button.onclick = async () => {
            try {
                const fn = ["download", "downloadBackup", "downloadUrl", "getDownloadUrl"].find(
                    (k) => typeof backups[k] === "function",
                );
                if (!fn) throw Error("Download API missing; use the local backups folder.");
                const result = await backups[fn](name);
                if (result instanceof Blob) {
                    const u = URL.createObjectURL(result);
                    const a = document.createElement("a");
                    a.href = u;
                    a.download = name;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(u), 1000);
                } else if (typeof result === "string") {
                    const u = new URL(result, location.origin);
                    if (u.origin !== location.origin) throw Error("Unexpected download origin");
                    location.assign(u.href);
                } else
                    $("backup-message").textContent =
                        "Download requested; check browser downloads.";
            } catch (e) {
                $("backup-message").textContent = e.message;
            }
        };
        const actions = document.createElement("div");
        actions.append(button);
        const verify = document.createElement("button");
        verify.type = "button";
        verify.textContent = "Verify";
        verify.disabled = !name;
        verify.onclick = async () => {
            verify.disabled = true;
            try {
                const r = await api.apiRequest("/backups/" + encodeURIComponent(name) + "/verify");
                $("backup-message").textContent =
                    "Verified: " +
                    name +
                    " | Bills: " +
                    r.counts.bills +
                    " | Payments: " +
                    r.counts.payments +
                    " | Customers: " +
                    r.counts.customers;
            } catch (e) {
                $("backup-message").textContent = "Verification failed: " + e.message;
            } finally {
                verify.disabled = false;
            }
        };
        actions.append(" ", verify);
        row($("backups"), [
            name,
            pick(b, "createdAt", "created_at", "date"),
            pick(b, "size", "sizeBytes", "size_bytes"),
            actions,
        ]);
    }
    $("backup-message").textContent = a.length ? "Backup list loaded." : "No backups found.";
}
$("refresh").onclick = () => list().catch((e) => ($("backup-message").textContent = e.message));
$("backup").onclick = async () => {
    $("backup").disabled = true;
    try {
        await call(backups, ["create", "createBackup", "backup"]);
        await list();
        $("backup-message").textContent =
            "Backup created; check list and copy to separate storage.";
    } catch (e) {
        $("backup-message").textContent = "Backup not confirmed: " + e.message;
    } finally {
        $("backup").disabled = false;
    }
};
try {
    const admin = await requireLogin();
    if (admin) {
        renderNavbar({ title: "Settings", admin, sidebar: renderSidebar() });
        $("backup").disabled = $("refresh").disabled = false;
        $("reset-fields").disabled = false;
        await Promise.all([
            loadShop().catch((e) => ($("message").textContent = e.message)),
            list().catch((e) => ($("backup-message").textContent = e.message)),
        ]);
    }
} catch (e) {
    $("message").textContent = e.message;
}

$("reset-business").onsubmit = async (e) => {
    e.preventDefault();
    if ($("reset-confirm").value !== "RESET" || !$("reset-testing").checked) return;
    if (
        !window.confirm(
            "Permanently delete ALL business records? Only proceed if every record is test data.",
        )
    )
        return;
    if (
        !window.confirm(
            "Final confirmation: reset all bills, customers, payments and document counters?",
        )
    )
        return;
    const password = $("reset-password").value;
    $("reset-password").value = "";
    $("reset-fields").disabled = true;
    try {
        const r = await api.apiRequest("/settings/reset-business", {
            method: "POST",
            body: { password, confirmation: "RESET", testingOnly: true },
            timeout: 120000,
        });
        $("reset-message").textContent = "Reset complete. Backup: " + r.backup;
        HTMLFormElement.prototype.reset.call($("reset-business"));
        await list();
    } catch (e) {
        $("reset-message").textContent =
            "Reset not confirmed: " + e.message + " Check dashboard and backups before retrying.";
    } finally {
        $("reset-fields").disabled = false;
    }
};
