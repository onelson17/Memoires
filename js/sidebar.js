import { animate, stagger } from "https://cdn.jsdelivr.net/npm/motion@11.18.2/+esm"

const SPRING = { type: "spring", stiffness: 380, damping: 30, mass: 0.9 }
const SOFT = { type: "spring", stiffness: 500, damping: 40 }

export default function initSidebar() {
    const sidebar = document.getElementById("sidebar")
    const nav = sidebar.querySelector(".navigation")
    const indicator = nav.querySelector(".nav-indicator")
    const hover = nav.querySelector(".nav-hover")
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const mobile = window.matchMedia("(max-width: 700px)")

    const spring = (s) => (reduceMotion.matches ? { duration: 0 } : s)

    // Position cible d'un onglet : y en colonne (desktop), x en ligne (mobile)
    function frame(li) {
        return mobile.matches
            ? { x: li.offsetLeft, y: 0, w: li.offsetWidth }
            : { x: 0, y: li.offsetTop, w: null }
    }

    function place(el, li, transition) {
        const { x, y, w } = frame(li)
        // desktop : la largeur est gérée par le CSS (100 %) et suit la sidebar
        el.style.width = w ? `${w}px` : ""
        return animate(el, { transform: `translate(${x}px, ${y}px)` }, transition)
    }

    // --- Indicateur actif : glisse avec un léger effet d'étirement ----------
    let placed = false
    function moveIndicator() {
        const active = nav.querySelector("li.active")
        if (!active) return
        indicator.style.opacity = "1"
        if (!placed) {
            place(indicator, active, { duration: 0 })
            placed = true
            return
        }
        place(indicator, active, spring(SPRING))
        if (!reduceMotion.matches) {
            animate(
                indicator,
                mobile.matches ? { scaleX: [1, 1.1, 1] } : { scaleY: [1, 1.14, 1] },
                { duration: 0.45, ease: "easeInOut" }
            )
        }
    }

    // Le routeur ajoute/retire la classe "active" : on s'y abonne sans le toucher
    new MutationObserver(moveIndicator).observe(nav, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class"],
    })
    const reset = () => { placed = false; moveIndicator() }
    window.addEventListener("resize", reset)
    mobile.addEventListener("change", () => { close(); reset() })

    // --- Pastille de survol qui suit le curseur ------------------------------
    let hoverShown = false
    nav.querySelectorAll("li").forEach((li) => {
        li.addEventListener("pointerenter", (e) => {
            if (e.pointerType !== "mouse" || li.classList.contains("active")) return
            place(hover, li, hoverShown ? spring(SOFT) : { duration: 0 })
            animate(hover, { opacity: 1 }, { duration: 0.2 })
            hoverShown = true
        })
    })
    nav.addEventListener("pointerleave", () => {
        hoverShown = false
        animate(hover, { opacity: 0 }, { duration: 0.2 })
    })
    nav.addEventListener("click", () => animate(hover, { opacity: 0 }, { duration: 0.15 }))

    // --- Ouvrir au clic, fermer au clic à l'extérieur ---------------------------
    // La largeur est animée en CSS (transition sur .sidebar) : glissé fluide.
    const isOpen = () => !sidebar.classList.contains("is-collapsed")

    function open() {
        if (mobile.matches || isOpen()) return
        sidebar.classList.remove("is-collapsed")
    }

    function close() {
        if (!isOpen()) return
        sidebar.classList.add("is-collapsed")
        hoverShown = false
        animate(hover, { opacity: 0 }, { duration: 0.15 })
    }

    sidebar.addEventListener("click", open)

    document.addEventListener("pointerdown", (e) => {
        if (isOpen() && !sidebar.contains(e.target)) close()
    })
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") close()
    })

    // --- Entrée en douceur ---------------------------------------------------
    moveIndicator()
    if (!reduceMotion.matches) {
        animate(
            nav.querySelectorAll("li"),
            mobile.matches ? { opacity: [0, 1], y: [12, 0] } : { opacity: [0, 1], x: [18, 0] },
            { delay: stagger(0.07, { startDelay: 0.1 }), duration: 0.6, ease: [0.32, 0.72, 0, 1] }
        )
    }
}
