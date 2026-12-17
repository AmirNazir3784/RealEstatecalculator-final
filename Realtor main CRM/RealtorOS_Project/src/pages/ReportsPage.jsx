import { useEffect, useRef, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, EmptyState, Icon, LoadingState, PageHeader } from "../components/index.js";
import { loadFollowupStats, openAddLeads } from "../components/followup.js";

const DEPS = ["deals", "contacts", "activities", "tasks", "referrals", "income", "expenses", "milestones", "properties"];

function csvCell(v) {
  const t = String(v == null ? "" : v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function downloadCsv(rows, filename) {
  const body = [["Section", "Metric", "Value"]]
    .concat(rows)
    .map((r) => r.map(csvCell).join(","))
    .join("\r\n");
  const blob = new Blob([`\uFEFF${body}`], { type: "text/csv;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => window.URL.revokeObjectURL(url), 100);
}

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function ReportCard({ title, badge, kpis, onExportSection, children }) {
  const { t } = useI18n();
  return (
    <Card
      className="report-card"
      title={title}
      headerRight={(
        <>
          {badge}
          <button
            type="button"
            class="btn btn-sm btn-ghost report-card-export"
            title={t("Export this section as CSV")}
            onClick={() => onExportSection(title, kpis)}
          >
            {t("Export")}
          </button>
        </>
      )}
    >
      {kpis && kpis.length ? (
        <div class="report-kpis">
          {kpis.map((item, idx) => (
            <div key={item.key || item.label || idx}>
              <span class="rk">{item.label}</span>
              <span class="rv" style={item.valueStyle}>{item.value}</span>
            </div>
          ))}
        </div>
      ) : null}
      {children}
    </Card>
  );
}

export function ReportsView() {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [fuStats, setFuStats] = useState(null);
  const exportWrapRef = useRef(null);

  // Real follow-up counts (leads in follow-up, emails sent this week,
  // replies that paused a plan) from the same aggregate the Today card
  // uses. Only when that facade exists: loadFollowupStats' per-plan
  // fallback needs the rule list and would under-count without it, so
  // without the aggregate the glance card derives honest numbers from
  // the contacts/activities already loaded below instead.
  useEffect(() => {
    const store = window.App.store;
    const runtime = store && store.automationRuntime;
    if (!runtime || typeof runtime.followupStats !== "function") return undefined;
    let cancelled = false;
    loadFollowupStats(store, [])
      .then((stats) => { if (!cancelled) setFuStats(stats); })
      .catch(() => { /* keep the derived numbers */ });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDocClick = (ev) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(ev.target)) {
        setMenuOpen(false);
      }
    };
    const onKey = (ev) => {
      if (ev.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const s = window.App.store.getState();
  const util = window.App.util;
  const derived = window.App.derived;
  const comm = window.App.commission;
  const cur = s.settings.currency;
  const fmt = (v) => util.formatCurrency(v, cur);
  const fmtC = (v) => util.formatCompact(v, cur);

  const glance = derived.businessAtAGlance(s);
  const pipe = derived.pipelineSummary(s);
  const activeDeals = derived.activeDeals(s);
  const avgDeal = activeDeals.length > 0 ? glance.activePipelineValue / activeDeals.length : 0;

  const overview = derived.commissionOverview(s);
  const totalGross = s.deals.reduce((acc, d) => acc + comm.grossGCI(d), 0);
  const totalNet = s.deals.reduce((acc, d) => acc + comm.netGCI(d), 0);
  const totalWeighted = s.deals.reduce((acc, d) => acc + comm.weightedGCI(d), 0);

  const contacts = s.contacts;
  const health = derived.leadHealth(s);
  const buyers = contacts.filter((c) => c.role === "Buyer").length;
  const sellers = contacts.filter((c) => c.role === "Seller").length;
  const investors = contacts.filter((c) => c.role === "Investor").length;
  const partners = contacts.filter((c) => c.role === "Referral Partner").length;
  const pastClients = contacts.filter((c) => c.stage === "Past Client").length;

  const R = window.App.responseStats;
  const respStats = R ? R.compute(contacts, util.todayISO(), Date.now()) : null;

  const activities = s.activities;
  const actByType = {};
  activities.forEach((a) => { actByType[a.type] = (actByType[a.type] || 0) + 1; });
  const thisMonth = util.todayISO().slice(0, 7);
  const thisMonthActs = activities.filter((a) => a.date && a.date.slice(0, 7) === thisMonth).length;

  const tasks = s.tasks;
  const today = util.todayISO();
  const openTasks = tasks.filter((x) => x.status !== "Completed").length;
  const completedTasks = tasks.filter((x) => x.status === "Completed").length;
  const overdueTasks = tasks.filter((x) => x.dueDate && x.dueDate < today && x.status !== "Completed").length;
  const dueTodayTasks = tasks.filter((x) => x.dueDate === today && x.status !== "Completed").length;
  const completionRate = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const referrals = s.referrals;
  const refConverted = referrals.filter((r) => r.status === "Closed Won").length;
  const refActive = referrals.filter((r) => !["Closed Won", "Closed Lost"].includes(r.status)).length;
  const refConvRate = referrals.length > 0 ? Math.round((refConverted / referrals.length) * 100) : 0;
  const refDealIds = new Set(referrals.filter((r) => r.dealId).map((r) => r.dealId));
  const refPipeline = s.deals
    .filter((d) => refDealIds.has(d.id) && !derived.isTerminalStage(s, d.stage))
    .reduce((acc, d) => acc + util.num(d.salePrice), 0);

  const thisYear = util.dateYear(today);
  const totalInc = s.income.reduce((acc, r) => acc + util.num(r.amount), 0);
  const totalExp = s.expenses.reduce((acc, r) => acc + util.num(r.amount), 0);
  const ytdInc = s.income.filter((r) => r.date && util.dateYear(r.date) === thisYear).reduce((acc, r) => acc + util.num(r.amount), 0);
  const ytdExp = s.expenses.filter((r) => r.date && util.dateYear(r.date) === thisYear).reduce((acc, r) => acc + util.num(r.amount), 0);
  const monthInc = s.income.filter((r) => r.date && r.date.slice(0, 7) === thisMonth).reduce((acc, r) => acc + util.num(r.amount), 0);
  const monthExp = s.expenses.filter((r) => r.date && r.date.slice(0, 7) === thisMonth).reduce((acc, r) => acc + util.num(r.amount), 0);

  const sections = [
    {
      title: t("Sales / Pipeline"),
      kpis: [
        { label: t("Active Deals"), value: String(glance.activeDealsCount) },
        { label: t("Pipeline Value"), value: fmtC(glance.activePipelineValue) },
        { label: t("Expected Net"), value: fmtC(glance.expectedNetCommission) },
        { label: t("Weighted"), value: fmtC(glance.expectedWeightedCommission) },
        { label: t("Avg Deal Value"), value: fmtC(avgDeal) },
        { label: t("Closings This Month"), value: String(glance.closingsThisMonth) },
      ],
    },
    {
      title: t("Commission"),
      kpis: [
        { label: t("Total Gross GCI"), value: fmtC(totalGross) },
        { label: t("Total Net GCI"), value: fmtC(totalNet) },
        { label: t("Weighted Pipeline"), value: fmtC(totalWeighted) },
        { label: t("YTD Closed Net"), value: fmtC(overview.ytdNetCommission) },
        { label: t("Pending (Under Contract)"), value: fmtC(overview.pendingCommission) },
        { label: t("Expected (Active)"), value: fmtC(overview.expectedCommission) },
      ],
    },
    {
      title: t("Contacts / Leads"),
      kpis: [
        { label: t("Total Contacts"), value: String(contacts.length) },
        { label: t("Active Leads"), value: String(health.totalLeads) },
        { label: t("Buyers"), value: String(buyers) },
        { label: t("Sellers"), value: String(sellers) },
        { label: t("Investors"), value: String(investors) },
        { label: t("Referral Partners"), value: String(partners) },
        { label: t("Past Clients"), value: String(pastClients) },
      ],
    },
    respStats ? {
      title: t("Response Time"),
      kpis: respStats.newContacts === 0 ? [] : [
        { label: t("New Leads"), value: String(respStats.newContacts) },
        { label: t("Not Contacted Yet"), value: String(respStats.untouched) },
        { label: t("Contacted Within a Day"), value: R.formatPct(respStats.touchedWithin24hPct) },
        { label: t("Typical Time to First Contact"), value: R.formatDuration(respStats.medianTouchMs) },
        { label: t("Overdue Follow-ups"), value: String(respStats.overdueNow) },
      ],
    } : null,
    {
      title: t("Activities"),
      kpis: [
        { label: t("Total Activities"), value: String(activities.length) },
        { label: t("This Month"), value: String(thisMonthActs) },
      ],
    },
    {
      title: t("Tasks"),
      kpis: [
        { label: t("Total Tasks"), value: String(tasks.length) },
        { label: t("Open"), value: String(openTasks) },
        { label: t("Completed"), value: String(completedTasks) },
        { label: t("Overdue"), value: String(overdueTasks), valueStyle: overdueTasks ? { color: "var(--danger)" } : undefined },
        { label: t("Due Today"), value: String(dueTodayTasks) },
        { label: t("Completion Rate"), value: `${completionRate}%` },
      ],
    },
    {
      title: t("Referrals"),
      kpis: [
        { label: t("Total Referrals"), value: String(referrals.length) },
        { label: t("Active"), value: String(refActive) },
        { label: t("Converted"), value: String(refConverted) },
        { label: t("Conversion Rate"), value: `${refConvRate}%` },
        { label: t("Referral Pipeline"), value: fmtC(refPipeline) },
      ],
    },
    {
      title: t("Financial"),
      kpis: [
        { label: t("Total Income"), value: fmtC(totalInc), valueStyle: { color: "var(--success)" } },
        { label: t("Total Expenses"), value: fmtC(totalExp), valueStyle: { color: "var(--danger)" } },
        { label: t("Net Income"), value: fmtC(totalInc - totalExp), valueStyle: { color: totalInc - totalExp >= 0 ? "var(--success)" : "var(--danger)" } },
        { label: t("YTD Income"), value: fmt(ytdInc) },
        { label: t("YTD Expenses"), value: fmt(ytdExp) },
        { label: t("YTD Net"), value: fmt(ytdInc - ytdExp) },
        { label: t("This Month Income"), value: fmt(monthInc) },
        { label: t("This Month Expenses"), value: fmt(monthExp) },
        { label: t("This Month Net"), value: fmt(monthInc - monthExp) },
      ],
    },
  ].filter(Boolean);

  function exportAllCsv() {
    const rows = [];
    sections.forEach((sec) => {
      sec.kpis.forEach((k) => rows.push([sec.title, k.label, k.value]));
    });
    if (!rows.length) {
      window.App.app.toast(t("Nothing to export yet."), "danger");
      return;
    }
    downloadCsv(rows, `realtoros-reports-${stamp()}.csv`);
    window.App.app.toast(t("Report summary exported."), "success");
  }

  function exportSectionCsv(title, kpis) {
    if (!kpis || !kpis.length) {
      window.App.app.toast(t("Nothing to export in this section."), "danger");
      return;
    }
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
    downloadCsv(kpis.map((k) => [title, k.label, k.value]), `realtoros-${slug}-${stamp()}.csv`);
    window.App.app.toast(t("Section exported."), "success");
  }

  const trendRows = overview.monthlyTrend.filter((m) => m.amount > 0 || m.count > 0);

  // ---- "This week at a glance" (simple design 03) ----
  // Headline numbers prefer the follow-up aggregate; the fallbacks are
  // counted from rows this page already loaded, never invented.
  const weekAgo = util.addDaysISO(today, -6);
  const in7Days = util.addDaysISO(today, 7);
  const in30Days = util.addDaysISO(today, 30);
  const liveContacts = contacts.filter((c) => c.stage !== "Past Client" && c.stage !== "Lost");
  const derivedLeadsInFollowup = liveContacts.filter((c) => c.nextFollowUp).length;
  const newLeadsThisWeek = contacts.filter((c) => {
    const created = c.createdAt ? String(c.createdAt).slice(0, 10) : "";
    return created >= weekAgo && created <= today;
  }).length;
  const derivedEmailsSent = activities.filter((a) => {
    const date = a.date ? String(a.date).slice(0, 10) : "";
    return a.type === "Email" && date >= weekAgo && date <= today;
  }).length;
  const leadsInFollowup = fuStats && fuStats.leadsInFollowup != null
    ? fuStats.leadsInFollowup : derivedLeadsInFollowup;
  const emailsSent = fuStats && fuStats.sentThisWeek != null
    ? fuStats.sentThisWeek : derivedEmailsSent;
  const repliesPaused = fuStats ? fuStats.repliesPaused : null;
  const overdueFollowUps = respStats
    ? respStats.overdueNow
    : liveContacts.filter((c) => c.nextFollowUp && c.nextFollowUp < today).length;

  const closingSoon = activeDeals.filter(
    (d) => d.closeDate && d.closeDate >= today && d.closeDate <= in30Days,
  ).length;
  const closingThisWeek = activeDeals.filter(
    (d) => d.closeDate && d.closeDate >= today && d.closeDate <= in7Days,
  ).length;
  const pastDueClosings = activeDeals.filter(
    (d) => d.closeDate && d.closeDate < today,
  ).length;

  // One plain action line, most urgent first, capped at three parts so
  // it stays a sentence. The button goes to the first part's page.
  const actionParts = [];
  if (repliesPaused) {
    actionParts.push({
      text: t("call the {0} leads who replied", repliesPaused),
      path: "/contacts",
      button: t("View contacts"),
    });
  }
  if (overdueFollowUps) {
    actionParts.push({
      text: t("follow up with {0} overdue leads", overdueFollowUps),
      path: "/contacts",
      button: t("View contacts"),
    });
  }
  if (pastDueClosings) {
    actionParts.push({
      text: t("chase {0} deals past their closing date", pastDueClosings),
      path: "/pipeline",
      button: t("View deals"),
    });
  } else if (closingThisWeek) {
    actionParts.push({
      text: t("chase {0} deals closing this week", closingThisWeek),
      path: "/pipeline",
      button: t("View deals"),
    });
  }
  if (overdueTasks) {
    actionParts.push({
      text: t("clear {0} overdue tasks", overdueTasks),
      path: "/tasks",
      button: t("View tasks"),
    });
  }
  const shownActionParts = actionParts.slice(0, 3);
  const actionSentence = shownActionParts.length
    ? shownActionParts.map((part) => part.text).join(", ")
      + (repliesPaused ? `. ${t("Everything else is handled automatically.")}` : ".")
    : t("Nothing needs you right now — everything is handled automatically.");

  const hasReportData = contacts.length > 0 || s.deals.length > 0 || activities.length > 0;

  return (
    <div>
      <PageHeader
        title={t("Reports")}
        description={t("The headline first. Details below, only if you want them.")}
        actions={(
          <span class="action-more" id="reportExport" ref={exportWrapRef}>
            <button
              type="button"
              class="btn btn-primary action-more-toggle"
              id="reportExportBtn"
              aria-haspopup="true"
              aria-expanded={String(menuOpen)}
              aria-controls="reportExportMenu"
              onClick={(e) => { e.stopPropagation(); setMenuOpen((o) => !o); }}
            >
              <Icon name="save" /> {t("Export")}
            </button>
            <span class="action-more-menu" id="reportExportMenu" role="menu" hidden={!menuOpen}>
              <button
                type="button"
                class="dropdown-action"
                role="menuitem"
                data-export="print"
                onClick={() => { setMenuOpen(false); window.print(); }}
              >
                {t("Print / Save as PDF")}
              </button>
              <button
                type="button"
                class="dropdown-action"
                role="menuitem"
                data-export="csv"
                onClick={() => { setMenuOpen(false); exportAllCsv(); }}
              >
                {t("Export summary (CSV)")}
              </button>
            </span>
          </span>
        )}
      />

      <Card className="simple-glance" title={t("This week at a glance")}>
        {hasReportData ? (
          <>
            <div class="simple-glance-stats">
              <div class="simple-glance-stat">
                <span class="simple-glance-num">{leadsInFollowup}</span>
                <span class="simple-glance-label">{t("leads in follow-up")}</span>
                <span class="simple-glance-sub">{t("▲ {0} new this week", newLeadsThisWeek)}</span>
              </div>
              <div class="simple-glance-stat">
                <span class="simple-glance-num">{emailsSent}</span>
                <span class="simple-glance-label">
                  {fuStats && fuStats.sentThisWeek != null
                    ? t("follow-up emails sent")
                    : t("emails sent this week")}
                </span>
                <span class="simple-glance-sub">
                  {repliesPaused != null
                    ? t("{0} replies — plans paused", repliesPaused)
                    : t("{0} overdue follow-ups", overdueFollowUps)}
                </span>
              </div>
              <div class="simple-glance-stat">
                <span class="simple-glance-num">{closingSoon}</span>
                <span class="simple-glance-label">{t("deals closing soon")}</span>
                {pastDueClosings ? (
                  <span class="simple-glance-sub simple-glance-sub-warn">
                    {t("{0} past their closing date", pastDueClosings)}
                  </span>
                ) : (
                  <span class="simple-glance-sub">
                    {t("{0} closing this week", closingThisWeek)}
                  </span>
                )}
              </div>
            </div>
            <div class="simple-action">
              <p class="simple-action-text">
                <strong>{t("What to do:")}</strong> {actionSentence}
              </p>
              {shownActionParts.length ? (
                <button
                  type="button"
                  class="btn btn-sm simple-action-btn"
                  onClick={() => window.App.app.navigate(shownActionParts[0].path)}
                >
                  {shownActionParts[0].button}
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <EmptyState
            icon={<Icon name="chart" />}
            title={t("Nothing to report yet")}
            description={t("Add your first leads and your pipeline, follow-ups and closings will show here.")}
            exampleLabel={t("Example")}
            example={(
              <>
                <strong>{t("This week at a glance")}</strong>
                <span>{t("12 leads in follow-up · 9 emails sent this week · 2 deals closing soon")}</span>
              </>
            )}
            action={(
              <button type="button" class="btn btn-primary simple-empty-btn" onClick={() => openAddLeads()}>
                {t("Add leads")}
              </button>
            )}
          />
        )}
      </Card>

      <div class="reports-grid">
        <ReportCard title={sections[0].title} kpis={sections[0].kpis} onExportSection={exportSectionCsv}>
          {pipe.length > 0 ? (
            <div style={{ marginTop: "16px" }}>
              <div style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
                {t("By Stage")}
              </div>
              {pipe.map((st, i) => (
                <div key={st.stageName || i} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: "var(--font-size-sm)" }}>
                  <span class="stage-dot" style={{ background: st.color }} />
                  <span style={{ flex: 1, fontWeight: 600 }}>{st.stageName}</span>
                  <span>{st.count} {st.count === 1 ? "deal" : "deals"}</span>
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtC(st.totalValue)}</span>
                  <span style={{ color: "var(--text-muted)", fontSize: "var(--font-size-xs)" }}>Net {fmtC(st.expectedNetCommission)}</span>
                </div>
              ))}
            </div>
          ) : null}
        </ReportCard>

        <ReportCard title={sections[1].title} kpis={sections[1].kpis} onExportSection={exportSectionCsv}>
          {overview.monthlyTrend.length > 0 ? (
            <div style={{ marginTop: "16px" }}>
              <div style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
                {t("Monthly Trend (Last 12)")}
              </div>
              {trendRows.length ? trendRows.map((m) => (
                <div key={m.key || m.label} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "4px 0", fontSize: "var(--font-size-sm)" }}>
                  <span style={{ width: "60px", color: "var(--text-muted)" }}>{m.label}</span>
                  <span style={{ flex: 1, fontWeight: 600 }}>{fmt(m.amount)}</span>
                  <span style={{ color: "var(--text-soft)" }}>{m.count} {m.count === 1 ? "deal" : "deals"}</span>
                </div>
              )) : (
                <div style={{ color: "var(--text-soft)", fontSize: "var(--font-size-sm)" }}>
                  {t("No closings in the last 12 months.")}
                </div>
              )}
            </div>
          ) : null}
        </ReportCard>

        <ReportCard title={sections[2].title} kpis={sections[2].kpis} onExportSection={exportSectionCsv}>
          <div style={{ marginTop: "16px" }}>
            <div style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
              {t("By Temperature")}
            </div>
            <div class="report-kpis">
              <div><span class="rk">🔥 {t("Hot")}</span><span class="rv">{health.hotLeads}</span></div>
              <div><span class="rk">🌤 {t("Warm")}</span><span class="rv">{health.warmLeads}</span></div>
              <div><span class="rk">❄️ {t("Cold")}</span><span class="rv">{health.coldLeads}</span></div>
            </div>
          </div>
          {health.leadSourceBreakdown.length > 0 ? (
            <div style={{ marginTop: "16px" }}>
              <div style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
                {t("By Source")}
              </div>
              {health.leadSourceBreakdown.map((src) => (
                <div key={src.label} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", fontSize: "var(--font-size-sm)" }}>
                  <span>{src.label}</span>
                  <span style={{ fontWeight: 600 }}>{src.count}</span>
                </div>
              ))}
            </div>
          ) : null}
        </ReportCard>

        {respStats ? (
          <ReportCard
            title={t("Response Time")}
            badge={<span class="badge badge-neutral">{t("last {0} days", R.WINDOW_DAYS)}</span>}
            kpis={respStats.newContacts === 0 ? [] : sections[3].kpis}
            onExportSection={exportSectionCsv}
          >
            {respStats.newContacts === 0 ? (
              <div style={{ color: "var(--text-soft)", fontSize: "var(--font-size-sm)" }}>
                {t("No new leads in the last {0} days. Response time appears here as soon as new contacts come in.", R.WINDOW_DAYS)}
              </div>
            ) : (
              <div style={{ marginTop: "12px", color: "var(--text-soft)", fontSize: "var(--font-size-xs)" }}>
                {t("{0} of {1} new leads were contacted within a day. Typical time is the median: half were faster, half slower.", respStats.touchedWithin24h, respStats.newContacts)}
              </div>
            )}
          </ReportCard>
        ) : null}

        <ReportCard
          title={t("Activities")}
          kpis={[
            { label: t("Total Activities"), value: String(activities.length) },
            { label: t("This Month"), value: String(thisMonthActs) },
          ]}
          onExportSection={exportSectionCsv}
        >
          <div style={{ marginTop: "16px" }}>
            <div style={{ fontSize: "var(--font-size-xs)", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: "8px" }}>
              {t("By Type")}
            </div>
            {Object.keys(actByType).length ? Object.keys(actByType).sort().map((type) => (
              <div key={type} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", fontSize: "var(--font-size-sm)" }}>
                <span>{type}</span>
                <span style={{ fontWeight: 600 }}>{actByType[type]}</span>
              </div>
            )) : (
              <div style={{ color: "var(--text-soft)", fontSize: "var(--font-size-sm)" }}>
                {t("No activities yet.")}
              </div>
            )}
          </div>
        </ReportCard>

        {sections.slice(-3).map((sec) => (
          <ReportCard key={sec.title} title={sec.title} kpis={sec.kpis} onExportSection={exportSectionCsv} />
        ))}
      </div>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Reports"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <ReportsView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.reports = { render };
