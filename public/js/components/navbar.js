import { logout, getCurrentAdmin } from "../core/auth.js";
import { showToast } from "./toast.js";
import { confirmModal } from "./modal.js";
export function renderNavbar({
    title = "Dashboard",
    admin = getCurrentAdmin(),
    sidebar = null,
    target = "#navbar",
} = {}) {
    const host = typeof target === "string" ? document.querySelector(target) : target;
    if (!host) throw new Error("Navbar container missing");
    host.classList.add("navbar");
    host.innerHTML =
        '<div class="actions"><button type="button" class="btn btn-outline menu-toggle" aria-label="Toggle navigation" aria-controls="sidebar" aria-expanded="false">☰</button><span class="navbar-title"></span></div><div class="navbar-user"><span class="avatar" aria-hidden="true"></span><span class="user-name"></span><button type="button" class="btn btn-outline logout-btn">Logout</button></div>';
    host.querySelector(".navbar-title").textContent = title;
    const name = admin?.fullName || "Administrator";
    host.querySelector(".user-name").textContent = name;
    host.querySelector(".avatar").textContent = name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0]?.toUpperCase() || "")
        .join("");
    host.querySelector(".menu-toggle").onclick = () => sidebar?.toggle();
    const button = host.querySelector(".logout-btn");
    button.onclick = async () => {
        button.disabled = true;
        try {
            if (
                await confirmModal({
                    title: "Logout",
                    message: "Do you want to end your session?",
                    confirmText: "Logout",
                })
            )
                await logout();
        } catch (e) {
            showToast(e.message, "error");
        } finally {
            button.disabled = false;
        }
    };
    return host;
}
