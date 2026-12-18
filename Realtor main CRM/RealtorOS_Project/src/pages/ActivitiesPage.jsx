import { useMemo, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, FormField, Icon, LoadingState, PageHeader } from "../components/index.js";

const DEPS = ["activities", "contacts", "deals"];
const OUTCOMES = ["Positive", "Neutral", "Negative"];

let savedFilters = { search: "", type: "", contactId: "", dealId: "", sort: "date-desc" };

function actIcon(type) {
  const s = String(type || "").toLowerCase();
  if (s.includes("call")) return "📞";
  if (s.includes("text")) return "💬";
  if (s.includes("email")) return "✉️";
  if (s.includes("meet")) return "🤝";
  return "📝";
}

function OutcomeBadge({ outcome }) {
  const { t } = useI18n();
  if (!outcome) return null;
  const cls = outcome === "Positive" ? "badge-success" : outcome === "Negative" ? "badge-danger" : "badge-neutral";
  return <span class={`badge ${cls}`}>{t(outcome)}</span>;
}

function ActivityModalBody({ id, initial, activityTypes, contacts, deals, handle }) {
  const { t } = useI18n();
  const util = window.App.util;
  const editing = Boolean(id);
  const dateVal = initial.date ? initial.date.slice(0, 10) : util.todayISO();
  const timeVal = initial.date && initial.date.length > 10
    ? initial.date.slice(11, 16)
    : new Date().toTimeString().slice(0, 5);

  const [type, setType] = useState(initial.type || "Call");
  const [outcome, setOutcome] = useState(initial.outcome || "");
  const [subject, setSubject] = useState(initial.subject || "");
  const [date, setDate] = useState(dateVal);
  const [time, setTime] = useState(timeVal);
  const [contactId, setContactId] = useState(initial.contactId || "");
  const [dealId, setDealId] = useState(initial.dealId || "");
  const [notes, setNotes] = useState(initial.notes || "");
  const [subjectErr, setSubjectErr] = useState(false);
  const [saving, setSaving] = useState(false);

  async function onSave() {
    const trimmed = subject.trim();
    if (!trimmed) {
      setSubjectErr(true);
      return;
    }
    setSubjectErr(false);
    setSaving(true);
    const dateISO = date ? `${date}T${time || "12:00"}:00` : util.nowISO();
    const patch = {
      type,
      date: dateISO,
      subject: trimmed,
      contactId: contactId || null,
      dealId: dealId || null,
      outcome: outcome || "",
      notes,
    };
    try {
      if (editing) {
        await window.App.store.activities.update(id, patch);
        window.App.app.toast(t("Activity updated."), "success");
      } else {
        await window.App.store.activities.create(patch);
        window.App.app.toast(t("Activity logged."), "success");
      }
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save activity: ") + err.message, "danger");
      setSaving(false);
    }
  }

  function onDelete() {
    window.App.app.confirmDialog({
      get title() { return window.App.i18n.t("Delete Activity?"); },
      get message() { return window.App.i18n.t("This will permanently delete this activity log."); },
      okLabel: "Delete",
      danger: true,
    }, async () => {
      try {
        await window.App.store.activities.delete(id);
        window.App.app.toast(window.App.i18n.t("Activity deleted."), "success");
        handle.close();
        window.App.app.route();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not delete activity: ") + err.message, "danger");
      }
    });
  }

  return (
    <>
      <div class="modal-body">
        <form id="actForm" novalidate>
          <div class="form-grid">
            <FormField label={t("Type")} htmlFor="afType" required>
              <select id="afType" value={type} onChange={(e) => setType(e.target.value)}>
                {activityTypes.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
              </select>
            </FormField>
            <FormField label={t("Outcome")} htmlFor="afOutcome">
              <select id="afOutcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="">—</option>
                {OUTCOMES.map((o) => <option key={o} value={o}>{t(o)}</option>)}
              </select>
            </FormField>
            <FormField
              label={t("Subject")}
              htmlFor="afSubject"
              required
              full
              error={subjectErr ? t("Subject is required.") : ""}
            >
              <input
                type="text"
                id="afSubject"
                value={subject}
                onInput={(e) => { setSubject(e.target.value); setSubjectErr(false); }}
                required
              />
            </FormField>
            <FormField label={t("Date")} htmlFor="afDate">
              <input type="date" id="afDate" value={date} onInput={(e) => setDate(e.target.value)} />
            </FormField>
            <FormField label={t("Time")} htmlFor="afTime">
              <input type="time" id="afTime" value={time} onInput={(e) => setTime(e.target.value)} />
            </FormField>
            <FormField label={t("Contact")} htmlFor="afContact">
              <select id="afContact" value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>
            <FormField label={t("Deal")} htmlFor="afDeal">
              <select id="afDeal" value={dealId} onChange={(e) => setDealId(e.target.value)}>
                <option value="">{t("— none —")}</option>
                {deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </FormField>
            <FormField label={t("Notes")} htmlFor="afNotes" full>
              <textarea id="afNotes" rows="4" value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
        </form>
      </div>
      <div class="modal-footer">
        {editing ? (
          <button type="button" class="btn btn-danger" data-role="delete" onClick={onDelete}>
            {t("Delete")}
          </button>
        ) : null}
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={onSave}>
          {editing ? t("Save") : t("Log Activity")}
        </button>
      </div>
    </>
  );
}

export async function openActivityModal(id, prefill) {
  const editing = Boolean(id);
  await window.App.store.ensureLoaded(DEPS);
  const state = window.App.store.getState();
  const existing = editing ? state.activities.find((x) => x.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Activity not found."), "danger");
    return;
  }

  const defaults = {
    type: "Call",
    date: window.App.util.todayISO(),
    subject: "",
    contactId: null,
    dealId: null,
    outcome: "",
    notes: "",
  };
  const initial = existing || Object.assign({}, defaults, prefill || {});
  const contacts = state.contacts.slice().sort((x, y) => x.name.localeCompare(y.name));
  const deals = state.deals.slice().sort((x, y) => (x.name || "").localeCompare(y.name || ""));

  openPreactModal({
    title: editing ? "Edit Activity" : "Log Activity",
    renderContent: (handle) => (
      <ActivityModalBody
        id={id}
        initial={initial}
        activityTypes={state.settings.activityTypes || []}
        contacts={contacts}
        deals={deals}
        handle={handle}
      />
    ),
  });
}

export function ActivitiesView() {
  const { t } = useI18n();
  const [search, setSearch] = useState(savedFilters.search);
  const [typeFilter, setTypeFilter] = useState(savedFilters.type);
  const [contactFilter, setContactFilter] = useState(savedFilters.contactId);
  const [dealFilter, setDealFilter] = useState(savedFilters.dealId);
  const [sort, setSort] = useState(savedFilters.sort);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const state = window.App.store.getState();
  const util = window.App.util;
  const all = state.activities;

  const contacts = useMemo(
    () => state.contacts.slice().sort((a, b) => a.name.localeCompare(b.name)),
    [state.contacts],
  );
  const deals = useMemo(
    () => state.deals.slice().sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [state.deals],
  );
  const contactById = useMemo(() => new Map(state.contacts.map((c) => [c.id, c])), [state.contacts]);
  const dealById = useMemo(() => new Map(state.deals.map((d) => [d.id, d])), [state.deals]);

  const filtered = useMemo(() => {
    let out = all.slice();
    if (search) {
      const q = search.toLowerCase();
      out = out.filter((a) =>
        (a.subject || "").toLowerCase().includes(q) || (a.notes || "").toLowerCase().includes(q));
    }
    if (typeFilter) out = out.filter((a) => a.type === typeFilter);
    if (contactFilter) out = out.filter((a) => a.contactId === contactFilter);
    if (dealFilter) out = out.filter((a) => a.dealId === dealFilter);
    out.sort((a, b) => (sort === "date-asc"
      ? (a.date || "").localeCompare(b.date || "")
      : (b.date || "").localeCompare(a.date || "")));
    return out;
  }, [all, search, typeFilter, contactFilter, dealFilter, sort]);

  const countLabel = t("{0} of {1} activit{2}", filtered.length, all.length, all.length === 1 ? "y" : "ies");
  const activeFilterCount = (typeFilter ? 1 : 0) + (contactFilter ? 1 : 0)
    + (dealFilter ? 1 : 0) + (sort !== "date-desc" ? 1 : 0);

  return (
    <div>
      <PageHeader
        title={t("Activities")}
        description={t("Every call, email, text, meeting, and note across your business — searchable and filterable.")}
        actions={(
          <button type="button" class="btn btn-primary" id="addActBtn" onClick={() => openActivityModal(null)}>
            <Icon name="plus" /> {t("Log Activity")}
          </button>
        )}
      />

      {/* One-row filter bar (mockup 02): search grows, type/contact/deal/sort
          stay compact, count sits inline at the end — no second row and no
          empty space on desktop. Reuses the Contacts toolbar classes, whose
          <=640px rules collapse the selects behind the Filters toggle
          (panel is display:contents on desktop, hidden/grid on mobile), so
          no shared-CSS change is needed. */}
      <Card zeroPadding>
        <div class="contacts-toolbar filter-bar">
          <div class="search-wrap" style={{ flex: "1 1 240px", maxWidth: "none" }}>
            <Icon name="search" />
            <input
              type="search"
              id="aSearch"
              placeholder={t("Search subject or notes…")}
              value={search}
              onInput={(e) => { savedFilters.search = e.target.value; setSearch(e.target.value); }}
            />
          </div>
          <button
            type="button"
            class={`btn filters-toggle${activeFilterCount > 0 ? " has-active" : ""}`}
            aria-expanded={String(filtersOpen)}
            aria-controls="aFilterPanel"
            onClick={() => setFiltersOpen((o) => !o)}
          >
            {t("Filters")}
            {activeFilterCount > 0 && <span class="filters-count">{activeFilterCount}</span>}
          </button>
          <div id="aFilterPanel" class={`contacts-filter-panel${filtersOpen ? " open" : ""}`}>
            <select
              id="aType"
              aria-label={t("Type")}
              value={typeFilter}
              onChange={(e) => { savedFilters.type = e.target.value; setTypeFilter(e.target.value); }}
            >
              <option value="">{t("All types")}</option>
              {(state.settings.activityTypes || []).map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <select
              id="aContact"
              aria-label={t("Contact")}
              value={contactFilter}
              onChange={(e) => { savedFilters.contactId = e.target.value; setContactFilter(e.target.value); }}
            >
              <option value="">{t("All contacts")}</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select
              id="aDeal"
              aria-label={t("Deal")}
              value={dealFilter}
              onChange={(e) => { savedFilters.dealId = e.target.value; setDealFilter(e.target.value); }}
            >
              <option value="">{t("All deals")}</option>
              {deals.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <select
              id="aSort"
              aria-label={t("Sort")}
              value={sort}
              onChange={(e) => { savedFilters.sort = e.target.value; setSort(e.target.value); }}
            >
              <option value="date-desc">{t("Newest first")}</option>
              <option value="date-asc">{t("Oldest first")}</option>
            </select>
          </div>
          <span class="toolbar-count" style={{ marginLeft: "auto" }}>{countLabel}</span>
        </div>

        {filtered.length === 0 ? (
          all.length === 0 ? (
            <div class="empty">
              <div class="empty-icon"><Icon name="plus" /></div>
              <h3>{t("No activities logged yet")}</h3>
              <p>{t("Log your first call, email, meeting, or note. Activities are also created automatically when an automation sequence sends an email.")}</p>
              <button type="button" class="btn btn-primary" onClick={() => openActivityModal(null)}>
                {t("Log Activity")}
              </button>
            </div>
          ) : (
            <div class="empty">
              <h3>{t("No matches")}</h3>
              <p>{t("Adjust your filters.")}</p>
            </div>
          )
        ) : (
          filtered.map((a) => {
            const c = a.contactId ? contactById.get(a.contactId) : null;
            const d = a.dealId ? dealById.get(a.dealId) : null;
            return (
              <div
                key={a.id}
                class="item-row clickable"
                data-act-id={a.id}
                onClick={() => openActivityModal(a.id)}
              >
                <div class="icon-slot">{actIcon(a.type)}</div>
                <div class="body">
                  <div class="title">
                    {a.subject || a.type} <OutcomeBadge outcome={a.outcome} />
                  </div>
                  <div class="sub">
                    {a.type}
                    {c ? (
                      <>
                        {" · "}
                        <a class="link" href={`#/contacts/${c.id}`} onClick={(e) => e.stopPropagation()}>
                          {c.name}
                        </a>
                      </>
                    ) : null}
                    {d ? (
                      <>
                        {" · "}
                        <a class="link" href={`#/pipeline/${d.id}`} onClick={(e) => e.stopPropagation()}>
                          {d.name}
                        </a>
                      </>
                    ) : null}
                    {a.notes ? ` · ${util.truncate(a.notes, 80)}` : ""}
                  </div>
                </div>
                <div class="meta-right">
                  {a.date ? util.relativeDayLabel(a.date.slice(0, 10)) : "—"}
                  <div style={{ fontSize: "var(--font-size-xs)", color: "var(--text-soft)" }}>
                    {a.date ? a.date.slice(11, 16) : ""}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}

let renderSeq = 0;

export async function render(container) {
  const seq = ++renderSeq;
  const wasConnected = Boolean(container && container.isConnected);
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Activities"); } }]);
  window.App.app.setTopActions("");
  mountPage(container, <LoadingState />);
  await window.App.store.ensureLoaded(DEPS);
  if (seq !== renderSeq || (wasConnected && !container.isConnected)) return;
  mountPage(container, <ActivitiesView />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.activities = { render, openActivityModal };
