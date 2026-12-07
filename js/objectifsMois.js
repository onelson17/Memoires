// FOOTER : LES 3 OBJECTIFS MAJEURS DU MOIS EN COURS
// STOCKAGE : localStorage "objectifsMois" = { "2026-12": [ { texte, fait }, x3 ], ... }
// UN NOUVEAU MOIS REPART SUR 3 EMPLACEMENTS VIDES, LES MOIS PASSÉS SONT CONSERVÉS

const CLE = "objectifsMois"
const NB = 3

const cleMois = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`

function lireTout() {
    try {
        const valeur = JSON.parse(localStorage.getItem(CLE))
        return valeur && typeof valeur === "object" ? valeur : {}
    } catch {
        return {}
    }
}

// LES 3 EMPLACEMENTS D'UN MOIS, TOUJOURS AU COMPLET
function objectifsDu(mois) {
    const liste = lireTout()[mois] || []
    return Array.from({ length: NB }, (_, i) => ({ texte: liste[i]?.texte || "", fait: Boolean(liste[i]?.fait) }))
}

export default function initObjectifsMois() {
    const liste = document.getElementById("om-liste")
    if (!liste) return
    const champs = [...liste.querySelectorAll(".om-texte")]
    const cases = [...liste.querySelectorAll(".om-case")]
    let mois = cleMois()

    // MET À JOUR L'ÉTAT VISUEL (BARRÉ, CASE GRISÉE SI VIDE, COMPTEUR)
    function majEtat() {
        cases.forEach((coche, i) => {
            const vide = !champs[i].value.trim()
            coche.disabled = vide
            if (vide) coche.checked = false
            coche.closest(".om-item").classList.toggle("is-fait", coche.checked)
        })
        const definis = champs.filter((champ) => champ.value.trim()).length
        document.getElementById("om-compte").textContent = `${cases.filter((c) => c.checked).length}/${definis} atteints`
    }

    // LE FOOTER N'AFFICHE QUE LES OBJECTIFS DÉFINIS (ET DISPARAÎT S'IL N'Y EN A AUCUN)
    function majVisibilite() {
        champs.forEach((champ) => (champ.closest(".om-item").hidden = !champ.value.trim()))
        liste.closest(".om").hidden = champs.every((champ) => !champ.value.trim())
    }

    function afficher() {
        mois = cleMois()
        objectifsDu(mois).forEach((objectif, i) => {
            champs[i].value = objectif.texte
            cases[i].disabled = false
            cases[i].checked = objectif.fait
        })
        const nom = new Date().toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
        document.getElementById("om-mois").textContent = nom
        majEtat()
        majVisibilite()
    }

    function enregistrer() {
        majEtat()
        const tout = lireTout()
        tout[mois] = champs.map((champ, i) => ({ texte: champ.value.trim(), fait: cases[i].checked }))
        localStorage.setItem(CLE, JSON.stringify(tout))
    }

    // FENÊTRE « OBJECTIFS DU MOIS » : CHAQUE OBJECTIF SE DÉFINIT SÉPARÉMENT
    const fenetre = document.getElementById("om-dialog")
    const lignes = [...fenetre.querySelectorAll(".om-ligne")]
    document.getElementById("om-ouvrir").addEventListener("click", () => {
        lignes.forEach((ligne, i) => (ligne.querySelector("input").value = champs[i].value))
        fenetre.showModal()
    })
    document.getElementById("om-fermer").addEventListener("click", () => fenetre.close())
    fenetre.addEventListener("click", (event) => {
        if (event.target === fenetre) fenetre.close()
    })
    lignes.forEach((ligne, i) => {
        ligne.addEventListener("submit", (event) => {
            event.preventDefault()
            const texte = ligne.querySelector("input").value.trim()
            // UN TEXTE NOUVEAU REPART « NON ATTEINT »
            if (texte !== champs[i].value) cases[i].checked = false
            champs[i].value = texte
            enregistrer()
            majVisibilite()
            const bouton = ligne.querySelector("button")
            bouton.textContent = texte ? "Enregistré ✓" : "Effacé"
            setTimeout(() => (bouton.textContent = "Définir"), 1500)
        })
    })

    liste.addEventListener("input", enregistrer)
    liste.addEventListener("change", () => {
        enregistrer()
        majVisibilite()
    })
    // ENTRÉE VALIDE LA SAISIE
    liste.addEventListener("keydown", (event) => {
        if (event.key === "Enter") event.target.blur()
    })
    // CHANGEMENT DE MOIS PENDANT QUE LA PAGE RESTE OUVERTE
    setInterval(() => {
        if (cleMois() !== mois) afficher()
    }, 60_000)

    afficher()
}
