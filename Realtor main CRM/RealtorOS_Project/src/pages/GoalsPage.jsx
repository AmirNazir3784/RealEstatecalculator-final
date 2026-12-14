import { useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, FormField, Icon, LoadingState, PageHeader } from "../components/index.js";

const DEPS = ["goals", "deals", "contacts", "referrals", "activities", "showings"];

const TYPE_OPTIONS = [
  { value: "GCI", labelKey: "Net GCI ($)", cardKey: "Net GCI" },
  { value: "ClosedDeals", labelKey: "Closed Deals (#)", cardKey: "Closed Deals" },
  { value: "NewClients", labelKey: "New Clients (#)", cardKey: "New Clients" },
  { value: "Referrals", labelKey: "Referrals (#)", cardKey: "Referrals" },
  { value: "Appointments", labelKey: "Appointments (#)", cardKey: "Appointments" },
];

const CARD_LABEL_BY_TYPE = Object.fromEntries(TYPE_OPTIONS.map((o) => [o.value, o.cardKey]));

function GoalModalBody({ id, initial, handle }) {
  const { t } = useI18n();
  const util = window.App.util;
  const editing = Boolean(id);
  const [type, setType] = useState(initial.type || "GCI");
  const [year, setYear] = useState(initial.year || new Date().getFullYear());
  const [target, setTarget] = useState(initial.target ? String(initial.target) : "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [targetError, setTargetError] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e) {
    if (e) e.preventDefault();
    const numericTarget = util.num(target);
    if (numericTarget <= 0) {
      setTargetError(true);
      return;
    }
    setTargetError(false);
    setSaving(true);
    const patch = {
      type,
      year: parseInt(year, 10) || new Date().getFullYear(),
      target: numericTarget,
      notes,
    };
    try {
      if (editing) {
        await window.App.store.goals.update(id, patch);
        window.App.app.toast(t("Goal updated."), "success");
      } else {
        await window.App.store.goals.create(patch);
        window.App.app.toast(t("Goal added."), "success");
      }
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save goal: ") + err.message, "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <form id="goalForm" novalidate onSubmit={onSubmit}>
          <div class="form-grid">
            <FormField label={t("Goal Type")} htmlFor="gType" required>
              <select id="gType" value={type} onChange={(e) => setType(e.target.value)}>
                {TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{t(opt.labelKey)}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Year")} htmlFor="gYear">
              <input
                type="number"
                id="gYear"
                min="2020"
                max="2050"
                value={year}
                onInput={(e) => setYear(e.target.value)}
              />
            </FormField>
            <FormField
              label={t("Target")}
              htmlFor="gTarget"
              required
              full
              error={targetError ? t("Target must be greater than zero.") : ""}
            >
              <input
                type="number"
                id="gTarget"
                min="1"
                value={target}
                onInput={(e) => { setTarget(e.target.value); setTargetError(false); }}
                required
              />
            </FormField>
            <FormField label={t("Notes")} htmlFor="gNotes" full>
              <textarea
                id="gNotes"
                rows="2"
                value={notes}
                onInput={(e) => setNotes(e.target.value)}
              />
            </FormField>
          </div>
        </form>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          data-role="save"
          disabled={saving}
          onClick={onSubmit}
        >
          {editing ? t("Save") : t("Add Goal")}
        </button>
      </div>
    </>
  );
}

export async function openGoalModal(id) {
  const editing = Boolean(id);
  await window.App.store.ensureLoaded(["goals"]);
  const existing = editing ? window.App.store.getState().goals.find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Goal not found."), "danger");
    return;
  }

  const initial = existing || { type: "GCI", year: new Date().getFullYear(), target: 0, notes: "" };
  openPreactModal({
    title: editing ? "Edit Goal" : "Add Goal",
    renderContent: (handle) => <GoalModalBody id={id} initial={initial} handle={handle} />,
  });
}

function GoalCard({ goal, currency }) {
  const { t } = useI18n();
  const util = window.App.util;
  const pct = Math.min(100, goal.pct);
  const isCurrency = goal.type === "GCI";
  const fmt = (v) => (isCurrency ? util.formatCurrency(v, currency) : v.toLocaleString());
  const fmtCompact = (v) => (isCurrency ? util.formatCompact(v, currency) : v.toLocaleString());
  const remaining = Math.max(0, goal.target - goal.current);
  const statusLabel = goal.overachieved
    ? "Exceeded"
    : pct >= 75
      ? "On Track"
      : pct >= 40
        ? "In Progress"
        : pct > 0
          ? "Behind"
          : "Not Started";
  const statusCls = goal.overachieved || pct >= 75
    ? "badge-success"
    : pct >= 40
      ? "badge-warning"
      : "badge-danger";
  const barColor = pct >= 75 ? "var(--success)" : pct >= 40 ? "var(--warning)" : "var(--danger)";

  function onDelete(e) {
    e.stopPropagation();
    window.App.app.confirmDialog({
      get title() { return window.App.i18n.t("Delete Goal?"); },
      get message() { return window.App.i18n.t("This goal and its target will be removed."); },
      okLabel: "Delete",
      danger: true,
    }, async () => {
      try {
        await window.App.store.goals.delete(goal.goalId);
        window.App.app.toast(window.App.i18n.t("Goal deleted."), "success");
        window.App.app.route();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not delete goal: ") + err.message, "danger");
      }
    });
  }

  return (
    <Card>
      <div class="goal-card-inner">
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "12px" }}>
          <div>
            <div style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em", fontWeight: 600, marginBottom: "4px" }}>
              {t(CARD_LABEL_BY_TYPE[goal.type] || goal.type)}
            </div>
            <div style={{ fontSize: "var(--font-size-xs)", color: "var(--text-soft)" }}>
              {t("{0} Annual Goal", String(goal.year))}
            </div>
          </div>
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              data-edit-goal={goal.goalId}
              aria-label={t("Edit goal")}
              onClick={(e) => { e.stopPropagation(); openGoalModal(goal.goalId); }}
            >
              <Icon name="edit" />
            </button>
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              data-del-goal={goal.goalId}
              aria-label={t("Delete goal")}
              onClick={onDelete}
            >
              <Icon name="trash" />
            </button>
          </div>
        </div>
        <div style={{ fontSize: "var(--font-size-3xl)", fontWeight: 800, color: "var(--text)", marginBottom: "2px" }}>
          {fmtCompact(goal.current)}
        </div>
        <div style={{ fontSize: "var(--font-size-sm)", color: "var(--text-muted)", marginBottom: "14px" }}>
          {t("of {0} target", fmt(goal.target))}
        </div>
        <div class="progress-bar-wrap">
          <div class="progress-bar" style={{ width: `${pct}%`, background: barColor }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "10px" }}>
          <span class={`badge ${statusCls}`}>{t(statusLabel)}</span>
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-muted)" }}>
            {`${Math.round(goal.rawPct)}% · ${t("{0} to go", fmt(remaining))}`}
          </span>
        </div>
      </div>
    </Card>
  );
}

export function GoalsView() {
  const { t } = useI18n();
  const state = window.App.store.getState();
  const cur = state.settings.currency;
  const progress = window.App.derived.allGoalsProgress(state);

  return (
    <div>
      <PageHeader
        title={t("Goals")}
        description={t("Annual targets and real-time progress — every number is calculated live from your deals, contacts, referrals, and activities.")}
        actions={(
          <button type="button" class="btn btn-primary" id="addGoalBtn" onClick={() => openGoalModal(null)}>
            <Icon name="plus" /> {t("Add Goal")}
          </button>
        )}
      />
      <div id="goalsGrid" class="goals-grid">
        {progress.length === 0 ? (
          <div class="empty" style={{ gridColumn: "1 / -1" }}>
            <div class="empty-icon"><Icon name="target" /></div>
            <h3>{t("No goals set")}</h3>
            <p>{t("Set annual targets for GCI, closed deals, new clients, referrals, or appointments.")}</p>
            <button type="button" class="btn btn-primary" onClick={() => openGoalModal(null)}>
              {t("Add Your First Goal")}
            </button>
          </div>
        ) : (
          progress.map((g) => <GoalCard key={g.goalId} goal={g} currency={cur} />)
        )}
      </div>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Goals"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <GoalsView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.goals = { render, openGoalModal };
