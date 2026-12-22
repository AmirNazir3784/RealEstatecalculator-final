import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Icon, LoadingState, PageHeader } from "../components/index.js";
import { FollowupStatusCard } from "../components/FollowupStatusCard.jsx";
import { openAddLeads } from "../components/followup.js";

const DASHBOARD_DEPS = [
  "contacts",
  "properties",
  "deals",
  "milestones",
  "activities",
  "tasks",
  "showings",
  "referrals",
  "goals",
  "income",
  "expenses",
  "teamMembers",
];

const TODAY_DEPS = ["contacts", "tasks", "activities", "deals", "milestones", "showings", "settings"];
const CELEBRATION_WINDOW_DAYS = 7;
const TODAY_SECTION_CAP = 50;
const TEMP_ORDER = { Hot: 0, Warm: 1, Cold: 2 };
const COUNTRY_CODE_PATTERN = /^\+?[0-9]{1,4}$/;
const STAGE_COLORS = ["#94A3B8", "#60A5FA", "#818CF8", "#A78BFA", "#F59E0B", "#10B981", "#EF4444", "#EC4899"];

// Settings v3: the same 13 categories regrouped into four groups.
// Category ids and /settings/<id> deep links are unchanged — nothing
// is deleted, only regrouped. The permissions matrix lives in
// Advanced and shows only in team mode to team managers.
const SETTINGS_GROUPS = ["My profile", "Email & follow-ups", "Team", "Advanced"];

const SETTINGS_CATEGORIES = [
  { id: "business-profile", get label() { return window.App.i18n.t("Business Profile"); }, icon: "cog", group: "My profile" },
  { id: "appearance",       get label() { return window.App.i18n.t("Language & Appearance"); }, icon: "cog", group: "My profile" },
  { id: "notifications",    get label() { return window.App.i18n.t("Notifications"); }, icon: "bell", group: "My profile" },
  { id: "email-sending",    get label() { return window.App.i18n.t("Email Sending"); }, icon: "chart", group: "Email & follow-ups" },
  { id: "team-access",      get label() { return window.App.i18n.t("Team & Access"); }, icon: "users", group: "Team" },
  { id: "google-sheets",    get label() { return window.App.i18n.t("Google Sheets"); }, icon: "grid", group: "Advanced" },
  { id: "sheet-imports",    get label() { return window.App.i18n.t("Import History"); }, icon: "activity", group: "Advanced" },
  { id: "custom-fields",    get label() { return window.App.i18n.t("Custom Fields"); }, icon: "edit", group: "Advanced" },
  { id: "modules",          get label() { return window.App.i18n.t("Modules"); }, icon: "spark", group: "Advanced" },
  { id: "dashboard",        get label() { return window.App.i18n.t("Reports"); }, icon: "chart", group: "Advanced" },
  { id: "pipeline",         get label() { return window.App.i18n.t("Pipeline"); }, icon: "columns", group: "Advanced" },
  { id: "data-safety",      get label() { return window.App.i18n.t("Export your data"); }, icon: "save", group: "Advanced" },
  { id: "team-permissions", get label() { return window.App.i18n.t("What people can do"); }, icon: "lock", group: "Advanced", needsTeam: true },
];

// Link rows (not settings categories): day-to-day email screens live
// on their own routes, so Email & follow-ups links out to them.
const SETTINGS_LINKS = [
  {
    id: "email-templates",
    get label() { return window.App.i18n.t("Email Templates"); },
    icon: "quote",
    group: "Email & follow-ups",
    route: "/email-templates",
  },
  {
    id: "follow-up-plans",
    get label() { return window.App.i18n.t("Follow-up Plans"); },
    icon: "zap",
    group: "Email & follow-ups",
    route: "/automation",
  },
];

const SETTINGS_PAGE_MODULE = {
  "custom-fields": "customFieldsSettings",
  "team-access": "teamManagement",
  "team-permissions": "teamPermissions",
  "google-sheets": "googleSheetsSettings",
  "sheet-imports": "googleSheetsImportHistory",
  "email-sending": "emailSendingSettings",
  "notifications": "pushSettings",
};

let timezoneNamesCache = null;

function money(v, compact) {
  const cur = window.App.store.getState().settings.currency || "USD";
  return compact ? window.App.util.formatCompact(v, cur) : window.App.util.formatCurrency(v, cur);
}

function copyText(text) {
  const fallback = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      window.App.app.toast(window.App.i18n.t("Copied to clipboard."), "success");
    } catch {
      window.App.app.toast(window.App.i18n.t("Copy failed. Select the text manually."), "danger");
    }
    document.body.removeChild(ta);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => window.App.app.toast(window.App.i18n.t("Copied to clipboard."), "success"))
      .catch(fallback);
  } else {
    fallback();
  }
}

function queryValue(query, key) {
  if (!query) return null;
  const parts = String(query).split("&");
  for (let i = 0; i < parts.length; i++) {
    const eq = parts[i].indexOf("=");
    if (eq === -1 || parts[i].slice(0, eq) !== key) continue;
    try {
      return decodeURIComponent(parts[i].slice(eq + 1)) || null;
    } catch {
      return parts[i].slice(eq + 1) || null;
    }
  }
  return null;
}

function EmptyBox({ title, text, children }) {
  return (
    <div class="empty-state">
      <div class="empty-title">{title}</div>
      <div class="empty-desc">{text}</div>
      {children}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
 * DASHBOARD
 * ═════════════════════════════════════════════════════════════════════════════ */
function routeToModuleId(route) {
  return window.App.app && window.App.app.routeModuleId ? window.App.app.routeModuleId(route) : "";
}

function attentionRows(a) {
  const cust = window.App.customization;
  const routeEnabled = (r) => !cust || cust.isModuleEnabled(routeToModuleId(r));
  return [
    ["Overdue follow-ups", a.overdueFollowUps.length, "/contacts"],
    ["Follow-ups today", a.followUpsToday.length, "/contacts"],
    ["Overdue tasks", a.overdueTasks.length, "/tasks"],
    ["Tasks today", a.tasksToday.length, "/tasks"],
    ["Upcoming showings", a.upcomingShowings.length, "/calendar"],
    ["Deal deadlines", a.dealDeadlines.length, "/calendar"],
    ["Upcoming closings", a.upcomingClosings.length, "/pipeline"],
    ["Past-due closings", a.pastDueClosings.length, "/pipeline"],
  ].filter((r) => r[1] > 0 && routeEnabled(r[2]));
}

const STANDALONE_WIDGETS = new Set(["statOverview"]);
const STAT_FRAGMENT_WIDGETS = new Set([
  "activeDealsWidget",
  "newLeadsWidget",
  "monthlyCommission",
  "conversionRate",
  "revenueWidget",
]);

function renderDashboardWidget(id, s, t) {
  const D = window.App.derived;
  const U = window.App.util;
  const nav = (route) => window.App.app.navigate(route);

  switch (id) {
    case "statOverview": {
      const glance = D.businessAtAGlance(s);
      const comm = D.commissionOverview(s);
      const attention = D.needsAttention(s);
      return (
        <div class="stat-row release-stat-grid" data-widget="statOverview">
          <div class="stat-card">
            <div class="k">{t("Active Pipeline")}</div>
            <div class="v">{money(glance.activePipelineValue, true)}</div>
            <div class="sub">
              {glance.activeDealsCount} active deal{glance.activeDealsCount === 1 ? "" : "s"}
            </div>
          </div>
          <div class="stat-card">
            <div class="k">{t("Expected Net")}</div>
            <div class="v">{money(glance.expectedNetCommission, true)}</div>
            <div class="sub">{t("active deals before probability weighting")}</div>
          </div>
          <div class="stat-card">
            <div class="k">{t("YTD Closed Net")}</div>
            <div class="v">{money(comm.ytdNetCommission, true)}</div>
            <div class="sub">{t("closed deals this year")}</div>
          </div>
          <div class="stat-card">
            <div class="k">{t("Needs Attention")}</div>
            <div class="v" style={attention.totalCount ? { color: "var(--warning)" } : undefined}>
              {attention.totalCount}
            </div>
            <div class="sub">{t("follow-ups, tasks, deadlines & closings")}</div>
          </div>
        </div>
      );
    }
    case "pipelineSnapshot": {
      const pipeline = D.pipelineSummary(s);
      return (
        <section class="card" data-widget="pipelineSnapshot">
          <div class="card-header">
            <div class="card-title">{t("Pipeline Snapshot")}</div>
            <button type="button" class="btn btn-sm" onClick={() => nav("/pipeline")}>
              {t("View pipeline")}
            </button>
          </div>
          <div class="card-body zero">
            {pipeline.some((x) => x.count) ? (
              pipeline.map((st) => (
                <div key={st.stageName} class="item-row">
                  <div class="icon-slot" style={{ background: `${st.color}22`, color: st.color }}>
                    <span class="stage-dot" style={{ background: st.color }} />
                  </div>
                  <div class="body">
                    <div class="title">{st.stageName}</div>
                    <div class="sub">
                      {st.count} deal{st.count === 1 ? "" : "s"} · {money(st.totalValue, true)}
                    </div>
                  </div>
                  <div class="meta-right">
                    <strong>{money(st.expectedNetCommission, true)}</strong>
                    <br />
                    <span>{t("expected net")}</span>
                  </div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No active pipeline yet")}
                text={t("Add a deal to start tracking pipeline value and commission.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "needsAttention": {
      const attention = D.needsAttention(s);
      const rows = attentionRows(attention);
      const dailyEnabled = window.App.customization && window.App.customization.isModuleEnabled("daily");
      return (
        <section class={`card${rows.length > 0 ? " card-attention" : ""}`} data-widget="needsAttention">
          <div class="card-header">
            <div class="card-title">{t("Needs Attention")}</div>
            {dailyEnabled && (
              <button type="button" class="btn btn-sm" onClick={() => nav("/daily")}>
                {t("Open Daily View")}
              </button>
            )}
          </div>
          <div class="card-body zero">
            {rows.length ? (
              rows.map(([label, count, route]) => (
                <button key={label} type="button" class="release-attention-row" onClick={() => nav(route)}>
                  <span>{t(label)}</span>
                  <strong>{count}</strong>
                </button>
              ))
            ) : (
              <EmptyBox
                title={t("You're caught up")}
                text={t("No overdue or near-term items need attention right now.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "upcomingClosings": {
      const closings = D.upcomingClosings(s, 5);
      const calEnabled = window.App.customization && window.App.customization.isModuleEnabled("calendar");
      return (
        <section class="card" data-widget="upcomingClosings">
          <div class="card-header">
            <div class="card-title">{t("Upcoming Closings")}</div>
            {calEnabled && (
              <button type="button" class="btn btn-sm" onClick={() => nav("/calendar")}>
                {t("Calendar")}
              </button>
            )}
          </div>
          <div class="card-body zero">
            {closings.rows.length ? (
              closings.rows.map((r) => (
                <div
                  key={r.dealId}
                  class="item-row clickable"
                  onClick={() => nav(`/pipeline/${r.dealId}`)}
                >
                  <div class="icon-slot">
                    <Icon name="home" />
                  </div>
                  <div class="body">
                    <div class="title">{r.dealName || r.propertyAddress || t("Deal")}</div>
                    <div class="sub">
                      {r.contactName || t("Unlinked contact")} · {U.formatDate(r.closeDate)}
                    </div>
                  </div>
                  <div class="meta-right">
                    <strong>{money(r.expectedNet, true)}</strong>
                    <br />
                    <span>{money(r.salePrice, true)} sale</span>
                  </div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No closings in the next 30 days")}
                text={t("Upcoming active deal closings will appear here.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "goalsProgress": {
      const goals = D.allGoalsProgress(s).slice(0, 5);
      const GOAL_TYPE_LABELS = {
        GCI: "Net GCI",
        ClosedDeals: "Closed Deals",
        NewClients: "New Clients",
        Referrals: "Referrals",
        Appointments: "Appointments",
      };
      const goalTypeLabel = (tp) =>
        GOAL_TYPE_LABELS[tp] || String(tp || "").replace(/([a-z])([A-Z])/g, "$1 $2");
      return (
        <section class="card" data-widget="goalsProgress">
          <div class="card-header">
            <div class="card-title">{t("Goals")}</div>
            <button type="button" class="btn btn-sm" onClick={() => nav("/goals")}>
              {t("View goals")}
            </button>
          </div>
          <div class="card-body">
            {goals.length ? (
              goals.map((g) => (
                <div key={g.id || g.type} class="release-goal-row">
                  <div class="release-goal-head">
                    <strong>{goalTypeLabel(g.type)}</strong>
                    <span>{Math.round(g.rawPct || 0)}%</span>
                  </div>
                  <div class="progress-bar-wrap">
                    <div
                      class="progress-bar"
                      style={{
                        width: `${Math.max(0, Math.min(100, g.pct || 0))}%`,
                        background: "var(--accent)",
                      }}
                    />
                  </div>
                  <div class="release-goal-sub">
                    {g.type === "GCI" ? money(g.current) : Number(g.current).toLocaleString()} of{" "}
                    {g.type === "GCI" ? money(g.target) : Number(g.target).toLocaleString()} · {g.year}
                  </div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No goals yet")}
                text={t("Add a business goal to track progress here.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "recentActivity": {
      const recent = D.recentActivity(s, 6);
      return (
        <section class="card" data-widget="recentActivity">
          <div class="card-header">
            <div class="card-title">{t("Recent Activity")}</div>
            <button type="button" class="btn btn-sm" onClick={() => nav("/activities")}>
              {t("View all")}
            </button>
          </div>
          <div class="card-body zero">
            {recent.length ? (
              recent.map((a) => (
                <div key={a.id} class="item-row">
                  <div class="icon-slot">{(a.type || "N").slice(0, 1).toUpperCase()}</div>
                  <div class="body">
                    <div class="title">{a.subject || a.type || t("Activity")}</div>
                    <div class="sub">
                      {a.contactName || a.propertyAddress || a.dealName || t("General business activity")}
                    </div>
                  </div>
                  <div class="meta-right">
                    {U.formatDate(String(a.date || "").slice(0, 10), "short")}
                  </div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No recent activity")}
                text={t("Calls, emails, meetings, notes, and other activities will appear here.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "activeDealsWidget": {
      const glance = D.businessAtAGlance(s);
      return (
        <div class="stat-card" data-widget="activeDealsWidget">
          <div class="k">{t("Active Deals")}</div>
          <div class="v">{glance.activeDealsCount}</div>
          <div class="sub">{money(glance.activePipelineValue, true)} in active pipeline</div>
        </div>
      );
    }
    case "newLeadsWidget": {
      const firstStage = s.settings.contactStages[0];
      const count = s.contacts.filter((c) => c.stage === firstStage).length;
      return (
        <div class="stat-card" data-widget="newLeadsWidget">
          <div class="k">{t("New Leads")}</div>
          <div class="v">{count}</div>
          <div class="sub">contacts in "{firstStage}"</div>
        </div>
      );
    }
    case "monthlyCommission": {
      const overview = D.commissionOverview(s);
      const thisMonth = overview.monthlyTrend[overview.monthlyTrend.length - 1];
      return (
        <div class="stat-card" data-widget="monthlyCommission">
          <div class="k">{t("Monthly Commission")}</div>
          <div class="v">{money(thisMonth.amount, true)}</div>
          <div class="sub">
            {thisMonth.count} deal{thisMonth.count === 1 ? "" : "s"} closed in {thisMonth.label}
          </div>
        </div>
      );
    }
    case "propertiesWidget": {
      const summary = D.propertiesSummary(s);
      return (
        <section class="card" data-widget="propertiesWidget">
          <div class="card-header">
            <div class="card-title">{t("Properties")}</div>
            <button type="button" class="btn btn-sm" onClick={() => nav("/properties")}>
              {t("View properties")}
            </button>
          </div>
          <div class="card-body zero">
            {summary.total ? (
              Object.keys(summary.byStatus)
                .sort()
                .map((st) => (
                  <div key={st} class="item-row">
                    <div class="body">
                      <div class="title">{st}</div>
                    </div>
                    <div class="meta-right">
                      <strong>{summary.byStatus[st]}</strong>
                    </div>
                  </div>
                ))
            ) : (
              <EmptyBox
                title={t("No properties yet")}
                text={t("Add a property to see status breakdown here.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "conversionRate": {
      const cr = D.conversionRate(s);
      return (
        <div class="stat-card" data-widget="conversionRate">
          <div class="k">{t("Conversion Rate")}</div>
          <div class="v">{cr.decided ? `${Math.round(cr.rate)}%` : "—"}</div>
          <div class="sub">
            {cr.won} won / {cr.decided} decided
          </div>
        </div>
      );
    }
    case "teamPerformance": {
      const rows = D.teamPerformance(s).filter((r) => r.activeDeals || r.closedDeals);
      return (
        <section class="card" data-widget="teamPerformance">
          <div class="card-header">
            <div class="card-title">{t("Team Performance")}</div>
            <button type="button" class="btn btn-sm" onClick={() => nav("/settings/team-access")}>
              {t("Manage team")}
            </button>
          </div>
          <div class="card-body zero">
            {rows.length ? (
              rows.map((r) => (
                <div key={r.memberName} class="item-row">
                  <div class="body">
                    <div class="title">{r.memberName}</div>
                    <div class="sub">
                      {r.activeDeals} active · {r.closedDeals} closed
                    </div>
                  </div>
                  <div class="meta-right">
                    <strong>{money(r.netCommission, true)}</strong>
                    <br />
                    <span>{t("net commission")}</span>
                  </div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No deals yet")}
                text={t("Assign deals to team members in Settings → Team to see performance here.")}
              />
            )}
          </div>
        </section>
      );
    }
    case "revenueWidget": {
      const fin = D.financeSummary(s);
      return (
        <>
          <div class="stat-card" data-widget="revenueWidget">
            <div class="k">{t("Revenue (This Month)")}</div>
            <div class="v">{money(fin.monthNet, true)}</div>
            <div class="sub">
              {money(fin.monthIncome, true)} income − {money(fin.monthExpenses, true)} expenses
            </div>
          </div>
          <div class="stat-card" data-widget="revenueWidget">
            <div class="k">{t("Revenue (YTD)")}</div>
            <div class="v">{money(fin.ytdNet, true)}</div>
            <div class="sub">
              {money(fin.ytdIncome, true)} income − {money(fin.ytdExpenses, true)} expenses
            </div>
          </div>
        </>
      );
    }
    default:
      return null;
  }
}

function DashboardView() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [loading, setLoading] = useState(false);
  const [onboardingRules, setOnboardingRules] = useState([]);
  const [, setVersion] = useState(0);
  const rootRef = useRef(null);

  const loadData = useCallback(async () => {
    await S().ensureLoaded(DASHBOARD_DEPS);
    let rules = [];
    try {
      rules = await S().automationRules.list();
    } catch {
      rules = [];
    }
    setOnboardingRules(rules || []);
    setLoading(false);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Reports"); } }]);
    window.App.app.setTopActions("");
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!loading && rootRef.current && window.App.pages.onboarding) {
      window.App.pages.onboarding.wireTimezoneNudge(rootRef.current, loadData);
      window.App.pages.onboarding.wireChecklist(rootRef.current, loadData);
    }
  });

  if (loading) return <LoadingState />;

  const s = S().getState();
  let orderedIds;
  try {
    orderedIds =
      (window.App.customization && window.App.customization.visibleWidgetsInOrder()) ||
      [
        "statOverview",
        "pipelineSnapshot",
        "needsAttention",
        "upcomingClosings",
        "goalsProgress",
        "recentActivity",
      ];
  } catch {
    orderedIds = [
      "statOverview",
      "pipelineSnapshot",
      "needsAttention",
      "upcomingClosings",
      "goalsProgress",
      "recentActivity",
    ];
  }

  const onboardingState = Object.assign({}, s, { onboardingRules });
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const user = window.App.cloud && window.App.cloud.getUser ? window.App.cloud.getUser() : null;
  const meta = (user && user.user_metadata) || {};
  const firstName = (meta.full_name || meta.name || "").trim().split(/\s+/)[0] || "";
  const greetLine = firstName ? `${t(greeting)}, ${firstName}` : t(greeting);

  // Compose widgets preserving shape batching
  const blocks = [];
  let cardIds = [];
  let statIds = [];
  const flushCards = () => {
    for (let i = 0; i < cardIds.length; i += 2) {
      const a = renderDashboardWidget(cardIds[i], s, t);
      const b = i + 1 < cardIds.length ? renderDashboardWidget(cardIds[i + 1], s, t) : null;
      blocks.push(
        b ? (
          <div key={`pair-${cardIds[i]}`} class="release-grid release-grid-2">
            {a}
            {b}
          </div>
        ) : (
          <div key={`single-${cardIds[i]}`}>{a}</div>
        ),
      );
    }
    cardIds = [];
  };
  const flushStats = () => {
    if (statIds.length) {
      blocks.push(
        <div key={`stats-${statIds.join("-")}`} class="stat-row release-stat-grid">
          {statIds.map((wid) => renderDashboardWidget(wid, s, t))}
        </div>,
      );
      statIds = [];
    }
  };
  orderedIds.forEach((wid) => {
    if (STANDALONE_WIDGETS.has(wid)) {
      flushCards();
      flushStats();
      blocks.push(<div key={wid}>{renderDashboardWidget(wid, s, t)}</div>);
      return;
    }
    if (STAT_FRAGMENT_WIDGETS.has(wid)) {
      flushCards();
      statIds.push(wid);
      return;
    }
    flushStats();
    cardIds.push(wid);
  });
  flushCards();
  flushStats();

  return (
    <div ref={rootRef}>
      <PageHeader
        title={greetLine}
        subtitle={t("Your pipeline, commissions, priorities, closings, goals, and recent client activity in one place.")}
      />

      {window.App.pages.onboarding && (
        <>
          <div dangerouslySetInnerHTML={{ __html: window.App.pages.onboarding.timezoneNudgeHtml() }} />
          <div dangerouslySetInnerHTML={{ __html: window.App.pages.onboarding.checklistHtml(onboardingState) }} />
        </>
      )}

      {blocks}

      {orderedIds.length === 0 && (
        <EmptyBox
          title={t("Dashboard widgets hidden")}
          text={t("Every widget is hidden or its supporting module is disabled. Visit Settings → Customize Workspace to show widgets again.")}
        />
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
 * TODAY / DAILY VIEW
 * ═════════════════════════════════════════════════════════════════════════════ */
function initialCap() {
  return typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(max-width: 640px)").matches
    ? 5
    : TODAY_SECTION_CAP;
}

function byUrgency(a, b) {
  const ta = TEMP_ORDER[a.temperature] === undefined ? 3 : TEMP_ORDER[a.temperature];
  const tb = TEMP_ORDER[b.temperature] === undefined ? 3 : TEMP_ORDER[b.temperature];
  if (ta !== tb) return ta - tb;
  const da = a.__due || "9999-12-31";
  const db = b.__due || "9999-12-31";
  if (da !== db) return da < db ? -1 : 1;
  return String(a.name || a.title || "").localeCompare(String(b.name || b.title || ""));
}

function dueText(iso, today) {
  if (!iso) return "";
  const days = window.App.util.daysBetween(today, iso);
  if (days === 0) return "Due today";
  if (days < 0) {
    const n = Math.abs(days);
    return n === 1 ? "1 day overdue" : `${n} days overdue`;
  }
  return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
}

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function yearlyDate(iso, year) {
  if (!iso) return null;
  const parts = String(iso).slice(0, 10).split("-");
  if (parts.length !== 3) return null;
  const month = Number(parts[1]);
  let day = Number(parts[2]);
  if (!month || !day) return null;
  if (month === 2 && day === 29 && !isLeapYear(year)) day = 28;
  const pad = (n) => (n < 10 ? `0${n}` : String(n));
  return `${year}-${pad(month)}-${pad(day)}`;
}

function celebrations(state, today) {
  const contacts = Array.isArray(state.contacts) ? state.contacts : [];
  const until = window.App.util.addDaysISO(today, CELEBRATION_WINDOW_DAYS);
  const thisYear = Number(String(today).slice(0, 4));
  const rows = [];

  contacts.forEach((c) => {
    if (c.stage === "Lost" || c.stage === "Past Client") return;
    [
      ["birthday", c.birthday, "Birthday"],
      ["home_anniversary", c.homePurchaseDate, "Home anniversary"],
    ].forEach(([kind, source, label]) => {
      if (!source) return;
      const purchaseYear = Number(String(source).slice(0, 4));
      for (const year of [thisYear, thisYear + 1]) {
        if (kind === "home_anniversary" && year <= purchaseYear) continue;
        const when = yearlyDate(source, year);
        if (!when || when < today || when > until) continue;
        const years = kind === "home_anniversary" ? year - purchaseYear : null;
        rows.push(Object.assign({}, c, { __due: when, __celebration: label, __years: years }));
        break;
      }
    });
  });

  return rows.sort((a, b) =>
    a.__due === b.__due
      ? String(a.name || "").localeCompare(String(b.name || ""))
      : a.__due < b.__due
        ? -1
        : 1,
  );
}

function todaySections(state) {
  const U = window.App.util;
  const today = U.todayISO();
  const contacts = Array.isArray(state.contacts) ? state.contacts : [];
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const activities = Array.isArray(state.activities) ? state.activities : [];
  const fourteenDaysAgo = U.addDaysISO(today, -14);
  const sevenDaysAgo = U.addDaysISO(today, -7);

  const everLogged = Object.create(null);
  activities.forEach((a) => {
    if (a.contactId) everLogged[a.contactId] = true;
  });

  const live = contacts.filter((c) => c.stage !== "Lost" && c.stage !== "Past Client");
  const mark = (c, due) => Object.assign({}, c, { __due: due });

  const overdue = live.filter((c) => c.nextFollowUp && c.nextFollowUp < today).map((c) => mark(c, c.nextFollowUp)).sort(byUrgency);
  const dueTodayRows = live.filter((c) => c.nextFollowUp === today).map((c) => mark(c, c.nextFollowUp)).sort(byUrgency);
  const newUncontacted = live
    .filter((c) => !c.lastContact && !everLogged[c.id] && c.createdAt && String(c.createdAt).slice(0, 10) >= fourteenDaysAgo)
    .map((c) => mark(c, String(c.createdAt).slice(0, 10)))
    .sort(byUrgency);
  const replied = live
    .filter((c) => c.replyDetectedAt && String(c.replyDetectedAt).slice(0, 10) >= sevenDaysAgo)
    .map((c) => mark(c, String(c.replyDetectedAt).slice(0, 10)))
    .sort(byUrgency);
  const openTasks = tasks
    .filter((task) => task.status !== "Completed" && task.dueDate && task.dueDate <= today)
    .map((task) => Object.assign({}, task, { __due: task.dueDate }))
    .sort((a, b) =>
      a.__due === b.__due
        ? String(a.title || "").localeCompare(String(b.title || ""))
        : a.__due < b.__due
          ? -1
          : 1,
    );

  const deals = Array.isArray(state.deals) ? state.deals : [];
  const dealById = Object.create(null);
  deals.forEach((d) => {
    dealById[d.id] = d;
  });
  const attention = window.App.derived && typeof window.App.derived.needsAttention === "function"
    ? window.App.derived.needsAttention({
        contacts,
        tasks,
        activities,
        deals,
        milestones: Array.isArray(state.milestones) ? state.milestones : [],
        showings: Array.isArray(state.showings) ? state.showings : [],
        settings: Object.assign({ pipelineStages: [], contactStages: [] }, state.settings, {
          pipelineStages: (state.settings && state.settings.pipelineStages) || [],
        }),
      })
    : null;
  const pastDueClosings = attention
    ? attention.pastDueClosings.map((d) => Object.assign({}, d, { __due: d.closeDate })).sort((a, b) => (a.__due < b.__due ? -1 : 1))
    : [];
  const upcomingClosings = attention
    ? attention.upcomingClosings.map((d) => Object.assign({}, d, { __due: d.closeDate })).sort((a, b) => (a.__due < b.__due ? -1 : 1))
    : [];
  const dealDeadlines = attention
    ? attention.dealDeadlines
        .map((m) => Object.assign({}, m, { __due: m.dueDate, __dealName: dealById[m.dealId] ? dealById[m.dealId].name : "" }))
        .sort((a, b) => (a.__due < b.__due ? -1 : 1))
    : [];
  const upcomingShowings = attention
    ? attention.upcomingShowings.map((s) => Object.assign({}, s, { __due: s.date })).sort((a, b) => (a.__due < b.__due ? -1 : 1))
    : [];

  return [
    { id: "overdue", title: window.App.i18n.t("Overdue follow-ups"), kind: "contact", rows: overdue, tone: "danger" },
    { id: "pastDueClosings", title: window.App.i18n.t("Past-due closings"), kind: "deal", rows: pastDueClosings, tone: "danger" },
    { id: "dealDeadlines", title: window.App.i18n.t("Deal deadlines (next 7 days)"), kind: "milestone", rows: dealDeadlines },
    { id: "upcomingClosings", title: window.App.i18n.t("Upcoming closings (next 30 days)"), kind: "deal", rows: upcomingClosings },
    { id: "upcomingShowings", title: window.App.i18n.t("Upcoming showings (next 7 days)"), kind: "showing", rows: upcomingShowings },
    { id: "today", title: window.App.i18n.t("Follow-ups due today"), kind: "contact", rows: dueTodayRows },
    { id: "new", title: window.App.i18n.t("New, not yet contacted"), kind: "contact", rows: newUncontacted },
    { id: "replied", title: window.App.i18n.t("Replied recently"), kind: "contact", rows: replied },
    { id: "celebrations", title: window.App.i18n.t("Birthdays & anniversaries (next 7 days)"), kind: "celebration", rows: celebrations(state, today) },
    { id: "tasks", title: window.App.i18n.t("Tasks due or overdue"), kind: "task", rows: openTasks, tone: "danger" },
  ].filter((sec) => sec.rows.length > 0);
}

/* Today easy layout helpers. All rows come from todaySections(state)
   and the loaded state — nothing here invents data. Where the CRM
   has no field (task clock times, a reply thread), the card shows
   the honest due label / opens the contact instead. */
function sectionRows(sections, id) {
  const sec = sections.find((s) => s.id === id);
  return sec ? sec.rows : [];
}

function greetingText(t, state) {
  const hour = new Date().getHours();
  const base = hour < 12 ? t("Good morning") : hour < 17 ? t("Good afternoon") : t("Good evening");
  const full = String(
    (state.settings && state.settings.agentName) ||
      (state.metadata && state.metadata.agentName) ||
      "",
  ).trim();
  const first = full ? full.split(/\s+/)[0] : "";
  return first ? `${base}, ${first}` : base;
}

function pipelineRows(state) {
  const deals = Array.isArray(state.deals) ? state.deals : [];
  const stages = state.settings && Array.isArray(state.settings.pipelineStages)
    ? state.settings.pipelineStages.slice().sort((a, b) => (a.order || 0) - (b.order || 0))
    : [];
  let rows;
  if (stages.length) {
    rows = stages
      .filter((s) => !s.terminal)
      .map((s) => ({ name: s.name, count: deals.filter((d) => d.stage === s.name).length }));
  } else {
    const counts = Object.create(null);
    deals.forEach((d) => {
      if (d.stage) counts[d.stage] = (counts[d.stage] || 0) + 1;
    });
    rows = Object.keys(counts).map((name) => ({ name, count: counts[name] }));
  }
  const max = rows.reduce((m, r) => Math.max(m, r.count), 0);
  return rows.map((r) => Object.assign({}, r, { pct: max ? Math.max(4, Math.round((r.count / max) * 100)) : 0 }));
}

function deadlineRows(sections, today) {
  const U = window.App.util;
  const in7 = U.addDaysISO(today, 7);
  const t = window.App.i18n.t;
  const rows = [];
  sectionRows(sections, "pastDueClosings").forEach((r) =>
    rows.push({ id: `close-${r.id}`, kind: "pastDueClosings", title: r.name || t("Untitled deal"), sub: r.stage || "", due: r.__due, href: `#/deals/${r.id}` }),
  );
  sectionRows(sections, "dealDeadlines").forEach((r) =>
    rows.push({ id: `ms-${r.id}`, kind: "dealDeadlines", title: r.title || r.name || t("Deal deadline"), sub: r.__dealName || "", due: r.__due, href: r.dealId ? `#/deals/${r.dealId}` : null }),
  );
  sectionRows(sections, "upcomingClosings")
    .filter((r) => r.__due && r.__due <= in7)
    .forEach((r) =>
      rows.push({ id: `soon-${r.id}`, kind: "upcomingClosings", title: r.name || t("Untitled deal"), sub: r.stage || "", due: r.__due, href: `#/deals/${r.id}` }),
    );
  sectionRows(sections, "upcomingShowings").forEach((r) =>
    rows.push({
      id: `sh-${r.id}`,
      kind: "upcomingShowings",
      title: r.notes || t("Scheduled showing"),
      sub: r.time || "",
      due: r.__due,
      href: r.dealId ? `#/deals/${r.dealId}` : r.propertyId ? `#/properties/${r.propertyId}` : r.contactId ? `#/contacts/${r.contactId}` : null,
    }),
  );
  return rows.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
}

function priorityCards(sections, t, today) {
  const U = window.App.util;
  const cards = [];
  const pastClosing = sectionRows(sections, "pastDueClosings")[0];
  const overdue = sectionRows(sections, "overdue")[0];
  if (pastClosing) {
    cards.push({
      id: "past-due-deal",
      tag: t("Past due"),
      tone: "danger",
      title: pastClosing.name || t("Untitled deal"),
      desc: [pastClosing.stage, dueText(pastClosing.__due, today)].filter(Boolean).join(" · "),
      href: `#/deals/${pastClosing.id}`,
      hrefLabel: t("Open deal"),
    });
  } else if (overdue) {
    cards.push({
      id: "past-due-contact",
      tag: t("Past due"),
      tone: "danger",
      title: overdue.name || t("Unnamed contact"),
      desc: [
        dueText(overdue.__due, today),
        overdue.lastContact ? `${t("Last contact")} ${U.formatDate(overdue.lastContact)}` : t("Never contacted"),
      ]
        .filter(Boolean)
        .join(" · "),
      contact: overdue,
      href: `#/contacts/${overdue.id}`,
      hrefLabel: t("Open contact"),
    });
  }
  const replied = sectionRows(sections, "replied")[0];
  if (replied) {
    cards.push({
      id: "reply-waiting",
      tag: t("Reply waiting"),
      tone: "warning",
      title: t("{0} replied", replied.name || t("Unnamed contact")),
      desc: t("Reply detected {0}. Follow-ups pause on reply — answer while it is warm.", U.formatDate(replied.__due)),
      contact: replied,
      href: `#/contacts/${replied.id}`,
      hrefLabel: t("Open contact"),
    });
  }
  const fresh = sectionRows(sections, "new");
  if (fresh.length) {
    cards.push({
      id: "new-leads",
      tag: t("New lead"),
      tone: "accent",
      title:
        fresh.length === 1
          ? t("1 new lead not yet contacted")
          : t("{0} new leads not yet contacted", fresh.length),
      desc: fresh[0].name || "",
      href: "#/contacts",
      hrefLabel: t("See leads"),
    });
  }
  const dueToday = sectionRows(sections, "today")[0];
  if (cards.length < 3 && dueToday) {
    cards.push({
      id: "due-today",
      tag: t("Due today"),
      tone: "accent",
      title: dueToday.name || t("Unnamed contact"),
      desc: [dueToday.stage, dueToday.temperature].filter(Boolean).join(" · "),
      contact: dueToday,
      href: `#/contacts/${dueToday.id}`,
      hrefLabel: t("Open contact"),
    });
  }
  const task = sectionRows(sections, "tasks")[0];
  if (cards.length < 3 && task) {
    cards.push({
      id: "task-due",
      tag: task.__due < today ? t("Past due") : t("Due today"),
      tone: task.__due < today ? "danger" : "accent",
      title: task.title || t("Untitled task"),
      desc: dueText(task.__due, today),
      href: "#/tasks",
      hrefLabel: t("Open task"),
    });
  }
  return cards.slice(0, 3);
}

function DailyView() {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;

  const [loading, setLoading] = useState(true);
  const [shownBySection, setShownBySection] = useState({});
  const [, setVersion] = useState(0);
  const rootRef = useRef(null);

  useEffect(() => {
    let alive = true;
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Today"); } }]);
    window.App.app.setTopActions("");
    S()
      .ensureLoaded(TODAY_DEPS)
      .then(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && rootRef.current && window.App.followUp) {
      window.App.followUp.wireBar(rootRef.current, {
        onLogged: () => setVersion((v) => v + 1),
      });
    }
  });

  if (loading) return <LoadingState />;

  const state = S().getState();
  const today = U().todayISO();
  const sections = todaySections(state);
  const priorities = priorityCards(sections, t, today);
  const deadlines = deadlineRows(sections, today);
  const pipeline = pipelineRows(state);
  const dealCount = pipeline.reduce((n, r) => n + r.count, 0);
  const allTasks = Array.isArray(state.tasks) ? state.tasks : [];
  const openTasks = sectionRows(sections, "tasks");
  const doneToday = allTasks.filter(
    (task) => task.status === "Completed" && task.completedAt && String(task.completedAt).slice(0, 10) === today,
  );
  const taskRows = openTasks.concat(doneToday).slice(0, 10);
  // Full working lists stay below the summary. Tasks and deadlines
  // already have their own cards above, so they are not repeated —
  // upcomingClosings included: a closing in the next 7 days is a row
  // in Coming deadlines, and listing the same deal again under
  // "Upcoming closings (next 30 days)" was the duplicate. Closings
  // 8-30 days out stay in Pipeline/Calendar; Today is the next
  // 7 days plus anything overdue.
  const listSections = sections.filter(
    (sec) =>
      !["tasks", "pastDueClosings", "dealDeadlines", "upcomingClosings", "upcomingShowings"].includes(sec.id),
  );
  // The header count is exactly the cards/sections on this screen,
  // each item once: working-list rows + open tasks due/overdue +
  // deadline rows. (It used to sum every section, counting closings
  // up to 30 days out that the 7-day deadlines card never showed.)
  const total =
    listSections.reduce((n, sec) => n + sec.rows.length, 0) + openTasks.length + deadlines.length;

  function addLead() {
    if (window.App.quickAdd && typeof window.App.quickAdd.open === "function") {
      window.App.quickAdd.open();
    } else {
      window.App.app.navigate("/contacts");
    }
  }

  async function toggleTask(task) {
    const store = S();
    if (!store.tasks || typeof store.tasks.update !== "function") return;
    await store.tasks.update(task.id, {
      status: task.status === "Completed" ? "To Do" : "Completed",
    });
    setVersion((v) => v + 1);
  }

  return (
    <div ref={rootRef} class="today-easy">
      <div class="today-head">
        <div>
          <h1 class="today-greeting">{greetingText(t, state)}</h1>
          <div class="today-sub">
            {U().formatDate(today)}
            {" · "}
            {total === 1
              ? t("{0} item needs you — the top priorities are first.", total)
              : total
                ? t("{0} items need you — the top priorities are first.", total)
                : t("Nothing urgent. Follow-ups are working for you.")}
          </div>
        </div>
        <button type="button" class="btn btn-primary" data-today-add-lead onClick={addLead}>
          {t("Add lead")}
        </button>
      </div>

      {priorities.length ? (
        <section class="today-priorities" aria-label={t("Top priorities")}>
          {priorities.map((card) => (
            <article key={card.id} class="card today-prio" data-today-priority={card.id}>
              <span class={`today-prio-tag today-prio-${card.tone}`}>● {card.tag}</span>
              <div class="today-prio-title">{card.title}</div>
              {card.desc && <p class="today-prio-desc">{card.desc}</p>}
              <div class="today-prio-actions">
                {card.contact && window.App.followUp && (
                  <div dangerouslySetInnerHTML={{ __html: window.App.followUp.barHtml(card.contact) }} />
                )}
                <a class="btn btn-sm" href={card.href}>
                  {card.hrefLabel}
                </a>
              </div>
            </article>
          ))}
        </section>
      ) : (
        <section class="card today-allclear" data-today-allclear>
          <div class="today-allclear-mark" aria-hidden="true">✓</div>
          <h2>{t("All clear for today")}</h2>
          <p>
            {t(
              "No past-due closings, no replies waiting, no tasks due. When something needs you, it will appear here — one clear action, not a long list.",
            )}
          </p>
          <div class="today-prio-actions">
            <button type="button" class="btn btn-primary" onClick={addLead}>
              {t("Add a lead")}
            </button>
            <button type="button" class="btn" onClick={() => openAddLeads()}>
              {t("Import leads")}
            </button>
          </div>
        </section>
      )}

      <div class="today-cols">
        <div class="today-stack">
          <FollowupStatusCard />

          <section class="card today-tasks" data-today-tasks>
            <div class="card-body">
              <div class="card-title">
                {t("Today's tasks & calls")}
                {openTasks.length > 0 && <span class="today-count">{openTasks.length}</span>}
              </div>
              <p class="form-help" style={{ margin: "4px 0 0" }}>
                {t("Due today or overdue — nothing from next week.")}
              </p>
              {taskRows.length ? (
                <div>
                  {taskRows.map((task) => {
                    const done = task.status === "Completed";
                    const late = !done && task.dueDate && task.dueDate < today;
                    return (
                      <div key={task.id} class="today-task-row">
                        <button
                          type="button"
                          class={`today-check${done ? " today-check-done" : ""}`}
                          role="checkbox"
                          aria-checked={done}
                          aria-label={task.title || t("Untitled task")}
                          data-today-task-toggle={task.id}
                          onClick={() => toggleTask(task)}
                        >
                          {done ? "✓" : ""}
                        </button>
                        <div class="today-task-main">
                          <button
                            type="button"
                            class={`today-task-title${done ? " today-task-done" : ""}`}
                            onClick={() => window.App.pages.tasks && window.App.pages.tasks.openTaskModal(task.id)}
                          >
                            {task.title || t("Untitled task")}
                          </button>
                          {(task.notes || task.priority) && (
                            <div class="today-row-last">{task.notes || `${task.priority} ${t("priority")}`}</div>
                          )}
                        </div>
                        <span class={late ? "today-due-late" : "today-due"}>
                          {done ? t("Done") : late ? t("Overdue") : t("Today")}
                        </span>
                      </div>
                    );
                  })}
                  {openTasks.length > taskRows.length && (
                    <a class="btn btn-sm" href="#/tasks">
                      {t("See all tasks")}
                    </a>
                  )}
                </div>
              ) : (
                <div class="today-empty-inline">
                  <strong>{t("No tasks today")}</strong>
                  <p>{t("Call reminders from follow-up plans will land here automatically.")}</p>
                  <a class="btn btn-sm" href="#/automation">
                    {t("See follow-up plans")}
                  </a>
                </div>
              )}
            </div>
          </section>
        </div>

        <div class="today-stack">
          <section class="card today-pipeline" data-today-pipeline>
            <div class="card-body">
              <div class="card-title">{t("Your pipeline")}</div>
              <p class="form-help" style={{ margin: "4px 0 0" }}>
                {t("Deals by stage — tap a stage to open Deals.")}
              </p>
              {dealCount ? (
                <div class="today-pipe">
                  {pipeline.map((row, i) => (
                    <a key={row.name} class="today-pipe-row" href="#/deals">
                      <span class="today-pipe-label">
                        <strong>{row.name}</strong>
                        <span>
                          {row.count} {row.count === 1 ? t("deal") : t("deals")}
                        </span>
                      </span>
                      <span class="today-pipe-bar">
                        <span
                          class={`today-pipe-fill today-pipe-fill-${i % 3}`}
                          style={{ width: `${row.pct}%` }}
                        />
                      </span>
                    </a>
                  ))}
                </div>
              ) : (
                <div class="today-empty-inline">
                  <strong>{t("No deals yet")}</strong>
                  <p>{t("Add your first deal in seconds — address, client, stage. Everything else can wait.")}</p>
                  <a class="btn btn-sm btn-primary" href="#/deals">
                    {t("Add a deal")}
                  </a>
                </div>
              )}
            </div>
          </section>

          <section class="card today-deadlines" data-today-deadlines>
            <div class="card-body">
              <div class="card-title">
                {t("Coming deadlines")}
                {deadlines.length > 0 && <span class="today-count">{deadlines.length}</span>}
              </div>
              <p class="form-help" style={{ margin: "4px 0 0" }}>
                {t("Overdue first, then the next 7 days.")}
              </p>
              {deadlines.length ? (
                <div>
                  {(() => {
                    const shown = deadlines.slice(0, 7);
                    const overdueRows = shown.filter((row) => row.due && row.due < today);
                    const comingRows = shown.filter((row) => !(row.due && row.due < today));
                    const renderRow = (row) => {
                      const late = row.due && row.due < today;
                      const inner = (
                        <>
                          <span class="today-deadline-main">
                            <strong class="today-row-name">{row.title}</strong>
                            {row.sub && <span class="today-row-last">{row.sub}</span>}
                          </span>
                          <span class={late ? "today-due-late" : "today-due"}>
                            {late ? (U().daysBetween(today, row.due) === -1 ? t("Yesterday") : dueText(row.due, today)) : U().formatDate(row.due)}
                          </span>
                        </>
                      );
                      return row.href ? (
                        <a key={row.id} class="today-deadline-row" data-deadline-kind={row.kind} href={row.href}>
                          {inner}
                        </a>
                      ) : (
                        <div key={row.id} class="today-deadline-row" data-deadline-kind={row.kind}>
                          {inner}
                        </div>
                      );
                    };
                    return (
                      <>
                        {overdueRows.length > 0 && (
                          <>
                            <div class="today-deadline-group" data-deadline-group="overdue">
                              {t("Overdue")} {deadlines.filter((row) => row.due && row.due < today).length}
                            </div>
                            {overdueRows.map(renderRow)}
                          </>
                        )}
                        {comingRows.map(renderRow)}
                      </>
                    );
                  })()}
                  {deadlines.length > 7 && (
                    <a class="btn btn-sm" href="#/calendar">
                      {t("See calendar")}
                    </a>
                  )}
                </div>
              ) : (
                <div class="today-empty-inline">
                  <strong>{t("No deadlines this week")}</strong>
                  <p>{t("Closings, inspections and showings in the next 7 days will appear here.")}</p>
                  <a class="btn btn-sm" href="#/calendar">
                    {t("See calendar")}
                  </a>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {listSections.map((sec) => {
          const cap = shownBySection[sec.id] || initialCap();
          const rows = sec.rows.slice(0, cap);
          const more = sec.rows.length - rows.length;
          return (
            <section key={sec.id} class="card today-section" data-today-section={sec.id}>
              <div class="card-header">
                <div class="card-title">
                  {sec.title}{" "}
                  <span class={`today-count${sec.tone === "danger" ? " today-count-late" : ""}`}>
                    {sec.rows.length}
                  </span>
                </div>
              </div>
              <div class="card-body zero">
                {rows.map((r) => {
                  if (sec.kind === "deal") {
                    const due = dueText(r.__due, today);
                    const late = r.__due && r.__due < today;
                    return (
                      <div key={r.id} class="today-row">
                        <div class="today-row-main">
                          <a class="today-row-name link" href={`#/deals/${r.id}`}>
                            {r.name || t("Untitled deal")}
                          </a>
                          <div class="today-row-meta">
                            {r.stage && <span class="badge badge-neutral">{r.stage}</span>}
                            {due && <span class={late ? "today-due-late" : "today-due"}>{due}</span>}
                          </div>
                        </div>
                        <div class="fu-bar">
                          <a class="btn btn-sm" href={`#/deals/${r.id}`}>
                            {t("Open deal")}
                          </a>
                        </div>
                      </div>
                    );
                  }
                  if (sec.kind === "celebration") {
                    const days = U().daysBetween(today, r.__due);
                    const when = days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
                    const what = r.__years
                      ? `${r.__celebration} · ${r.__years} ${r.__years === 1 ? "year" : "years"}`
                      : r.__celebration;
                    return (
                      <div key={`${r.id}-${r.__celebration}`} class="today-row" data-contact-row={r.id}>
                        <div class="today-row-main">
                          <a class="today-row-name link" href={`#/contacts/${r.id}`}>
                            {r.name || t("Unnamed contact")}
                          </a>
                          <div class="today-row-meta">
                            <span class="badge badge-neutral">{what}</span>
                            <span class={days === 0 ? "today-due-late" : "today-due"}>{when}</span>
                            <span class="today-row-last">{U().formatDate(r.__due)}</span>
                          </div>
                        </div>
                        {window.App.followUp && (
                          <div dangerouslySetInnerHTML={{ __html: window.App.followUp.barHtml(r) }} />
                        )}
                      </div>
                    );
                  }
                  const due = dueText(r.__due, today);
                  const late = r.__due && r.__due < today;
                  const lastText = r.lastContact ? `Last contact ${U().formatDate(r.lastContact)}` : "Never contacted";
                  return (
                    <div key={r.id} class="today-row" data-contact-row={r.id}>
                      <div class="today-row-main">
                        <a class="today-row-name link" href={`#/contacts/${r.id}`}>
                          {r.name || t("Unnamed contact")}
                        </a>
                        <div class="today-row-meta">
                          <span class="badge badge-neutral">{r.stage || ""}</span>
                          <span class="badge badge-neutral">{r.temperature || ""}</span>
                          <span class="today-row-status">
                            {due && <span class={late ? "today-due-late" : "today-due"}>{due}</span>}
                            {due && lastText && (
                              <span class="today-status-sep" aria-hidden="true">
                                {" "}
                                ·{" "}
                              </span>
                            )}
                            {lastText && <span class="today-row-last">{lastText}</span>}
                          </span>
                        </div>
                      </div>
                      {window.App.followUp && (
                        <div dangerouslySetInnerHTML={{ __html: window.App.followUp.barHtml(r) }} />
                      )}
                    </div>
                  );
                })}
                {more > 0 && (
                  <div class="today-more">
                    <button
                      type="button"
                      class="btn btn-sm"
                      data-today-more={sec.id}
                      onClick={() => {
                        const step = initialCap();
                        setShownBySection((prev) =>
                          Object.assign({}, prev, { [sec.id]: (prev[sec.id] || step) + step }),
                        );
                      }}
                    >
                      Show {more} more
                    </button>
                  </div>
                )}
              </div>
            </section>
          );
        })}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
 * CONTENT LIBRARY & SCRIPTS / PROMPTS
 * ═════════════════════════════════════════════════════════════════════════════ */
function ContentLibraryView() {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;

  const [loading, setLoading] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [templatesError, setTemplatesError] = useState("");

  useEffect(() => {
    let alive = true;
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Content Library"); } }]);
    window.App.app.setTopActions("");
    (async () => {
      await S().ensureLoaded(["aiPrompts"]);
      let tpls = [];
      let err = "";
      try {
        tpls = await S().messageTemplates.list({ orderBy: "name" });
      } catch (e) {
        err = (e && e.message) || "Unknown error";
      }
      if (!alive) return;
      setTemplates(tpls || []);
      setTemplatesError(err);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading) return <LoadingState />;
  const prompts = S().getState().aiPrompts || [];

  return (
    <div>
      <PageHeader
        title={t("Content Library")}
        subtitle={t("Ready-to-customize email templates and AI prompt templates included with your workspace.")}
      />
      <div class="stat-row release-stat-grid">
        <div class="stat-card">
          <div class="k">{t("Email Templates")}</div>
          <div class="v">{templates.length}</div>
        </div>
        <div class="stat-card">
          <div class="k">{t("AI Prompts")}</div>
          <div class="v">{prompts.length}</div>
        </div>
      </div>
      <div class="release-grid release-grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title">{t("Email Templates")}</div>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => window.App.app.navigate("/email-templates")}
            >
              {t("Open library")}
            </button>
          </div>
          <div class="card-body">
            {templatesError ? (
              <EmptyBox title={t("Could not load templates")} text={templatesError} />
            ) : templates.length ? (
              templates.slice(0, 5).map((tpl) => (
                <div key={tpl.id} class="release-library-preview">
                  <div>
                    <span class={`badge ${tpl.is_active ? "badge-success" : "badge-neutral"}`}>
                      {tpl.is_active ? t("Active") : t("Inactive")}
                    </span>
                  </div>
                  <strong>{tpl.name || t("Untitled")}</strong>
                  <div>{U().truncate(tpl.subject || t("(no subject yet)"), 140)}</div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No templates yet")}
                text={t("Add a template from the Email Templates page.")}
              />
            )}
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title">{t("AI Prompts")}</div>
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => window.App.app.navigate("/prompts")}
            >
              {t("Open library")}
            </button>
          </div>
          <div class="card-body">
            {prompts.length ? (
              prompts.slice(0, 5).map((r) => (
                <div key={r.id} class="release-library-preview">
                  <div>
                    <span class="badge badge-neutral">{r.category || t("General")}</span>
                  </div>
                  <strong>{r.title || t("Untitled")}</strong>
                  <div>{U().truncate(r.body || "", 140)}</div>
                </div>
              ))
            ) : (
              <EmptyBox
                title={t("No prompts")}
                text={t("Add a prompt from the AI Prompts page.")}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function LibraryView({ type }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const isScript = type === "scripts";
  const key = isScript ? "scripts" : "aiPrompts";
  const collection = isScript ? S().scripts : S().aiPrompts;
  const label = isScript ? "Scripts" : "AI Prompts";

  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [, setVersion] = useState(0);

  const reload = useCallback(async () => {
    await S().ensureLoaded([key]);
    setLoading(false);
    setVersion((v) => v + 1);
  }, [key]);

  useEffect(() => {
    window.App.app.setBreadcrumbs([{ label }]);
    window.App.app.setTopActions("");
    reload();
  }, [label, reload]);

  if (loading) return <LoadingState />;

  const records = S()
    .getState()
    [key].slice()
    .sort((a, b) => (a.category || "").localeCompare(b.category || "") || (a.title || "").localeCompare(b.title || ""));
  const q = search.trim().toLowerCase();
  const filtered = records.filter(
    (r) => !q || [r.title, r.category, r.body].some((v) => String(v || "").toLowerCase().includes(q)),
  );

  function openLibModal(rec) {
    openPreactModal({
      title: rec ? `Edit ${label.slice(0, -1)}` : `Add ${label.slice(0, -1)}`,
      renderContent: (h) => {
        let cat = rec?.category || "Follow-up";
        let title = rec?.title || "";
        let body = rec?.body || "";
        return (
          <>
            <div class="modal-body">
              <div class="form-grid">
                <label class="field">
                  <span>{t("Category")}</span>
                  <input defaultValue={cat} onInput={(e) => { cat = e.target.value; }} />
                </label>
                <label class="field full">
                  <span>{t("Title")}</span>
                  <input defaultValue={title} onInput={(e) => { title = e.target.value; }} required />
                </label>
                <label class="field full">
                  <span>{t("Content")}</span>
                  <textarea rows={9} defaultValue={body} onInput={(e) => { body = e.target.value; }} />
                </label>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn" onClick={() => h.close()}>
                {t("Cancel")}
              </button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={async (ev) => {
                  const btn = ev.currentTarget;
                  const trimmedTitle = title.trim();
                  if (!trimmedTitle) {
                    window.App.app.toast(t("Title is required."), "danger");
                    return;
                  }
                  btn.disabled = true;
                  try {
                    const patch = { category: cat.trim() || "General", title: trimmedTitle, body };
                    if (rec) await collection.update(rec.id, patch);
                    else await collection.create(patch);
                    h.close();
                    window.App.app.toast(t("Saved."), "success");
                    await reload();
                  } catch (err) {
                    window.App.app.toast(t("Could not save: ") + err.message, "danger");
                    btn.disabled = false;
                  }
                }}
              >
                {t("Save")}
              </button>
            </div>
          </>
        );
      },
    });
  }

  return (
    <div>
      <PageHeader
        title={label}
        subtitle={`Edit, copy, or add your own reusable ${
          isScript ? t("client communication scripts") : t("AI prompt templates")
        }.`}
      >
        <button type="button" class="btn btn-primary" onClick={() => openLibModal(null)}>
          <Icon name="plus" /> Add {isScript ? t("Script") : t("Prompt")}
        </button>
      </PageHeader>
      <div class="filter-bar">
        <div class="search-wrap">
          <Icon name="search" />
          <input
            type="search"
            value={search}
            onInput={(e) => setSearch(e.target.value)}
            placeholder={`Search ${label.toLowerCase()}…`}
          />
        </div>
      </div>
      <div class="release-library-grid">
        {filtered.length ? (
          filtered.map((r) => (
            <article key={r.id} class="card release-library-card">
              <div class="card-body">
                <div>
                  <span class="badge badge-neutral">{r.category || t("General")}</span>
                </div>
                <h3>{r.title || t("Untitled")}</h3>
                <p>{r.body || ""}</p>
                <div class="release-card-actions">
                  <button type="button" class="btn btn-sm" onClick={() => copyText(r.body || "")}>
                    {t("Copy")}
                  </button>
                  <button type="button" class="btn btn-sm" onClick={() => openLibModal(r)}>
                    {t("Edit")}
                  </button>
                  <button
                    type="button"
                    class="btn btn-sm btn-danger"
                    onClick={() =>
                      window.App.app.confirmDialog(
                        {
                          title: `Delete ${isScript ? "script" : "prompt"}?`,
                          message: `Delete “${r.title || "Untitled"}”?`,
                          okLabel: t("Delete"),
                          danger: true,
                        },
                        async () => {
                          try {
                            await collection.delete(r.id);
                            window.App.app.toast(t("Deleted."), "success");
                            await reload();
                          } catch (err) {
                            window.App.app.toast(t("Could not delete: ") + err.message, "danger");
                          }
                        },
                      )
                    }
                  >
                    {t("Delete")}
                  </button>
                </div>
              </div>
            </article>
          ))
        ) : (
          <EmptyBox
            title={label === "AI Prompts" ? t("No AI prompts found") : `No ${label.toLowerCase()} found`}
            text={q ? t("Try another search.") : t("Add your first item.")}
          />
        )}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
 * SETTINGS CENTER SUB-CATEGORIES
 * ═════════════════════════════════════════════════════════════════════════════ */
function SettingsOverviewPane() {
  const { t } = useI18n();
  const st = (window.App.store && window.App.store.getState().settings) || {};
  const prefs = window.App.preferences ? window.App.preferences.get() : { theme: "system", language: "en" };
  const teamOn = Boolean(window.App.customization && window.App.customization.isTeamMode());
  const canManageTeam = Boolean(window.App.workspace && window.App.workspace.can("team_manage"));
  const [mailbox, setMailbox] = useState(null);

  useEffect(() => {
    let live = true;
    const store = window.App.store;
    if (store && store.mailbox && typeof store.mailbox.status === "function") {
      store.mailbox.status()
        .then((res) => { if (live) setMailbox(res); })
        .catch(() => { if (live) setMailbox(null); });
    }
    return () => { live = false; };
  }, []);

  const personal = mailbox && (mailbox.personal || mailbox.own || mailbox.mailbox || mailbox);
  const mailboxConnected = Boolean(personal && personal.status === "connected");
  const mailboxEmail = mailboxConnected ? (personal.email || personal.address || "") : "";
  const notifOn = typeof Notification !== "undefined" && Notification.permission === "granted";
  const langName = { en: "English", de: "Deutsch", fr: "Français", es: "Español", it: "Italiano", pt: "Português", ar: "العربية" }[prefs.language] || prefs.language || "English";
  const themeName = prefs.theme === "dark" ? t("Dark") : prefs.theme === "light" ? t("Light") : t("Light / Dark / Auto");

  const summaryById = {
    "business-profile": [st.agentName, st.agencyName || t("agency not set yet")].filter(Boolean).join(" · "),
    "appearance": `${langName} · ${themeName}`,
    "notifications": t("Push on this device · quiet hours"),
    "email-sending": mailboxConnected && mailboxEmail
      ? `${t("Gmail connected")} — ${mailboxEmail}`
      : t("Connect Gmail so follow-ups send from your address"),
    "follow-up-plans": t("Ready-made follow-ups that send themselves"),
    "email-templates": t("Edit the wording of your emails anytime"),
    "team-access": teamOn
      ? t("Members, roles and permissions")
      : t("Working solo? Nothing to set up — invite a teammate only when you grow · Admin / Agent / View-only"),
    "pipeline": t("Deal stages and dashboard widgets"),
    "dashboard": t("Choose what your dashboard shows"),
    "google-sheets": t("Developer setup — file import is easier"),
    "sheet-imports": t("Review imports and fix rejected leads"),
    "custom-fields": t("Extra fields and page switches"),
    "modules": t("Choose what appears in your navigation"),
    "data-safety": t("Download a backup of all your data, or restore one"),
    "team-permissions": t("What each role can see and do"),
  };
  const groupDesc = {
    "My profile": t("You, your language and your alerts."),
    "Email & follow-ups": t("Everything that sends email for you, in one place."),
    "Team": "",
    "Advanced": t("Power tools — nothing here is needed day to day."),
  };
  // Advanced order follows the approved mockup pairs, uncombined so
  // every page stays one click away.
  const advancedOrder = ["pipeline", "dashboard", "google-sheets", "sheet-imports", "custom-fields", "modules", "data-safety", "team-permissions"];
  const orderedCats = (group) => {
    const cats = SETTINGS_CATEGORIES.filter(
      (c) => c.group === group && (!c.needsTeam || (teamOn && canManageTeam)),
    );
    if (group !== "Advanced") return cats;
    return cats.slice().sort((a, b) => advancedOrder.indexOf(a.id) - advancedOrder.indexOf(b.id));
  };
  const pillFor = (id) => {
    if (id === "notifications" && notifOn) return t("On");
    if (id === "email-sending" && mailboxConnected) return t("Connected");
    return "";
  };
  const row = (key, dataAttr, title, summary, pill, onClick) => (
    <button
      key={key}
      type="button"
      {...dataAttr}
      class="settings-v3-row"
      onClick={onClick}
    >
      <span class="settings-v3-row-main">
        <strong>{title}</strong>
        <span>{summary}</span>
      </span>
      {pill ? <span class="settings-v3-pill">{pill}</span> : <span class="settings-chevron" aria-hidden="true">›</span>}
    </button>
  );

  return (
    <div class="simple-settings-groups settings-v3">
      {window.App.pages.onboarding && (
        <div class="settings-v3-setup">
          <div>
            <strong>{t("Setup Guide")}</strong>
            <p>{t("Walk through the first-run setup again, or finish what you skipped")}</p>
          </div>
          <button
            type="button"
            class="btn btn-sm settings-v3-open-guide"
            onClick={() => window.App.pages.onboarding.open(1)}
          >
            {t("Open guide")}
          </button>
        </div>
      )}
      {SETTINGS_GROUPS.map((group) => {
        const cats = orderedCats(group);
        const links = SETTINGS_LINKS.filter((l) => l.group === group);
        if (!cats.length && !links.length) return null;
        const soloTeam = group === "Team" && !teamOn;
        return (
          <section key={group} class="settings-overview-group simple-settings-group settings-v3-section" data-settings-group={group}>
            <div class="settings-v3-section-head">
              <h2 class="settings-overview-group-title">{t(group)}</h2>
              {soloTeam
                ? <span class="settings-v3-pill settings-v3-pill-grey">{t("Just you")}</span>
                : groupDesc[group] && <p>{groupDesc[group]}</p>}
            </div>
            <div class="settings-v3-list">
              {(() => {
                const catRows = cats.map((c) => row(
                  c.id,
                  { "data-overview-cat": c.id },
                  c.id === "team-access" && !canManageTeam ? t("Workspace membership") : c.label,
                  summaryById[c.id] || "",
                  pillFor(c.id),
                  () => window.App.app.navigate(`/settings/${c.id}`),
                ));
                const linkRows = links.map((l) => row(
                  l.id,
                  { "data-overview-link": l.id },
                  l.label,
                  summaryById[l.id] || "",
                  "",
                  () => {
                    // Templates entry opens the first template section
                    // this workspace still has switched on.
                    if (l.id === "email-templates" && window.App.app.templateSections) {
                      const first = window.App.app.templateSections()[0];
                      window.App.app.navigate(first ? first.path : l.route);
                    } else {
                      window.App.app.navigate(l.route);
                    }
                  },
                ));
                // Email & follow-ups leads with its day-to-day links
                // (Email Templates first); other groups keep categories first.
                return group === "Email & follow-ups" ? [...linkRows, ...catRows] : [...catRows, ...linkRows];
              })()}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function AppearanceCategory() {
  const { t } = useI18n();
  const prefs = window.App.preferences ? window.App.preferences.get() : { theme: "system", language: "en" };
  const languages = [
    ["en", "English", "English"],
    ["ar", "العربية", "Arabic"],
    ["de", "Deutsch", "German"],
    ["es", "Español", "Spanish"],
    ["fr", "Français", "French"],
    ["it", "Italiano", "Italian"],
    ["pt", "Português", "Portuguese"],
  ];
  const themeOptions = [
    ["light", t("Light"), t("Bright, like paper")],
    ["dark", t("Dark"), t("Easy on eyes at night")],
    ["system", t("System"), t("Follows your device")],
  ];
  const [theme, setTheme] = useState(prefs.theme);
  const [language, setLanguage] = useState(prefs.language);
  const [status, setStatus] = useState("");

  async function save(nextTheme, nextLang) {
    if (!window.App.preferences) return;
    setStatus("");
    try {
      await window.App.preferences.set({ theme: nextTheme, language: nextLang });
      if (window.App.app && typeof window.App.app.toast === "function") {
        window.App.app.toast(t("Saved."), "success");
      }
    } catch {
      setStatus(t("Saved on this device. Account sync failed; try again when online."));
    }
  }

  return (
    <div class="appearance-card">
      <div class="appearance-label" id="appearanceThemeLabel">{t("Appearance")}</div>
      <div class="appearance-options" role="radiogroup" aria-labelledby="appearanceThemeLabel">
        {themeOptions.map(([value, name, desc]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={theme === value ? "true" : "false"}
            data-theme-option={value}
            class={`appearance-option${theme === value ? " is-selected" : ""}`}
            onClick={() => {
              setTheme(value);
              save(value, language);
            }}
          >
            <span class={`appearance-preview appearance-preview-${value}`} aria-hidden="true">
              <span class="appearance-preview-side" />
              <span class="appearance-preview-lines">
                <span class="appearance-preview-line is-accent" />
                <span class="appearance-preview-line" />
                <span class="appearance-preview-line is-short" />
              </span>
            </span>
            <span class="appearance-option-name">
              <span class="appearance-radio" aria-hidden="true" />
              {name}
            </span>
            <span class="appearance-option-desc">{desc}</span>
          </button>
        ))}
      </div>
      <div class="form-field appearance-language">
        <label for="appearanceLanguage">{t("Language")}</label>
        <select
          id="appearanceLanguage"
          translate="no"
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            save(theme, e.target.value);
          }}
        >
          {languages.map(([code, native, english]) => (
            <option key={code} value={code} lang={code}>
              {`${native} · ${english}`}
            </option>
          ))}
        </select>
      </div>
      <p class="form-help appearance-note">
        {t("Changes apply instantly — no Save button needed. Workspace records and currencies stay unchanged.")}
      </p>
      <p role="status" class="form-help">
        {status}
      </p>
    </div>
  );
}

function BusinessProfileCategory({ dirtyRef, onSaved }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;
  const st = S().getState().settings;
  const cd = st.commissionDefaults;
  const bp = st.businessProfile || { businessType: null, logoDataUri: null, dateFormat: "MM/DD/YYYY" };

  const cloudUser = window.App.cloud && typeof window.App.cloud.getUser === "function"
    ? window.App.cloud.getUser()
    : null;
  const fallbackName = (cloudUser && cloudUser.user_metadata && (cloudUser.user_metadata.full_name || cloudUser.user_metadata.name)) || "";
  const fallbackEmail = (cloudUser && cloudUser.email) || "";

  const [agentName, setAgentName] = useState(st.agentName || fallbackName);
  const [agencyName, setAgencyName] = useState(st.agencyName || "");
  const [agentEmail, setAgentEmail] = useState(st.agentEmail || fallbackEmail);
  const [agentPhone, setAgentPhone] = useState(st.agentPhone || "");
  const [currency, setCurrency] = useState(st.currency || "USD");
  const [countryCode, setCountryCode] = useState(st.defaultCountryCode || "");
  const [timezone, setTimezone] = useState(st.timezone || "");
  const [reminderHours, setReminderHours] = useState(
    st.followUpReminderHours == null ? 4 : st.followUpReminderHours,
  );
  const [bizType, setBizType] = useState(bp.businessType || "");
  const [dateFormat, setDateFormat] = useState(bp.dateFormat || "MM/DD/YYYY");
  const [logoUri, setLogoUri] = useState(bp.logoDataUri || null);
  const [logoChanged, setLogoChanged] = useState(false);

  const [rate, setRate] = useState(cd.commissionRate || 0);
  const [teamSplit, setTeamSplit] = useState(cd.teamSplit || 0);
  const [brokerFee, setBrokerFee] = useState(cd.brokerageFee || 0);
  const [referralFee, setReferralFee] = useState(cd.referralFee || 0);
  const [taxReserve, setTaxReserve] = useState(cd.taxReserve || 0);

  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [tzList, setTzList] = useState(timezoneNamesCache || []);

  const logoInputRef = useRef(null);

  // Auth/settings may finish loading after first render; fill blanks from
  // the signed-in user without overwriting saved or edited values.
  useEffect(() => {
    if (dirty) return;
    if (!agentName && fallbackName) setAgentName(fallbackName);
    if (!agentEmail && fallbackEmail) setAgentEmail(fallbackEmail);
  }, [fallbackName, fallbackEmail]);

  useEffect(() => {
    dirtyRef.current = dirty;
    return () => {
      dirtyRef.current = false;
    };
  }, [dirty, dirtyRef]);

  useEffect(() => {
    if (timezoneNamesCache !== null) return;
    if (!S().settings || typeof S().settings.listTimezones !== "function") {
      timezoneNamesCache = [];
      return;
    }
    S()
      .settings.listTimezones()
      .then((names) => {
        timezoneNamesCache = names || [];
        setTzList(timezoneNamesCache);
      })
      .catch(() => {
        timezoneNamesCache = [];
      });
  }, []);

  const markDirty = () => setDirty(true);

  function resetToStored() {
    const curSt = S().getState().settings;
    const curCd = curSt.commissionDefaults;
    const curBp = curSt.businessProfile || {};
    setAgentName(curSt.agentName || fallbackName);
    setAgencyName(curSt.agencyName || "");
    setAgentEmail(curSt.agentEmail || fallbackEmail);
    setAgentPhone(curSt.agentPhone || "");
    setCurrency(curSt.currency || "USD");
    setCountryCode(curSt.defaultCountryCode || "");
    setTimezone(curSt.timezone || "");
    setReminderHours(curSt.followUpReminderHours == null ? 4 : curSt.followUpReminderHours);
    setBizType(curBp.businessType || "");
    setDateFormat(curBp.dateFormat || "MM/DD/YYYY");
    setLogoUri(curBp.logoDataUri || null);
    setLogoChanged(false);
    setRate(curCd.commissionRate || 0);
    setTeamSplit(curCd.teamSplit || 0);
    setBrokerFee(curCd.brokerageFee || 0);
    setReferralFee(curCd.referralFee || 0);
    setTaxReserve(curCd.taxReserve || 0);
    setFieldErrors({});
    setDirty(false);
  }

  function resolvedTz() {
    const typed = timezone.trim();
    if (typed) return typed;
    try {
      const guess = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (guess) return guess;
    } catch {
      // ignore
    }
    return "UTC";
  }

  async function saveAll() {
    if (saving) return;
    const domVal = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? el.value : fallback;
    };
    const liveAgent = domVal("setAgent", agentName);
    const liveCurrency = domVal("setCurrency", currency);
    const liveTz = domVal("setTimezone", timezone);
    const liveCC = domVal("setCountryCode", countryCode);
    const liveHrs = domVal("setReminderHours", reminderHours);
    setAgentName(liveAgent);
    setCurrency(liveCurrency);
    setTimezone(liveTz);
    setCountryCode(liveCC);
    setReminderHours(liveHrs);

    const nextErr = {};
    const zone = liveTz.trim();
    if (zone && zone !== "UTC" && Array.isArray(tzList) && tzList.length && !tzList.includes(zone)) {
      nextErr.timezone = "Pick a time zone from the list, like Europe/London or Asia/Dubai.";
    }
    const cc = liveCC.trim();
    if (cc && !COUNTRY_CODE_PATTERN.test(cc)) {
      nextErr.countryCode =
        "Enter a country code: an optional + and 1 to 4 digits, like +971 or 1. Leave it blank to dial numbers exactly as stored.";
    }
    const hrs = Number(String(liveHrs).trim());
    if (String(liveHrs).trim() === "" || !Number.isInteger(hrs) || hrs < 1 || hrs > 72) {
      nextErr.reminderHours = "Enter a whole number of hours between 1 and 72.";
    }
    setFieldErrors(nextErr);
    if (Object.keys(nextErr).length) return;

    setSaving(true);
    try {
      const normalizedCC = cc ? (cc.startsWith("+") ? cc : `+${cc}`) : "";
      await S().settings.update({
        agentName: liveAgent.trim(),
        agencyName: agencyName.trim(),
        agentEmail: agentEmail.trim(),
        agentPhone: agentPhone.trim(),
        currency: liveCurrency,
        defaultCountryCode: normalizedCC,
        followUpReminderHours: hrs,
        timezone: zone || resolvedTz(),
      });
      const bpPatch = { businessType: bizType || null, dateFormat };
      if (logoChanged) bpPatch.logoDataUri = logoUri;
      const bpRes = await S().settings.updateBusinessProfile(bpPatch);
      if (!bpRes || !bpRes.ok) throw new Error((bpRes && bpRes.error) || t("Could not save business profile."));
      const clampPct = (v) => U().clamp(v, 0, 100);
      await S().settings.updateCommissionDefaults({
        commissionRate: clampPct(rate),
        teamSplit: clampPct(teamSplit),
        brokerageFee: clampPct(brokerFee),
        referralFee: clampPct(referralFee),
        taxReserve: clampPct(taxReserve),
      });
      window.App.app.toast(t("Business profile saved."), "success");
      setLogoChanged(false);
      setDirty(false);
      onSaved();
    } catch (err) {
      window.App.app.toast(err.message || t("Could not save."), "danger");
    } finally {
      setSaving(false);
    }
  }

  const rNum = parseFloat(rate) || 0;
  const tNum = parseFloat(teamSplit) || 0;
  const bNum = parseFloat(brokerFee) || 0;
  const refNum = parseFloat(referralFee) || 0;
  const taxNum = parseFloat(taxReserve) || 0;
  const grossPreview = window.App.commission.grossGCI({ salePrice: 500000, commissionRate: rNum });
  const netPreview = window.App.commission.netGCI({
    salePrice: 500000,
    commissionRate: rNum,
    teamSplit: tNum,
    brokerageFee: bNum,
    referralFee: refNum,
    taxReserve: taxNum,
  });
  const totalPct = rNum + tNum + bNum + refNum + taxNum;

  const commField = (label, val, setter) => {
    const num = parseFloat(val) || 0;
    const bad = num > 100 || num < 0;
    return (
      <label class={`field${bad ? " has-field-error" : ""}`}>
        <span>{t(label)}</span>
        <span class="bp-pct">
          <input
            type="number"
            min={0}
            max={100}
            step={0.1}
            value={val}
            onInput={(e) => {
              setter(e.target.value);
              markDirty();
            }}
          />
        </span>
        <div class={`field-error-hint${bad ? " visible" : ""}`}>{t("Must be between 0 and 100")}</div>
      </label>
    );
  };

  return (
    <div class="bp-page settings-v3">
      {totalPct > 100 && (
        <div class="settings-warning-banner">
          {t("Total splits exceed 100% — please review your defaults.")}
        </div>
      )}

      <section class="card bp-card settings-v3-identity">
        <div class="card-body">
          <h2 class="settings-v3-identity-title">{t("Business Identity")}</h2>
          <p class="form-help" style={{ margin: "0 0 18px" }}>
            {t("Your professional information and contact details. Separate from the account you sign in with (top-right profile menu).")}
          </p>
          <div class="form-grid">
            <label class="field">
              <span>{t("Agent Name")}</span>
              <input
                id="setAgent"
                value={agentName}
                placeholder={t("Enter your full name")}
                onInput={(e) => {
                  setAgentName(e.target.value);
                  markDirty();
                }}
              />
            </label>
            <label class="field">
              <span>{t("Agency / Brokerage")}</span>
              <input
                value={agencyName}
                placeholder={t("Enter agency or brokerage name")}
                onInput={(e) => {
                  setAgencyName(e.target.value);
                  markDirty();
                }}
              />
            </label>
            <label class="field">
              <span>{t("Email")}</span>
              <input
                type="email"
                value={agentEmail}
                placeholder="you@example.com"
                onInput={(e) => {
                  setAgentEmail(e.target.value);
                  markDirty();
                }}
              />
            </label>
            <label class="field">
              <span>{t("Phone")}</span>
              <input
                value={agentPhone}
                onInput={(e) => {
                  setAgentPhone(e.target.value);
                  markDirty();
                }}
              />
            </label>
          </div>
        </div>
      </section>

      <details class="bp-acc">
        <summary class="bp-acc-summary">
          <span class="bp-acc-main">
            <strong>{t("Workspace Preferences")}</strong>
            <span>{`Currency ${currency} · Time zone ${timezone || resolvedTz()} · Country code${countryCode ? " " + countryCode : ""} · New-lead reminder ${reminderHours} hours · Business type · Date format`}</span>
          </span>
          <span class="bp-acc-chev" aria-hidden="true">▾</span>
        </summary>
        <div class="card-body bp-acc-body">
          <div class="form-grid">
            <label class="field">
              <span>{t("Currency")}</span>
              <select
                id="setCurrency"
                value={currency}
                onChange={(e) => {
                  setCurrency(e.target.value);
                  markDirty();
                }}
              >
                {["USD", "CAD", "GBP", "EUR", "AUD"].map((c) => (
                  <option key={c} value={c}>
                    {t(c)}
                  </option>
                ))}
              </select>
            </label>
            <label class="field">
              <span>{t("Default country code")}</span>
              <input
                id="setCountryCode"
                maxLength={5}
                inputMode="tel"
                placeholder="e.g. +971"
                value={countryCode}
                onInput={(e) => {
                  setCountryCode(e.target.value);
                  markDirty();
                }}
              />
              <span class="form-help">
                {t(
                  "Used when a contact's phone number has no country code, so Call, Text and WhatsApp still reach them. Leave blank to dial numbers exactly as they are stored.",
                )}
              </span>
              <span
                id="setCountryCodeError"
                class="field-error"
                role="alert"
                style={{ display: fieldErrors.countryCode ? "block" : "none", color: "var(--danger)" }}
              >
                {fieldErrors.countryCode || ""}
              </span>
            </label>
            <label class="field">
              <span>{t("Time zone")}</span>
              <input
                id="setTimezone"
                list="setTimezoneList"
                maxLength={64}
                placeholder="e.g. Asia/Dubai"
                value={timezone}
                onInput={(e) => {
                  setTimezone(e.target.value);
                  markDirty();
                }}
              />
              <datalist id="setTimezoneList">
                {tzList.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
              <span class="form-help">
                {t(
                  'Used to decide what counts as "today" for your daily reminders, and when birthday and anniversary messages go out. Start typing a city.',
                )}
              </span>
              {fieldErrors.timezone && (
                <span class="field-error" role="alert" style={{ display: "block", color: "var(--danger)" }}>
                  {fieldErrors.timezone}
                </span>
              )}
            </label>
            <label class="field">
              <span>{t("Remind me if a new contact isn't contacted within")}</span>
              <span style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  id="setReminderHours"
                  type="number"
                  min={1}
                  max={72}
                  step={1}
                  style={{ maxWidth: "6rem" }}
                  value={reminderHours}
                  onInput={(e) => {
                    setReminderHours(e.target.value);
                    markDirty();
                  }}
                />
                <span>{t("hours")}</span>
              </span>
              <span class="form-help">
                {t(
                  "You get a reminder about a new lead nobody has contacted yet. If it is still untouched after a day, whoever manages the team is told too.",
                )}
              </span>
              <span
                id="setReminderHoursError"
                class="field-error"
                role="alert"
                style={{ display: fieldErrors.reminderHours ? "block" : "none", color: "var(--danger)" }}
              >
                {fieldErrors.reminderHours || ""}
              </span>
            </label>
            <label class="field">
              <span>{t("Business Type")}</span>
              <select
                value={bizType}
                onChange={(e) => {
                  setBizType(e.target.value);
                  markDirty();
                }}
              >
                <option value="">{t("Not set")}</option>
                {[
                  ["independent", "Independent Realtor"],
                  ["broker", "Broker"],
                  ["agency", "Agency"],
                  ["team", "Team"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label class="field">
              <span>{t("Date Format")}</span>
              <select
                value={dateFormat}
                onChange={(e) => {
                  setDateFormat(e.target.value);
                  markDirty();
                }}
              >
                {["MM/DD/YYYY", "DD/MM/YYYY", "YYYY-MM-DD"].map((f) => (
                  <option key={f} value={f}>
                    {t(f)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </details>

      <details class="bp-acc">
        <summary class="bp-acc-summary">
          <span class="bp-acc-main">
            <strong>{t("Branding")}</strong>
            <span>{t("Logo and colours used on reports and emails")}</span>
          </span>
          <span class="bp-acc-chev" aria-hidden="true">▾</span>
        </summary>
        <div class="card-body bp-acc-body">
          <div class="bp-logo-row">
            <div class={`bp-logo-box${logoUri ? " has-logo" : ""}`}>
              {logoUri ? (
                <img src={logoUri} alt="" style={{ display: "block" }} />
              ) : (
                <span style={{ display: "flex" }}>
                  <Icon name="plus" />
                </span>
              )}
            </div>
            <div class="bp-logo-main">
              <div class="bp-logo-title">{t("Business logo")}</div>
              <p class="form-help" style={{ margin: 0 }}>
                {t("Upload your agency or personal brand logo.")}
              </p>
              <div class="bp-logo-actions">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  class="sr-only"
                  onChange={(e) => {
                    const f = e.target.files && e.target.files[0];
                    if (!f) return;
                    if (!/^image\//.test(f.type)) {
                      window.App.app.toast(t("Choose an image file."), "danger");
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      const nextLogo = String(reader.result || "");
                      const max = S().settings.LOGO_MAX_BYTES || 220000;
                      if (nextLogo && nextLogo.length > max) {
                        window.App.app.toast(t("Logo is too large. Choose an image under ~150 KB."), "danger");
                        return;
                      }
                      setLogoUri(nextLogo);
                      setLogoChanged(true);
                      markDirty();
                      window.App.app.toast(t("Logo ready. Click Save Changes to apply."), "success");
                    };
                    reader.onerror = () => window.App.app.toast(t("Could not read that image file."), "danger");
                    reader.readAsDataURL(f);
                  }}
                />
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => logoInputRef.current?.click()}
                >
                  {logoUri ? t("Replace Logo") : t("Upload Logo")}
                </button>
                {logoUri && (
                  <button
                    type="button"
                    class="btn btn-sm"
                    onClick={() => {
                      setLogoUri(null);
                      setLogoChanged(true);
                      markDirty();
                    }}
                  >
                    {t("Remove")}
                  </button>
                )}
              </div>
              <div class="form-help" style={{ margin: 0 }}>
                {t("PNG/JPG recommended · Smaller files load faster")}
              </div>
            </div>
          </div>
        </div>
      </details>

      <details class="bp-acc">
        <summary class="bp-acc-summary">
          <span class="bp-acc-main">
            <strong>{t("Commission Defaults")}</strong>
            <span>{t("Default splits for new deals — set once, edit per deal anytime")}</span>
          </span>
          <span class="bp-acc-chev" aria-hidden="true">▾</span>
        </summary>
        <div class="card-body bp-acc-body">
          <div class="form-grid">
            {commField("Commission Rate", rate, setRate)}
            {commField("Team Split", teamSplit, setTeamSplit)}
            {commField("Brokerage Fee", brokerFee, setBrokerFee)}
            {commField("Referral Fee", referralFee, setReferralFee)}
            {commField("Tax Reserve", taxReserve, setTaxReserve)}
          </div>
          <p class="form-help">{t("Defaults apply to new deals only")}</p>
          <div class="commission-preview-card">
            <div class="bp-preview-head">
              <span class="bp-preview-title">{t("Commission preview")}</span>
              <span class="bp-preview-sub">{t("Based on an example $500,000 deal.")}</span>
            </div>
            <div class="bp-preview-cols">
              <div class="bp-preview-col">
                <span class="bp-preview-label">{t("Gross commission")}</span>
                <span class="bp-preview-value">{U().formatCurrency(grossPreview, currency)}</span>
              </div>
              <div class="bp-preview-col">
                <span class="bp-preview-label">{t("Estimated take-home")}</span>
                <span class="preview-amount">{U().formatCurrency(netPreview, currency)}</span>
              </div>
            </div>
          </div>
        </div>
      </details>

      <div class="settings-save-bar settings-v3-savebar">
        <strong style={{ display: dirty ? undefined : "none" }}>{t("Unsaved changes")}</strong>
        <span style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button type="button" class="btn" disabled={saving} onClick={resetToStored}>
            {t("Cancel")}
          </button>
          <button type="button" id="saveAllBP" class="btn btn-primary" disabled={saving} onClick={saveAll}>
            {saving ? t("Saving…") : t("Save changes")}
          </button>
        </span>
      </div>
    </div>
  );
}

function ModulesCategory({ onSaved }) {
  const { t } = useI18n();
  const cust = window.App.customization;
  const S = () => window.App.store;

  const mods = useMemo(
    () =>
      window.App.app && cust
        ? window.App.app.moduleCatalog().filter((m) => cust.isModuleLocked(m.id) || cust.isOptionalModule(m.id))
        : [],
    [cust],
  );
  const widgetsByModule = useMemo(() => {
    const map = {};
    if (cust) {
      cust.WIDGETS.forEach((w) => {
        if (w.requiresModule) (map[w.requiresModule] = map[w.requiresModule] || []).push(w.label);
      });
    }
    return map;
  }, [cust]);

  const [enabledMap, setEnabledMap] = useState(() => {
    const out = {};
    if (cust) mods.forEach((m) => { out[m.id] = cust.isModuleLocked(m.id) || cust.isModuleEnabled(m.id); });
    return out;
  });
  const [filter, setFilter] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!cust) return null;

  const q = filter.toLowerCase();
  const shown = mods.filter((m) => enabledMap[m.id]);
  const hiddenMods = mods.filter((m) => !enabledMap[m.id]);

  function toggleMod(id, next) {
    setEnabledMap((prev) => Object.assign({}, prev, { [id]: next }));
    setUnsaved(true);
  }

  async function saveChanges() {
    setSaving(true);
    const patch = {};
    mods.forEach((m) => {
      if (!cust.isModuleLocked(m.id)) patch[m.id] = Boolean(enabledMap[m.id]);
    });
    try {
      await S().settings.updateEnabledModules(patch);
      window.App.app.refreshNav();
      window.App.app.toast(t("Workspace updated."), "success");
      setUnsaved(false);
      onSaved();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + err.message, "danger");
    } finally {
      setSaving(false);
    }
  }

  function resetModules() {
    window.App.app.confirmDialog(
      {
        title: t("Reset modules to default?"),
        message: t("This resets enabled modules only. Records and dashboard settings are preserved."),
        okLabel: t("Reset modules"),
      },
      async () => {
        try {
          await S().settings.resetEnabledModules();
          window.App.app.refreshNav();
          window.App.app.toast(t("Modules reset to default."), "success");
          const next = {};
          mods.forEach((m) => { next[m.id] = cust.isModuleLocked(m.id) || cust.isModuleEnabled(m.id); });
          setEnabledMap(next);
          setUnsaved(false);
        } catch (err) {
          window.App.app.toast(t("Reset failed: ") + err.message, "danger");
        }
      },
    );
  }

  const renderCol = (key, label, cls, rows) => (
    <section class="card split-col">
      <div class="card-header">
        <span class={`group-pill ${cls}`}>
          {t(label)} <span>{rows.length}</span>
        </span>
      </div>
      <div class="card-body zero split-list">
        {rows.length ? (
          rows.map((m) => {
            const locked = cust.isModuleLocked(m.id);
            const enabled = Boolean(enabledMap[m.id]);
            const deps = widgetsByModule[m.id];
            const visibleMatch = String(m.label || "").toLowerCase().includes(q);
            return (
              <div
                key={m.id}
                class="split-row"
                style={visibleMatch ? undefined : { display: "none" }}
              >
                <div class="split-row-main">
                  <span class="split-row-icon" aria-hidden="true">
                    <Icon name={m.icon} />
                  </span>
                  <div class="split-row-label">
                    <strong>{m.label}</strong>
                    <div class="module-group-tag">{m.group}</div>
                    <div class="form-help">
                      {locked
                        ? t("Core module · Always on")
                        : enabled
                          ? t("Enabled · Visible in navigation")
                          : t("Hidden from navigation · Data preserved")}
                      {deps && deps.length > 0 && (
                        <>
                          {" "}
                          <span class="settings-help-icon" title={`Also hides: ${deps.join(", ")}`}>
                            ?
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {locked ? (
                  <span class="split-row-lock" title={t("Required module — always on")}>
                    <Icon name="lock" />
                  </span>
                ) : (
                  <label class="toggle-switch" title={enabled ? t("Enabled") : t("Disabled")}>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => toggleMod(m.id, e.target.checked)}
                    />
                    <span class="toggle-track" />
                  </label>
                )}
              </div>
            );
          })
        ) : (
          <p class="split-empty">
            No {key} modules.
          </p>
        )}
      </div>
    </section>
  );

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Modules")}</div>
        <p class="form-help">
          {t("Toggle a module to move it between Shown and Hidden, then save. Required modules cannot be turned off.")}
        </p>
      </div>
      {unsaved && (
        <div class="unsaved-banner">
          {t("You have unsaved module changes")}
          <button type="button" class="btn btn-primary btn-sm" disabled={saving} onClick={saveChanges}>
            {t("Save Changes")}
          </button>
        </div>
      )}
      <input
        type="text"
        class="module-filter-input"
        value={filter}
        onInput={(e) => setFilter(e.target.value)}
        placeholder={t("Filter modules…")}
      />
      <div class="split-columns">
        {renderCol("shown", "Shown", "group-pill-on", shown)}
        {renderCol("hidden", "Hidden", "group-pill-off", hiddenMods)}
      </div>
      <div style={{ marginTop: "16px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button type="button" class="btn btn-primary" disabled={saving} onClick={saveChanges}>
          {t("Save Changes")}
        </button>
        <button type="button" class="btn" disabled={saving} onClick={resetModules}>
          {t("Reset Modules to Default")}
        </button>
      </div>
    </div>
  );
}

function DashboardCategory() {
  const { t } = useI18n();
  const cust = window.App.customization;
  const S = () => window.App.store;

  const getOrdered = useCallback(() => {
    if (!cust) return [];
    const cfg = cust.getConfig();
    return cust.WIDGETS.slice()
      .sort((a, b) => ((cfg.dashboardWidgets[a.id] || {}).order || 999) - ((cfg.dashboardWidgets[b.id] || {}).order || 999))
      .map((w) => ({
        widget: w,
        visible: (cfg.dashboardWidgets[w.id] || { visible: true }).visible !== false,
      }));
  }, [cust]);

  const [items, setItems] = useState(getOrdered);
  const [dragId, setDragId] = useState(null);

  if (!cust) return null;

  async function persist(nextItems) {
    const patch = {};
    const live = cust.getConfig().dashboardWidgets;
    nextItems.forEach((item, idx) => {
      patch[item.widget.id] = Object.assign({}, live[item.widget.id], {
        order: idx + 1,
        visible: item.visible,
      });
    });
    try {
      await S().settings.updateDashboardWidgets(patch);
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + err.message, "danger");
      setItems(getOrdered());
    }
  }

  async function toggleWidget(id, visible) {
    const target = items.find((x) => x.widget.id === id);
    if (!target) return;
    const without = items.filter((x) => x.widget.id !== id);
    const updated = { widget: target.widget, visible };
    const vis = without.filter((x) => x.visible);
    const hid = without.filter((x) => !x.visible);
    if (visible) vis.push(updated);
    else hid.push(updated);
    const next = vis.concat(hid);
    setItems(next);
    await persist(next);
  }

  async function dropWidget(targetId) {
    if (!dragId || dragId === targetId) return;
    const src = items.find((x) => x.widget.id === dragId);
    const tgt = items.find((x) => x.widget.id === targetId);
    if (!src || !tgt || src.visible !== tgt.visible) return;
    const vis = items.filter((x) => x.visible);
    const hid = items.filter((x) => !x.visible);
    const list = src.visible ? vis : hid;
    const fromIdx = list.findIndex((x) => x.widget.id === dragId);
    const toIdx = list.findIndex((x) => x.widget.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const next = vis.concat(hid);
    setItems(next);
    setDragId(null);
    await persist(next);
  }

  function resetDashboard() {
    window.App.app.confirmDialog(
      {
        title: t("Restore default dashboard?"),
        message: t("This will reset widget order and visibility. Nothing else in your workspace changes."),
        okLabel: t("Restore defaults"),
      },
      async () => {
        try {
          await S().settings.resetDashboardWidgets();
          window.App.app.toast(t("Dashboard restored to default."), "success");
          setItems(getOrdered());
        } catch (err) {
          window.App.app.toast(t("Reset failed: ") + err.message, "danger");
        }
      },
    );
  }

  const visibleItems = items.filter((x) => x.visible);
  const hiddenItems = items.filter((x) => !x.visible);

  const renderCol = (key, label, cls, rows) => (
    <section class="card split-col">
      <div class="card-header">
        <span class={`group-pill ${cls}`}>
          {t(label)} <span>{rows.length}</span>
        </span>
      </div>
      <div class="card-body zero split-list">
        {rows.length ? (
          rows.map(({ widget: w, visible }) => {
            const depMissing = w.requiresModule && !cust.isModuleEnabled(w.requiresModule);
            return (
              <div
                key={w.id}
                class={`split-row${dragId === w.id ? " dragging" : ""}`}
                draggable
                onDragStart={(e) => {
                  setDragId(w.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDragId(null)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  dropWidget(w.id);
                }}
              >
                <div class="split-row-main">
                  <span class="drag-handle" aria-hidden="true">
                    &#9776;
                  </span>
                  <div class="split-row-label">
                    <strong>{w.label}</strong>{" "}
                    {depMissing && (
                      <span
                        class="badge badge-compact"
                        style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
                      >
                        {t("Needs module")}
                      </span>
                    )}
                    <div class="form-help">
                      {depMissing ? t("Hidden until supporting module is enabled") : t("Drag to reorder")}
                      <span class="settings-help-icon" title={w.description || ""}>
                        ?
                      </span>
                    </div>
                  </div>
                </div>
                <label class="toggle-switch" title={visible ? t("Visible") : t("Hidden")}>
                  <input
                    type="checkbox"
                    checked={visible}
                    onChange={(e) => toggleWidget(w.id, e.target.checked)}
                  />
                  <span class="toggle-track" />
                </label>
              </div>
            );
          })
        ) : (
          <p class="split-empty">No {key} widgets.</p>
        )}
      </div>
    </section>
  );

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Reports")}</div>
        <p class="form-help">
          {t("Toggle a widget to move it between Visible and Hidden. Drag to reorder within a list.")}
        </p>
      </div>
      <div class="split-columns">
        {renderCol("visible", "Visible", "group-pill-on", visibleItems)}
        {renderCol("hidden", "Hidden", "group-pill-off", hiddenItems)}
      </div>
      <div style={{ marginTop: "16px" }}>
        <button type="button" class="btn" onClick={resetDashboard}>
          {t("Restore Default Dashboard")}
        </button>
      </div>
    </div>
  );
}

function PipelineCategory({ onSaved }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;

  const [loading, setLoading] = useState(false);
  const [usageById, setUsageById] = useState({});
  const [dragId, setDragId] = useState(null);
  const [, setVersion] = useState(0);

  const loadStages = useCallback(async () => {
    await S().ensureLoaded(["deals"]);
    const stages = S().getState().settings.pipelineStages.slice().sort((a, b) => a.order - b.order);
    const entries = await Promise.all(
      stages.map(async (st) => [st.id, await S().settings.countDealsInStage(st.id)]),
    );
    const map = {};
    entries.forEach(([id, count]) => {
      map[id] = count;
    });
    setUsageById(map);
    setLoading(false);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    loadStages();
  }, [loadStages]);

  function ColorGrid({ value, onChange }) {
    return (
      <div class="color-swatch-grid">
        {STAGE_COLORS.map((c) => (
          <span
            key={c}
            class={`color-swatch${c.toLowerCase() === (value || "").toLowerCase() ? " selected" : ""}`}
            style={{ background: c }}
            title={c}
            onClick={() => onChange(c)}
          />
        ))}
      </div>
    );
  }

  function openAddStageModal() {
    openPreactModal({
      title: t("Add Pipeline Stage"),
      renderContent: (h) => {
        let name = "";
        let prob = 10;
        let color = "#94A3B8";
        return (
          <>
            <div class="modal-body">
              <div class="form-grid">
                <label class="field">
                  <span>{t("Stage Name")}</span>
                  <input placeholder="e.g. Property Visit" onInput={(e) => { name = e.target.value; }} />
                </label>
                <label class="field">
                  <span>{t("Close probability %")}</span>
                  <input type="number" min={0} max={100} step={1} defaultValue={10} onInput={(e) => { prob = e.target.value; }} />
                </label>
                <div class="field full">
                  <span>{t("Color")}</span>
                  <div class="color-swatch-grid">
                    {STAGE_COLORS.map((c) => (
                      <span
                        key={c}
                        class={`color-swatch${c === color ? " selected" : ""}`}
                        style={{ background: c }}
                        onClick={(ev) => {
                          color = c;
                          ev.currentTarget.parentElement.querySelectorAll(".color-swatch").forEach((x) => x.classList.remove("selected"));
                          ev.currentTarget.classList.add("selected");
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn" onClick={() => h.close()}>
                {t("Cancel")}
              </button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={async (ev) => {
                  const trimmed = name.trim();
                  if (!trimmed) {
                    window.App.app.toast(t("Enter a name for the new stage."), "danger");
                    return;
                  }
                  const btn = ev.currentTarget;
                  btn.disabled = true;
                  try {
                    const stage = await S().settings.addPipelineStage({
                      name: trimmed,
                      probability: U().clamp(prob, 0, 100),
                      color,
                    });
                    if (!stage) {
                      window.App.app.toast(t("Could not add stage — that name may already be in use."), "danger");
                      btn.disabled = false;
                      return;
                    }
                    h.close();
                    window.App.app.toast(`Added "${stage.name}" to the pipeline.`, "success");
                    await loadStages();
                  } catch (err) {
                    window.App.app.toast(t("Could not add stage: ") + err.message, "danger");
                    btn.disabled = false;
                  }
                }}
              >
                {t("Add Stage")}
              </button>
            </div>
          </>
        );
      },
    });
  }

  function deleteStageFlow(stageId) {
    const stage = S().getState().settings.pipelineStages.find((x) => x.id === stageId);
    if (!stage) return;
    S()
      .settings.countDealsInStage(stageId)
      .then((usage) => {
        if (usage === 0) {
          window.App.app.confirmDialog(
            {
              title: t("Delete pipeline stage?"),
              message: `"${stage.name}" has no deals in it.`,
              okLabel: t("Delete stage"),
              danger: true,
            },
            async () => {
              try {
                const next = await S().settings.deletePipelineStage(stageId);
                if (!next) {
                  window.App.app.toast(t("Could not delete stage."), "danger");
                  return;
                }
                window.App.app.toast(t("Stage deleted."), "success");
                await loadStages();
              } catch (err) {
                window.App.app.toast(t("Could not delete stage: ") + err.message, "danger");
              }
            },
          );
          return;
        }
        const others = S()
          .getState()
          .settings.pipelineStages.filter((x) => x.id !== stageId)
          .sort((a, b) => a.order - b.order);
        if (!others.length) {
          window.App.app.toast(t("Add another stage first."), "danger");
          return;
        }
        openPreactModal({
          title: t("Move deals before deleting"),
          renderContent: (h) => {
            let targetId = others[0].id;
            return (
              <>
                <div class="modal-body">
                  <p>
                    "{stage.name}" has <strong>{usage} deal{usage === 1 ? "" : "s"}</strong>. Choose where to move{" "}
                    {usage === 1 ? "it" : t("them")} first.
                  </p>
                  <label class="field">
                    <span>{t("Move to")}</span>
                    <select onChange={(e) => { targetId = e.target.value; }}>
                      {others.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div class="modal-footer">
                  <button type="button" class="btn" onClick={() => h.close()}>
                    {t("Cancel")}
                  </button>
                  <button
                    type="button"
                    class="btn btn-primary"
                    onClick={async (ev) => {
                      const btn = ev.currentTarget;
                      btn.disabled = true;
                      try {
                        const moved = await S().settings.reassignDealsFromStage(stageId, targetId);
                        if (moved === null) {
                          window.App.app.toast(t("Could not move deals."), "danger");
                          btn.disabled = false;
                          return;
                        }
                        const next = await S().settings.deletePipelineStage(stageId);
                        h.close();
                        if (!next) {
                          window.App.app.toast(`Moved ${moved} deal(s), but the stage could not be deleted.`, "danger");
                        } else {
                          window.App.app.toast(`Moved ${moved} deal(s) and deleted "${stage.name}".`, "success");
                        }
                        await loadStages();
                      } catch (err) {
                        window.App.app.toast(t("Could not complete move: ") + err.message, "danger");
                        btn.disabled = false;
                      }
                    }}
                  >
                    {t("Move & Delete Stage")}
                  </button>
                </div>
              </>
            );
          },
        });
      })
      .catch((err) => window.App.app.toast(t("Could not load stage usage: ") + err.message, "danger"));
  }

  function openStageEditModal(stageId) {
    const stage = S().getState().settings.pipelineStages.find((x) => x.id === stageId);
    if (!stage) return;
    const isDefault = S().getState().settings.defaultStageId === stageId;
    S()
      .settings.countDealsInStage(stageId)
      .then((usage) => {
        openPreactModal({
          title: t("Edit Pipeline Stage"),
          renderContent: (h) => {
            let name = stage.name;
            let prob = stage.probability;
            let color = stage.color;
            let terminal = stage.terminal || "";
            let def = isDefault;
            return (
              <>
                <div class="modal-body">
                  <div class="form-grid">
                    <label class="field">
                      <span>{t("Stage Name")}</span>
                      <input defaultValue={name} onInput={(e) => { name = e.target.value; }} />
                    </label>
                    <label class="field">
                      <span>{t("Close probability %")}</span>
                      <input type="number" min={0} max={100} step={1} defaultValue={prob} onInput={(e) => { prob = e.target.value; }} />
                    </label>
                    <div class="field">
                      <span>{t("Color")}</span>
                      <div class="color-swatch-grid">
                        {STAGE_COLORS.map((c) => (
                          <span
                            key={c}
                            class={`color-swatch${c.toLowerCase() === (color || "").toLowerCase() ? " selected" : ""}`}
                            style={{ background: c }}
                            onClick={(ev) => {
                              color = c;
                              ev.currentTarget.parentElement.querySelectorAll(".color-swatch").forEach((x) => x.classList.remove("selected"));
                              ev.currentTarget.classList.add("selected");
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <label class="field">
                      <span>{t("Stage outcome")}</span>
                      <select defaultValue={terminal} onChange={(e) => { terminal = e.target.value; }}>
                        <option value="">{t("In progress")}</option>
                        <option value="won">{t("Deal won (closed)")}</option>
                        <option value="lost">{t("Deal lost")}</option>
                      </select>
                    </label>
                    <label class="field full" style={{ flexDirection: "row", alignItems: "center", gap: "8px" }}>
                      <input type="checkbox" defaultChecked={def} onChange={(e) => { def = e.target.checked; }} />
                      <span style={{ textTransform: "none", letterSpacing: 0, fontSize: "var(--font-size-sm)" }}>
                        {t("Use as default stage for new deals")}
                      </span>
                    </label>
                  </div>
                  <div class="release-callout" style={{ marginTop: "14px" }}>
                    {usage} deal{usage === 1 ? "" : "s"} currently in this stage.
                  </div>
                </div>
                <div class="modal-footer">
                  <button
                    type="button"
                    class="btn btn-danger"
                    onClick={() => {
                      h.close();
                      deleteStageFlow(stageId);
                    }}
                  >
                    {t("Delete")}
                  </button>
                  <span style={{ flex: 1 }} />
                  <button type="button" class="btn" onClick={() => h.close()}>
                    {t("Cancel")}
                  </button>
                  <button
                    type="button"
                    class="btn btn-primary"
                    onClick={async (ev) => {
                      const trimmed = name.trim();
                      if (!trimmed) {
                        window.App.app.toast(t("Stage name is required."), "danger");
                        return;
                      }
                      const btn = ev.currentTarget;
                      btn.disabled = true;
                      try {
                        const curState = S().getState();
                        if (
                          curState.settings.pipelineStages.some(
                            (x) => x.id !== stageId && x.name.toLowerCase() === trimmed.toLowerCase(),
                          )
                        ) {
                          window.App.app.toast(t("Another stage already uses that name."), "danger");
                          btn.disabled = false;
                          return;
                        }
                        if (trimmed !== (curState.settings.pipelineStages.find((x) => x.id === stageId) || {}).name) {
                          const renamed = await S().settings.renamePipelineStage(stageId, trimmed);
                          if (!renamed) {
                            window.App.app.toast(t("Could not rename stage."), "danger");
                            btn.disabled = false;
                            return;
                          }
                        }
                        const probability = U().clamp(prob, 0, 100);
                        const updatedStages = S()
                          .getState()
                          .settings.pipelineStages.map((x) =>
                            x.id === stageId ? Object.assign({}, x, { probability, color }) : x,
                          );
                        await S().settings.update({ pipelineStages: updatedStages });
                        await S().settings.setStageTerminal(stageId, terminal || null);
                        if (def) await S().settings.setDefaultStage(stageId);
                        h.close();
                        window.App.app.toast(t("Stage updated."), "success");
                        onSaved();
                        await loadStages();
                      } catch (err) {
                        window.App.app.toast(t("Could not save stage: ") + err.message, "danger");
                        btn.disabled = false;
                      }
                    }}
                  >
                    {t("Save Changes")}
                  </button>
                </div>
              </>
            );
          },
        });
      })
      .catch((err) => window.App.app.toast(t("Could not load stage usage: ") + err.message, "danger"));
  }

  if (loading) return <LoadingState />;
  const stages = S().getState().settings.pipelineStages.slice().sort((a, b) => a.order - b.order);

  async function handleDrop(targetId) {
    if (!dragId || dragId === targetId) return;
    const ids = stages.map((x) => x.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId);
    setDragId(null);
    try {
      const next = await S().settings.reorderPipelineStages(ids);
      if (!next) {
        window.App.app.toast(t("Could not reorder stages."), "danger");
        return;
      }
      window.App.app.toast(t("Stage order updated."), "success");
      onSaved();
      await loadStages();
    } catch (err) {
      window.App.app.toast(t("Could not reorder stages: ") + err.message, "danger");
    }
  }

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Pipeline")}</div>
        <p class="form-help">{t("Compact stage list · Edit opens advanced controls.")}</p>
      </div>
      <div class="card">
        <div class="card-header">
          <div class="card-title">{t("Deal Stages")}</div>
          <button type="button" class="btn btn-primary btn-sm" onClick={openAddStageModal}>
            + {t("Add Stage")}
          </button>
        </div>
        <div class="card-body zero">
          {stages.map((st) => {
            const usage = usageById[st.id] || 0;
            return (
              <div
                key={st.id}
                class={`stage-compact-row${dragId === st.id ? " dragging" : ""}`}
                draggable
                onDragStart={(e) => {
                  setDragId(st.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => setDragId(null)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(st.id);
                }}
              >
                <div class="stage-compact-main">
                  <span class="drag-handle" title={t("Drag to reorder")}>
                    ☰
                  </span>
                  <span
                    class="stage-dot"
                    style={{
                      background: st.color,
                      display: "inline-block",
                      width: "12px",
                      height: "12px",
                      borderRadius: "50%",
                      flexShrink: 0,
                    }}
                  />
                  <span class="stage-compact-name">{st.name}</span>
                  <button
                    type="button"
                    class="btn btn-sm btn-ghost stage-deal-link"
                    onClick={() => window.App.app.navigate("/pipeline")}
                  >
                    {usage} deal{usage === 1 ? "" : "s"}
                  </button>
                </div>
                <div class="stage-compact-actions">
                  <button type="button" class="btn btn-sm" onClick={() => openStageEditModal(st.id)}>
                    {t("Edit")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}


/* ─── Delete my account (immediate, no grace period) ────────────────────────
 * Owner: deletes the WHOLE workspace and every current member account.
 * Member: deletes only their own account and leaves the workspace.
 * The server (delete-account Edge Function) verifies the typed
 * workspace name and, for password accounts, the password; revokes
 * Gmail connections; scrubs send history; deletes workspace + auth
 * users; records hashes/counts; and emails affected members when
 * email delivery is configured. */
function deleteAccountBlockerText(t, blockers) {
  const parts = [];
  if ((blockers || []).includes("member_of_other_workspace")) {
    parts.push(t("An affected account is still a member of another workspace. They must leave that workspace first."));
  }
  if ((blockers || []).includes("owns_shared_workspace")) {
    parts.push(t("An affected account owns another workspace that still has other members. Transfer or empty that workspace first."));
  }
  return parts.join(" ");
}

function DeleteAccountModalBody({ handle, preview, workspaceId }) {
  const { t } = useI18n();
  const [hasPassword, setHasPassword] = useState(preview.hasPassword !== false);
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [settingPassword, setSettingPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const isOwner = preview.kind === "owner_workspace";
  const blocked = (preview.blockers || []).length > 0;

  async function setGoogleAccountPassword() {
    if (newPassword.length < 8) {
      setError(t("Password must be at least 8 characters."));
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setError(t("Passwords do not match."));
      return;
    }
    const client = window.App.cloud && window.App.cloud.client && window.App.cloud.client();
    if (!client || !client.auth || typeof client.auth.updateUser !== "function") {
      setError(t("Could not update password right now."));
      return;
    }
    setSettingPassword(true);
    setError("");
    try {
      const { error: updErr } = await client.auth.updateUser({ password: newPassword });
      if (updErr) {
        setError(updErr.message || t("Could not set password."));
        return;
      }
      setPassword(newPassword);
      setNewPassword("");
      setNewPasswordConfirm("");
      setHasPassword(true);
    } catch {
      setError(t("Could not set password. Please try again."));
    } finally {
      setSettingPassword(false);
    }
  }

  async function confirmDelete() {
    if (!hasPassword) {
      setError(t("Set a password for your account first before deleting."));
      return;
    }
    if (!password) {
      setError(t("Enter your password to continue."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const out = await window.App.store.accountDeletion.deleteAccount(
        workspaceId, password,
      );
      setPassword("");
      setResult(out);
    } catch (err) {
      const code = err && err.code;
      if (code === "password_mismatch") setError(t("That password was not correct. Nothing was deleted."));
      else if (code === "password_required") setError(t("Enter your password to continue."));
      else if (code === "password_setup_required") {
        setHasPassword(false);
        setError(t("Set a password for your account first before deleting."));
      } else if (code === "deletion_blocked") {
        setError(deleteAccountBlockerText(t, err.blockers) ||
          t("This deletion is blocked until another workspace membership is resolved. Nothing was deleted."));
      } else if (code === "deletion_record_failed") {
        setError(t("The deletion record could not be written, so nothing was deleted. Please try again."));
      } else {
        setError(t("Deletion did not complete. Nothing is assumed deleted — sign in again to see the current state."));
      }
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <>
        <div class="modal-body">
          <p>
            {isOwner
              ? t("The workspace and its member accounts have been deleted.")
              : t("Your account has been deleted.")}
          </p>
          {result.partial && (
            <p class="field-error-hint visible" role="alert">
              {t("Part of the deletion could not be completed and was recorded. Connected Gmail access that Google did not confirm revoking can be removed from the Google Account's third-party access page.")}
            </p>
          )}
          <p class="form-help">
            {result.notificationStatus === "sent"
              ? t("A confirmation email was sent to every affected member.")
              : result.notificationStatus === "skipped_not_configured"
                ? t("No confirmation email was sent: email delivery is not configured on this server. That was recorded honestly, not skipped silently.")
                : t("Confirmation email could not be delivered to everyone; that was recorded.")}
          </p>
        </div>
        <div class="modal-footer">
          <button
            type="button"
            class="btn btn-danger"
            data-role="ok"
            onClick={() => {
              handle.close();
              if (window.App.cloud && window.App.cloud.signOutUser) {
                window.App.cloud.signOutUser();
              } else {
                window.location.reload();
              }
            }}
          >
            {t("Sign out")}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div class="modal-body">
        {isOwner ? (
          <p>
            {t("This immediately deletes the whole workspace")}{" "}
            <strong>{preview.workspaceName}</strong>
            {t(", all of its data, and the accounts of all")}{" "}
            <strong>{preview.memberCount}</strong>{" "}
            {preview.memberCount === 1 ? t("current member") : t("current members")}
            {t(", including you. There is no grace period and it cannot be undone. Connected Gmail access is revoked first.")}
          </p>
        ) : (
          <p>
            {t("This immediately deletes your account and your data, and removes you from")}{" "}
            <strong>{preview.workspaceName}</strong>
            {t(". The workspace stays for its other members. There is no grace period and it cannot be undone. Your connected Gmail access is revoked first; the shared mailbox is not touched.")}
          </p>
        )}
        {preview.extraWorkspacesToDelete > 0 && (
          <p class="form-help">
            {t("Set-aside personal workspaces owned by the affected accounts are deleted too.")}
          </p>
        )}
        {!preview.notificationConfigured && (
          <p class="form-help">
            {t("Email delivery is not configured on this server, so no confirmation email can be sent after deletion.")}
          </p>
        )}
        {blocked && (
          <p class="field-error-hint visible" role="alert">
            {deleteAccountBlockerText(t, preview.blockers)}
          </p>
        )}
        {hasPassword ? (
          <label class="field">
            <span>{t("Enter your password to confirm")}</span>
            <input
              id="deleteAccountPassword"
              type="password"
              value={password}
              autoComplete="current-password"
              onInput={(e) => setPassword(e.target.value)}
            />
          </label>
        ) : (
          <div style={{ display: "grid", gap: "10px", marginTop: "8px" }}>
            <p class="form-help" style={{ margin: 0 }}>
              {t("You sign in with Google and have not set a password yet. Set an account password first to confirm permanent deletion.")}
            </p>
            <label class="field">
              <span>{t("New password (min 8 characters)")}</span>
              <input
                id="deleteAccountNewPassword"
                type="password"
                value={newPassword}
                autoComplete="new-password"
                onInput={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <label class="field">
              <span>{t("Confirm new password")}</span>
              <input
                id="deleteAccountNewPasswordConfirm"
                type="password"
                value={newPasswordConfirm}
                autoComplete="new-password"
                onInput={(e) => setNewPasswordConfirm(e.target.value)}
              />
            </label>
            <div>
              <button
                type="button"
                id="deleteAccountSetPasswordBtn"
                class="btn btn-sm"
                disabled={settingPassword}
                onClick={setGoogleAccountPassword}
              >
                {settingPassword ? t("Saving password…") : t("Set password")}
              </button>
            </div>
          </div>
        )}
        {error && (
          <div id="deleteAccountError" class="field-error-hint visible" role="alert">
            {error}
          </div>
        )}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Keep my account")}
        </button>
        <button
          type="button"
          class="btn btn-danger"
          data-role="ok"
          disabled={busy || blocked || !hasPassword}
          onClick={confirmDelete}
        >
          {busy
            ? t("Deleting…")
            : isOwner ? t("Delete workspace and accounts") : t("Delete my account")}
        </button>
      </div>
    </>
  );
}

function DeleteAccountSection() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function openDeleteAccount() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (window.App.workspace && window.App.workspace.load) {
        await window.App.workspace.load();
      }
      const workspaceId = window.App.workspace && window.App.workspace.id();
      if (!workspaceId) {
        setError(t("Your workspace could not be identified, so deletion cannot start."));
        return;
      }
      const preview = await window.App.store.accountDeletion.preview(workspaceId);
      openPreactModal({
        title: t("Delete my account"),
        extraClass: "confirm",
        renderContent: (handle) => (
          <DeleteAccountModalBody
            handle={handle}
            preview={preview}
            workspaceId={workspaceId}
          />
        ),
      });
    } catch {
      setError(t("Deletion details could not be loaded. Nothing was deleted."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="release-maintenance" style={{ marginTop: "16px" }}>
      <div>
        <strong>{t("Delete my account")}</strong>
        <div>
          {t("Immediate and permanent. As the owner this deletes the whole workspace and every current member's account; as a member it deletes only your account and leaves the workspace.")}
        </div>
        {error && (
          <div class="field-error-hint visible" role="alert">{error}</div>
        )}
      </div>
      <button
        type="button"
        id="deleteAccountBtn"
        class="btn btn-danger"
        disabled={busy}
        onClick={openDeleteAccount}
      >
        {busy ? t("Loading…") : t("Delete my account")}
      </button>
    </div>
  );
}

function DataSafetyCategory({ onSaved }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const B = () => window.App.backup;

  const [exporting, setExporting] = useState(false);
  const [preview, setPreview] = useState(null); // null | { valid, error, summary, envelope }
  const [restoring, setRestoring] = useState(false);
  const [, setVersion] = useState(0);
  const fileInputRef = useRef(null);

  const s = S().getState();
  const lastBackup = s.metadata.lastBackupAt
    ? new Date(s.metadata.lastBackupAt).toLocaleString()
    : t("No backup recorded yet");

  async function handleExport() {
    setExporting(true);
    try {
      await S().ensureLoaded(Object.keys(window.App.data.REGISTRY).concat(["settings"]));
      const res = await B().exportToFile(S().getState());
      window.App.app.toast(t("Backup exported: ") + res.filename, "success");
      onSaved();
      setVersion((v) => v + 1);
    } catch (err) {
      window.App.app.toast(t("Backup export failed: ") + err.message, "danger");
    } finally {
      setExporting(false);
    }
  }

  function handleRestore() {
    if (!preview || !preview.valid) return;
    window.App.app.confirmDialog(
      {
        title: t("Restore this backup?"),
        message: t(
          "This will merge every record from the backup into your account. New records are added, existing records with matching IDs are updated, and nothing is deleted. Export your current workspace first if you may need it later.",
        ),
        okLabel: t("Restore backup"),
        danger: true,
      },
      async () => {
        setRestoring(true);
        const r = await B().commitImport(preview.envelope);
        if (r.ok) {
          window.App.data.resetAllCaches();
          window.App.app.toast(t("Backup restored."), "success");
          window.App.app.navigate("/dashboard");
        } else {
          window.App.app.toast(r.error || t("Backup could not be restored."), "danger");
          setRestoring(false);
        }
      },
    );
  }

  function openResetDialog() {
    openPreactModal({
      title: t("Reset Entire Workspace"),
      renderContent: (h) => {
        let confirmVal = "";
        let resetting = false;
        return (
          <>
            <div class="modal-body">
              <p>
                {t(
                  "This permanently removes every record in your account and restores default settings. This cannot be undone unless you have a JSON backup.",
                )}
              </p>
              <label class="field">
                <span>{t("Type RESET to continue")}</span>
                <input autoComplete="off" onInput={(e) => { confirmVal = e.target.value; }} />
              </label>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn" onClick={() => h.close()}>
                {t("Cancel")}
              </button>
              <button
                type="button"
                class="btn btn-danger"
                onClick={async (ev) => {
                  if (resetting) return;
                  if (confirmVal.trim() !== "RESET") {
                    window.App.app.toast(t("Type RESET exactly to continue."), "danger");
                    return;
                  }
                  resetting = true;
                  const btn = ev.currentTarget;
                  btn.disabled = true;
                  const ok = await S().resetWorkspace();
                  if (!ok) {
                    window.App.app.toast(t("Reset failed. Please try again."), "danger");
                    btn.disabled = false;
                    resetting = false;
                    return;
                  }
                  h.close();
                  window.App.app.toast(t("Workspace reset."), "success");
                  window.App.app.navigate("/dashboard");
                }}
              >
                {t("Reset all data")}
              </button>
            </div>
          </>
        );
      },
    });
  }

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Export your data")}</div>
        <p class="form-help">
          {t("Your data is stored in your account and synced live — regular exports are still a good idea before major changes.")}
        </p>
      </div>
      <div class="settings-status-grid">
        <div class="settings-status-card">
          <div class="k">{t("Cloud-synced storage")}</div>
          <div class="v">{t("Your data is saved to your account")}</div>
        </div>
        <div class="settings-status-card">
          <div class="k">{t("Last backup")}</div>
          <div class="v">{lastBackup}</div>
        </div>
      </div>

      <div class="release-grid release-grid-2">
        <section class="card">
          <div class="card-header">
            <div class="card-title">{t("Export Workspace Backup")}</div>
          </div>
          <div class="card-body">
            <p>
              {t(
                "Exports contacts, properties, deals, activities, tasks, showings, milestones, referrals, goals, scripts, prompts, income, expenses, scheduled items, team members, custom fields and their values, business profile, module and dashboard settings, pipeline stages, and metadata.",
              )}
            </p>
            <div class="release-callout release-callout-warning">
              <strong>{t("Export a backup before making major changes, as an extra safety copy.")}</strong>
            </div>
            <button
              type="button"
              class="btn btn-primary"
              disabled={exporting}
              onClick={handleExport}
              style={{ marginTop: "12px" }}
            >
              <Icon name="save" /> {exporting ? t("Exporting…") : t("Export JSON Backup")}
            </button>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <div class="card-title">{t("Restore Backup")}</div>
          </div>
          <div class="card-body">
            <p>
              {t(
                "Restoring a backup merges its records into your account — new records are added, and existing records with matching IDs are updated. Nothing is deleted. The file is validated and previewed before you confirm.",
              )}
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              class="sr-only"
              onChange={(e) => {
                const f = e.target.files && e.target.files[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = () => setPreview(B().validateImport(String(reader.result || "")));
                reader.onerror = () => setPreview({ valid: false, error: t("Could not read that file.") });
                reader.readAsText(f);
              }}
            />
            <button type="button" class="btn" onClick={() => fileInputRef.current?.click()}>
              {t("Choose JSON Backup")}
            </button>
            <div style={{ marginTop: "12px" }}>
              {preview && !preview.valid && (
                <div class="release-callout release-callout-danger">
                  <strong>{t("Not imported.")}</strong> {preview.error}
                </div>
              )}
              {preview && preview.valid && (
                <div class="release-callout">
                  <strong>{t("Valid RealtorCRM backup")}</strong>
                  <br />
                  {preview.summary.contacts} contacts · {preview.summary.properties} properties ·{" "}
                  {preview.summary.deals} deals · {preview.summary.tasks} tasks ·{" "}
                  {preview.summary.scheduledItems} scheduled item
                  {preview.summary.scheduledItems === 1 ? "" : "s"} · {preview.summary.income} income ·{" "}
                  {preview.summary.expenses} expenses · {preview.summary.teamMembers} team member
                  {preview.summary.teamMembers === 1 ? "" : "s"} · {preview.summary.customFields} custom field
                  {preview.summary.customFields === 1 ? "" : "s"}
                  <br />
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    disabled={restoring}
                    onClick={handleRestore}
                    style={{ marginTop: "10px" }}
                  >
                    {restoring ? t("Restoring…") : t("Restore This Backup")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      <section class="card card-danger-zone">
        <div class="card-header">
          <div class="card-title">{t("Workspace Maintenance")}</div>
        </div>
        <div class="card-body">
          <div class="release-maintenance">
            <div>
              <strong>{t("Reset entire workspace")}</strong>
              <div>{t("Permanently removes all workspace records and restores default settings in your account.")}</div>
            </div>
            <button type="button" class="btn btn-danger" onClick={openResetDialog}>
              {t("Reset All Data")}
            </button>
          </div>
          <DeleteAccountSection />
        </div>
      </section>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════════
 * SETTINGS SHELL
 * ═════════════════════════════════════════════════════════════════════════════ */
function SettingsView({ category, renderTick }) {
  const { t } = useI18n();
  const rawCategory = category || "";
  const qAt = rawCategory.indexOf("?");
  const catId = qAt === -1 ? rawCategory : rawCategory.slice(0, qAt);
  const catQuery = qAt === -1 ? "" : rawCategory.slice(qAt + 1);
  const known = SETTINGS_CATEGORIES.some((c) => c.id === catId && !c.route);
  // /settings (and any unknown category) lands on the four-group
  // overview on every screen size; known deep links are unchanged.
  const activeCat = known ? catId : "overview";

  const [lastSaved, setLastSaved] = useState(null);
  const bpDirtyRef = useRef(false);
  const subPaneRef = useRef(null);
  const pwaSlotRef = useRef(null);

  const isExternalSubPage = Boolean(SETTINGS_PAGE_MODULE[activeCat]);

  useEffect(() => {
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Settings"); } }]);
    window.App.app.setTopActions("");
  }, []);

  useEffect(() => {
    if (pwaSlotRef.current && window.App.pwa) {
      window.App.pwa.renderInstallCard(pwaSlotRef.current);
    }
  }, []);

  useEffect(() => {
    const mod = SETTINGS_PAGE_MODULE[activeCat];
    if (!mod && subPaneRef.current && window.App.unmountPage) {
      window.App.unmountPage(subPaneRef.current);
    }
  }, [activeCat]);

  function guardDirtyNav(fn) {
    if (bpDirtyRef.current && activeCat === "business-profile") {
      if (!confirm(t("You have unsaved changes in Business Profile. Leave without saving?"))) return;
      bpDirtyRef.current = false;
    }
    fn();
  }

  const activeMeta = SETTINGS_CATEGORIES.find((c) => c.id === activeCat);
  const narrow = activeCat === "overview" || activeCat === "business-profile" || activeCat === "team-access" || activeCat === "appearance" || activeCat === "notifications" || activeCat === "google-sheets";

  return (
    <div class={`settings-v3-shell${narrow ? " settings-v3-narrow" : ""}`}>
      {activeCat !== "overview" && (
        <button
          type="button"
          class="settings-v3-back"
          onClick={() => guardDirtyNav(() => window.App.app.navigate("/settings"))}
        >
          <span aria-hidden="true">‹</span> {t("All settings")}
        </button>
      )}
      <PageHeader
        title={activeCat === "overview" ? t("Settings") : activeMeta ? activeMeta.label : t("Settings")}
        subtitle={
          activeCat === "overview"
            ? t("Four groups, in order. The everyday things first — everything else tucked into Advanced.")
            : activeCat === "business-profile"
              ? t("Who you are — this appears on your deals, reports and every email signature.")
              : activeCat === "team-access"
                ? t("Who is in this workspace, and what each person can do.")
                : activeCat === "appearance"
                  ? t("Personal preferences for this device and your account.")
                  : activeCat === "notifications"
                    ? t("Get told when a lead replies, without having RealtorCRM open.")
                    : activeCat === "google-sheets"
                      ? t("New leads in your Sheet arrive here automatically.")
              : t("Manage your profile and workspace.")
        }
      />

      <div id="settingsContent" class="settings-content settings-v3-content">
        {isExternalSubPage ? (
          <div id="settingsSubPane" ref={subPaneRef} />
        ) : activeCat === "overview" ? (
          <SettingsOverviewPane />
        ) : activeCat === "appearance" ? (
          <AppearanceCategory />
        ) : activeCat === "modules" ? (
          <ModulesCategory onSaved={() => setLastSaved(new Date().toLocaleTimeString())} />
        ) : activeCat === "dashboard" ? (
          <DashboardCategory />
        ) : activeCat === "pipeline" ? (
          <PipelineCategory onSaved={() => setLastSaved(new Date().toLocaleTimeString())} />
        ) : activeCat === "data-safety" ? (
          <DataSafetyCategory onSaved={() => setLastSaved(new Date().toLocaleTimeString())} />
        ) : (
          <BusinessProfileCategory
            dirtyRef={bpDirtyRef}
            onSaved={() => setLastSaved(new Date().toLocaleTimeString())}
          />
        )}
        {activeCat === "overview" && <div ref={pwaSlotRef} class="settings-nav-install" />}
        <div class="settings-last-saved" style={lastSaved ? undefined : { display: "none" }}>
          {lastSaved ? `${t("Last saved at ")}${lastSaved}` : ""}
        </div>
      </div>
    </div>
  );
}

/* ─── Mount Exports ──────────────────────────────────────────────────────────── */
function renderDashboard(container) {
  mountPage(container, <DashboardView />);
}
async function renderDaily(container) {
  await window.App.store.ensureLoaded(TODAY_DEPS);
  mountPage(container, <DailyView />);
}
function renderContent(container) {
  mountPage(container, <ContentLibraryView />);
}
function renderScripts(container) {
  mountPage(container, <LibraryView type="scripts" />);
}
function renderPrompts(container) {
  mountPage(container, <LibraryView type="prompts" />);
}
async function renderSettings(container, category) {
  mountPage(container, <SettingsView category={category} />);
  const rawCategory = category || "";
  const qAt = rawCategory.indexOf("?");
  const catId = qAt === -1 ? rawCategory : rawCategory.slice(0, qAt);
  const catQuery = qAt === -1 ? "" : rawCategory.slice(qAt + 1);
  const mod = SETTINGS_PAGE_MODULE[catId];
  if (!mod) return;
  if (!window.App.pages[mod] && typeof window.App.loadPage === "function") {
    await window.App.loadPage(mod);
  }
  const subPane = container && container.querySelector("#settingsSubPane");
  const pageMod = window.App.pages[mod];
  if (subPane && pageMod && typeof pageMod.render === "function") {
    if (catId === "team-permissions") {
      await pageMod.render(subPane, queryValue(catQuery, "member"));
    } else {
      await pageMod.render(subPane);
    }
  }
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.release = {
  renderDashboard,
  renderDaily,
  renderContent,
  renderScripts,
  renderPrompts,
  renderSettings,
};
