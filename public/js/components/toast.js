export function showToast(message, type = "info", duration = 4500) {
    if (!["info", "success", "warning", "error"].includes(type)) type = "info";
    let container = document.querySelector(".toast-container");
    if (!container) {
        container = document.createElement("div");
        container.className = "toast-container";
        document.body.append(container);
    }
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    const text = document.createElement("span");
    text.className = "toast-message";
    text.textContent = String(message);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "icon-btn";
    close.textContent = "×";
    close.setAttribute("aria-label", "Dismiss notification");
    let timer;
    const dismiss = () => {
        clearTimeout(timer);
        toast.remove();
    };
    close.onclick = dismiss;
    toast.append(text, close);
    container.append(toast);
    if (duration > 0 && type !== "error") timer = setTimeout(dismiss, duration);
    return dismiss;
}
