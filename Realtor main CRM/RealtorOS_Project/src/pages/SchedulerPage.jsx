import { useEffect, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, Icon, LoadingState, PageHeader } from "../components/index.js";

const DEPS = ["scheduledItems", "scripts", "teamMembers"];

function ScheduleModalBody({ existing, scripts, templates, templatesError, members, onDone, handle }) {
  const { t } = useI18n();
  const now = new Date();
  const defaultDate = existing
    ? existing.dateTime.slice(0, 16)
    : new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const initialSource = existing && existing.type === "email" ? "email" : "script";
  const isExistingEmail = Boolean(existing && existing.type === "email");
  const matchedTemplate = isExistingEmail ? templates.find((tpl) => tpl.name === existing.title) : null;
  const showSavedOption = isExistingEmail && !matchedTemplate;

  const [source, setSource] = useState(initialSource);
  const [scriptId, setScriptId] = useState(
    existing && existing.type !== "email" ? (existing.scriptId || "") : "",
  );
  const [templateChoice, setTemplateChoice] = useState(
    showSavedOption ? "__saved__" : (matchedTemplate ? matchedTemplate.id : ""),
  );
  const [dateTime, setDateTime] = useState(defaultDate);
  const [assignedTo, setAssignedTo] = useState((existing && existing.assignedTo) || "");
  const [notes, setNotes] = useState((existing && existing.notes) || "");
  const [saving, setSaving] = useState(false);

  function onTemplateChange(val) {
    setTemplateChoice(val);
    if (existing) return;
    const tpl = templates.find((x) => x.id === val);
    if (tpl && !notes.trim()) setNotes(`Email template: ${tpl.name}`);
  }

  async function onSave() {
    if (saving) return;
    if (!dateTime) {
      window.App.app.toast(t("Pick a date and time."), "danger");
      return;
    }

    let entry;
    if (source === "email") {
      if (!templateChoice) {
        window.App.app.toast(t("Select an Email Template."), "danger");
        return;
      }
      if (templateChoice === "__saved__") {
        entry = { type: "email", scriptId: null, scriptTitle: "", title: existing.title };
      } else {
        const tpl = templates.find((item) => item.id === templateChoice);
        entry = { type: "email", scriptId: null, scriptTitle: "", title: tpl ? tpl.name : "Email" };
      }
    } else {
      if (!scriptId) {
        window.App.app.toast(t("Select a script."), "danger");
        return;
      }
      const script = scripts.find((s) => s.id === scriptId);
      entry = {
        type: "script",
        scriptId,
        scriptTitle: script ? script.title : "Unknown",
        title: script ? script.title : "Unknown",
      };
    }

    const assignId = assignedTo || null;
    const assignMember = assignId ? window.App.store.getState().teamMembers.find((x) => x.id === assignId) : null;
    Object.assign(entry, {
      dateTime,
      assignedTo: assignId,
      assignedToName: assignMember ? assignMember.name : null,
      notes: notes.trim(),
      completed: existing ? existing.completed : false,
    });
    if (existing) entry.id = existing.id;

    setSaving(true);
    try {
      if (existing) await window.App.store.scheduledItems.update(existing.id, entry);
      else await window.App.store.scheduledItems.create(entry);
      handle.close();
      window.App.app.toast(existing ? t("Schedule updated.") : t("Item scheduled."), "success");
      if (onDone) onDone();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + err.message, "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <div class="form-grid">
          <label class="field full">
            <span>{t("Source")}</span>
            <select id="schSource" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="script">{t("Script (legacy library)")}</option>
              <option value="email">{t("Email Template")}</option>
            </select>
          </label>

          {source === "script" ? (
            <div data-source-group="script" class="full" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <label class="field">
                <span>{t("Script")}</span>
                <select id="schScript" value={scriptId} onChange={(e) => setScriptId(e.target.value)}>
                  <option value="">{t("Select a script…")}</option>
                  {scripts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {`${s.title} (${s.category || t("General")})`}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div data-source-group="email" class="full" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <label class="field">
                <span>{t("Email Template")}</span>
                <select id="schTemplate" value={templateChoice} onChange={(e) => onTemplateChange(e.target.value)}>
                  <option value="">{t("Select an active template…")}</option>
                  {showSavedOption ? (
                    <option value="__saved__">
                      {`${existing.title || t("Saved template")} (${t("saved reference")})`}
                    </option>
                  ) : null}
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>{tpl.name}</option>
                  ))}
                </select>
              </label>
              {showSavedOption ? (
                <p class="form-help">
                  {t("This item's original template was renamed, deactivated, deleted, or could not be loaded — its saved title is kept unless you pick a different template above.")}
                </p>
              ) : null}
              {templatesError ? (
                <div class="release-callout release-callout-warning" style={{ marginTop: "4px" }}>
                  <strong>{t("Could not load Email Templates.")}</strong>
                  <p style={{ margin: "6px 0 0" }}>{templatesError}</p>
                </div>
              ) : (!templates.length && !showSavedOption ? (
                <p class="form-help">{t("No active Email Templates yet — create one on the Email Templates page.")}</p>
              ) : null)}
              <p class="form-help">
                {t("Selecting a template only prefills the title and a note below. Nothing is sent — you still pick the date/time, save manually, and complete this yourself later.")}
              </p>
            </div>
          )}

          <label class="field">
            <span>{t("Date & Time")}</span>
            <input type="datetime-local" id="schDateTime" value={dateTime} onInput={(e) => setDateTime(e.target.value)} />
          </label>

          <label class="field">
            <span>{t("Assign to")}</span>
            <select id="schAssign" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}>
              <option value="">{t("Unassigned")}</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>{`${m.name} — ${m.role}`}</option>
              ))}
            </select>
          </label>

          <label class="field full">
            <span>{t("Notes (optional)")}</span>
            <input
              id="schNotes"
              value={notes}
              placeholder={t("e.g. Call after showing")}
              onInput={(e) => setNotes(e.target.value)}
            />
          </label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={onSave}>
          {existing ? t("Save Changes") : t("Schedule")}
        </button>
      </div>
    </>
  );
}

function ScheduleRow({ item, isPast, scripts, onDone, onEdit, onDelete }) {
  const { t } = useI18n();
  const isEmail = item.type === "email";
  const script = !isEmail ? scripts.find((s) => s.id === item.scriptId) : null;
  const displayTitle = isEmail
    ? (item.title || t("Email"))
    : (script ? script.title : (item.scriptTitle || item.title || t("Unknown script")));
  const dt = new Date(item.dateTime);
  const dateStr = dt.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const timeStr = dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  return (
    <div class="release-maintenance" data-sch-id={item.id} style={{ alignItems: "center" }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <strong>{displayTitle}</strong>
          {isPast ? (
            item.completed
              ? <span class="badge badge-success">{t("Done")}</span>
              : <span class="badge badge-warning">{t("Missed")}</span>
          ) : (
            <span class="badge badge-info">{t("Upcoming")}</span>
          )}
          {isEmail ? (
            <span class="badge badge-neutral">{t("Email Template")}</span>
          ) : script ? (
            <span class="badge badge-neutral">{script.category || t("General")}</span>
          ) : (
            <span class="badge badge-danger">{t("Script deleted")}</span>
          )}
        </div>
        <div class="form-help" style={{ marginTop: "3px" }}>
          {`${dateStr} ${t("at")} ${timeStr}`}
          {item.notes ? ` · ${item.notes}` : ""}
        </div>
        {item.assignedTo ? (
          <div class="form-help">
            {t("Assigned to:")} <strong>{item.assignedToName || item.assignedTo}</strong>
          </div>
        ) : null}
      </div>
      <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
        {(!isPast || !item.completed) ? (
          <button type="button" class="btn btn-sm" data-sch-done={item.id} onClick={() => onDone(item)}>
            {t("Mark done")}
          </button>
        ) : null}
        <button type="button" class="btn btn-sm" data-sch-edit={item.id} onClick={() => onEdit(item)}>
          {t("Edit")}
        </button>
        <button type="button" class="btn btn-sm btn-danger" data-sch-del={item.id} onClick={() => onDelete(item)}>
          {t("Delete")}
        </button>
      </span>
    </div>
  );
}

export function SchedulerView({ container, templates, templatesError, onRefresh }) {
  const { t } = useI18n();

  useEffect(() => {
    if (window.App.app.relocatePageHeaders && container && container.id === "page") {
      window.App.app.relocatePageHeaders(container);
    }
  }, [container]);

  const state = window.App.store.getState();
  const schedule = (state.scheduledItems || []).slice().sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
  const scripts = state.scripts || [];
  const members = (state.teamMembers || []).filter((m) => m.active !== false);
  const now = new Date();
  const upcoming = schedule.filter((s) => new Date(s.dateTime) >= now);
  const past = schedule.filter((s) => new Date(s.dateTime) < now);

  function openModal(existing) {
    openPreactModal({
      title: existing ? "Edit Scheduled Item" : "Schedule a Follow-up",
      wide: true,
      renderContent: (handle) => (
        <ScheduleModalBody
          existing={existing}
          scripts={scripts}
          templates={templates}
          templatesError={templatesError}
          members={members}
          onDone={onRefresh}
          handle={handle}
        />
      ),
    });
  }

  async function markDone(item) {
    try {
      await window.App.store.scheduledItems.update(item.id, { completed: true });
      window.App.app.toast(t("Marked as done."), "success");
      onRefresh();
    } catch (err) {
      window.App.app.toast(t("Could not update: ") + err.message, "danger");
    }
  }

  function removeItem(item) {
    window.App.app.confirmDialog({
      get title() { return window.App.i18n.t("Delete scheduled item?"); },
      get message() { return window.App.i18n.t("This removes the scheduled entry. The Script or Email Template itself is not affected."); },
      okLabel: "Delete",
      danger: true,
    }, async () => {
      try {
        await window.App.store.scheduledItems.delete(item.id);
        window.App.app.toast(window.App.i18n.t("Deleted."), "success");
        onRefresh();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not delete: ") + err.message, "danger");
      }
    });
  }

  // Zero counts are dropped: with nothing scheduled there is no KPI
  // strip at all, only the empty message in the Upcoming card below.
  const stats = schedule.length === 0 ? [] : [
    { label: t("Total Scheduled"), value: schedule.length },
    { label: t("Upcoming"), value: upcoming.length },
    { label: t("Completed"), value: schedule.filter((s) => s.completed).length },
    { label: t("Available Scripts"), value: scripts.length },
    { label: t("Active Email Templates"), value: templatesError ? "—" : templates.length },
  ].filter((s) => s.value !== 0);

  return (
    <div>
      <PageHeader
        title={t("Scheduled")}
        description={t("Schedule a follow-up from a Script or an active Email Template, set a date and time, and optionally assign it to a team member. Nothing is sent automatically — you complete each item yourself.")}
        actions={(
          <button type="button" class="btn btn-primary" id="schAddBtn" onClick={() => openModal(null)}>
            <Icon name="plus" /> {t("Schedule Follow-up")}
          </button>
        )}
      />

      {templatesError ? (
        <div class="release-callout release-callout-warning" style={{ marginBottom: "16px" }}>
          <strong>{t("Email Templates could not be loaded.")}</strong>
          <p style={{ margin: "6px 0 10px" }}>{templatesError}</p>
          <p class="form-help" style={{ margin: "0 0 10px" }}>
            {t("Scripts and your existing scheduled items are still shown below.")}
          </p>
          <button type="button" class="btn btn-sm" id="schTemplatesRetry" onClick={onRefresh}>
            {t("Retry")}
          </button>
        </div>
      ) : null}

      {stats.length ? (
        <div data-kpi-strip style={{
            display: "flex", flexWrap: "wrap", gap: "6px 22px", alignItems: "baseline",
            background: "var(--card)", border: "1px solid var(--border)",
            borderRadius: "var(--radius-lg)", padding: "10px 16px", marginBottom: "16px",
            fontSize: "var(--font-size-sm)", color: "var(--text-muted)",
          }}>
          {stats.map((s) => (
            <span key={s.label} data-kpi>
              <strong style={{ color: "var(--text-strong)", fontSize: "var(--font-size-md)" }}>{s.value}</strong>
              {" "}{s.label}
            </span>
          ))}
        </div>
      ) : null}

      {!templatesError && scripts.length === 0 && templates.length === 0 ? (
        <div class="release-callout" style={{ marginBottom: "16px" }}>
          {t("Nothing to schedule from yet.")}{" "}
          <button type="button" class="btn btn-sm" onClick={() => window.App.app.navigate("/email-templates")}>
            {t("Add an Email Template")}
          </button>
        </div>
      ) : null}

      <Card title={t("Upcoming")} zeroPadding>
        {upcoming.length ? (
          upcoming.map((item) => (
            <ScheduleRow
              key={item.id}
              item={item}
              isPast={false}
              scripts={scripts}
              onDone={markDone}
              onEdit={openModal}
              onDelete={removeItem}
            />
          ))
        ) : (
          <div class="empty-row">
            <p class="form-help" style={{ margin: 0 }}>
              {t("Nothing scheduled. Click “Schedule Follow-up” to add one.")}
            </p>
          </div>
        )}
      </Card>

      {past.length ? (
        <Card title={t("Past")} zeroPadding style={{ marginTop: "16px" }}>
          {past.map((item) => (
            <ScheduleRow
              key={item.id}
              item={item}
              isPast
              scripts={scripts}
              onDone={markDone}
              onEdit={openModal}
              onDelete={removeItem}
            />
          ))}
        </Card>
      ) : null}
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Scheduled"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);

  let templates = [];
  let templatesError = null;
  try {
    templates = await window.App.store.messageTemplates.list({ activeOnly: true, orderBy: "name" });
  } catch (err) {
    templatesError = err && err.message ? err.message : "Unknown error";
  }

  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(
    container,
    <SchedulerView
      container={container}
      templates={templates}
      templatesError={templatesError}
      onRefresh={() => render(container)}
    />,
  );
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.scheduler = { render };
