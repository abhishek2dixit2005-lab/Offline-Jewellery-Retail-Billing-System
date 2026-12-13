import { login, redirectIfAuthenticated } from "../core/auth.js";
const form = document.querySelector("#login-form"),
    button = document.querySelector("#login-button"),
    password = document.querySelector("#password"),
    toggle = document.querySelector("#toggle-password"),
    error = document.querySelector("#login-error");
function showError(message) {
    error.textContent = message;
    error.hidden = false;
}
toggle.addEventListener("click", () => {
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    toggle.textContent = visible ? "Hide password" : "Show password";
    toggle.setAttribute("aria-pressed", String(visible));
});
form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    error.hidden = true;
    button.disabled = true;
    button.textContent = "Signing in…";
    try {
        await login(document.querySelector("#username").value.trim(), password.value);
        password.value = "";
        location.replace("/dashboard.html");
    } catch (e) {
        showError(e.message);
        password.focus();
    } finally {
        button.disabled = false;
        button.textContent = "Secure Login";
    }
});
redirectIfAuthenticated().catch((e) => showError(e.message));
