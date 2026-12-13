const pages = [
    ["Dashboard", "dashboard.html", "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"],
    ["Create Bill", "billing.html", "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6"],
    ["Bill History", "history.html", "M4 12a8 8 0 1 0 3-6 M4 4v6h6 M12 7v5l3 2"],
    ["Customers", "customers.html", "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2"],
    ["Udhar Khata", "udhar.html", "M4 4h16v16H4z M8 4v16 M11 9h6 M11 13h6"],
    ["Reports", "reports.html", "M3 3v18h18 M7 17v-5 M12 17V8 M17 17V5"],
    ["Settings", "settings.html", "M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6"],
];
export function renderSidebar(target = "#sidebar") {
    const host = typeof target === "string" ? document.querySelector(target) : target;
    if (!host) throw new Error("Sidebar container missing");
    host.classList.add("sidebar");
    host.id ||= "sidebar";
    const current = location.pathname.split("/").pop();
    host.innerHTML = `<a class="brand" href="/dashboard.html"><img src="/assets/images/logo.svg" alt="Demo Jewellers &amp; Utensils"></a><nav class="sidebar-nav" aria-label="Main navigation">${pages.map(([label, url, icon]) => `<a class="nav-link${current === url ? " active" : ""}" href="/${url}"${current === url ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>${label}</a>`).join("")}</nav><div class="sidebar-footer">Local billing system · v1.0</div>`;
    let overlay = document.querySelector(".sidebar-overlay");
    if (!overlay) {
        overlay = document.createElement("button");
        overlay.type = "button";
        overlay.className = "sidebar-overlay";
        overlay.setAttribute("aria-label", "Close navigation");
        document.body.append(overlay);
    }
    const media = matchMedia("(max-width:900px)");
    function setOpen(open) {
        const mobile = media.matches;
        host.classList.toggle("is-open", mobile && open);
        overlay.classList.toggle("is-open", mobile && open);
        host.inert = mobile && !open;
        document
            .querySelector(".menu-toggle")
            ?.setAttribute("aria-expanded", String(mobile && open));
    }
    overlay.onclick = () => {
        setOpen(false);
        document.querySelector(".menu-toggle")?.focus();
    };
    host.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            setOpen(false);
            document.querySelector(".menu-toggle")?.focus();
        }
    });
    media.addEventListener("change", () => setOpen(false));
    setOpen(false);
    return {
        toggle: () => setOpen(!host.classList.contains("is-open")),
        close: () => setOpen(false),
    };
}
