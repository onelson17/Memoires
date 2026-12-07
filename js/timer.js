import { showToast } from "./utils.js"

// TIMER DE CONCENTRATION (DANS LE DASHBOARD, SOUS L'HORLOGE)
// ÉTATS : "idle" (RÉGLAGE) → "running" ⇄ "paused" → "done" (ALERTE) → "idle"
// L'ÉTAT EST SAUVEGARDÉ DANS LE LOCALSTORAGE : UN RECHARGEMENT DE PAGE NE FAIT PAS PERDRE LE TIMER

const CLE_TIMER = "timerConcentration"
const MIN_MINUTES = 1
const MAX_MINUTES = 180

const ICONES = {
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
}

let etat = "idle"
let dureeMin = 25
let fin = null // TIMESTAMP DE FIN (QUAND LE TIMER TOURNE)
let reste = 0 // MILLISECONDES RESTANTES (QUAND IL EST EN PAUSE)
let tic = null // INTERVALLE D'AFFICHAGE
let clignote = null // INTERVALLE DU CLIGNOTEMENT DU TITRE DE L'ONGLET
let audio = null // CONTEXTE AUDIO (CRÉÉ AU CLIC SUR "LANCER", CAR LE NAVIGATEUR EXIGE UN GESTE)
const titreBase = document.title

const el = (id) => document.getElementById(id)
const pad = (n) => String(n).padStart(2, "0")

// SVG D'ICÔNE POUR LES BOUTONS
function icone(nom) {
    return `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nom]}</svg>`
}

// MINUTES SAISIES → ENTIER ENTRE MIN_MINUTES ET MAX_MINUTES (25 SI LA SAISIE EST INVALIDE)
function bornerMinutes(valeur) {
    const n = Math.round(Number(valeur))
    if (Number.isNaN(n)) return 25
    return Math.max(MIN_MINUTES, Math.min(MAX_MINUTES, n))
}

// MILLISECONDES → "MM:SS" (ARRONDI AU SUPÉRIEUR : UN TIMER DE 25 MIN AFFICHE 25:00 AU DÉPART)
function formater(ms) {
    const secondes = Math.ceil(ms / 1000)
    return `${pad(Math.floor(secondes / 60))}:${pad(secondes % 60)}`
}

// SAUVEGARDE DE L'ÉTAT DANS LE LOCALSTORAGE
function sauver() {
    localStorage.setItem(CLE_TIMER, JSON.stringify({ etat, dureeMin, fin, reste }))
}

// LECTURE DE L'ÉTAT SAUVEGARDÉ (CLÉ ABSENTE OU JSON INVALIDE → VALEURS PAR DÉFAUT)
function charger() {
    try {
        const s = JSON.parse(localStorage.getItem(CLE_TIMER))
        if (!s) return
        dureeMin = bornerMinutes(s.dureeMin)
        if (["running", "paused", "done"].includes(s.etat)) {
            etat = s.etat
            fin = Number(s.fin) || null
            reste = Number(s.reste) || 0
        }
    } catch {
        /* JSON CORROMPU : ON REPART DE ZÉRO */
    }
}

// MISE À JOUR DU DOM SELON L'ÉTAT (data-etat PILOTE L'AFFICHAGE EN CSS)
function afficher() {
    const timer = el("kb-timer")
    if (!timer) return
    timer.dataset.etat = etat

    const restant = etat === "running" ? Math.max(0, fin - Date.now()) : reste
    el("kb-timer-affichage").textContent = etat === "done" ? "Terminé !" : formater(restant)
    el("kb-timer-minutes").value = dureeMin

    const lancer = el("kb-timer-lancer")
    if (etat === "running") {
        lancer.innerHTML = icone("pause")
        lancer.setAttribute("aria-label", "Mettre en pause")
    } else {
        lancer.innerHTML = `${icone("play")}<span>${etat === "paused" ? "Reprendre" : "Concentration"}</span>`
        lancer.setAttribute("aria-label", etat === "paused" ? "Reprendre" : "Lancer le timer de concentration")
    }
    el("kb-timer-stop").innerHTML = icone(etat === "done" ? "check" : "stop")
    el("kb-timer-stop").setAttribute("aria-label", etat === "done" ? "Fermer l'alerte" : "Arrêter le timer")

    // LE COMPTE À REBOURS EST AUSSI DANS LE TITRE DE L'ONGLET (UTILE QUAND LE DASHBOARD EST MASQUÉ)
    if (!clignote) document.title = etat === "running" ? `⏱ ${formater(restant)} · ${titreBase}` : titreBase
}

// DÉMARRE LE RYTHME D'AFFICHAGE (4 FOIS PAR SECONDE, POUR ÊTRE PRÉCIS À LA SECONDE PRÈS)
function demarrerTic() {
    clearInterval(tic)
    tic = setInterval(tictac, 250)
}

function arreterTic() {
    clearInterval(tic)
    tic = null
}

// À CHAQUE TIC : ON COMPARE À L'HEURE DE FIN (PAS DE DÉCOMPTE : ROBUSTE QUAND L'ONGLET EST EN ARRIÈRE-PLAN)
function tictac() {
    if (Date.now() >= fin) return terminer()
    afficher()
}

// DEMANDE LA PERMISSION DE NOTIFIER (UNE SEULE FOIS, AU PREMIER LANCEMENT)
function demanderNotifications() {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission()
}

// LANCE (DEPUIS LE RÉGLAGE) OU REPREND (DEPUIS LA PAUSE) LE TIMER
function lancer() {
    if (etat === "idle") {
        dureeMin = bornerMinutes(el("kb-timer-minutes").value)
        reste = dureeMin * 60_000
    }
    fin = Date.now() + reste
    etat = "running"
    demanderNotifications()
    if (!audio && window.AudioContext) audio = new AudioContext() // LE CLIC EST UN GESTE UTILISATEUR : LE SON SERA AUTORISÉ
    sauver()
    afficher()
    demarrerTic()
}

// MET EN PAUSE : ON MÉMORISE CE QU'IL RESTE
function pause() {
    reste = Math.max(0, fin - Date.now())
    etat = "paused"
    fin = null
    arreterTic()
    sauver()
    afficher()
}

// ARRÊTE ET REMET À ZÉRO (OU FERME L'ALERTE UNE FOIS LE TEMPS ÉCOULÉ)
function arreter() {
    etat = "idle"
    fin = null
    reste = 0
    arreterTic()
    arreterClignotement()
    sauver()
    afficher()
}

// TEMPS ÉCOULÉ : ÉTAT "done" PUIS ALERTE
function terminer() {
    etat = "done"
    fin = null
    reste = 0
    arreterTic()
    sauver()
    afficher()
    alerter()
}

// ALERTE DE FIN : MESSAGE À L'ÉCRAN, SON, NOTIFICATION SYSTÈME ET TITRE D'ONGLET QUI CLIGNOTE
function alerter() {
    showToast(`Temps de concentration terminé (${dureeMin} min). Fais une pause !`)
    biper()

    if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Temps de concentration terminé", { body: `${dureeMin} minutes écoulées. Fais une pause !` })
    }

    // CLIGNOTEMENT DU TITRE JUSQU'À CE QUE L'ONGLET SOIT REVENU AU PREMIER PLAN OU L'ALERTE FERMÉE
    if (document.hidden) {
        let alt = false
        clignote = setInterval(() => {
            alt = !alt
            document.title = alt ? "⏰ Terminé !" : titreBase
        }, 1000)
    }
}

// STOPPE LE CLIGNOTEMENT DU TITRE
function arreterClignotement() {
    clearInterval(clignote)
    clignote = null
    document.title = titreBase
}

// TROIS PETITS BIPS (WEB AUDIO : UN OSCILLATEUR PAR BIP, AVEC UN FONDU POUR ÉVITER LES CLAQUEMENTS)
function biper() {
    try {
        if (!audio && window.AudioContext) audio = new AudioContext()
        if (!audio) return
        audio.resume()
        ;[0, 0.35, 0.7].forEach((decalage) => {
            const t = audio.currentTime + decalage
            const osc = audio.createOscillator()
            const gain = audio.createGain()
            osc.type = "sine"
            osc.frequency.value = 880
            gain.gain.setValueAtTime(0.0001, t)
            gain.gain.exponentialRampToValueAtTime(0.25, t + 0.03)
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
            osc.connect(gain).connect(audio.destination)
            osc.start(t)
            osc.stop(t + 0.28)
        })
    } catch {
        /* SON INDISPONIBLE : LE MESSAGE ET LA NOTIFICATION SUFFISENT */
    }
}

// INITIALISATION : RESTAURE L'ÉTAT SAUVEGARDÉ PUIS BRANCHE LES BOUTONS
export function initTimer() {
    if (!el("kb-timer")) return
    charger()

    // UN TIMER QUI TOURNAIT PENDANT QUE LA PAGE ÉTAIT FERMÉE : ENCORE EN COURS, OU DÉJÀ ÉCOULÉ
    if (etat === "running") {
        if (fin && fin > Date.now()) demarrerTic()
        else terminer()
    }
    afficher()

    // RÉGLAGE DE LA DURÉE : SAISIE DIRECTE OU BOUTONS − / + (PAS DE 5 MIN)
    el("kb-timer-minutes").addEventListener("change", (e) => {
        dureeMin = bornerMinutes(e.target.value)
        e.target.value = dureeMin
        sauver()
    })
    document.querySelectorAll(".kb-timer-pas").forEach((bouton) => {
        bouton.addEventListener("click", () => {
            dureeMin = bornerMinutes(bornerMinutes(el("kb-timer-minutes").value) + Number(bouton.dataset.pas))
            el("kb-timer-minutes").value = dureeMin
            sauver()
        })
    })

    el("kb-timer-lancer").addEventListener("click", () => (etat === "running" ? pause() : lancer()))
    el("kb-timer-stop").addEventListener("click", arreter)

    // RETOUR SUR L'ONGLET : LE CLIGNOTEMENT S'ARRÊTE
    document.addEventListener("visibilitychange", () => !document.hidden && arreterClignotement())
}
