import { majdDashboard } from "./parametres.js"
import { showToast } from "./utils.js"

// ÉCHAPPE LE TEXTE SAISI AVANT DE L'INJECTER DANS DU HTML
const esc = (texte) =>
    String(texte ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

const lire = (cle) => {
    try {
        const valeur = JSON.parse(localStorage.getItem(cle))
        return Array.isArray(valeur) ? valeur : []
    } catch {
        return []
    }
}

// COULEURS DES VISUELS : CELLES DES COLONNES DU KANBAN, ATTRIBUÉES SELON L'IDENTIFIANT DE LA CARTE
const PALETTE = [
    { bg: "#1F7A5C", fg: "#ffffff" },
    { bg: "#AB3428", fg: "#ffffff" },
    { bg: "#FFC800", fg: "#01295F" },
    { bg: "#01295F", fg: "#ffffff" },
    { bg: "#2B2F33", fg: "#ffffff" },
]
const styleVisuel = (card) => {
    const c = PALETTE[Math.abs(Number(card.id) || 0) % PALETTE.length]
    return `--mg-bg:${c.bg};--mg-fg:${c.fg}`
}

const ICONE_LIVRE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.500C7 4.300 10 4.600 12 6.500v12c-2-1.900-5-2.200-8-1z"/><path d="M20 5.500c-3-1.200-6-.9-8 1v12c2-1.900 5-2.200 8-1z"/></svg>'

// UNE CARTE (LECTURE OU ÉCRITURE LIBRE) RAMENÉE À UN FORMAT COMMUN POUR LA VIGNETTE ET LE DÉTAIL
function infos(card, livres) {
    if (card.type === "libre") {
        return { libre: true, citation: card.citation || "", titre: card.title, texte: card.texte, source: "Écriture libre", pages: "", date: card.date, lieu: card.localisation }
    }
    const livre = livres.find((book) => book.id === Number(card.selected))
    return {
        libre: false,
        citation: card.citation || "",
        titre: card.title,
        texte: card.resume,
        source: livre ? livre.titre : "Livre inconnu",
        auteur: livre ? livre.auteur || "" : "",
        pages: `Pages ${card.readx} → ${card.ready}`,
        date: card.date,
        lieu: card.localisation,
    }
}

// ÉTAT DE LA RECHERCHE ET DU TRI
const vue = { q: "", type: "tout", tri: "recent" }

// TEXTE COMPARABLE : MINUSCULES ET SANS ACCENTS ("Évasion" TROUVE "evasion")
const norme = (texte) => String(texte ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
const compare = (a, b) => norme(a).localeCompare(norme(b), "fr")

// CARTES AFFICHÉES : FILTRÉES (TYPE + RECHERCHE SUR LIVRE, AUTEUR, TITRE, TEXTE, LIEU, DATE) PUIS TRIÉES
function visibles() {
    const livres = lire("livres")
    const mots = norme(vue.q).split(/\s+/).filter(Boolean)
    const liste = lire("cartes")
        .map((card) => ({ card, i: infos(card, livres) }))
        .filter(({ i }) => vue.type === "tout" || (vue.type === "libre") === i.libre)
        .filter(({ i }) => {
            const texte = norme([i.titre, i.citation, i.texte, i.source, i.auteur, i.lieu, i.date].join(" "))
            return mots.every((mot) => texte.includes(mot))
        })
    const tris = {
        recent: (a, b) => b.card.id - a.card.id,
        ancien: (a, b) => a.card.id - b.card.id,
        "titre-asc": (a, b) => compare(a.i.titre, b.i.titre),
        "titre-desc": (a, b) => compare(b.i.titre, a.i.titre),
        livre: (a, b) => compare(a.i.source, b.i.source) || b.card.id - a.card.id,
    }
    return liste.sort(tris[vue.tri] || tris.recent).map(({ card }) => card)
}
const ordonnees = visibles

// GALERIE : UNE VIGNETTE CARRÉE PAR CARTE, 4 PAR RANGÉE (VOIR _ecrits.css)
export function afficherCartes() {
    const conteneur = document.querySelector(".card-container")
    const livres = lire("livres")
    const total = lire("cartes").length
    const cartes = visibles()
    const recherche = vue.q.trim() || vue.type !== "tout"
    conteneur.innerHTML = cartes.length
        ? cartes
        .map((card) => {
            const i = infos(card, livres)
            return `<button type="button" class="mg-tuile" data-ouvrir="${card.id}" style="${styleVisuel(card)}" aria-label="Ouvrir : ${esc(i.titre)}">
                ${i.citation ? `<span class="mg-citation">${esc(i.citation)}</span>` : `<span class="mg-sans-citation">${esc(i.titre)}</span>`}
                <span class="mg-apercu"><span>${esc(i.texte)}</span></span>
                ${i.libre ? "" : `<span class="mg-icone" title="Carte liée au livre ${esc(i.source)}">${ICONE_LIVRE}</span>`}
            </button>`
        })
        .join("")
        : `<p class="mg-vide">${total ? "Aucun résultat. Essayez un autre mot ou changez de filtre." : "Aucune mémoire pour le moment. Vos résumés de lecture et vos écrits apparaîtront ici."}</p>`
    const compte = document.getElementById("mg-compte")
    if (compte) {
        const s = (n) => (n > 1 ? "s" : "")
        compte.textContent = !total ? "" : recherche ? `${cartes.length} résultat${s(cartes.length)} sur ${total}` : `${total} mémoire${s(total)}`
    }
}

export function initCartes() {
    const conteneur = document.querySelector(".card-container")
    const detail = document.getElementById("modal-carte")
    const modalConfirm = document.getElementById("modal-confirm")
    let courante = null // IDENTIFIANT DE LA CARTE AFFICHÉE DANS LE DÉTAIL

    // REMPLIT LA FENÊTRE DE DÉTAIL AVEC LA CARTE D'IDENTIFIANT "id"
    function remplir(id) {
        const liste = ordonnees()
        const index = liste.findIndex((c) => c.id === Number(id))
        if (index < 0) return false
        const card = liste[index]
        const i = infos(card, lire("livres"))
        courante = card.id
        document.getElementById("mg-visuel").setAttribute("style", styleVisuel(card))
        document.getElementById("mg-visuel-source").textContent = i.source
        document.getElementById("mg-detail-titre").textContent = i.titre
        document.getElementById("mg-avatar").textContent = String(i.source).charAt(0).toUpperCase()
        document.getElementById("mg-source").textContent = i.source
        document.getElementById("mg-lieu").textContent = i.lieu || ""
        document.getElementById("mg-texte").textContent = i.texte
        document.getElementById("mg-date").textContent = i.date
        const citation = document.getElementById("mg-citation")
        citation.textContent = i.citation ? `« ${i.citation} »` : ""
        citation.hidden = !i.citation
        const pages = document.getElementById("mg-pages")
        pages.textContent = i.pages
        pages.hidden = !i.pages
        document.getElementById("mg-prec").hidden = index === 0
        document.getElementById("mg-suiv").hidden = index === liste.length - 1
        document.querySelector(".mg-corps").scrollTop = 0
        return true
    }

    // NAVIGATION ENTRE LES CARTES (PRÉCÉDENTE / SUIVANTE)
    function naviguer(sens) {
        const liste = ordonnees()
        const index = liste.findIndex((c) => c.id === courante)
        const cible = liste[index + sens]
        if (cible) remplir(cible.id)
    }

    // RECHERCHE, FILTRE PAR TYPE ET TRI : LA GALERIE EST REDESSINÉE À CHAQUE CHANGEMENT
    document.getElementById("mg-q").addEventListener("input", (event) => {
        vue.q = event.target.value
        afficherCartes()
    })
    document.getElementById("mg-tri").addEventListener("change", (event) => {
        vue.tri = event.target.value
        afficherCartes()
    })
    document.querySelectorAll(".mg-filtre").forEach((bouton) => {
        bouton.addEventListener("click", () => {
            vue.type = bouton.dataset.type
            document.querySelectorAll(".mg-filtre").forEach((b) => {
                const actif = b === bouton
                b.classList.toggle("is-actif", actif)
                b.setAttribute("aria-pressed", String(actif))
            })
            afficherCartes()
        })
    })

    // CLIC SUR UNE VIGNETTE : OUVRE LE DÉTAIL
    conteneur.addEventListener("click", (event) => {
        const tuile = event.target.closest("[data-ouvrir]")
        if (tuile && remplir(tuile.dataset.ouvrir)) detail.showModal()
    })

    document.getElementById("mg-fermer").addEventListener("click", () => detail.close())
    document.getElementById("mg-prec").addEventListener("click", () => naviguer(-1))
    document.getElementById("mg-suiv").addEventListener("click", () => naviguer(1))
    // CLIC SUR LE FOND SOMBRE : FERME
    detail.addEventListener("click", (event) => {
        if (event.target === detail) detail.close()
    })
    // FLÈCHES DU CLAVIER
    document.addEventListener("keydown", (event) => {
        if (!detail.open) return
        if (event.key === "ArrowLeft") naviguer(-1)
        if (event.key === "ArrowRight") naviguer(1)
    })

    // ACTIONS DU DÉTAIL : PARTAGER / SUPPRIMER
    detail.addEventListener("click", async (event) => {
        const action = event.target.closest("[data-action]")?.dataset.action
        if (action === "partager") {
            const card = lire("cartes").find((c) => c.id === courante)
            if (!card) return
            const i = infos(card, lire("livres"))
            if (navigator.share) {
                navigator.share({ title: i.titre, text: i.texte }).catch(() => {})
            } else {
                try {
                    await navigator.clipboard.writeText(`${i.titre}\n\n${i.texte}`)
                    showToast("Texte copié")
                } catch {
                    showToast("Partage indisponible")
                }
            }
        }
        if (action === "supprimer") modalConfirm.showModal()
    })

    document.getElementById("delete-confirm").addEventListener("click", () => {
        const cartesMAJ = lire("cartes").filter((card) => card.id !== courante)
        localStorage.setItem("cartes", JSON.stringify(cartesMAJ))
        courante = null
        modalConfirm.close()
        detail.close()
        afficherCartes()
        majdDashboard()
    })

    document.getElementById("delete-cancel").addEventListener("click", () => modalConfirm.close())
}
