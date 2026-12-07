// ==========================================================================
// OBJECTIFS DU JOUR — tableau Kanban (5 colonnes fixes)
//
// Architecture (JS natif, sans framework) :
//  - `cartes`  : LE tableau qui contient toutes les données (source de vérité).
//                L'ordre d'une colonne = l'ordre de ses cartes dans ce tableau.
//  - render()  : redessine tout le tableau à partir de `cartes`.
//  - Toute modification passe par modifier() / setCartes() : on change les données,
//    on sauvegarde dans le localStorage, puis on redessine.
// ==========================================================================

import { afficherDashboard, definirFiltre, estEnRetardCarte, estTraiteMois, estUrgentSemaine } from "./dashboard.js"
import { showToast } from "./utils.js"
import { COLONNES } from "./colonnes.js"

const CLE_CARTES = "objectifs"
const CLE_COLONNE = "objectifColonne"
const DELAI_SURVOL = 2000 // ms de survol avant que la bulle d'un ticket s'ouvre

// Les 5 colonnes fixes (noms, couleurs) sont définies dans js/colonnes.js, partagé avec l'agenda.

// rang : plus petit = plus prioritaire (sert au tri à l'insertion)
const PRIORITES = {
    haute: { nom: "Haute", rang: 0 },
    moyenne: { nom: "Moyenne", rang: 1 },
    basse: { nom: "Basse", rang: 2 },
}

const ICONES = {
    reglages: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    sousTaches: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    horloge: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    agenda: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
}
const icone = (nom) =>
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nom]}</svg>`

// --------------------------------------------------------------------------
// Utilitaires
// --------------------------------------------------------------------------

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`)
const colonne = (id) => COLONNES.find((c) => c.id === id)
const pad = (n) => String(n).padStart(2, "0")

// Le texte saisi par l'utilisateur est injecté dans du HTML : on l'échappe toujours.
const esc = (texte) =>
    String(texte).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

// --------------------------------------------------------------------------
// Dates (l'échéance est stockée en ISO, ou null)
// --------------------------------------------------------------------------

// ISO → "YYYY-MM-DDTHH:mm" (format des <input type="datetime-local">, en heure locale)
function versChampDate(iso) {
    if (!iso) return ""
    const d = new Date(iso)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const depuisChampDate = (valeur) => (valeur ? new Date(valeur).toISOString() : null)

// "12 déc. · 14h30"
function formaterEcheance(iso) {
    const d = new Date(iso)
    const jour = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(d)
    return `${jour} · ${d.getHours()}h${pad(d.getMinutes())}`
}

// CALCUL DU RETARD : jamais stocké, recalculé à chaque affichage.
// En retard = échéance dépassée ET carte non terminée.
function estEnRetard(carte, maintenant = Date.now()) {
    return Boolean(carte.echeance) && !carte.terminee && new Date(carte.echeance).getTime() < maintenant
}

// Garde l'heure de l'échéance actuelle (ou 9h00 si la carte n'en a pas)
function avecHeureDe(date, iso) {
    const ref = iso ? new Date(iso) : null
    date.setHours(ref ? ref.getHours() : 9, ref ? ref.getMinutes() : 0, 0, 0)
    return date
}

// +1 jour : on part de la plus tardive entre l'échéance et maintenant,
// sinon une carte déjà en retard le resterait après « +1 jour ».
function plusUnJour(iso) {
    const base = new Date(Math.max(iso ? new Date(iso).getTime() : Date.now(), Date.now()))
    base.setDate(base.getDate() + 1)
    return base.toISOString()
}

function demain(iso) {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return avecHeureDe(d, iso).toISOString()
}

// Lundi prochain (strictement après aujourd'hui)
function semaineProchaine(iso) {
    const d = new Date()
    const joursJusquAuLundi = ((8 - d.getDay()) % 7) || 7 // dimanche=0 → 1, lundi=1 → 7
    d.setDate(d.getDate() + joursJusquAuLundi)
    return avecHeureDe(d, iso).toISOString()
}

// --------------------------------------------------------------------------
// Logique de tri / insertion / déplacement (fonctions pures : elles retournent
// un NOUVEAU tableau sans modifier l'ancien)
// --------------------------------------------------------------------------

/**
 * TRI D'INSERTION : retourne < 0 si `a` doit passer AVANT `b`.
 * 1) priorité (haute d'abord)  2) échéance la plus proche  3) sans échéance = en bas du groupe.
 */
function comparer(a, b) {
    const parPriorite = PRIORITES[a.priorite].rang - PRIORITES[b.priorite].rang
    if (parPriorite !== 0) return parPriorite

    if (!a.echeance && !b.echeance) return 0
    if (!a.echeance) return 1 // a sans date → après b
    if (!b.echeance) return -1
    return new Date(a.echeance) - new Date(b.echeance)
}

/**
 * INSERTION d'une nouvelle carte dans sa colonne : juste avant la première carte
 * de la colonne qu'elle « devance ». Si elle ne devance personne → à la fin.
 * Les cartes déjà placées à la main (drag & drop) ne sont jamais retriées.
 */
function inserer(liste, carte) {
    const dansColonne = liste.filter((c) => c.etiquette === carte.etiquette)
    const suivante = dansColonne.find((c) => comparer(carte, c) < 0)

    let index
    if (suivante) index = liste.indexOf(suivante)
    else if (dansColonne.length) index = liste.indexOf(dansColonne[dansColonne.length - 1]) + 1
    else index = liste.length

    return [...liste.slice(0, index), carte, ...liste.slice(index)]
}

/**
 * DÉPLACEMENT PAR GLISSER-DÉPOSER : la carte prend l'étiquette de la colonne cible
 * et se place juste avant `avantId` (la carte qui la suit), ou à la fin si null.
 * Couvre aussi bien le changement de colonne que le réordonnancement dans la même colonne.
 */
function deplacerA(liste, id, etiquette, avantId) {
    const carte = liste.find((c) => c.id === id)
    if (!carte) return liste

    const reste = liste.filter((c) => c.id !== id)
    const deplacee = { ...carte, etiquette }

    const index = avantId ? reste.findIndex((c) => c.id === avantId) : -1
    if (index >= 0) return [...reste.slice(0, index), deplacee, ...reste.slice(index)]

    const dansColonne = reste.filter((c) => c.etiquette === etiquette)
    const fin = dansColonne.length ? reste.indexOf(dansColonne[dansColonne.length - 1]) + 1 : reste.length
    return [...reste.slice(0, fin), deplacee, ...reste.slice(fin)]
}

/**
 * DÉPLACEMENT PAR LE MENU (« Déplacer vers… ») : pas de position de dépôt,
 * on applique donc la règle d'insertion (priorité puis échéance).
 */
function deplacerTrie(liste, id, etiquette) {
    const carte = liste.find((c) => c.id === id)
    if (!carte || carte.etiquette === etiquette) return liste
    return inserer(
        liste.filter((c) => c.id !== id),
        { ...carte, etiquette },
    )
}

// --------------------------------------------------------------------------
// Données de départ (dates relatives à maintenant → cas « en retard » garantis)
// --------------------------------------------------------------------------

function creerDonneesDeDepart() {
    const a = (jours, h = 9, m = 0) => {
        const d = new Date()
        d.setDate(d.getDate() + jours)
        d.setHours(h, m, 0, 0)
        return d.toISOString()
    }
    const st = (texte, faite = false) => ({ id: uid(), texte, faite })
    const carte = (etiquette, titre, extra = {}) => ({
        id: uid(), etiquette, titre, description: "", priorite: "moyenne",
        echeance: null, terminee: false, termineLe: null, sousTaches: [], rdv: false, dureeMin: 60, agenda: false, ...extra,
    })

    return [
        // Pro
        carte("pro", "Préparer la présentation client", {
            description: "Finaliser les slides, relire les chiffres du trimestre et préparer les réponses aux questions probables du client avant la réunion.",
            priorite: "haute", echeance: a(-1, 14, 30), // EN RETARD
            sousTaches: [st("Slides", true), st("Chiffres", true), st("Répétition"), st("Envoyer le PDF"), st("Réserver la salle")],
        }),
        carte("pro", "Répondre aux emails en attente", { echeance: a(2, 17, 0), sousTaches: [st("Emails clients", true), st("Emails équipe")] }),
        carte("pro", "Mettre à jour le CV", { priorite: "basse", terminee: true, termineLe: Date.now(), echeance: a(-5, 12, 0) }), // TERMINÉE

        // Rendez-vous d'exemple (étiquette RDV + ajoutés à l'agenda)
        carte("pro", "Réunion client", { priorite: "haute", echeance: a(0, 15, 0), rdv: true, agenda: true, dureeMin: 90 }),
        carte("famille", "Dîner chez Léa", { echeance: a(1, 20, 0), rdv: true, agenda: true, dureeMin: 120 }),
        carte("sport", "Cours de yoga", { priorite: "basse", echeance: a(2, 18, 30), rdv: true, agenda: true, dureeMin: 60 }),

        // Famille / Amis
        carte("famille", "Anniversaire de Léa", {
            description: "Trouver un cadeau et réserver le restaurant.",
            priorite: "haute", echeance: a(3, 19, 30), sousTaches: [st("Cadeau"), st("Réservation"), st("Gâteau")],
        }),
        carte("famille", "Appeler mamie"), // SANS DATE, SANS SOUS-TÂCHES
        carte("famille", "Organiser le week-end entre amis", { priorite: "basse", echeance: a(10, 10, 0), sousTaches: [st("Choisir le lieu", true), st("Sondage dates")] }),

        // Quotidien
        carte("quotidien", "Faire les courses", { echeance: a(0, 18, 0), sousTaches: [st("Fruits", true), st("Pain"), st("Lessive")] }),
        carte("quotidien", "Rendez-vous médecin", { priorite: "haute", echeance: a(-2, 9, 15) }), // EN RETARD
        carte("quotidien", "Ranger le bureau", { priorite: "basse", terminee: true, termineLe: Date.now(), sousTaches: [st("Tiroirs", true), st("Câbles", true)] }), // TERMINÉE

        // Dépenses en attente
        carte("depenses", "Rembourser Thomas", { description: "Part du restaurant de la semaine dernière.", priorite: "haute", echeance: a(1, 12, 0) }),
        carte("depenses", "Renouveler l'assurance habitation", { echeance: a(20, 9, 0), sousTaches: [st("Comparer les devis", true), st("Signer")] }),
        carte("depenses", "Abonnement streaming à résilier", { priorite: "basse" }),

        // Sport
        carte("sport", "Séance de course 10 km", { echeance: a(1, 7, 0), sousTaches: [st("Échauffement"), st("Course"), st("Étirements")] }),
        carte("sport", "S'inscrire à la salle", { priorite: "basse", echeance: a(-3, 20, 0) }), // EN RETARD
        carte("sport", "Match de foot du dimanche", { priorite: "basse", terminee: true, termineLe: Date.now(), echeance: a(-7, 11, 0) }),
    ]
}

// --------------------------------------------------------------------------
// État + persistance
// --------------------------------------------------------------------------

let cartes = []
let colonneActive = "pro"
let filtre = null // filtre du dashboard : "urgents", "retard" ou null
const sousTachesOuvertes = new Set() // ids des cartes dont la checklist est dépliée

function charger() {
    try {
        const brut = localStorage.getItem(CLE_CARTES)
        if (brut !== null) {
            // Migration : un ticket terminé avant l'ajout de "termineLe" reçoit la date du jour
            return JSON.parse(brut).map((c) => (c.terminee && !c.termineLe ? { ...c, termineLe: Date.now() } : c))
        }
    } catch {
        /* JSON corrompu : on repart des données de départ */
    }
    return creerDonneesDeDepart()
}

function setCartes(nouvelles) {
    cartes = nouvelles
    localStorage.setItem(CLE_CARTES, JSON.stringify(cartes))
    afficherDashboard() // le dashboard du task-header suit chaque modification
    render()
}

// Un ticket passe le filtre actif ? (mêmes règles que les chiffres du dashboard)
// Sans filtre, les tickets terminés disparaissent de la liste : ils alimentent le dashboard
// (« Traités ce mois ») et restent consultables / rouvrables via le filtre « traites ».
const passeFiltre = (c) => {
    if (!filtre) return !c.terminee
    if (filtre === "traites") return estTraiteMois(c)
    return filtre === "urgents" ? estUrgentSemaine(c) : estEnRetardCarte(c)
}

// Bandeau « Filtre actif » au-dessus du tableau
function majBarreFiltre() {
    const barre = document.getElementById("kb-filtre")
    if (!barre) return
    barre.hidden = !filtre
    document.getElementById("kb-filtre-texte").textContent =
        { urgents: "Urgents cette semaine", retard: "En retard", traites: "Traités ce mois" }[filtre] || ""
}

// Modification partielle d'une carte (terminée, nouvelle échéance, sous-tâches…)
const modifier = (id, patch) => setCartes(cartes.map((c) => (c.id === id ? { ...c, ...patch } : c)))

// --------------------------------------------------------------------------
// Affichage
// --------------------------------------------------------------------------

let elBoard, elTabs

function carteHtml(c) {
    const col = colonne(c.etiquette)
    const retard = estEnRetard(c)
    const faites = c.sousTaches.filter((s) => s.faite).length
    const ouverte = sousTachesOuvertes.has(c.id)

    // Pas de sous-tâches ou pas d'échéance → la zone correspondante n'est pas rendue
    const compteur = c.sousTaches.length
        ? `<button type="button" class="kb-soustaches" aria-expanded="${ouverte}" title="Afficher les sous-tâches">${icone("sousTaches")} ${faites}/${c.sousTaches.length}</button>`
        : ""
    const echeance = c.echeance
        ? `<span class="kb-echeance${retard ? " is-retard" : ""}">${icone("horloge")} ${formaterEcheance(c.echeance)}</span>`
        : ""
    const checklist =
        ouverte && c.sousTaches.length
            ? `<ul class="kb-checklist">${c.sousTaches
                  .map((s) => `<li><label><input type="checkbox" class="kb-check" data-sous="${s.id}"${s.faite ? " checked" : ""}> ${esc(s.texte)}</label></li>`)
                  .join("")}</ul>`
            : ""

    return `<article class="kb-card${c.terminee ? " is-done" : ""}" data-id="${c.id}" style="--kb-color:${col.couleur};--kb-text:${col.texte}">
        <div class="kb-card-top">
            <span class="kb-etiquette" style="--kb-color:${col.couleur};--kb-text:${col.texte}">${esc(col.nom)}</span>
            ${c.rdv ? `<span class="kb-rdv" title="${c.agenda ? "Rendez-vous, dans l'agenda" : "Rendez-vous"}">${icone("agenda")} RDV${c.agenda ? " · agenda" : ""}</span>` : ""}
            <button type="button" class="kb-menu-btn" aria-label="Paramètres de la carte" aria-haspopup="menu">${icone("reglages")}</button>
        </div>
        <h3>${esc(c.titre)}</h3>
        ${c.description ? `<p class="kb-description">${esc(c.description)}</p>` : ""}
        <div class="kb-meta">${compteur}${echeance}<span class="kb-priorite is-${c.priorite}">${PRIORITES[c.priorite].nom}</span></div>
        ${checklist}
    </article>`
}

function render() {
    elTabs.innerHTML = COLONNES.map(
        (col) =>
            `<button type="button" class="kb-tab${col.id === colonneActive ? " is-active" : ""}" data-tab="${col.id}" style="--kb-color:${col.couleur};--kb-text:${col.texte}">${esc(col.nom)} (${cartes.filter((c) => c.etiquette === col.id && passeFiltre(c)).length})</button>`,
    ).join("")

    // Attention : pas d'espace entre les balises de .kb-list, pour que :empty fonctionne
    elBoard.innerHTML = COLONNES.map((col) => {
        const liste = cartes.filter((c) => c.etiquette === col.id && passeFiltre(c))
        return `<div class="kb-col${col.id === colonneActive ? " is-active" : ""}" data-col="${col.id}" style="--kb-color:${col.couleur};--kb-text:${col.texte}">
            <header class="kb-col-head">
                <h3>${esc(col.nom)}</h3>
                <span class="kb-count">${liste.length}</span>
                <button type="button" class="kb-col-add" aria-label="Ajouter dans ${esc(col.nom)}">+</button>
            </header>
            <div class="kb-list" data-list="${col.id}">${liste.map(carteHtml).join("")}</div>
        </div>`
    }).join("")

    if (bulle) afficherBulle() // la bulle suit les modifications (sous-tâche cochée, etc.)
}

// --------------------------------------------------------------------------
// Menu d'actions d'une carte (⋯)
// Un seul menu flottant, ajouté au <body> pour ne jamais être coupé par la colonne.
// --------------------------------------------------------------------------

let elMenu
let menu = null // { id, vue: "principal" | "deplacer" | "reporter" }

function menuHtml(c) {
    if (menu.vue === "deplacer") {
        return `<button data-act="retour" class="kb-menu-retour">← Retour</button>` +
            COLONNES.map((col) =>
                `<button data-act="vers" data-col="${col.id}"${col.id === c.etiquette ? " disabled" : ""}><span class="kb-pastille" style="background:${col.couleur}"></span>${esc(col.nom)}</button>`,
            ).join("")
    }
    if (menu.vue === "reporter") {
        return `<button data-act="retour" class="kb-menu-retour">← Retour</button>
            <button data-act="plus1">+1 jour</button>
            <button data-act="demain">Demain</button>
            <button data-act="semaine">Semaine prochaine</button>
            <div class="kb-menu-date">
                <input type="datetime-local" id="kb-menu-date" value="${versChampDate(c.echeance)}">
                <button data-act="appliquer">Appliquer</button>
            </div>`
    }
    // Étiquette RDV : réservée aux tickets qui ont une échéance (heure précise)
    const rdv = c.rdv
        ? `<button data-act="agenda">${c.agenda ? "Retirer de l'agenda" : "Ajouter à l'agenda"}</button>
           <button data-act="rdv-off">Retirer l'étiquette RDV</button>`
        : `<button data-act="rdv-on"${c.echeance ? "" : " disabled"}>Étiquette RDV${c.echeance ? "" : " (échéance requise)"}</button>`
    return `<button data-act="deplacer">Déplacer vers…</button>
        <button data-act="reporter">Reporter…</button>
        ${rdv}
        <button data-act="terminer">${c.terminee ? "Rouvrir" : "Marquer comme terminée"}</button>`
}

function afficherMenu() {
    const c = cartes.find((x) => x.id === menu.id)
    if (!c) return fermerMenu()
    elMenu.innerHTML = menuHtml(c)
}

function ouvrirMenu(bouton, id) {
    if (menu && menu.id === id) return fermerMenu() // 2e clic = fermeture
    fermerBulle()
    menu = { id, vue: "principal" }
    afficherMenu()
    elMenu.hidden = false
    // Positionnement sous le bouton, sans dépasser de l'écran
    const r = bouton.getBoundingClientRect()
    const largeur = elMenu.offsetWidth
    elMenu.style.top = `${r.bottom + 4}px`
    elMenu.style.left = `${Math.max(8, Math.min(r.right - largeur, window.innerWidth - largeur - 8))}px`
}

function fermerMenu() {
    menu = null
    if (elMenu) elMenu.hidden = true
}

function actionMenu(e) {
    const bouton = e.target.closest("[data-act]")
    if (!bouton || bouton.disabled) return
    const id = menu.id
    const c = cartes.find((x) => x.id === id)
    const act = bouton.dataset.act

    if (act === "deplacer" || act === "reporter") { menu.vue = act; return afficherMenu() }
    if (act === "retour") { menu.vue = "principal"; return afficherMenu() }

    fermerMenu()
    if (act === "vers") setCartes(deplacerTrie(cartes, id, bouton.dataset.col))
    else if (act === "terminer") {
        modifier(id, { terminee: !c.terminee, termineLe: c.terminee ? null : Date.now() })
        if (!c.terminee) showToast("Ticket terminé : retrouve-le dans « Traités ce mois »")
    } // date de complétion : posée à la clôture, retirée à la réouverture
    else if (act === "rdv-on") modifier(id, { rdv: true, dureeMin: c.dureeMin || 60, agenda: false })
    else if (act === "rdv-off") modifier(id, { rdv: false, agenda: false })
    else if (act === "agenda") {
        modifier(id, { agenda: !c.agenda })
        showToast(c.agenda ? "Retiré de l'agenda" : "Ajouté à l'agenda")
    }
    else if (act === "plus1") modifier(id, { echeance: plusUnJour(c.echeance) })
    else if (act === "demain") modifier(id, { echeance: demain(c.echeance) })
    else if (act === "semaine") modifier(id, { echeance: semaineProchaine(c.echeance) })
    else if (act === "appliquer") {
        const valeur = document.getElementById("kb-menu-date").value
        if (valeur) modifier(id, { echeance: depuisChampDate(valeur) })
    }
}

// --------------------------------------------------------------------------
// Formulaire de création (<dialog>)
// --------------------------------------------------------------------------

function initFormulaire() {
    const dialog = document.getElementById("kb-dialog")
    const form = document.getElementById("kb-form")
    const selEtiquette = document.getElementById("kb-etiquette")
    const selPriorite = document.getElementById("kb-priorite")

    selEtiquette.innerHTML = COLONNES.map((c) => `<option value="${c.id}">${esc(c.nom)}</option>`).join("")
    selPriorite.innerHTML = Object.entries(PRIORITES).map(([id, p]) => `<option value="${id}">${p.nom}</option>`).join("")

    window.ouvrirFormulaireKanban = (etiquette) => {
        form.reset()
        selEtiquette.value = etiquette
        selPriorite.value = "moyenne"
        majOptionsRdv()
        dialog.showModal()
    }

    // Case « Rendez-vous » : affiche la durée et « Ajouter à l'agenda » (l'échéance devient obligatoire)
    const caseRdv = document.getElementById("kb-rdv")
    const champEcheance = document.getElementById("kb-echeance")
    function majOptionsRdv() {
        document.getElementById("kb-rdv-options").hidden = !caseRdv.checked
        champEcheance.required = caseRdv.checked
        champEcheance.setCustomValidity("")
    }
    caseRdv.addEventListener("change", majOptionsRdv)

    document.getElementById("kb-cancel").addEventListener("click", () => dialog.close())
    dialog.addEventListener("click", (e) => e.target === dialog && dialog.close()) // clic sur le fond

    form.addEventListener("submit", (e) => {
        e.preventDefault()
        const titre = document.getElementById("kb-titre").value.trim()
        if (!titre) return // titre obligatoire

        const nouvelle = {
            id: uid(),
            titre,
            description: document.getElementById("kb-description").value.trim(),
            etiquette: selEtiquette.value,
            priorite: selPriorite.value,
            echeance: depuisChampDate(document.getElementById("kb-echeance").value),
            terminee: false,
            termineLe: null,
            // étiquette RDV : heure précise (l'échéance est exigée par le champ), durée, présence dans l'agenda
            rdv: caseRdv.checked,
            dureeMin: Number(document.getElementById("kb-duree").value) || 60,
            agenda: caseRdv.checked && document.getElementById("kb-agenda").checked,
            // une sous-tâche par ligne
            sousTaches: document.getElementById("kb-soustaches").value
                .split("\n").map((t) => t.trim()).filter(Boolean)
                .map((texte) => ({ id: uid(), texte, faite: false })),
        }
        setCartes(inserer(cartes, nouvelle)) // placée selon la règle priorité > échéance
        dialog.close()
    })
}

// --------------------------------------------------------------------------
// Glisser-déposer (pointer events : souris ET tactile, sans bibliothèque)
//
// Principe : la vraie carte reste dans le DOM et sert de « marqueur » qu'on déplace
// d'une liste à l'autre pendant le drag ; une copie (« fantôme ») suit le doigt/la souris.
// Au lâcher, on lit la position finale de la carte dans le DOM et on met à jour les données.
// --------------------------------------------------------------------------

function initGlisserDeposer() {
    let depart = null // { x, y, carte, tactile, minuteur }
    let drag = null // { carte, fantome, dx, dy }

    elBoard.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return
        const carte = e.target.closest(".kb-card")
        // Les boutons / cases à cocher de la carte ne déclenchent JAMAIS un drag
        if (!carte || e.target.closest("button, input, label")) return

        depart = { x: e.clientX, y: e.clientY, carte, tactile: e.pointerType !== "mouse", minuteur: null }
        // Tactile : appui long avant de glisser, pour pouvoir encore faire défiler la page
        if (depart.tactile) depart.minuteur = setTimeout(() => commencer(depart.x, depart.y), 220)

        document.addEventListener("pointermove", bouger)
        document.addEventListener("pointerup", finir)
        document.addEventListener("pointercancel", finir)
    })

    // Une fois le drag lancé, empêche le défilement de la page au doigt
    document.addEventListener("touchmove", (e) => drag && e.preventDefault(), { passive: false })

    function commencer(x, y) {
        if (!depart || drag) return
        fermerMenu()
        fermerBulle()
        const { carte } = depart
        const r = carte.getBoundingClientRect()
        const fantome = carte.cloneNode(true)
        fantome.classList.add("kb-fantome")
        fantome.style.width = `${r.width}px`
        document.body.appendChild(fantome)
        carte.classList.add("is-placeholder")
        drag = { carte, fantome, dx: x - r.left, dy: y - r.top }
        placer(x, y)
    }

    function bouger(e) {
        if (!depart) return
        if (!drag) {
            const distance = Math.hypot(e.clientX - depart.x, e.clientY - depart.y)
            if (depart.tactile) {
                if (distance > 8) annuler() // le doigt a bougé avant l'appui long = c'est un scroll
            } else if (distance > 6) {
                commencer(e.clientX, e.clientY) // souris : petit seuil pour qu'un clic reste un clic
            }
            return
        }
        placer(e.clientX, e.clientY)
    }

    // Déplace le fantôme, et le marqueur dans la liste survolée
    function placer(x, y) {
        drag.fantome.style.left = `${x - drag.dx}px`
        drag.fantome.style.top = `${y - drag.dy}px`

        // Défilement automatique près des bords de l'écran
        if (y < 70) window.scrollBy(0, -14)
        else if (y > window.innerHeight - 70) window.scrollBy(0, 14)

        const survol = document.elementFromPoint(x, y) // le fantôme ignore les clics (pointer-events: none)
        const liste = survol?.closest(".kb-list") || survol?.closest(".kb-col")?.querySelector(".kb-list")
        if (!liste) return

        // On se place avant la première carte dont le milieu est sous le curseur
        const autres = [...liste.querySelectorAll(".kb-card:not(.is-placeholder)")]
        const avant = autres.find((c) => {
            const r = c.getBoundingClientRect()
            return y < r.top + r.height / 2
        })
        const dejaBien = drag.carte.parentElement === liste && drag.carte.nextElementSibling === (avant || null)
        if (!dejaBien) liste.insertBefore(drag.carte, avant || null)
    }

    function annuler() {
        clearTimeout(depart?.minuteur)
        depart = null
        document.removeEventListener("pointermove", bouger)
        document.removeEventListener("pointerup", finir)
        document.removeEventListener("pointercancel", finir)
    }

    function finir(e) {
        const etait = drag
        const annule = e.type === "pointercancel"
        drag = null
        annuler()
        if (!etait) return // simple clic, rien à faire

        etait.fantome.remove()
        if (annule) return render() // abandon : on redessine l'état d'origine

        // Position finale lue dans le DOM → on met à jour les données
        const liste = etait.carte.parentElement
        const suivante = etait.carte.nextElementSibling
        setCartes(deplacerA(cartes, etait.carte.dataset.id, liste.dataset.list, suivante ? suivante.dataset.id : null))
    }
}

// --------------------------------------------------------------------------
// Bulle de détail d'un ticket (façon bulle de chat, avec une petite queue)
// - clic sur un ticket        → bulle « épinglée » (reste ouverte)
// - survol > DELAI_SURVOL     → bulle temporaire (se ferme quand la souris la quitte)
// --------------------------------------------------------------------------

let elBulle
let bulle = null // { id, epingle }
let minuteurSurvol = null
let minuteurFermeture = null

function bulleHtml(c) {
    const col = colonne(c.etiquette)
    const faites = c.sousTaches.filter((s) => s.faite).length
    return `<button type="button" class="kb-bulle-fermer" aria-label="Fermer">×</button>
        <div class="kb-bulle-top" style="--kb-color:${col.couleur};--kb-text:${col.texte}">
            <span class="kb-etiquette">${esc(col.nom)}</span>
            <span class="kb-priorite is-${c.priorite}">${PRIORITES[c.priorite].nom}</span>
            ${c.terminee ? '<span class="kb-bulle-statut">Terminée</span>' : ""}
        </div>
        <h3>${esc(c.titre)}</h3>
        ${c.description ? `<p class="kb-bulle-desc">${esc(c.description)}</p>` : ""}
        ${c.rdv ? `<p class="kb-bulle-rdv">${icone("agenda")} Rendez-vous · ${c.dureeMin || 60} min${c.agenda ? " · dans l'agenda" : ""}</p>` : ""}
        ${c.echeance ? `<p class="kb-echeance${estEnRetard(c) ? " is-retard" : ""}">${icone("horloge")} ${formaterEcheance(c.echeance)}${estEnRetard(c) ? " · en retard" : ""}</p>` : ""}
        ${c.sousTaches.length
            ? `<p class="kb-bulle-sous">Sous-tâches · ${faites}/${c.sousTaches.length}</p>
               <ul class="kb-checklist">${c.sousTaches
                   .map((s) => `<li><label><input type="checkbox" class="kb-check" data-sous="${s.id}"${s.faite ? " checked" : ""}> ${esc(s.texte)}</label></li>`)
                   .join("")}</ul>`
            : ""}`
}

// Place la bulle à droite du ticket (sinon à gauche, sinon dessous / dessus)
// et règle la position de la queue pour qu'elle pointe vers le ticket.
function positionnerBulle() {
    const carte = elBoard.querySelector(`.kb-card[data-id="${bulle.id}"]`)
    if (!carte) return fermerBulle()

    const r = carte.getBoundingClientRect()
    const w = elBulle.offsetWidth
    const h = elBulle.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    const marge = 14
    const borne = (v, min, max) => Math.max(min, Math.min(v, max))
    let cote, left, top

    if (r.right + marge + w <= vw - 8) { cote = "gauche"; left = r.right + marge }
    else if (r.left - marge - w >= 8) { cote = "droite"; left = r.left - marge - w }
    else {
        cote = r.bottom + marge + h <= vh - 8 ? "haut" : "bas"
        left = borne(r.left + r.width / 2 - w / 2, 8, vw - w - 8)
        top = cote === "haut" ? r.bottom + marge : Math.max(8, r.top - marge - h)
    }
    if (cote === "gauche" || cote === "droite") top = borne(r.top, 8, Math.max(8, vh - h - 8))

    const queue = cote === "gauche" || cote === "droite"
        ? borne(r.top + r.height / 2 - top, 24, h - 24)
        : borne(r.left + r.width / 2 - left, 24, w - 24)

    elBulle.dataset.cote = cote
    elBulle.style.left = `${left}px`
    elBulle.style.top = `${top}px`
    elBulle.style.setProperty("--queue", `${queue}px`)
}

function afficherBulle() {
    const c = cartes.find((x) => x.id === bulle.id)
    if (!c) return fermerBulle()
    elBulle.innerHTML = bulleHtml(c)
    positionnerBulle()
}

function ouvrirBulle(id, epingle) {
    clearTimeout(minuteurSurvol)
    clearTimeout(minuteurFermeture)
    if (document.querySelector(".kb-fantome")) return // pas pendant un glisser-déposer
    fermerMenu()
    const dejaOuverte = bulle !== null
    bulle = { id, epingle: epingle || (bulle?.id === id && bulle.epingle) }
    elBulle.hidden = false
    afficherBulle()
    if (!dejaOuverte) {
        elBulle.classList.remove("is-ouverte")
        void elBulle.offsetWidth // relance l'animation d'apparition
        elBulle.classList.add("is-ouverte")
    }
}

function fermerBulle() {
    clearTimeout(minuteurSurvol)
    clearTimeout(minuteurFermeture)
    bulle = null
    if (elBulle) elBulle.hidden = true
}

// Survol : on arme un minuteur à l'entrée sur un ticket, on l'annule à la sortie
function initSurvol() {
    if (!window.matchMedia("(hover: hover)").matches) return // pas de survol au doigt : le clic suffit

    elBoard.addEventListener("mouseover", (e) => {
        const carte = e.target.closest(".kb-card")
        if (!carte || carte.contains(e.relatedTarget)) return
        clearTimeout(minuteurFermeture)
        if (bulle?.epingle) return // une bulle épinglée n'est pas remplacée par un survol
        clearTimeout(minuteurSurvol)
        minuteurSurvol = setTimeout(() => ouvrirBulle(carte.dataset.id, false), DELAI_SURVOL)
    })

    elBoard.addEventListener("mouseout", (e) => {
        const carte = e.target.closest(".kb-card")
        if (!carte || carte.contains(e.relatedTarget)) return
        clearTimeout(minuteurSurvol)
        // bulle de survol : on laisse un court délai pour pouvoir passer la souris dessus
        if (bulle && !bulle.epingle && !elBulle.contains(e.relatedTarget)) {
            minuteurFermeture = setTimeout(fermerBulle, 250)
        }
    })

    elBulle.addEventListener("mouseenter", () => clearTimeout(minuteurFermeture))
    elBulle.addEventListener("mouseleave", () => {
        if (bulle && !bulle.epingle) minuteurFermeture = setTimeout(fermerBulle, 250)
    })
}

// --------------------------------------------------------------------------
// Initialisation
// --------------------------------------------------------------------------

export default function initKanban() {
    elBoard = document.getElementById("kb-board")
    elTabs = document.getElementById("kb-tabs")
    if (!elBoard) return

    cartes = charger()
    const derniere = localStorage.getItem(CLE_COLONNE)
    if (colonne(derniere)) colonneActive = derniere

    elMenu = document.createElement("div")
    elMenu.className = "kb-menu"
    elMenu.hidden = true
    elMenu.setAttribute("role", "menu")
    document.body.appendChild(elMenu)

    elBulle = document.createElement("div")
    elBulle.className = "kb-bulle"
    elBulle.hidden = true
    elBulle.setAttribute("role", "dialog")
    elBulle.setAttribute("aria-label", "Détail du ticket")
    document.body.appendChild(elBulle)

    initFormulaire()
    initGlisserDeposer()
    render()
    initSurvol()

    // Filtre venu du dashboard (clic sur « Urgents » / « En retard »)
    document.addEventListener("kanban:filtre", (e) => {
        filtre = e.detail
        fermerBulle()
        majBarreFiltre()
        render()
    })
    document.getElementById("kb-filtre-reset").addEventListener("click", () => definirFiltre(null))
    localStorage.setItem(CLE_CARTES, JSON.stringify(cartes)) // 1er lancement / migration : le dashboard lit le storage
    afficherDashboard()

    // Onglets (mobile) : une seule colonne visible, la dernière consultée est mémorisée
    elTabs.addEventListener("click", (e) => {
        const onglet = e.target.closest("[data-tab]")
        if (!onglet) return
        colonneActive = onglet.dataset.tab
        localStorage.setItem(CLE_COLONNE, colonneActive)
        render()
    })

    // Clics dans le tableau (délégation d'événements : un seul écouteur pour toutes les cartes)
    elBoard.addEventListener("click", (e) => {
        const carte = e.target.closest(".kb-card")
        if (e.target.closest(".kb-menu-btn")) return ouvrirMenu(e.target.closest(".kb-menu-btn"), carte.dataset.id)
        if (e.target.closest(".kb-soustaches")) {
            const id = carte.dataset.id
            sousTachesOuvertes.has(id) ? sousTachesOuvertes.delete(id) : sousTachesOuvertes.add(id)
            return render()
        }
        const ajout = e.target.closest(".kb-col-add")
        if (ajout) return window.ouvrirFormulaireKanban(ajout.closest(".kb-col").dataset.col)
        // Clic sur le ticket lui-même (hors boutons / cases) → bulle de détail épinglée
        if (carte && !e.target.closest("button, input, label, .kb-checklist")) ouvrirBulle(carte.dataset.id, true)
    })

    // Cocher / décocher une sous-tâche
    elBoard.addEventListener("change", (e) => {
        if (!e.target.classList.contains("kb-check")) return
        const id = e.target.closest(".kb-card").dataset.id
        const c = cartes.find((x) => x.id === id)
        modifier(id, { sousTaches: c.sousTaches.map((s) => (s.id === e.target.dataset.sous ? { ...s, faite: !s.faite } : s)) })
    })

    // Retrait d'un rendez-vous depuis l'agenda : le kanban possède les données et les modifie
    document.addEventListener("agenda:retirer", (e) => modifier(e.detail, { agenda: false }))

    document.getElementById("kb-new").addEventListener("click", () => window.ouvrirFormulaireKanban(colonneActive))

    // Menu : actions + fermeture (clic extérieur, Échap, défilement)
    elMenu.addEventListener("click", actionMenu)
    document.addEventListener("pointerdown", (e) => {
        if (menu && !elMenu.contains(e.target) && !e.target.closest(".kb-menu-btn")) fermerMenu()
    })
    document.addEventListener("keydown", (e) => e.key === "Escape" && fermerMenu())
    window.addEventListener("scroll", fermerMenu, true)
    window.addEventListener("resize", fermerMenu)

    // Bulle : cocher une sous-tâche, fermer (×, Échap, clic extérieur), suivre le défilement
    elBulle.addEventListener("change", (e) => {
        if (!e.target.classList.contains("kb-check")) return
        const c = cartes.find((x) => x.id === bulle.id)
        modifier(bulle.id, { sousTaches: c.sousTaches.map((s) => (s.id === e.target.dataset.sous ? { ...s, faite: !s.faite } : s)) })
    })
    elBulle.addEventListener("click", (e) => e.target.closest(".kb-bulle-fermer") && fermerBulle())
    document.addEventListener("pointerdown", (e) => {
        if (bulle && !elBulle.contains(e.target) && !e.target.closest(".kb-card")) fermerBulle()
    })
    document.addEventListener("keydown", (e) => e.key === "Escape" && fermerBulle())
    window.addEventListener("scroll", () => bulle && positionnerBulle(), true)
    window.addEventListener("resize", () => bulle && positionnerBulle())

    // Rafraîchit chaque minute pour que le rouge « en retard » apparaisse sans recharger
    setInterval(() => !menu && !bulle && !document.querySelector(".kb-fantome") && render(), 60_000)
}
