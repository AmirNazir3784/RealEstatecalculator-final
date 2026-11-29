import { loadPage } from "./page-loaders.js";

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.loadPage = loadPage;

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

// Primary modules needed for Today, Dashboard, Contacts, Deals, Properties,
// Tasks, Activities, + New quick menu, and onboarding guide.
import "../app/assets/js/pages/contacts.js";
import "../app/assets/js/pages/properties.js";
import "../app/assets/js/pages/deals.js";
import "../app/assets/js/pages/activities.js";
import "../app/assets/js/pages/tasks.js";
import "../app/assets/js/pages/release.js";
import "../app/assets/js/pages/onboarding.js";

import "../app/assets/js/boot.js";
