const loaders = {
  automation: () => import("../app/assets/js/pages/automation.js"),
  buyer: () => import("../app/assets/js/pages/buyer.js"),
  calendar: () => import("../app/assets/js/pages/calendar.js"),
  commission: () => import("../app/assets/js/pages/commission.js"),
  customFieldsSettings: () => import("../app/assets/js/pages/custom-fields-settings.js"),
  emailSendingSettings: () => import("../app/assets/js/pages/email-sending-settings.js"),
  emailTemplates: () => import("../app/assets/js/pages/email-templates.js"),
  finances: () => import("../app/assets/js/pages/finances.js"),
  goals: () => import("../app/assets/js/pages/goals.js"),
  googleSheetsImportHistory: () => import("../app/assets/js/pages/google-sheets-import-history.js"),
  googleSheetsSettings: () => import("../app/assets/js/pages/google-sheets-settings.js"),
  leadFileImport: () => import("../app/assets/js/pages/lead-file-import.js"),
  notifications: () => import("../app/assets/js/pages/notifications.js"),
  pushSettings: () => import("../app/assets/js/pages/push-settings.js"),
  referrals: () => import("../app/assets/js/pages/referrals.js"),
  reports: () => import("../app/assets/js/pages/reports.js"),
  scheduler: () => import("../app/assets/js/pages/scheduler.js"),
  seller: () => import("../app/assets/js/pages/seller.js"),
  teamDashboard: () => import("../app/assets/js/pages/team-dashboard.js"),
  teamJoin: () => import("../app/assets/js/pages/team-join.js"),
  teamManagement: () => import("../app/assets/js/pages/team-management.js"),
  teamPermissions: () => import("../app/assets/js/pages/team-permissions.js"),
};

const pending = new Map();

export async function loadPage(name) {
  if (window.App && window.App.pages && window.App.pages[name]) return window.App.pages[name];
  const loader = loaders[name];
  if (!loader) return null;
  if (!pending.has(name)) {
    pending.set(
      name,
      loader().catch((err) => {
        pending.delete(name);
        throw err;
      }),
    );
  }
  await pending.get(name);
  return window.App && window.App.pages ? window.App.pages[name] : null;
}
