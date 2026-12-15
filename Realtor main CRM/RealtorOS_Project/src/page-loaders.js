const loaders = {
  // ── Lazily-loaded pages ──────────────────────────────────────────────────────
  // (Core pages contacts, deals, pipeline, release, properties, activities,
  //  tasks, onboarding, notifications are eagerly imported in src/main.js.)
  automation: () => import("./pages/AutomationPage.jsx"),
  followupSetup: () => import("./pages/FollowupSetupPage.jsx"),
  buyer: () => import("./pages/BuyerPage.jsx"),
  calendar: () => import("./pages/CalendarPage.jsx"),
  commission: () => import("./pages/CommissionPage.jsx"),
  customFieldsSettings: () => import("./pages/CustomFieldsSettingsPage.jsx"),
  emailSendingSettings: () => import("./pages/EmailSendingSettingsPage.jsx"),
  emailTemplates: () => import("./pages/EmailTemplatesPage.jsx"),
  finances: () => import("./pages/FinancesPage.jsx"),
  goals: () => import("./pages/GoalsPage.jsx"),
  googleSheetsImportHistory: () => import("./pages/GoogleSheetsImportHistoryPage.jsx"),
  googleSheetsSettings: () => import("./pages/GoogleSheetsSettingsPage.jsx"),
  leadFileImport: () => import("./pages/LeadFileImportPage.jsx"),
  pushSettings: () => import("./pages/PushSettingsPage.jsx"),
  referrals: () => import("./pages/ReferralsPage.jsx"),
  reports: () => import("./pages/ReportsPage.jsx"),
  scheduler: () => import("./pages/SchedulerPage.jsx"),
  seller: () => import("./pages/SellerPage.jsx"),
  teamDashboard: () => import("./pages/TeamDashboardPage.jsx"),
  teamJoin: () => import("./pages/TeamJoinPage.jsx"),
  teamManagement: () => import("./pages/TeamManagementPage.jsx"),
  teamPermissions: () => import("./pages/TeamPermissionsPage.jsx"),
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
