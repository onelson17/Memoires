// SUIVI DES OBJECTIFS (PARAMÈTRES) : QUOTIDIENS (TICKETS DU KANBAN) ET MENSUELS (OBJECTIFS MAJEURS)

const lire = (cle, defaut) => {
    try {
        return JSON.parse(localStorage.getItem(cle)) ?? defaut
    } catch {
        return defaut
    }
}
const esc = (texte) =>
    String(texte).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
const minuit = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

// CHIFFRES QUOTIDIENS (FONCTION PURE) : AUJOURD'HUI + TICKETS TERMINÉS SUR LES 7 DERNIERS JOURS
export function suiviQuotidien(tickets, maintenant = new Date()) {
    const jours = Array.from({ length: 7 }, (_, i) => new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - 6 + i))
    const semaine = jours.map((date) => ({
        date,
        faits: tickets.filter((t) => t.terminee && t.termineLe && minuit(new Date(t.termineLe)) === date.getTime()).length,
    }))
    const ouverts = tickets.filter((t) => !t.terminee && t.echeance)
    return {
        semaine,
        faitsAujourdhui: semaine[6].faits,
        restants: ouverts.filter((t) => minuit(new Date(t.echeance)) === minuit(maintenant)).length,
        enRetard: ouverts.filter((t) => new Date(t.echeance).getTime() < maintenant.getTime()).length,
    }
}

// UNE LIGNE PAR MOIS AYANT DES OBJECTIFS DÉFINIS, DU PLUS RÉCENT AU PLUS ANCIEN (FONCTION PURE)
export function suiviMensuel(parMois) {
    return Object.entries(parMois)
        .map(([mois, liste]) => {
            const definis = (Array.isArray(liste) ? liste : []).filter((o) => o?.texte)
            return { mois, definis, atteints: definis.filter((o) => o.fait).length }
        })
        .filter((m) => m.definis.length)
        .sort((a, b) => b.mois.localeCompare(a.mois))
}

const nomMois = (cle) => {
    const [a, m] = cle.split("-").map(Number)
    return new Date(a, m - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
}

function afficherSuivi() {
    const jour = document.getElementById("sv-jour")
    const mois = document.getElementById("sv-mois")
    if (!jour || !mois) return

    const q = suiviQuotidien(lire("objectifs", []))
    const max = Math.max(1, ...q.semaine.map((j) => j.faits))
    jour.innerHTML = `
        <ul class="sv-chiffres">
            <li><strong>${q.faitsAujourdhui}</strong> terminés aujourd'hui</li>
            <li><strong>${q.restants}</strong> prévus aujourd'hui, à faire</li>
            <li><strong>${q.enRetard}</strong> en retard</li>
        </ul>
        <p class="sv-legende">Tickets terminés sur les 7 derniers jours</p>
        <ul class="sv-barres">${q.semaine.map((j) => `
            <li>
                <span class="sv-valeur">${j.faits}</span>
                <span class="sv-colonne"><span style="height:${(j.faits / max) * 100}%"></span></span>
                <span class="sv-jour">${j.date.toLocaleDateString("fr-FR", { weekday: "short" })}</span>
            </li>`).join("")}
        </ul>`

    const lignes = suiviMensuel(lire("objectifsMois", {}))
    mois.innerHTML = lignes.length
        ? lignes.map((m, i) => `
            <details class="sv-mois" ${i === 0 ? "open" : ""}>
                <summary>
                    <span class="sv-nom">${nomMois(m.mois)}</span>
                    <span class="sv-barre"><span style="width:${(m.atteints / m.definis.length) * 100}%"></span></span>
                    <span>${m.atteints}/${m.definis.length}</span>
                </summary>
                <ul>${m.definis.map((o) => `<li class="${o.fait ? "is-fait" : ""}">${o.fait ? "✓" : "○"} ${esc(o.texte)}</li>`).join("")}</ul>
            </details>`).join("")
        : `<p class="sv-vide">Aucun objectif mensuel défini. Utilisez le bouton « Objectifs du mois » sur l'accueil.</p>`
}

// RECALCULE À CHAQUE FOIS QUE L'ONGLET PARAMÈTRES DEVIENT VISIBLE
export default function initSuivi() {
    const section = document.getElementById("parametres")
    if (!section) return
    new MutationObserver(() => section.classList.contains("active") && afficherSuivi())
        .observe(section, { attributes: true, attributeFilter: ["class"] })
    afficherSuivi()
}
