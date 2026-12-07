import { alimenterDropdown } from "./accueil.js"
import { showToast } from "./utils.js"


// ÉCHAPPE LE TEXTE SAISI AVANT DE L'INJECTER DANS DU HTML (TITRE ET AUTEUR VIENNENT DE L'UTILISATEUR)
const esc = (texte) =>
    String(texte).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

// LECTURE DES LIVRES : TOUJOURS DEPUIS LE LOCALSTORAGE, JAMAIS DEPUIS UNE COPIE EN MÉMOIRE
// (UNE COPIE PÉRIMÉE FAISAIT RÉAPPARAÎTRE LES LIVRES SUPPRIMÉS À L'AJOUT SUIVANT)
const lireLivres = () => JSON.parse(localStorage.getItem("livres")) || []

// OUVERTURE / FERMETURE DE LA MODALE ET AJOUT D'UN LIVRE
export function ajoutLivres() {
    const modale = document.getElementById("modal-livre")
    const addBooks = document.getElementById("add-book")
    const annuler = document.getElementById("cancel")
    const formAddBooks = document.getElementById("modal-form")

    addBooks.addEventListener("click", () => modale.showModal())
    annuler.addEventListener("click", () => modale.close())
    modale.addEventListener("click", (event) => {
        if (event.target === modale) modale.close()
    })
    // LE FORMULAIRE EST VIDÉ À CHAQUE FERMETURE (ÉCHAP, ANNULER OU CLIC SUR LE FOND)
    modale.addEventListener("close", () => formAddBooks.reset())

    // SUPPRESSION D'UN LIVRE : UN SEUL ÉCOUTEUR POUR TOUTE LA LISTE (POSÉ UNE SEULE FOIS)
    document.querySelector(".book-list").addEventListener("click", (event) => {
        // DÉPLIAGE / REPLIAGE DU MENU « AUTRES LIVRES »
        const plus = event.target.closest("[data-plus]")
        if (plus) {
            // MODIFIÉ SUR PLACE (SANS RE-RENDU) POUR QUE LE DÉPLIAGE SOIT ANIMÉ
            listeDepliee = !listeDepliee
            plus.setAttribute("aria-expanded", String(listeDepliee))
            plus.querySelector("span").textContent = plus.querySelector("span").textContent.replace(/^(Voir|Masquer)/, listeDepliee ? "Masquer" : "Voir")
            document.getElementById("pm-plus-corps").classList.toggle("is-ouvert", listeDepliee)
            return
        }
        const bouton = event.target.closest("[data-id]")
        if (!bouton) return
        const livresMAJ = lireLivres().filter((book) => book.id !== Number(bouton.dataset.id))
        localStorage.setItem("livres", JSON.stringify(livresMAJ))
        afficherLivres()
        alimenterDropdown()
        showToast("Livre supprimé")
    })

    // RÉCUPÉRATION DES DONNÉES DES CHAMPS
    formAddBooks.addEventListener("submit", (event) => {
        event.preventDefault()

        const titre = document.getElementById("titre").value.trim()
        const auteur = document.getElementById("auteur").value.trim()
        const pages = Number(document.getElementById("pages").value)
        if (!titre || !(pages > 0)) return // TITRE OBLIGATOIRE ET AU MOINS 1 PAGE

        const livres = lireLivres()
        livres.push({ id: Date.now(), titre, auteur, pages, progression: 0 })
        localStorage.setItem("livres", JSON.stringify(livres))
        modale.close()
        afficherLivres()
        alimenterDropdown()
        showToast("Livre ajouté")
    })
}

// AU-DELÀ DE CE NOMBRE DE LIVRES, LE RESTE DE LA LISTE SE DÉPLIE DANS UN MENU
const LIVRES_VISIBLES = 3
let listeDepliee = false

// UNE LIGNE DE LIVRE : INITIALE, TITRE, AUTEUR, PROGRESSION, SUPPRESSION
function livreHtml(book) {
    const pages = Number(book.pages) || 0
    const lues = Math.min(Number(book.progression) || 0, pages)
    const pourcentage = pages ? Math.round((lues / pages) * 100) : 0
    const meta = [book.auteur, `${pages} pages`].filter(Boolean).join(" · ")
    return `<li class="pm-livre">
        <span class="pm-livre-avatar" aria-hidden="true">${esc(book.titre.charAt(0))}</span>
        <div class="pm-livre-texte">
            <p class="pm-livre-titre">${esc(book.titre)}</p>
            <p class="pm-livre-meta">${esc(meta)}${lues ? ` · ${lues}/${pages} lues` : ""}</p>
            ${lues ? `<div class="pm-livre-barre" role="progressbar" aria-valuenow="${pourcentage}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pourcentage}%"></span></div>` : ""}
        </div>
        <button type="button" class="pm-icone-btn" data-id="${book.id}" aria-label="Supprimer ${esc(book.titre)}" title="Supprimer">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.500 7h13l-1 12.500a2 2 0 0 1-2 1.500H8.500a2 2 0 0 1-2-1.500z" fill="currentColor" fill-opacity=".2" stroke="none"/><path d="M4 7h16"/><path d="M5.500 7l1 12.500a2 2 0 0 0 2 1.500h7a2 2 0 0 0 2-1.500L18.500 7"/><path d="M9 7V4.500A1.500 1.500 0 0 1 10.500 3h3A1.500 1.500 0 0 1 15 4.500V7"/><path d="M10 11v6M14 11v6"/></svg>
        </button>
    </li>`
}

// AFFICHAGE DE LA LISTE DES LIVRES : LES 3 PREMIERS TOUJOURS VISIBLES, LES SUIVANTS DANS UN MENU DÉROULANT
export function afficherLivres() {
    const liste = document.querySelector(".book-list")
    const livres = lireLivres()
    const visibles = livres.slice(0, LIVRES_VISIBLES).map(livreHtml).join("")
    const reste = livres.slice(LIVRES_VISIBLES)
    if (!reste.length) {
        listeDepliee = false
        liste.innerHTML = visibles
        return
    }
    const nb = reste.length
    liste.innerHTML = `${visibles}
        <li class="pm-plus-ligne">
            <button type="button" class="pm-plus-bouton" data-plus aria-expanded="${listeDepliee}" aria-controls="pm-plus-corps">
                <span>${listeDepliee ? "Masquer" : "Voir"} les ${nb} autre${nb > 1 ? "s" : ""} livre${nb > 1 ? "s" : ""}</span>
                <svg class="pm-plus-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
        </li>
        <li class="pm-plus-corps${listeDepliee ? " is-ouvert" : ""}" id="pm-plus-corps"><ul class="pm-plus-liste">${reste.map(livreHtml).join("")}</ul></li>`
}

// MODE SOMBRE (ACTIVÉ PAR DÉFAUT) : DÉSACTIVÉ = THÈME CLAIR, MÉMORISÉ DANS LOCALSTORAGE "theme"
export function initApparence() {
    const bouton = document.getElementById("theme-switch")
    if (!bouton) return
    const appliquer = (sombre) => {
        if (sombre) delete document.documentElement.dataset.theme
        else document.documentElement.dataset.theme = "light"
        bouton.setAttribute("aria-checked", String(sombre))
        try {
            localStorage.setItem("theme", sombre ? "dark" : "light")
        } catch {}
    }
    bouton.setAttribute("aria-checked", String(document.documentElement.dataset.theme !== "light"))
    bouton.addEventListener("click", () => appliquer(bouton.getAttribute("aria-checked") !== "true"))
}

// EXPORT DE LA MÉMOIRE : TÉLÉCHARGE TOUTES LES DONNÉES DE L'APPLICATION DANS UN FICHIER JSON
export function initExport() {
    const bouton = document.getElementById("export-data")
    if (!bouton) return
    bouton.addEventListener("click", () => {
        const lire = (cle, defaut) => {
            try {
                return JSON.parse(localStorage.getItem(cle)) ?? defaut
            } catch {
                return defaut
            }
        }
        const donnees = {
            exporteLe: new Date().toISOString(),
            livres: lire("livres", []),
            livresTermine: lire("livresTermine", []),
            cartes: lire("cartes", []),
            objectifs: lire("objectifs", []),
            objectifsMois: lire("objectifsMois", {}),
            horairesTravail: lire("horairesTravail", null),
            jetons: Number(localStorage.getItem("jetons") || 0),
        }
        const lien = document.createElement("a")
        lien.href = URL.createObjectURL(new Blob([JSON.stringify(donnees, null, 2)], { type: "application/json" }))
        lien.download = `memoires-${new Date().toISOString().slice(0, 10)}.json`
        lien.click()
        URL.revokeObjectURL(lien.href)
        showToast("Export téléchargé")
    })
}

export function majdDashboard() {

    const cartes = JSON.parse(localStorage.getItem("cartes")) || []
    const livresTermine = JSON.parse(localStorage.getItem("livresTermine")) || []
    let trophee = 0
    const pagesLues = cartes.reduce((total, card) => {
        if (card.type !== "libre") {
            return total + Number(card.ready)
        }
        return total 
    }, 0)

    const totalLivreTermine = livresTermine.length
    const totalPenseeEcrites = cartes.filter(card => card.type === "libre").length

    document.querySelector('[data-stat="pages"]').textContent = pagesLues
    document.querySelector('[data-stat="livres"]').textContent = totalLivreTermine
    document.querySelector('[data-stat="pensee"]').textContent = totalPenseeEcrites
    const jetons = Number(localStorage.getItem("jetons") || 0)
    document.querySelector('[data-stat="jetons"]').textContent = jetons

    if (jetons === 365) {
        
       showToast(`Félicitations ! Vous êtes arrivé au terme de l'aventure.`)
        
    }
    if (jetons === 270) {
        showToast('Érudit débloqué ! Neuf mois, vous êtes une inspiration.')
    }
    if (jetons === 180){
        showToast("Aventurier des mots débloqué ! Six mois, vous êtes exemplaire.")
    }
    if (jetons === 90){
        showToast("Passionné débloqué ! Trois mois de lecture, c'est remarquable.")
    }
    if (jetons === 30){
        showToast("Lecteur Assidu débloqué ! Un mois entier, chapeau !")
    }
    if (jetons === 21){
        showToast("Lecteur Novice débloqué ! 21 jours, l'habitude est ancrée.")
    }
    if (jetons === 14){
        showToast("Étudiant débloqué ! Vous construisez une belle habitude.")
    }
    if (jetons === 7){
        showToast("Curieux débloqué ! La curiosité est le début de tout.")
    }

    if (jetons >= 365) trophee = 8
    else if (jetons >= 270) trophee = 7
    else if (jetons >= 180) trophee = 6
    else if (jetons >= 90) trophee = 5
    else if (jetons >= 30) trophee = 4
    else if (jetons >= 21) trophee = 3
    else if (jetons >= 14) trophee = 2
    else if (jetons >= 7) trophee = 1
    document.querySelector('[data-stat="trophee"]').textContent = trophee
}