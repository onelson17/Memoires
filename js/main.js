import router from "./router.js"
import initSidebar from "./sidebar.js"
import initTaskToggle from "./taskToggle.js"
import initSuivi from "./suivi.js"
import initObjectifsMois from "./objectifsMois.js"
import { ajoutLivres, afficherLivres, initExport, initApparence } from "./parametres.js"
import { alimenterDropdown } from "./accueil.js"
import { bookSelected } from "./accueil.js"
import { submitTaskform } from "./accueil.js"
import { afficherCartes } from "./ecrits.js"
import { verifDate } from "./accueil.js"
import { ecritureLibre } from "./accueil.js"
import { majdDashboard } from "./parametres.js"
import { initCartes } from "./ecrits.js"
import { initAccordion } from "./accueil.js"
import initKanban from "./kanban.js"
import { initDashboard } from "./dashboard.js"
import { initTimer } from "./timer.js"
import { initAgenda } from "./agenda.js"


router()
initSidebar()
initTaskToggle()
ajoutLivres()
afficherLivres()
initExport()
initApparence()
initObjectifsMois()
alimenterDropdown()
bookSelected()
submitTaskform()
afficherCartes()
verifDate()
ecritureLibre()
majdDashboard()
initCartes()
initAccordion()
initKanban()
initDashboard()
initTimer()
initAgenda()
initSuivi() // après initKanban : les tickets sont déjà chargés
