import { loadPage } from "./page-loaders.js";
import { unmountPage } from "./ui/mount.js";

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.loadPage = loadPage;
window.App.unmountPage = unmountPage;

// Core runtime + primary entry views loaded eagerly on boot.
// Secondary routes and Settings sub-pages lazy-load via loadPage().
import "../app/assets/js/core/i18n.js";
import "../app/assets/js/core/utils.js";
import "../app/assets/js/core/lead-file.js";
import "../app/assets/js/core/commission.js";
import "../app/assets/js/core/follow-up.js";
import "../app/assets/js/core/response-stats.js";
import "../app/assets/js/core/starter-packs.js";
import "../app/assets/js/core/quick-add.js";
import "../app/assets/js/core/header-actions.js";
import "../app/assets/js/data/store.js";
import "../app/assets/js/data/supabase-client.js";
import "../app/assets/js/data/workspace.js";
import "../app/assets/js/data/data-service.js";
import "../app/assets/js/core/customization.js";
import "../app/assets/js/core/pwa.js";
import "../app/assets/js/core/mobile-nav.js";
import "../app/assets/js/core/push.js";
import "../app/assets/js/ui/custom-fields-ui.js";
import "../app/assets/js/core/derived.js";
import "../app/assets/js/data/backup.js";
import "../app/assets/js/app.js";

// notifications.js must load eagerly for App.notificationsUI (bell widget).
// NotificationsPage.jsx overrides App.pages.notifications with the Preact page.
import "../app/assets/js/pages/notifications.js";
// All primary entry views migrated to Preact JSX.
import "./pages/ContactsPage.jsx";
import "./pages/DealsPage.jsx";
import "./pages/ReleasePage.jsx";
import "./pages/PropertiesPage.jsx";
import "./pages/ActivitiesPage.jsx";
import "./pages/TasksPage.jsx";
import "./pages/OnboardingPage.jsx";
import "./pages/NotificationsPage.jsx";

import "../app/assets/js/boot.js";
