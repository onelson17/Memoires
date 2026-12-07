// MINI-DASHBOARD DES OBJECTIFS (dans .task-header) + HORLOGE EN TEMPS RÉEL
// Les données viennent du localStorage ("objectifs"), écrit par js/kanban.js.

import { evenementsAgenda } from "./agenda.js"

const CLE_CARTES = "objectifs"

// BORNES DE LA SEMAINE EN COURS : LUNDI 00H00 (INCLUS) → LUNDI SUIVANT 00H00 (EXCLU) = DIMANCHE 23H59 INCLUS
function bornesSemaine(maintenant) {
    const d = new Date(maintenant)
    const joursDepuisLundi = (d.getDay() + 6) % 7 // LUNDI = 0 ... DIMANCHE = 6
    return {
        debut: new Date(d.getFullYear(), d.getMonth(), d.getDate() - joursDepuisLundi).getTime(),
        fin: new Date(d.getFullYear(), d.getMonth(), d.getDate() - joursDepuisLundi + 7).getTime(),
    }
}

// TIMESTAMP D'ÉCHÉANCE D'UN TICKET (NULL SI PAS D'ÉCHÉANCE OU DATE INVALIDE)
function timestampEcheance(carte) {
    const t = carte.echeance ? new Date(carte.echeance).getTime() : null
    return t === null || Number.isNaN(t) ? null : t
}

// TICKET EN RETARD : NON TERMINÉ ET ÉCHÉANCE DÉPASSÉE (CALCULÉ À L'AFFICHAGE, JAMAIS STOCKÉ)
// EXPORTÉ POUR QUE LE FILTRE DU KANBAN UTILISE EXACTEMENT LA MÊME RÈGLE QUE LE DASHBOARD
export function estEnRetardCarte(carte, maintenant = Date.now()) {
    const echeance = timestampEcheance(carte)
    return !carte.terminee && echeance !== null && echeance < maintenant
}

// TICKET URGENT CETTE SEMAINE : PRIORITÉ HAUTE, NON TERMINÉ, ÉCHÉANCE DANS LA SEMAINE EN COURS
export function estUrgentSemaine(carte, maintenant = Date.now()) {
    const echeance = timestampEcheance(carte)
    if (carte.terminee || carte.priorite !== "haute" || echeance === null) return false
    const { debut, fin } = bornesSemaine(maintenant)
    return echeance >= debut && echeance < fin
}

// TICKET TRAITÉ CE MOIS : TERMINÉ, AVEC UNE DATE DE COMPLÉTION DANS LE MOIS EN COURS
// (1ER DU MOIS 00H00 INCLUS → 1ER DU MOIS SUIVANT 00H00 EXCLU)
export function estTraiteMois(carte, maintenant = Date.now()) {
    const d = new Date(maintenant)
    const debutMois = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    const finMois = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime()
    const fini = Number(carte.termineLe)
    return Boolean(carte.terminee) && fini >= debutMois && fini < finMois
}

// CALCUL DES 3 INDICATEURS À PARTIR DU TABLEAU DE TICKETS (FONCTION PURE : AUCUN ACCÈS AU DOM NI AU STORAGE)
// TOUTES LES COMPARAISONS SE FONT SUR DES TIMESTAMPS (NOMBRES), JAMAIS SUR DES CHAÎNES
export function calculerIndicateurs(cartes, maintenant = Date.now()) {
    return {
        urgentsSemaine: cartes.filter((c) => estUrgentSemaine(c, maintenant)).length,
        enRetard: cartes.filter((c) => estEnRetardCarte(c, maintenant)).length,
        traitesMois: cartes.filter((c) => estTraiteMois(c, maintenant)).length,
        // RDV DE L'AGENDA SUR LES 3 PROCHAINS JOURS (AUJOURD'HUI COMPRIS)
        agenda: evenementsAgenda(cartes, new Date(maintenant)).length,
    }
}

// LECTURE DES TICKETS DANS LE LOCALSTORAGE (CLÉ ABSENTE OU JSON INVALIDE → TABLEAU VIDE)
function lireCartes() {
    try {
        const cartes = JSON.parse(localStorage.getItem(CLE_CARTES))
        return Array.isArray(cartes) ? cartes : []
    } catch {
        return []
    }
}

// MISE À JOUR DU DOM DU DASHBOARD (APPELÉE AU CHARGEMENT ET À CHAQUE MODIFICATION DES TICKETS)
export function afficherDashboard() {
    const dashboard = document.getElementById("kb-dashboard")
    if (!dashboard) return

    const { urgentsSemaine, traitesMois, enRetard, agenda } = calculerIndicateurs(lireCartes())
    const valeurs = { urgents: urgentsSemaine, traites: traitesMois, retard: enRetard, agenda }

    Object.entries(valeurs).forEach(([nom, valeur]) => {
        const chiffre = dashboard.querySelector(`[data-indic="${nom}"] .kb-dash-chiffre`)
        if (chiffre) chiffre.textContent = valeur
    })

    // "EN RETARD" PASSE EN ROUGE SI > 0, SINON RESTE NEUTRE
    dashboard.querySelector('[data-indic="retard"]').classList.toggle("is-alerte", enRetard > 0)

    // TOUT À ZÉRO → MESSAGE RASSURANT À LA PLACE DES CASES
    dashboard.classList.toggle("is-vide", urgentsSemaine + traitesMois + enRetard === 0)
}

// FILTRE DU KANBAN : "urgents", "retard", "traites" OU null (TOUT AFFICHER)
// LE DASHBOARD GARDE L'ÉTAT ET PRÉVIENT LE KANBAN PAR UN ÉVÉNEMENT (PAS D'IMPORT CIRCULAIRE)
let filtreActif = null

// CHANGE LE FILTRE : MET EN ÉVIDENCE LA CASE CHOISIE ET PRÉVIENT LE KANBAN
export function definirFiltre(mode) {
    filtreActif = mode
    document.querySelectorAll("#kb-dashboard [data-filtre]").forEach((bouton) => {
        const actif = bouton.dataset.filtre === mode
        bouton.classList.toggle("is-actif", actif)
        bouton.setAttribute("aria-pressed", String(actif))
    })
    document.dispatchEvent(new CustomEvent("kanban:filtre", { detail: mode }))
}

// CLIC SUR "URGENTS", "EN RETARD" OU "TRAITÉS" : ACTIVE LE FILTRE, UN 2E CLIC SUR LA MÊME CASE LE RETIRE
function initFiltres() {
    const dashboard = document.getElementById("kb-dashboard")
    if (!dashboard) return
    dashboard.addEventListener("click", (e) => {
        const bouton = e.target.closest("[data-filtre]")
        if (!bouton) return
        definirFiltre(filtreActif === bouton.dataset.filtre ? null : bouton.dataset.filtre)
    })
}

// HORLOGE EN TEMPS RÉEL : HEURE (HH:MM:SS) ET DATE, MISES À JOUR CHAQUE SECONDE
function majHorloge() {
    const heure = document.getElementById("kb-heure")
    const date = document.getElementById("kb-date")
    if (!heure || !date) return
    const maintenant = new Date()
    const deux = (n) => String(n).padStart(2, "0")
    heure.querySelector('[data-u="h"]').textContent = deux(maintenant.getHours())
    heure.querySelector('[data-u="m"]').textContent = deux(maintenant.getMinutes())
    heure.querySelector('[data-u="s"]').textContent = deux(maintenant.getSeconds())
    date.textContent = maintenant.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
}

// INITIALISATION : PREMIER AFFICHAGE, PUIS HORLOGE CHAQUE SECONDE ET RECALCUL CHAQUE MINUTE
// (UN TICKET PEUT PASSER "EN RETARD" SANS QUE PERSONNE N'Y TOUCHE)
export function initDashboard() {
    majHorloge()
    afficherDashboard()
    initFiltres()
    setInterval(majHorloge, 1000)
    setInterval(afficherDashboard, 60_000)
}
