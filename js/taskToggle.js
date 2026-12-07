import { animate } from "https://cdn.jsdelivr.net/npm/motion@11.18.2/+esm"

const SPRING = { type: "spring", stiffness: 420, damping: 24 }

// Micro-interactions du bouton d'ouverture du volet (même bibliothèque que la sidebar)
export default function initTaskToggle() {
    const toggle = document.querySelector(".task-toggle")
    const content = document.querySelector(".task-content")
    if (!toggle) return
    const icon = toggle.querySelector(".icon-chevrons")
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)")
    const t = (s) => (reduce.matches ? { duration: 0 } : s)
    const locked = () => toggle.classList.contains("validated")

    toggle.addEventListener("pointerenter", () => !locked() && animate(toggle, { scale: 1.1 }, t(SPRING)))
    toggle.addEventListener("pointerleave", () => animate(toggle, { scale: 1 }, t(SPRING)))
    toggle.addEventListener("pointerdown", () => !locked() && animate(toggle, { scale: 0.92 }, t({ duration: 0.1 })))
    toggle.addEventListener("pointerup", () => !locked() && animate(toggle, { scale: 1.1 }, t(SPRING)))

    // Les chevrons pivotent en ressort quand le volet s'ouvre / se ferme
    // (la classe "open" est gérée par initAccordion et la validation du formulaire)
    let wasOpen = false
    const sync = () => {
        const open = toggle.classList.contains("open")
        toggle.setAttribute("aria-expanded", String(open))
        if (open !== wasOpen) {
            animate(icon, { rotate: open ? 180 : 0 }, t({ type: "spring", stiffness: 260, damping: 20 }))
            wasOpen = open
        }
    }
    new MutationObserver(sync).observe(toggle, { attributes: true, attributeFilter: ["class"] })
    sync()
}
