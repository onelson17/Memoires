import { COLONNES } from "./colonnes.js"
import { initHoraires, lireHoraires, plagesTravail } from "./horaires.js"

// AGENDA SUR 3 JOURS : AFFICHE LES TICKETS "RDV" AJOUTÉS À L'AGENDA, SUR UNE GRILLE HORAIRE
// LES DONNÉES VIENNENT DU LOCALSTORAGE ("objectifs"). LES MODIFICATIONS PASSENT PAR LE KANBAN (ÉVÉNEMENT "agenda:retirer").

const CLE_CARTES = "objectifs"
const NB_JOURS = 3
const HAUTEUR_HEURE = 48 // PX PAR HEURE DANS LA GRILLE
const DUREE_DEFAUT = 60 // MINUTES, SI UN RDV N'A PAS DE DURÉE

const pad = (n) => String(n).padStart(2, "0")
const esc = (texte) =>
    String(texte).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

let debutVue = null // MINUIT DU PREMIER JOUR AFFICHÉ
let minuteur = null // MISE À JOUR DE LA LIGNE "MAINTENANT"

// MINUIT DU JOUR D'UNE DATE (HEURE LOCALE)
function minuit(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

// TICKETS À AFFICHER DANS L'AGENDA SUR `jours` JOURS À PARTIR DE `debut` (FONCTION PURE)
// UN TICKET Y EST S'IL A L'ÉTIQUETTE RDV, A ÉTÉ AJOUTÉ À L'AGENDA, N'EST PAS TERMINÉ ET A UNE ÉCHÉANCE DANS LA PLAGE
// TOUTES LES COMPARAISONS SE FONT SUR DES TIMESTAMPS
export function evenementsAgenda(cartes, debut, jours = NB_JOURS) {
    const debutMs = minuit(debut).getTime()
    const finMs = new Date(debut.getFullYear(), debut.getMonth(), debut.getDate() + jours).getTime()
    return cartes
        .filter((c) => c.rdv && c.agenda && !c.terminee && c.echeance)
        .map((c) => {
            const start = new Date(c.echeance).getTime()
            return { carte: c, debut: start, fin: start + (Number(c.dureeMin) || DUREE_DEFAUT) * 60_000 }
        })
        .filter((e) => !Number.isNaN(e.debut) && e.debut >= debutMs && e.debut < finMs)
        .sort((a, b) => a.debut - b.debut)
}

// LECTURE DES TICKETS (CLÉ ABSENTE OU JSON INVALIDE → TABLEAU VIDE)
function lireCartes() {
    try {
        const cartes = JSON.parse(localStorage.getItem(CLE_CARTES))
        return Array.isArray(cartes) ? cartes : []
    } catch {
        return []
    }
}

// RÉPARTIT LES RDV QUI SE CHEVAUCHENT EN "VOIES" CÔTE À CÔTE (COMME GOOGLE AGENDA)
// ON REGROUPE LES RDV QUI SE TOUCHENT EN AMAS, PUIS ON LEUR DONNE LA PREMIÈRE VOIE LIBRE
function repartirVoies(evenements) {
    let amas = []
    let finAmas = 0
    const fermer = () => {
        const voies = []
        amas.forEach((e) => {
            let i = voies.findIndex((fin) => fin <= e.debut)
            if (i === -1) i = voies.length
            voies[i] = e.fin
            e.voie = i
        })
        amas.forEach((e) => (e.nbVoies = voies.length))
    }
    evenements.forEach((e) => {
        if (amas.length && e.debut >= finAmas) {
            fermer()
            amas = []
            finAmas = 0
        }
        amas.push(e)
        finAmas = Math.max(finAmas, e.fin)
    })
    if (amas.length) fermer()
}

// "14:30" À PARTIR D'UN TIMESTAMP
const heure = (ms) => {
    const d = new Date(ms)
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// HTML D'UN RENDEZ-VOUS POSITIONNÉ DANS LA COLONNE DE SON JOUR
function evenementHtml(e, minuitJour) {
    const col = COLONNES.find((c) => c.id === e.carte.etiquette) || COLONNES[0]
    const debutMin = (e.debut - minuitJour) / 60_000
    const dureeMin = Math.min((e.fin - e.debut) / 60_000, 24 * 60 - debutMin) // COUPÉ À MINUIT
    const top = (debutMin / 60) * HAUTEUR_HEURE
    const hauteur = Math.max((dureeMin / 60) * HAUTEUR_HEURE, 24)
    const largeur = 100 / e.nbVoies
    return `<div class="ag-evt" style="top:${top}px;height:${hauteur}px;left:${e.voie * largeur}%;width:calc(${largeur}% - 3px);--ag-color:${col.couleur};--ag-text:${col.texte}">
        <p class="ag-evt-titre">${esc(e.carte.titre)}</p>
        <p class="ag-evt-heure">${heure(e.debut)} – ${heure(e.fin)}</p>
        <button type="button" class="ag-evt-retirer" data-id="${e.carte.id}" aria-label="Retirer ${esc(e.carte.titre)} de l'agenda" title="Retirer de l'agenda">×</button>
    </div>`
}

// POSITION DE LA LIGNE "MAINTENANT" DANS LA COLONNE D'AUJOURD'HUI
function ligneMaintenant() {
    const d = new Date()
    return `<div class="ag-maintenant" style="top:${((d.getHours() * 60 + d.getMinutes()) / 60) * HAUTEUR_HEURE}px"></div>`
}

// DESSINE TOUTE LA VUE : EN-TÊTE DES 3 JOURS, GRILLE HORAIRE ET RENDEZ-VOUS
function rendre() {
    const corps = document.getElementById("ag-corps")
    const plage = document.getElementById("ag-plage")
    if (!corps) return

    const aujourdhui = minuit(new Date()).getTime()
    const jours = Array.from({ length: NB_JOURS }, (_, i) => new Date(debutVue.getFullYear(), debutVue.getMonth(), debutVue.getDate() + i))
    const evenements = evenementsAgenda(lireCartes(), debutVue)

    const fmt = (d, options) => new Intl.DateTimeFormat("fr-FR", options).format(d)
    plage.textContent = `${fmt(jours[0], { day: "numeric", month: "short" })} – ${fmt(jours[2], { day: "numeric", month: "short", year: "numeric" })}`

    const entetes = jours.map((d) => {
        const estAujourdhui = d.getTime() === aujourdhui
        return `<div class="ag-entete${estAujourdhui ? " is-aujourdhui" : ""}">
            <span class="ag-entete-jour">${fmt(d, { weekday: "short" })}</span>
            <span class="ag-entete-num">${d.getDate()}</span>
        </div>`
    }).join("")

    const heures = Array.from({ length: 24 }, (_, h) => `<span style="top:${h * HAUTEUR_HEURE}px">${h ? `${pad(h)}:00` : ""}</span>`).join("")

    const horaires = lireHoraires()
    const colonnes = jours.map((d) => {
        const m = d.getTime()
        const duJour = evenements.filter((e) => e.debut >= m && e.debut < new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime())
        repartirVoies(duJour)
        // PLAGES DE TRAVAIL PRÉ-REMPLIES (ROUGE) ; LE RESTE DE LA COLONNE EST VERT (LIBRE)
        const travail = plagesTravail(horaires, d)
            .map(([de, a]) => `<div class="ag-travail" style="top:${(de / 60) * HAUTEUR_HEURE}px;height:${((a - de) / 60) * HAUTEUR_HEURE}px">Travail</div>`)
            .join("")
        return `<div class="ag-jour${horaires ? " is-planifie" : ""}" style="height:${24 * HAUTEUR_HEURE}px">
            ${travail}
            ${duJour.map((e) => evenementHtml(e, m)).join("")}
            ${m === aujourdhui ? ligneMaintenant() : ""}
        </div>`
    }).join("")

    corps.innerHTML = `
        <div class="ag-vide" ${evenements.length ? "hidden" : ""}>Aucun rendez-vous sur ces 3 jours. Ajoute l'étiquette RDV à un ticket, puis « Ajouter à l'agenda ».</div>
        <div class="ag-grille">
            <div class="ag-coin"></div>${entetes}
            <div class="ag-heures" style="height:${24 * HAUTEUR_HEURE}px">${heures}</div>${colonnes}
        </div>`
}

// FAIT DÉFILER LA GRILLE VERS LE PREMIER RDV (OU VERS L'HEURE ACTUELLE, OU 8H PAR DÉFAUT)
function defiler() {
    const corps = document.getElementById("ag-corps")
    const evenements = evenementsAgenda(lireCartes(), debutVue)
    const sur_aujourdhui = debutVue.getTime() === minuit(new Date()).getTime()
    const heureCible = evenements.length ? new Date(evenements[0].debut).getHours() : sur_aujourdhui ? new Date().getHours() : 8
    corps.scrollTop = Math.max(0, (heureCible - 1) * HAUTEUR_HEURE)
}

// DÉCALE LA VUE DE `n` JOURS (OU REVIENT À AUJOURD'HUI SI n VAUT 0)
function naviguer(n) {
    debutVue = n === 0 ? minuit(new Date()) : new Date(debutVue.getFullYear(), debutVue.getMonth(), debutVue.getDate() + n)
    rendre()
}

// INITIALISATION : BOUTON DU DASHBOARD, NAVIGATION, FERMETURE ET RETRAIT D'UN RDV
export function initAgenda() {
    const dialog = document.getElementById("ag-dialog")
    const ouvrir = document.getElementById("kb-agenda-btn")
    if (!dialog || !ouvrir) return

    const fermerHoraires = initHoraires(() => {
        rendre()
        defiler()
    })
    dialog.addEventListener("close", fermerHoraires)

    ouvrir.addEventListener("click", () => {
        debutVue = minuit(new Date())
        rendre()
        dialog.showModal()
        defiler()
        // LA LIGNE "MAINTENANT" AVANCE PENDANT QUE L'AGENDA EST OUVERT
        minuteur = setInterval(rendre, 60_000)
    })
    dialog.addEventListener("close", () => clearInterval(minuteur))
    dialog.addEventListener("click", (e) => e.target === dialog && dialog.close()) // CLIC SUR LE FOND

    document.getElementById("ag-fermer").addEventListener("click", () => dialog.close())
    document.getElementById("ag-prec").addEventListener("click", () => naviguer(-1))
    document.getElementById("ag-suiv").addEventListener("click", () => naviguer(1))
    document.getElementById("ag-aujourdhui").addEventListener("click", () => naviguer(0))

    // RETRAIT D'UN RDV DE L'AGENDA : LE KANBAN POSSÈDE LES DONNÉES, IL FAIT LA MODIFICATION ET SAUVEGARDE
    // (L'ÉVÉNEMENT EST TRAITÉ DE FAÇON SYNCHRONE : À LA SORTIE DE dispatchEvent, LE STORAGE EST À JOUR)
    document.getElementById("ag-corps").addEventListener("click", (e) => {
        const bouton = e.target.closest(".ag-evt-retirer")
        if (!bouton) return
        const scroll = document.getElementById("ag-corps").scrollTop
        document.dispatchEvent(new CustomEvent("agenda:retirer", { detail: bouton.dataset.id }))
        rendre()
        document.getElementById("ag-corps").scrollTop = scroll
    })
}
