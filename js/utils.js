export function showToast(message) {
    if (!message) return
    const toast = document.createElement("div")
    toast.classList.add("toast")
    toast.textContent = message
    document.body.appendChild(toast)
    setTimeout(() => toast.remove(), 3000)
}