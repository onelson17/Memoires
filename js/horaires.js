// HORAIRES DE TRAVAIL SUR 7 JOURS (DEUX PLAGES PAR JOUR : MATIN ET APRÈS-MIDI)
// STOCKAGE : localStorage "horairesTravail" = { "1": { actif, d1, f1, d2, f2 }, ... "0" } (CLÉ = Date.getDay(), 0 = DIMANCHE)

const CLE = "horairesTravail"
export const JOURS_SEMAINE = [
    [1, "Lundi"], [2, "Mardi"], [3, "Mercredi"], [4, "Jeudi"], [5, "Vendredi"], [6, "Samedi"], [0, "Dimanche"],
]

// null TANT QUE RIEN N'A ÉTÉ ENREGISTRÉ : L'AGENDA RESTE ALORS NEUTRE
export function lireHoraires() {
    try {
        const valeur = JSON.parse(localStorage.getItem(CLE))
        return valeur && typeof valeur === "object" ? valeur : null
    } catch {
        return null
    }
}

const enMinutes = (hhmm) => {
    const [h, m] = String(hhmm || "").split(":").map(Number)
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
}

// PLAGES TRAVAILLÉES D'UNE DATE, EN MINUTES DEPUIS MINUIT : [[540, 720], [840, 1080]] (FONCTION PURE)
export function plagesTravail(horaires, date) {
    const jour = horaires?.[date.getDay()]
    if (!jour?.actif) return []
    return [[jour.d1, jour.f1], [jour.d2, jour.f2]]
        .map(([d, f]) => [enMinutes(d), enMinutes(f)])
        .filter(([d, f]) => d !== null && f !== null && f > d)
}

// VALEURS PROPOSÉES AU PREMIER RÉGLAGE
const parDefaut = (jour) => ({ actif: jour >= 1 && jour <= 5, d1: "09:00", f1: "12:00", d2: "14:00", f2: "18:00" })

// FORMULAIRE DANS L'AGENDA ; `apres` EST APPELÉ QUAND IL SE FERME (POUR REDESSINER LA GRILLE)
export function initHoraires(apres) {
    const bouton = document.getElementById("ag-horaires-btn")
    const form = document.getElementById("ag-horaires")
    const lignes = document.getElementById("ag-horaires-lignes")
    const corps = document.getElementById("ag-corps")
    if (!bouton || !form) return () => {}

    function remplir() {
        const horaires = lireHoraires()
        lignes.innerHTML = JOURS_SEMAINE.map(([n, nom]) => {
            const j = horaires?.[n] || parDefaut(n)
            const champ = (cle, libelle) => `<input type="time" name="${cle}" value="${/^\d\d:\d\d$/.test(j[cle]) ? j[cle] : ""}" aria-label="${nom} : ${libelle}">`
            return `<div class="ag-h-ligne" data-jour="${n}">
                <label class="ag-h-jour"><input type="checkbox" name="actif" ${j.actif ? "checked" : ""}> ${nom}</label>
                <span class="ag-h-plage">${champ("d1", "début du matin")}<span>à</span>${champ("f1", "fin du matin")}</span>
                <span class="ag-h-plage">${champ("d2", "début de l'après-midi")}<span>à</span>${champ("f2", "fin de l'après-midi")}</span>
            </div>`
        }).join("")
    }

    function basculer(ouvert) {
        form.hidden = !ouvert
        corps.hidden = ouvert
        bouton.setAttribute("aria-expanded", String(ouvert))
        if (ouvert) remplir()
        else apres()
    }

    bouton.addEventListener("click", () => basculer(form.hidden))
    document.getElementById("ag-horaires-annuler").addEventListener("click", () => basculer(false))
    form.addEventListener("submit", (event) => {
        event.preventDefault()
        const horaires = {}
        lignes.querySelectorAll(".ag-h-ligne").forEach((ligne) => {
            const valeur = (nom) => ligne.querySelector(`[name="${nom}"]`)
            horaires[ligne.dataset.jour] = {
                actif: valeur("actif").checked,
                d1: valeur("d1").value, f1: valeur("f1").value, d2: valeur("d2").value, f2: valeur("f2").value,
            }
        })
        localStorage.setItem(CLE, JSON.stringify(horaires))
        basculer(false)
    })

    // POUR REFERMER LE FORMULAIRE QUAND L'AGENDA SE FERME
    return () => {
        form.hidden = true
        corps.hidden = false
        bouton.setAttribute("aria-expanded", "false")
    }
}
