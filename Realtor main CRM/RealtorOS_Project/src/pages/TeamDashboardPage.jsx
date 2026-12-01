import { useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { usePermissions } from "../hooks/usePermissions.js";
import { LoadingState, PageHeader } from "../components/index.js";

const DEPS = ["contacts", "deals", "tasks", "teamMembers"];

function isOpenTask(t) {
  return t && t.status !== "Completed" && t.status !== "Cancelled";
}

function isOverdue(t, todayISO) {
  return Boolean(isOpenTask(t) && t.dueDate && String(t.dueDate) < todayISO);
}

function isOpenDeal(d) {
  const s = d && d.stage;
  return Boolean(s && s !== "Won" && s !== "Lost" && s !== "Closed");
}

function canSeeResponseTable(canManage) {
  if (window.App.customization && !window.App.customization.isTeamMode()) return false;
  return canManage;
}

const RESPONSE_COLUMNS = {
  person: { labelKey: "Person", dir: 1, value: (r) => String(r.name || "").toLowerCase() },
  newContacts: { labelKey: "New leads", dir: -1, value: (r) => r.stats.newContacts },
  withinDay: { labelKey: "Contacted within a day", dir: 1, value: (r) => (r.stats.touchedWithin24hPct == null ? Infinity : r.stats.touchedWithin24hPct) },
  median: { labelKey: "Typical time to first contact", dir: -1, value: (r) => (r.stats.medianTouchMs == null ? -1 : r.stats.medianTouchMs) },
  overdue: { labelKey: "Overdue now", dir: -1, value: (r) => r.stats.overdueNow },
};

function TeamResponseCard({ members, state, canManage }) {
  const { t } = useI18n();
  const [sort, setSort] = useState({ key: "overdue", dir: -1 });
  const R = window.App.responseStats;
  if (!canSeeResponseTable(canManage) || !R) return null;

  const contacts = state.contacts || [];
  const today = window.App.util.todayISO();
  const now = Date.now();

  const people = (members || []).map((m) => {
    const tmId = m.team_member_id || null;
    const theirs = tmId ? contacts.filter((c) => c.assignedToId === tmId) : [];
    return {
      id: m.member_id || m.team_member_id || String(m.user_id || ""),
      name: (m.name && String(m.name).trim()) || m.email || t("Someone"),
      isSelf: Boolean(m.is_self),
      stats: R.compute(theirs, today, now),
    };
  });

  const col = Object.prototype.hasOwnProperty.call(RESPONSE_COLUMNS, sort.key)
    ? RESPONSE_COLUMNS[sort.key]
    : RESPONSE_COLUMNS.overdue;

  people.sort((a, b) => {
    const va = col.value(a);
    const vb = col.value(b);
    if (va === vb) return String(a.name).localeCompare(String(b.name));
    return va < vb ? -sort.dir : sort.dir;
  });

  const rows = [
    ...people,
    { id: "__team__", name: t("Whole team"), isTeam: true, stats: R.compute(contacts, today, now) },
  ];

  function toggleSort(key) {
    if (sort.key === key) setSort({ key, dir: -sort.dir });
    else setSort({ key, dir: RESPONSE_COLUMNS[key].dir });
  }

  return (
    <section class="card" id="teamResponseCard">
      <div class="card-header">
        <div class="card-title">{t("How quickly leads get answered")}</div>
        <span class="badge badge-neutral">{t("last {0} days", R.WINDOW_DAYS)}</span>
      </div>
      <div class="card-body zero">
        <div class="table-wrap">
          <table class="tbl tbl-responsive">
            <thead>
              <tr>
                {Object.keys(RESPONSE_COLUMNS).map((key) => {
                  const on = sort.key === key;
                  const aria = on ? (sort.dir === 1 ? "ascending" : "descending") : "none";
                  return (
                    <th key={key} aria-sort={aria}>
                      <button
                        type="button"
                        class="tbl-sort"
                        data-response-sort={key}
                        onClick={() => toggleSort(key)}
                      >
                        {t(RESPONSE_COLUMNS[key].labelKey)}
                        {on ? (sort.dir === 1 ? " \u2191" : " \u2193") : ""}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody id="teamResponseBody">
              {rows.map((r) => (
                <tr key={r.id} class={r.isTeam ? "tbl-total-row" : undefined}>
                  <td data-label={t("Person")} class="primary-cell">
                    <strong>{r.name}</strong>
                    {r.isSelf ? <> <span class="badge badge-neutral">{t("You")}</span></> : null}
                  </td>
                  <td data-label={t("New leads")}>{r.stats.newContacts}</td>
                  <td data-label={t("Contacted within a day")}>
                    {R.formatPct(r.stats.touchedWithin24hPct)}
                    {r.stats.untouched ? (
                      <div class="form-help">{t("{0} still waiting", r.stats.untouched)}</div>
                    ) : null}
                  </td>
                  <td data-label={t("Typical time to first contact")}>{R.formatDuration(r.stats.medianTouchMs)}</td>
                  <td data-label={t("Overdue now")}>
                    {r.stats.overdueNow ? (
                      <span class="badge badge-overdue">{r.stats.overdueNow}</span>
                    ) : "0"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p class="form-help" style={{ padding: "12px 16px 0" }}>
          {t("A dash means there were no new leads to measure. Counts come from the records you can see.")}
        </p>
      </div>
    </section>
  );
}

export function TeamDashboardView({ members, loadError, rosterFailed, onRetry }) {
  const { t } = useI18n();
  const { can } = usePermissions();
  const canManage = can("team_manage");
  const headerNode = (
    <PageHeader
      title={t("Team")}
      description={t("How work is spread across the people in this workspace.")}
    />
  );

  if (loadError) {
    return (
      <div>
        <div class="empty-state" role="alert">
          <div class="empty-title">{t("The team page could not load.")}</div>
          <div class="empty-desc">{t("Check your connection, then try again.")}</div>
          <button type="button" class="btn btn-primary" data-role="route-retry" onClick={onRetry}>
            {t("Retry")}
          </button>
        </div>
      </div>
    );
  }

  if (window.App.customization && !window.App.customization.isTeamMode()) {
    return (
      <div>
        {headerNode}
        <section class="card">
          <div class="card-body">
            <div class="empty-state">
              <div class="empty-title">{t("Team features are off")}</div>
              <div class="empty-desc">{t("Turn them on in Settings to invite people and share work.")}</div>
              <button
                type="button"
                class="btn btn-primary"
                id="teamGoSettings"
                onClick={() => window.App.app.navigate("/settings/team-access")}
              >
                {t("Open Team & Access")}
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (rosterFailed) {
    return (
      <div>
        {headerNode}
        <section class="card">
          <div class="card-body">
            <div class="empty-state" role="alert">
              <div class="empty-title">{t("The team list could not load.")}</div>
              <div class="empty-desc">{t("Check your connection, then try again.")}</div>
              <button type="button" class="btn btn-primary" data-role="route-retry" onClick={onRetry}>
                {t("Retry")}
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const state = window.App.store.getState();
  const todayISO = window.App.util.todayISO();
  const rows = (members || []).map((m) => {
    const tmId = m.team_member_id || null;
    const mine = (arr) => (tmId ? arr.filter((r) => r.assignedToId === tmId) : []);
    const tasks = mine(state.tasks || []);
    return {
      member: m,
      leads: mine(state.contacts || []).length,
      openTasks: tasks.filter(isOpenTask).length,
      overdue: tasks.filter((x) => isOverdue(x, todayISO)).length,
      deals: mine(state.deals || []).filter(isOpenDeal).length,
    };
  });

  const unassignedLeads = (state.contacts || []).filter((c) => !c.assignedToId).length;

  function openUnassigned() {
    if (window.App.pages.contacts && window.App.pages.contacts.showUnassigned) {
      window.App.pages.contacts.showUnassigned();
    }
    window.App.app.navigate("/contacts");
  }

  return (
    <div>
      {headerNode}

      <section class="card">
        <div class="card-header">
          <div class="card-title">{t("Who is carrying what")}</div>
          {canManage ? (
            <button
              type="button"
              class="btn btn-sm"
              id="teamManageBtn"
              onClick={() => window.App.app.navigate("/settings/team-access")}
            >
              {t("Manage the team")}
            </button>
          ) : null}
        </div>
        <div class="card-body zero">
          {rows.length ? (
            <div class="table-wrap">
              <table class="tbl tbl-responsive">
                <thead>
                  <tr>
                    <th>{t("Person")}</th>
                    <th>{t("Leads")}</th>
                    <th>{t("Open tasks")}</th>
                    <th>{t("Late tasks")}</th>
                    <th>{t("Deals in progress")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, idx) => {
                    const name = (r.member.name && String(r.member.name).trim()) || r.member.email || t("Someone");
                    const roleLabel = r.member.role === "owner"
                      ? t("Owner")
                      : r.member.role === "admin"
                        ? t("Admin")
                        : t("Agent");
                    return (
                      <tr key={r.member.member_id || r.member.team_member_id || idx}>
                        <td data-label={t("Person")} class="primary-cell">
                          <strong>{name}</strong>
                          {r.member.is_self ? <> <span class="badge badge-neutral">{t("You")}</span></> : null}
                          <div class="form-help">{roleLabel}</div>
                        </td>
                        <td data-label={t("Leads")}>{r.leads}</td>
                        <td data-label={t("Open tasks")}>{r.openTasks}</td>
                        <td data-label={t("Late tasks")}>
                          {r.overdue ? <span class="badge badge-overdue">{r.overdue}</span> : "0"}
                        </td>
                        <td data-label={t("Deals in progress")}>{r.deals}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div class="empty-state">
              <div class="empty-title">{t("Nobody to show yet")}</div>
              <div class="empty-desc">{t("Invite somebody in Team & Access and they will appear here.")}</div>
            </div>
          )}
        </div>
      </section>

      <TeamResponseCard members={members} state={state} canManage={canManage} />

      {unassignedLeads ? (
        <section class="card">
          <div class="card-body">
            <div class="split-row">
              <div class="split-row-main">
                <div class="split-row-label">
                  <strong>{t("{0} lead{1} nobody owns", unassignedLeads, unassignedLeads === 1 ? "" : "s")}</strong>
                  <div class="form-help">{t("Give them to somebody so they do not go cold.")}</div>
                </div>
              </div>
              <button type="button" class="btn btn-sm" id="teamGoUnassigned" onClick={openUnassigned}>
                {t("Open those leads")}
              </button>
            </div>
          </div>
        </section>
      ) : null}

      <p class="form-help">{t("Counts come from the records you can see, so they match your own lists.")}</p>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  if (!container) return;
  const seq = ++renderSeq;
  const wasConnected = Boolean(container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Team"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState label={window.App.i18n.t("your team")} />);

  try {
    await window.App.workspace.load();
    await window.App.store.ensureLoaded(DEPS);
  } catch (_) {
    if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
    mountPage(container, <TeamDashboardView loadError onRetry={() => render(container)} />);
    return;
  }

  let members = [];
  let rosterFailed = false;
  if (!window.App.customization || window.App.customization.isTeamMode()) {
    try {
      const res = await window.App.store.team.listMembers();
      if (res && res.outcome === "ok") members = (res.members || []).filter((m) => m.status === "active");
      else rosterFailed = true;
    } catch (_) {
      rosterFailed = true;
    }
  }

  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(
    container,
    <TeamDashboardView members={members} rosterFailed={rosterFailed} onRetry={() => render(container)} />,
  );
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.teamDashboard = { render };
