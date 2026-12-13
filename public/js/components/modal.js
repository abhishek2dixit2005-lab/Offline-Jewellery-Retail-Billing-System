let active = false;
export function confirmModal({
    title = "Confirm action",
    message = "Are you sure?",
    confirmText = "Confirm",
    cancelText = "Cancel",
    danger = false,
} = {}) {
    if (active) return Promise.resolve(false);
    active = true;
    return new Promise((resolve, reject) => {
        const previous = document.activeElement;
        const dialog = document.createElement("dialog");
        dialog.className = "modal";
        dialog.setAttribute("aria-labelledby", "confirm-modal-title");
        dialog.setAttribute("aria-describedby", "confirm-modal-message");
        dialog.innerHTML =
            '<h2 id="confirm-modal-title"></h2><p id="confirm-modal-message"></p><div class="actions"><button type="button" class="btn btn-outline cancel-btn"></button><button type="button" class="btn confirm-btn"></button></div>';
        dialog.querySelector("h2").textContent = title;
        dialog.querySelector("p").textContent = message;
        const cancel = dialog.querySelector(".cancel-btn"),
            confirm = dialog.querySelector(".confirm-btn");
        cancel.textContent = cancelText;
        confirm.textContent = confirmText;
        confirm.classList.add(danger ? "btn-danger" : "btn-primary");
        cancel.onclick = () => dialog.close("cancel");
        confirm.onclick = () => dialog.close("confirm");
        dialog.addEventListener("cancel", (e) => {
            e.preventDefault();
            dialog.close("cancel");
        });
        dialog.addEventListener(
            "close",
            () => {
                const result = dialog.returnValue === "confirm";
                dialog.remove();
                active = false;
                previous?.focus();
                resolve(result);
            },
            { once: true },
        );
        document.body.append(dialog);
        try {
            dialog.showModal();
            cancel.focus();
        } catch (e) {
            dialog.remove();
            active = false;
            reject(e);
        }
    });
}
