import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import {
  Card,
  CustomFieldsSection,
  EmptyState,
  FormField,
  Icon,
  LoadingState,
  PageHeader,
} from "../components/index.js";

const allFilters = { search: "", role: "", stage: "", source: "", temp: "", owner: "", sort: "name-asc" };
const pastFilters = { ...allFilters };
let listFilters = allFilters;
let pastClientsOnly = false;
let lastListContainer = null;

const DETAIL_DEPS = ["contacts", "properties", "deals", "activities", "tasks", "showings", "referrals"];

const BLOCK_REASON_LABELS = {
  bounce: "the address could not receive email",
  complaint: "the contact reported an email as spam",
  unsubscribe: "the contact unsubscribed",
  provider: "the email service blocked this address",
  manual: "email to this address was blocked",
};

const UNSUBSCRIBE_HOW = {
  inbound_email: "by replying to an email",
  unsubscribe_link: "using the unsubscribe link",
  owner_manual: "(marked by you)",
  provider_webhook: "after reporting an email as spam",
};

function teamOn() {
  return Boolean(window.App.customization && window.App.customization.isTeamMode());
}
function canAssign() {
  return teamOn() && window.App.workspace && window.App.workspace.can("contacts_assign");
}
function canClaim() {
  return teamOn() && window.App.workspace && window.App.workspace.can("unassigned_claim");
}
function showsOwners() {
  if (!teamOn() || !window.App.workspace) return false;
  return (
    window.App.workspace.can("contacts_assign") ||
    window.App.workspace.seesAll("contacts") ||
    window.App.workspace.can("unassigned_view")
  );
}
function assignableMembers() {
  return (window.App.store.getState().teamMembers || []).filter((m) => m.active !== false);
}
function memberNameById(id) {
  if (!id) return null;
  const m = (window.App.store.getState().teamMembers || []).find((x) => x.id === id);
  return m ? m.name : null;
}

function showUnassigned() {
  allFilters.owner = "unassigned";
}

function TempBadge({ temp }) {
  const cls = temp === "Hot" ? "badge-hot" : temp === "Warm" ? "badge-warm" : "badge-cold";
  return (
    <span class={`badge ${cls}`}>
      <span class="dot" />
      {temp}
    </span>
  );
}

function StagePill({ stage }) {
  return <span class="stage-pill">{stage || "—"}</span>;
}

function FollowUpCell({ contact }) {
  const status = window.App.derived.contactFollowUpStatus(contact);
  if (status.status === "none") return <span style={{ color: "var(--text-soft)" }}>—</span>;
  const label = window.App.util.formatDate(contact.nextFollowUp);
  if (status.status === "overdue") {
    return (
      <span class="badge badge-overdue">
        {status.daysOverdue} day{status.daysOverdue === 1 ? "" : "s"} overdue
      </span>
    );
  }
  if (status.status === "due-today") return <span class="badge badge-today">Today</span>;
  return <span>{label}</span>;
}

function avatarInitials(name) {
  return (name || "?")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function activityIcon(type) {
  const t = String(type || "").toLowerCase();
  if (t.includes("call")) return "📞";
  if (t.includes("text")) return "💬";
  if (t.includes("email")) return "✉️";
  if (t.includes("meet")) return "🤝";
  return "📝";
}

function shortDate(value) {
  const d = value ? new Date(value) : null;
  if (!d || isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function shortDateTime(value) {
  const d = value ? new Date(value) : null;
  if (!d || isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  });
}

// Plain words for a follow-up plan enrollment status. Anything the
// server sends that is not in this map is never rendered raw.
const ENROLLMENT_STATUS_LABELS = {
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  stopped: "Stopped",
  failed: "Stopped",
};

function OwnerCell({ contact }) {
  if (!contact.assignedToId) return <span class="badge badge-neutral">Nobody yet</span>;
  const name = memberNameById(contact.assignedToId);
  const mine = window.App.workspace && window.App.workspace.teamMemberId() === contact.assignedToId;
  return (
    <>
      {name || "Someone who has left"}
      {mine && (
        <>
          {" "}
          <span class="badge badge-neutral">You</span>
        </>
      )}
    </>
  );
}

/* ─── Modals ─────────────────────────────────────────────────────────────────── */
function ContactModalBody({ editing, id, initial, settings, handle }) {
  const { t } = useI18n();
  const U = () => window.App.util;
  const S = () => window.App.store;

  const [name, setName] = useState(initial.name || "");
  const [role, setRole] = useState(initial.role || "Buyer");
  const [stage, setStage] = useState(initial.stage || settings.contactStages[0] || "");
  const [email, setEmail] = useState(initial.email || "");
  const [phone, setPhone] = useState(initial.phone || "");
  const [source, setSource] = useState(initial.source || "Referral");
  const [temperature, setTemperature] = useState(initial.temperature || "Warm");
  const [lastContact, setLastContact] = useState(initial.lastContact || "");
  const [nextFollowUp, setNextFollowUp] = useState(initial.nextFollowUp || "");
  const [birthday, setBirthday] = useState(initial.birthday || "");
  const [homePurchaseDate, setHomePurchaseDate] = useState(initial.homePurchaseDate || "");
  const [budget, setBudget] = useState(initial.budget || 0);
  const [preferredArea, setPreferredArea] = useState(initial.preferredArea || "");
  const [notes, setNotes] = useState(initial.notes || "");

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef(null);

  // Email is required for a new contact, matching quick-add. Editing a
  // legacy contact that has no email must not trap unrelated edits, so an
  // unchanged empty email is allowed there; clearing an existing email, or
  // typing an invalid one, is still refused.
  const initialEmail = (initial.email || "").trim();
  const emailRequired = !editing || Boolean(initialEmail);

  async function onSubmit(e) {
    if (e) e.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const nextErrors = {};
    if (!trimmedName) nextErrors.name = "required";
    if (!trimmedEmail && emailRequired) nextErrors.email = "required";
    else if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = "invalid";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      // Same toast + focus behaviour as quick-add, first failing field first.
      const root = formRef.current || document;
      if (nextErrors.name) {
        window.App.app.toast(t("Name is required."), "danger");
        const el = root.querySelector("#fName");
        if (el) el.focus();
      } else if (nextErrors.email === "required") {
        window.App.app.toast(t("Email is required."), "danger");
        const el = root.querySelector("#fEmail");
        if (el) el.focus();
      } else if (nextErrors.email === "invalid") {
        window.App.app.toast(t("That email address does not look right."), "danger");
        const el = root.querySelector("#fEmail");
        if (el) el.focus();
      }
      return;
    }

    const rootEl = formRef.current || document;
    const missingCustom = window.App.customFieldsUI.findMissingRequired(rootEl, "contact");
    if (missingCustom.length) {
      window.App.app.toast(
        `${missingCustom.join(", ")} ${missingCustom.length === 1 ? "is" : "are"} required.`,
        "danger",
      );
      return;
    }

    const patch = {
      name: trimmedName,
      role,
      email: trimmedEmail,
      phone: phone.trim(),
      stage,
      source,
      temperature,
      lastContact: lastContact || null,
      nextFollowUp: nextFollowUp || null,
      birthday: birthday || null,
      homePurchaseDate: homePurchaseDate || null,
      budget: U().num(budget),
      preferredArea: preferredArea.trim(),
      notes,
    };
    const customValues = window.App.customFieldsUI.collectValues(rootEl, "contact");

    setSaving(true);
    let savedId = id;
    try {
      if (editing) {
        await S().contacts.update(id, patch);
        window.App.app.toast(t("Contact updated."), "success");
      } else {
        const created = await S().contacts.create(patch);
        savedId = created.id;
        window.App.app.toast(`Added ${created.name}.`, "success");
      }
      await S().customFields.setValues("contact", savedId, customValues);
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save contact: ") + err.message, "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <form
          ref={formRef}
          id="contactForm"
          onSubmit={onSubmit}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.target.tagName !== "TEXTAREA") {
              e.preventDefault();
              onSubmit();
            }
          }}
          noValidate
        >
          <div class="form-grid">
            <FormField label={t("Name")} required full error={errors.name ? t("Name is required.") : ""}>
              <input
                id="fName"
                type="text"
                value={name}
                onInput={(e) => setName(e.target.value)}
                required
                autoFocus
              />
            </FormField>

            <FormField label={t("Role")} required>
              <select id="fRole" value={role} onChange={(e) => setRole(e.target.value)} required>
                {["Buyer", "Seller", "Investor", "Referral Partner"].map((r) => (
                  <option key={r} value={r}>
                    {t(r)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Stage")}>
              <select id="fStage" value={stage} onChange={(e) => setStage(e.target.value)}>
                {settings.contactStages.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField
              label={t("Email")}
              required={emailRequired}
              error={
                errors.email === "required"
                  ? t("Email is required.")
                  : errors.email === "invalid"
                    ? t("That email address does not look right.")
                    : ""
              }
            >
              <input
                id="fEmail"
                type="email"
                value={email}
                onInput={(e) => setEmail(e.target.value)}
                required={emailRequired}
                aria-required={emailRequired ? "true" : undefined}
              />
            </FormField>

            <FormField label={t("Phone")}>
              <input id="fPhone" type="tel" value={phone} onInput={(e) => setPhone(e.target.value)} />
            </FormField>

            <FormField label={t("Source")}>
              <select id="fSource" value={source} onChange={(e) => setSource(e.target.value)}>
                {settings.leadSources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Temperature")}>
              <select id="fTemp" value={temperature} onChange={(e) => setTemperature(e.target.value)}>
                {["Hot", "Warm", "Cold"].map((tp) => (
                  <option key={tp} value={tp}>
                    {t(tp)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label={t("Last Contact")}>
              <input id="fLastContact" type="date" value={lastContact} onInput={(e) => setLastContact(e.target.value)} />
            </FormField>

            <FormField label={t("Next Follow-up")}>
              <input id="fNextFollowUp" type="date" value={nextFollowUp} onInput={(e) => setNextFollowUp(e.target.value)} />
            </FormField>

            <FormField label={t("Birthday")}>
              <input id="fBirthday" type="date" value={birthday} onInput={(e) => setBirthday(e.target.value)} />
              <p class="form-help">
                {t("Only the day and month are used, so an unknown year is fine.")}
              </p>
            </FormField>

            <FormField label={t("Home purchase date")}>
              <input
                id="fHomePurchase"
                type="date"
                value={homePurchaseDate}
                onInput={(e) => setHomePurchaseDate(e.target.value)}
              />
              <p class="form-help">
                {t("Filled in for you when a deal is marked won, if it is still empty.")}
              </p>
            </FormField>

            <FormField label={`${t("Budget")} (${U().currencySymbol(settings.currency)})`}>
              <input
                id="fBudget"
                type="number"
                value={budget}
                onInput={(e) => setBudget(e.target.value)}
                min={0}
                step={1000}
              />
            </FormField>

            <FormField label={t("Preferred Area")}>
              <input
                type="text"
                value={preferredArea}
                onInput={(e) => setPreferredArea(e.target.value)}
              />
            </FormField>

            <FormField label={t("Notes")} full>
              <textarea id="fNotes" rows={4} value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
          <CustomFieldsSection entity="contact" recordId={editing ? id : null} />
        </form>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" data-role="cancel" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={onSubmit}>
          {editing ? t("Save Changes") : t("Add Contact")}
        </button>
      </div>
    </>
  );
}

async function openContactModal(id) {
  const editing = Boolean(id);
  const S = window.App.store;
  await S.ensureLoaded(["contacts"]);
  const s = S.getState();
  const existing = editing ? s.contacts.find((c) => c.id === id) : null;
  if (editing && !existing) {
    window.App.app.toast(window.App.i18n.t("Contact not found."), "danger");
    return;
  }

  const initial = existing || {
    name: "",
    role: "Buyer",
    email: "",
    phone: "",
    stage: s.settings.contactStages[0],
    source: "Referral",
    temperature: "Warm",
    lastContact: null,
    nextFollowUp: null,
    birthday: null,
    homePurchaseDate: null,
    budget: 0,
    preferredArea: "",
    assignedAgent: "Self",
    notes: "",
  };

  openPreactModal({
    title: editing ? "Edit Contact" : "Add Contact",
    renderContent: (handle) => (
      <ContactModalBody
        editing={editing}
        id={id}
        initial={initial}
        settings={s.settings}
        handle={handle}
      />
    ),
  });
}

async function openDeleteContactConfirm(id) {
  const S = window.App.store;
  await S.ensureLoaded(["contacts"]);
  const contact = S.getState().contacts.find((c) => c.id === id);
  if (!contact) {
    window.App.app.toast(window.App.i18n.t("Contact not found."), "danger");
    return;
  }
  let preview;
  try {
    preview = await S.contacts.delete(id);
  } catch (err) {
    window.App.app.toast(window.App.i18n.t("Could not check related records: ") + err.message, "danger");
    return;
  }
  window.App.app.confirmDialog(
    {
      title: window.App.i18n.t("Delete Contact?"),
      message: window.App.i18n.html`This will permanently remove <strong>${window.App.i18n.value(() => window.App.util.esc(contact.name))}</strong> from your CRM.`,
      impact: preview.impact,
      okLabel: "Delete Contact",
      danger: true,
    },
    async () => {
      try {
        const result = await S.contacts.delete(id, { force: true });
        if (result.deleted) {
          window.App.app.toast(window.App.i18n.t("Contact deleted."), "success");
          window.App.app.navigate("/contacts");
        } else {
          window.App.app.toast(window.App.i18n.t("Delete failed."), "danger");
        }
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Delete failed: ") + err.message, "danger");
      }
    },
  );
}

function openActivityModal(prefill) {
  return window.App.pages.activities.openActivityModal(null, prefill);
}

function openTaskModal(prefill) {
  return window.App.pages.tasks.openTaskModal(null, prefill);
}

/* ─── Showing Modal ──────────────────────────────────────────────────────────── */
function ShowingModalBody({ prefill, contacts, properties, handle }) {
  const { t } = useI18n();
  const U = () => window.App.util;
  const [date, setDate] = useState(prefill.date || U().todayISO());
  const [startTime, setStartTime] = useState("10:00");
  const [contactId, setContactId] = useState(prefill.contactId || "");
  const [propertyId, setPropertyId] = useState(prefill.propertyId || "");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    const nextErr = {};
    if (!date) nextErr.date = true;
    if (!contactId) nextErr.contactId = true;
    if (!propertyId) nextErr.propertyId = true;
    setErrors(nextErr);
    if (Object.keys(nextErr).length) return;

    setSaving(true);
    try {
      await window.App.store.showings.create({
        date,
        startTime: startTime || "10:00",
        contactId,
        propertyId,
        dealId: prefill.dealId || null,
        status: "Scheduled",
        notes,
      });
      window.App.app.toast(t("Showing scheduled."), "success");
      handle.close();
      window.App.app.route();
    } catch (err) {
      window.App.app.toast(t("Could not save showing: ") + err.message, "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <form id="showForm" noValidate>
          <div class="form-grid">
            <FormField label={t("Date")} required error={errors.date ? t("Date is required.") : ""}>
              <input type="date" value={date} onInput={(e) => setDate(e.target.value)} required />
            </FormField>
            <FormField label={t("Start Time")}>
              <input type="time" value={startTime} onInput={(e) => setStartTime(e.target.value)} />
            </FormField>
            <FormField
              label={t("Contact")}
              required
              error={errors.contactId ? t("Contact is required.") : ""}
            >
              <select value={contactId} onChange={(e) => setContactId(e.target.value)} required>
                <option value="">— select —</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField
              label={t("Property")}
              required
              error={errors.propertyId ? t("Property is required.") : ""}
            >
              <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} required>
                <option value="">— select —</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.address}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Notes")} full>
              <textarea rows={3} value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
        </form>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" disabled={saving} onClick={save}>
          {t("Add Showing")}
        </button>
      </div>
    </>
  );
}

async function openShowingModal(prefill) {
  prefill = prefill || {};
  await window.App.store.ensureLoaded(["contacts", "properties"]);
  const state = window.App.store.getState();
  const contacts = state.contacts.slice().sort((a, b) => a.name.localeCompare(b.name));
  openPreactModal({
    title: window.App.i18n.t("Schedule Showing"),
    renderContent: (handle) => (
      <ShowingModalBody
        prefill={prefill}
        contacts={contacts}
        properties={state.properties}
        handle={handle}
      />
    ),
  });
}

/* ─── Follow-Up Quick-Action Modal (Daily View) ─────────────────────────────── */
function FollowUpModalBody({ contact, activityTypes, attemptId, handle }) {
  const { t } = useI18n();
  const U = () => window.App.util;
  const D = () => window.App.derived;

  const [type, setType] = useState(activityTypes[0] || "Call");
  const [dateVal, setDateVal] = useState(U().todayISO());
  const [subject, setSubject] = useState("");
  const [outcome, setOutcome] = useState("");
  const [nextChoice, setNextChoice] = useState("1week");
  const [customDate, setCustomDate] = useState(() => U().addDaysISO(U().todayISO(), 7));
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const status = D().contactFollowUpStatus(contact);

  async function save() {
    if (saving) return;
    const trimmedSub = subject.trim();
    const nextErr = {};
    if (!trimmedSub) nextErr.subject = true;
    if (nextChoice === "custom" && !customDate) nextErr.customDate = true;
    setErrors(nextErr);
    if (Object.keys(nextErr).length) return;

    setSaving(true);
    const dv = dateVal || U().todayISO();
    const activityDateISO = `${dv}T${new Date().toTimeString().slice(0, 8)}`;
    const today = U().todayISO();
    let nextFollowUp = null;
    if (nextChoice === "tomorrow") nextFollowUp = U().addDaysISO(today, 1);
    else if (nextChoice === "3days") nextFollowUp = U().addDaysISO(today, 3);
    else if (nextChoice === "1week") nextFollowUp = U().addDaysISO(today, 7);
    else if (nextChoice === "custom") nextFollowUp = customDate;

    const patch = {
      id: attemptId,
      type,
      date: activityDateISO,
      subject: trimmedSub,
      contactId: contact.id,
      outcome: outcome || "",
      notes,
    };

    try {
      await window.App.store.completeFollowUp(patch, contact.id, dv, nextFollowUp);
      window.App.app.toast(t("Follow-up logged."), "success");
      handle.close();
      window.App.app.route();
    } catch (err) {
      setSaving(false);
      window.App.app.toast(t("Could not save follow-up: ") + err.message, "danger");
    }
  }

  return (
    <>
      <div class="modal-body">
        <div class="meta" style={{ marginBottom: "18px" }}>
          <div>
            <div class="k">{t("Contact")}</div>
            <div class="v">{contact.name || t("(unnamed)")}</div>
          </div>
          <div>
            <div class="k">{t("Follow-up status")}</div>
            <div class="v">
              {status.status === "overdue" ? (
                <span class="badge badge-overdue">
                  {status.daysOverdue} day{status.daysOverdue === 1 ? "" : "s"} overdue
                </span>
              ) : status.status === "due-today" ? (
                <span class="badge badge-today">{t("Due today")}</span>
              ) : (
                <FollowUpCell contact={contact} />
              )}
            </div>
          </div>
          <div>
            <div class="k">{t("Role")}</div>
            <div class="v">{contact.role || "—"}</div>
          </div>
          <div>
            <div class="k">{t("Stage")}</div>
            <div class="v">
              <StagePill stage={contact.stage} />
            </div>
          </div>
          <div>
            <div class="k">{t("Temperature")}</div>
            <div class="v">
              <TempBadge temp={contact.temperature} />
            </div>
          </div>
          <div>
            <div class="k">{t("Phone")}</div>
            <div class="v">{contact.phone || <span style={{ color: "var(--text-soft)" }}>—</span>}</div>
          </div>
          <div>
            <div class="k">{t("Email")}</div>
            <div class="v">{contact.email || <span style={{ color: "var(--text-soft)" }}>—</span>}</div>
          </div>
          <div>
            <div class="k">{t("Last contact")}</div>
            <div class="v">
              {contact.lastContact ? (
                U().formatDate(contact.lastContact)
              ) : (
                <span style={{ color: "var(--text-soft)" }}>—</span>
              )}
            </div>
          </div>
          <div>
            <div class="k">{t("Current follow-up date")}</div>
            <div class="v">
              {contact.nextFollowUp ? (
                U().formatDate(contact.nextFollowUp)
              ) : (
                <span style={{ color: "var(--text-soft)" }}>—</span>
              )}
            </div>
          </div>
          {contact.preferredArea && (
            <div>
              <div class="k">{t("Preferred area")}</div>
              <div class="v">{contact.preferredArea}</div>
            </div>
          )}
        </div>

        {contact.notes && (
          <div
            style={{
              marginBottom: "18px",
              padding: "10px 12px",
              background: "var(--surface-sunk)",
              borderRadius: "var(--radius-sm)",
            }}
          >
            <div
              style={{
                fontSize: "var(--font-size-2xs)",
                color: "var(--text-muted)",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                fontWeight: 600,
                marginBottom: "3px",
              }}
            >
              {t("Notes")}
            </div>
            <div style={{ fontSize: "var(--font-size-sm)", color: "var(--text)", whiteSpace: "pre-wrap" }}>
              {U().truncate(contact.notes, 220)}
            </div>
          </div>
        )}

        <form id="fuForm" noValidate>
          <div class="form-grid">
            <FormField label={t("Activity method")} required>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {activityTypes.map((tp) => (
                  <option key={tp} value={tp}>
                    {tp}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Date")}>
              <input type="date" value={dateVal} onInput={(e) => setDateVal(e.target.value)} />
            </FormField>
            <FormField
              label={t("Subject")}
              required
              full
              error={errors.subject ? t("Subject is required.") : ""}
            >
              <input
                type="text"
                value={subject}
                onInput={(e) => setSubject(e.target.value)}
                placeholder="e.g. Follow-up call"
                required
              />
            </FormField>
            <FormField label={t("Outcome")}>
              <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="">—</option>
                {["Positive", "Neutral", "Negative"].map((o) => (
                  <option key={o} value={o}>
                    {t(o)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t("Next follow-up")}>
              <select value={nextChoice} onChange={(e) => setNextChoice(e.target.value)}>
                <option value="tomorrow">{t("Tomorrow")}</option>
                <option value="3days">{t("In 3 days")}</option>
                <option value="1week">{t("In 1 week")}</option>
                <option value="custom">{t("Custom date…")}</option>
                <option value="none">{t("No next follow-up")}</option>
              </select>
            </FormField>
            {nextChoice === "custom" && (
              <FormField
                label={t("Custom follow-up date")}
                required
                error={errors.customDate ? t("Pick a custom date.") : ""}
              >
                <input
                  type="date"
                  value={customDate}
                  onInput={(e) => setCustomDate(e.target.value)}
                />
              </FormField>
            )}
            <FormField label={t("Notes")} full>
              <textarea rows={3} value={notes} onInput={(e) => setNotes(e.target.value)} />
            </FormField>
          </div>
        </form>
      </div>
      <div class="modal-footer">
        <button
          type="button"
          class="btn"
          onClick={() => {
            handle.close();
            window.App.app.navigate(`/contacts/${contact.id}`);
          }}
        >
          {t("View full contact")}
        </button>
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" disabled={saving} onClick={save}>
          {t("Save Follow-up")}
        </button>
      </div>
    </>
  );
}

async function openFollowUpModal(contactId) {
  const S = window.App.store;
  await S.ensureLoaded(["contacts"]);
  const s = S.getState();
  const contact = s.contacts.find((c) => c.id === contactId);
  if (!contact) {
    window.App.app.toast(window.App.i18n.t("This contact no longer exists."), "danger");
    return;
  }
  const attemptId = window.App.util.uid("ac");
  openPreactModal({
    title: window.App.i18n.t("Log Follow-up"),
    wide: true,
    renderContent: (handle) => (
      <FollowUpModalBody
        contact={contact}
        activityTypes={s.settings.activityTypes || ["Call"]}
        attemptId={attemptId}
        handle={handle}
      />
    ),
  });
}

async function openFollowUpDateModal(contactId) {
  const S = window.App.store;
  await S.ensureLoaded(["contacts"]);
  const contact = S.getState().contacts.find((item) => item.id === contactId);
  if (!contact) {
    window.App.app.toast(window.App.i18n.t("This contact no longer exists."), "danger");
    return;
  }

  openPreactModal({
    title: window.App.i18n.t("Set follow-up date"),
    renderContent: (handle) => (
      <>
        <div class="modal-body">
          <p class="form-help">{window.App.i18n.t("This sets a reminder only. It does not send an email.")}</p>
          <label class="field full">
            <span>{window.App.i18n.t("Next follow-up")}</span>
            <input id="contactNextFollowUpDate" type="date" defaultValue={contact.nextFollowUp || ""} />
          </label>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn" onClick={() => handle.close()}>
            {window.App.i18n.t("Cancel")}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            onClick={async (event) => {
              const button = event.currentTarget;
              if (button.disabled) return;
              const input = document.getElementById("contactNextFollowUpDate");
              button.disabled = true;
              try {
                await S.contacts.update(contactId, { nextFollowUp: input && input.value ? input.value : null });
                window.App.app.toast(window.App.i18n.t("Follow-up date saved."), "success");
                handle.close();
                window.App.app.route();
              } catch (error) {
                window.App.app.toast(
                  (error && error.message) || window.App.i18n.t("Could not save follow-up date."),
                  "danger",
                );
                button.disabled = false;
              }
            }}
          >
            {window.App.i18n.t("Save date")}
          </button>
        </div>
      </>
    ),
  });
}

async function openFileImport() {
  if (!window.App.pages.leadFileImport && typeof window.App.loadPage === "function") {
    await window.App.loadPage("leadFileImport");
  }
  if (!window.App.pages.leadFileImport) return;
  window.App.pages.leadFileImport.open({
    onImported: async () => {
      if (lastListContainer && lastListContainer.isConnected) {
        await (pastClientsOnly ? renderPastClients : renderList)(lastListContainer);
      }
    },
  });
}

/* ─── Contact List View ──────────────────────────────────────────────────────── */
function ContactsListView({ pastOnly, container }) {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [loading, setLoading] = useState(false);
  const [, setTick] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkMember, setBulkMember] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const [search, setSearch] = useState(() => listFilters.search);
  const [stage, setStage] = useState(() => listFilters.stage);
  const [source, setSource] = useState(() => listFilters.source);
  const [temp, setTemp] = useState(() => listFilters.temp);
  const [owner, setOwner] = useState(() => listFilters.owner);
  const [sort, setSort] = useState(() => listFilters.sort);

  const bulkSelectRef = useRef(null);

  useEffect(() => {
    let alive = true;
    lastListContainer = container;
    window.App.app.setBreadcrumbs(
      pastOnly
        ? [
            { get label() { return window.App.i18n.t("Contacts"); }, route: "/contacts" },
            { get label() { return window.App.i18n.t("Past Clients"); } },
          ]
        : [{ get label() { return window.App.i18n.t("Contacts"); } }],
    );
    window.App.app.setTopActions("");
    S()
      .ensureLoaded(["contacts"])
      .then(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [pastOnly, container]);

  const contacts = S().getState().contacts || [];
  const settings = S().getState().settings;
  const all = pastOnly ? contacts.filter((c) => c.stage === "Past Client") : contacts;

  const filtered = (() => {
    let out = all.slice();
    if (search) {
      const q = search.toLowerCase();
      out = out.filter(
        (c) =>
          (c.name || "").toLowerCase().includes(q) ||
          (c.email || "").toLowerCase().includes(q) ||
          (c.phone || "").toLowerCase().includes(q),
      );
    }
    if (!pastOnly && stage) out = out.filter((c) => c.stage === stage);
    if (source) out = out.filter((c) => c.source === source);
    if (temp) out = out.filter((c) => c.temperature === temp);
    if (owner === "unassigned") out = out.filter((c) => !c.assignedToId);
    else if (owner === "mine") {
      const me = window.App.workspace ? window.App.workspace.teamMemberId() : null;
      out = out.filter((c) => me && c.assignedToId === me);
    }

    const TEMP_RANK = { Hot: 3, Warm: 2, Cold: 1 };
    switch (sort) {
      case "name-desc":
        out.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
        break;
      case "stage-asc":
        out.sort((a, b) => (a.stage || "").localeCompare(b.stage || ""));
        break;
      case "stage-desc":
        out.sort((a, b) => (b.stage || "").localeCompare(a.stage || ""));
        break;
      case "temp-asc":
        out.sort((a, b) => (TEMP_RANK[a.temperature] || 0) - (TEMP_RANK[b.temperature] || 0));
        break;
      case "temp-desc":
        out.sort((a, b) => (TEMP_RANK[b.temperature] || 0) - (TEMP_RANK[a.temperature] || 0));
        break;
      case "followup-asc":
        out.sort((a, b) => (a.nextFollowUp || "9999").localeCompare(b.nextFollowUp || "9999"));
        break;
      case "followup-desc":
        out.sort((a, b) => (b.nextFollowUp || "").localeCompare(a.nextFollowUp || ""));
        break;
      default:
        out.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    }
    return out;
  })();

  const visibleIds = useMemo(() => new Set(filtered.map((c) => c.id)), [filtered]);
  const activeSelection = useMemo(
    () => selectedIds.filter((id) => visibleIds.has(id)),
    [selectedIds, visibleIds],
  );

  if (loading) return <LoadingState />;

  const assignAllowed = canAssign();
  const claimAllowed = canClaim();
  const ownersShown = showsOwners();
  const activeFilterCount = (!pastOnly && stage ? 1 : 0) + (source ? 1 : 0) + (temp ? 1 : 0);
  const showClear = Boolean(search || (!pastOnly && stage) || source || temp);
  const countLabel =
    filtered.length === all.length
      ? `${all.length} contact${all.length === 1 ? "" : "s"}`
      : `${filtered.length} of ${all.length} contact${all.length === 1 ? "" : "s"}`;

  function toggleSort(col) {
    setSort((cur) => (cur === `${col}-asc` ? `${col}-desc` : `${col}-asc`));
  }

  function SortHeader({ col, label }) {
    const isAsc = sort === `${col}-asc`;
    const isDesc = sort === `${col}-desc`;
    const ariaSort = isAsc ? "ascending" : isDesc ? "descending" : "none";
    const ind = isAsc ? "↑" : isDesc ? "↓" : "";
    return (
      <th aria-sort={ariaSort}>
        <button
          type="button"
          class={`tbl-sort-btn${isAsc || isDesc ? " is-sorted" : ""}`}
          onClick={() => toggleSort(col)}
        >
          <span>{t(label)}</span>
          {ind && (
            <span class="tbl-sort-ind" aria-hidden="true">
              {ind}
            </span>
          )}
        </button>
      </th>
    );
  }

  async function handleBulkAssign() {
    if (!activeSelection.length) return;
    const chosen = bulkSelectRef.current ? bulkSelectRef.current.value : bulkMember;
    if (!chosen) {
      window.App.app.toast(t("Choose who the leads should go to."), "danger");
      if (bulkSelectRef.current) bulkSelectRef.current.focus();
      return;
    }
    const memberId = chosen === "__none__" ? null : chosen;
    const memberName = memberId ? memberNameById(memberId) || "that person" : "nobody";
    const ids = activeSelection.slice();
    window.App.app.confirmDialog(
      {
        title: `Hand over ${ids.length} lead${ids.length === 1 ? "" : "s"}?`,
        message: memberId
          ? `They will belong to ${memberName} from now on.`
          : "They go back in the pool for anybody to claim.",
      },
      async () => {
        setBulkBusy(true);
        let failures = 0;
        for (let i = 0; i < ids.length; i++) {
          try {
            await S().contacts.update(ids[i], { assignedToId: memberId });
          } catch {
            failures++;
          }
        }
        setBulkBusy(false);
        if (!failures) {
          window.App.app.toast(
            `${ids.length} lead${ids.length === 1 ? "" : "s"} handed over.`,
            "success",
          );
        } else if (failures < ids.length) {
          window.App.app.toast(`${ids.length - failures} handed over, ${failures} refused.`, "danger");
        } else {
          window.App.app.toast(t("Could not hand these leads over."), "danger");
        }
        setSelectedIds([]);
        setTick((x) => x + 1);
      },
    );
  }

  async function handleBulkDelete() {
    const ids = activeSelection.slice();
    if (!ids.length || bulkBusy) return;
    window.App.app.confirmDialog(
      {
        title: t("Delete {0} selected contacts?", ids.length),
        message: t("This permanently deletes the selected contacts and their related records. This cannot be undone."),
        okLabel: t("Delete selected"),
        danger: true,
      },
      async () => {
        setBulkBusy(true);
        let deleted = 0;
        let failures = 0;
        for (const id of ids) {
          try {
            const result = await S().contacts.delete(id, { force: true });
            if (result && result.deleted) deleted++;
            else failures++;
          } catch {
            failures++;
          }
        }
        setBulkBusy(false);
        setSelectedIds([]);
        setTick((x) => x + 1);
        if (!failures) {
          window.App.app.toast(t("{0} contacts deleted.", deleted), "success");
        } else {
          window.App.app.toast(t("{0} deleted, {1} could not be deleted.", deleted, failures), "danger");
        }
      },
    );
  }

  async function handleClaim(e, contactId) {
    e.stopPropagation();
    const me = window.App.workspace ? window.App.workspace.teamMemberId() : null;
    if (!me) {
      window.App.app.toast(t("Your own team record is missing, so this cannot be claimed."), "danger");
      return;
    }
    try {
      await S().contacts.update(contactId, { assignedToId: me });
      window.App.app.toast(t("This lead is yours."), "success");
      setTick((x) => x + 1);
    } catch {
      window.App.app.toast(t("Somebody else may have taken it. Refresh to see."), "danger");
    }
  }

  const members = assignAllowed ? assignableMembers() : [];

  return (
    <div>
      <PageHeader title={pastOnly ? t("Past Clients") : t("Contacts")}>
        <button
          type="button"
          id="importFileBtn"
          class="btn btn-import"
          title={t("Import from file")}
          aria-label={t("Import from file")}
          onClick={openFileImport}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span class="btn-label">{t("Import")}</span>
        </button>
        <button type="button" class="btn btn-primary" onClick={() => openContactModal(null)}>
          <Icon name="plus" /> {t("Add Contact")}
        </button>
      </PageHeader>

      <div class="card contacts-card">
        <div class="contacts-toolbar filter-bar">
          <div class="contacts-toolbar-left">
            <div class="search-wrap">
              <Icon name="search" />
              <input
                id="cSearch"
                type="search"
                value={search}
                onInput={(e) => { listFilters.search = e.target.value; setSearch(e.target.value); }}
                placeholder={t("Search name, email, or phone…")}
              />
            </div>

            <button
              type="button"
              class={`btn filters-toggle${activeFilterCount > 0 ? " has-active" : ""}`}
              aria-expanded={String(filtersOpen)}
              onClick={() => setFiltersOpen((o) => !o)}
            >
              {t("Filters")}
              {activeFilterCount > 0 && <span class="filters-count">{activeFilterCount}</span>}
            </button>

            <div class={`contacts-filter-panel${filtersOpen ? " open" : ""}`}>
              <select
                id="cStage"
                aria-label={t("Filter by stage")}
                disabled={pastOnly}
                value={pastOnly ? "Past Client" : stage}
                onChange={(e) => { listFilters.stage = e.target.value; setStage(e.target.value); }}
              >
                {pastOnly ? (
                  <option value="Past Client">Past Client</option>
                ) : (
                  <>
                    <option value="">{t("All stages")}</option>
                    {settings.contactStages.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </>
                )}
              </select>

              <select
                id="cSource"
                aria-label={t("Filter by source")}
                value={source}
                onChange={(e) => { listFilters.source = e.target.value; setSource(e.target.value); }}
              >
                <option value="">{t("All sources")}</option>
                {settings.leadSources.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>

              <select
                id="cTemp"
                aria-label={t("Filter by temperature")}
                value={temp}
                onChange={(e) => { listFilters.temp = e.target.value; setTemp(e.target.value); }}
              >
                <option value="">{t("All temps")}</option>
                {["Hot", "Warm", "Cold"].map((tp) => (
                  <option key={tp} value={tp}>
                    {t(tp)}
                  </option>
                ))}
              </select>

              {ownersShown && (
                <select
                  id="cOwner"
                  aria-label={t("Filter by who owns the lead")}
                  value={owner}
                  onChange={(e) => {
                    setOwner(e.target.value);
                    setSelectedIds([]);
                  }}
                >
                  <option value="">{t("All leads")}</option>
                  <option value="mine">{t("My leads")}</option>
                  <option value="unassigned">{t("Nobody owns yet")}</option>
                </select>
              )}

              <select
                class="contacts-sort-mobile"
                aria-label={t("Sort by")}
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="name-asc">{t("Name (A–Z)")}</option>
                <option value="name-desc">{t("Name (Z–A)")}</option>
                <option value="stage-asc">{t("Stage (A–Z)")}</option>
                <option value="stage-desc">{t("Stage (Z–A)")}</option>
                <option value="temp-desc">{t("Temp (Hot first)")}</option>
                <option value="temp-asc">{t("Temp (Cold first)")}</option>
                <option value="followup-asc">{t("Follow-up (soonest)")}</option>
                <option value="followup-desc">{t("Follow-up (latest)")}</option>
              </select>
            </div>

            {showClear && (
              <button
                type="button"
                class="btn-text-clear"
                onClick={() => {
                  setSearch("");
                  if (!pastOnly) setStage("");
                  setSource("");
                  setTemp("");
                }}
              >
                {t("Clear")}
              </button>
            )}
          </div>

          <div class="contacts-toolbar-right">
            <span class="toolbar-count">{countLabel}</span>
          </div>
        </div>

        <div class="card-body zero">
          {!filtered.length ? (
            pastOnly && all.length === 0 ? (
              <div class="empty">
                <h3>{t("No past clients yet")}</h3>
                <p>
                  {t("Contacts with the Past Client stage appear here. Update a contact using the existing contact form.")}
                </p>
              </div>
            ) : all.length === 0 ? (
              <EmptyState
                icon={<Icon name="users" />}
                title={t("No contacts yet")}
                description={t(
                  "Import leads from a file or Google Sheets, or add your first contact manually. Leads, past clients, and referral partners all belong here.",
                )}
                exampleLabel={t("Example")}
                example={(
                  <>
                    <strong>{t("Sarah Khan")}</strong>
                    <span>{t("Buyer · New Lead")}</span>
                  </>
                )}
                action={(
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                  <button type="button" class="btn btn-primary" onClick={() => openContactModal(null)}>
                    {t("Add Your First Contact")}
                  </button>
                  <button type="button" class="btn btn-ghost" onClick={openFileImport}>
                    {t("Import from file")}
                  </button>
                  <button
                    type="button"
                    class="btn btn-ghost"
                    onClick={() => window.App.app.navigate("/settings/google-sheets")}
                  >
                    {t("Import from Google Sheets")}
                  </button>
                </div>
                )}
              />
            ) : (
              <div class="empty">
                <h3>{t("No matches")}</h3>
                <p>{t("Try clearing filters or adjusting your search.")}</p>
              </div>
            )
          ) : (
            <>
              {(
                <div
                  class="filter-bar"
                  data-bulk-bar
                  style={{ display: activeSelection.length > 0 ? "" : "none" }}
                >
                  <strong data-bulk-count>{activeSelection.length} selected</strong>
                  {assignAllowed && (<>
                  <select
                    ref={bulkSelectRef}
                    id="cBulkMember"
                    aria-label={t("Give the selected leads to")}
                    value={bulkMember}
                    onChange={(e) => setBulkMember(e.target.value)}
                  >
                    <option value="">{t("Choose a person…")}</option>
                    <option value="__none__">{t("Nobody — put them back in the pool")}</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    id="cBulkAssign"
                    class="btn btn-sm btn-primary"
                    disabled={bulkBusy}
                    onClick={handleBulkAssign}
                  >
                    {t("Hand over")}
                  </button>
                  </>)}
                  <button
                    type="button"
                    id="cBulkDelete"
                    class="btn btn-sm btn-danger"
                    disabled={bulkBusy}
                    onClick={handleBulkDelete}
                  >
                    {t("Delete selected")}
                  </button>
                  <button type="button" class="btn btn-sm" onClick={() => setSelectedIds([])}>
                    {t("Clear selection")}
                  </button>
                </div>
              )}

              <div class="table-wrap table-wrap-mobile-cards">
                <table class="tbl tbl-responsive tbl-mobile-cards contacts-mobile-cards">
                  <thead>
                    <tr>
                      {(
                        <th class="actions">
                          <input
                            id="cSelectAll"
                            type="checkbox"
                            aria-label={t("Select every lead shown")}
                            checked={filtered.length > 0 && activeSelection.length === filtered.length}
                            onChange={(e) =>
                              setSelectedIds(e.target.checked ? filtered.map((c) => c.id) : [])
                            }
                          />
                        </th>
                      )}
                      <SortHeader col="name" label="Name" />
                      {ownersShown && <th>{t("Belongs to")}</th>}
                      <th>{t("Role")}</th>
                      <SortHeader col="stage" label="Stage" />
                      <SortHeader col="temp" label="Temp" />
                      <SortHeader col="followup" label="Next Follow-up" />
                      <th>{t("Source")}</th>
                      <th>{t("Phone")}</th>
                      <th class="actions">&nbsp;</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((c) => {
                      const rawPhone = c.phone ? String(c.phone) : "";
                      const tel = rawPhone.replace(/[^0-9+]/g, "");
                      return (
                        <tr
                          key={c.id}
                          class="clickable"
                          data-id={c.id}
                          onClick={(e) => {
                            if (e.target.closest("button, a, input, select, label")) return;
                            window.App.app.navigate(`/contacts/${c.id}`);
                          }}
                        >
                          {(
                            <td class="actions" data-label="">
                              <input
                                type="checkbox"
                                class="c-pick"
                                data-pick={c.id}
                                checked={activeSelection.includes(c.id)}
                                aria-label={`Select ${c.name || "this lead"}`}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedIds((prev) => (prev.includes(c.id) ? prev : [...prev, c.id]));
                                  } else {
                                    setSelectedIds((prev) => prev.filter((x) => x !== c.id));
                                  }
                                }}
                              />
                            </td>
                          )}
                          <td data-label={t("Name")} class="primary-cell">
                            <a href={`#/contacts/${c.id}`} class="link">
                              {c.name || t("(unnamed)")}
                            </a>
                          </td>
                          {ownersShown && (
                            <td data-label={t("Belongs to")}>
                              <OwnerCell contact={c} />
                            </td>
                          )}
                          <td data-label={t("Role")}>{c.role || "—"}</td>
                          <td data-label={t("Stage")}>
                            <StagePill stage={c.stage} />
                          </td>
                          <td data-label={t("Temp")}>
                            <TempBadge temp={c.temperature} />
                          </td>
                          <td data-label={t("Next Follow-up")}>
                            <FollowUpCell contact={c} />
                          </td>
                          <td data-label={t("Source")}>{c.source || "—"}</td>
                          <td data-label={t("Phone")}>
                            {rawPhone && tel ? (
                              <a href={`tel:${tel}`} class="link">
                                {rawPhone}
                              </a>
                            ) : (
                              rawPhone || "—"
                            )}
                          </td>
                          <td class="actions" data-label="">
                            {c.email && (
                              <a
                                href={`mailto:${c.email}`}
                                class="btn btn-sm mobile-card-action"
                                aria-label={`${t("Email")} ${c.name || ""}`.trim()}
                              >
                                {t("Email")}
                              </a>
                            )}{" "}
                            {!c.assignedToId && claimAllowed && (
                              <button
                                type="button"
                                class="btn btn-sm"
                                data-claim={c.id}
                                onClick={(e) => handleClaim(e, c.id)}
                              >
                                {t("Claim")}
                              </button>
                            )}{" "}
                            <button
                              type="button"
                              class="btn btn-sm"
                              data-edit={c.id}
                              aria-label={`${t("Edit")} ${c.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                openContactModal(c.id);
                              }}
                            >
                              {t("Edit")}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Contact Detail View ────────────────────────────────────────────────────── */
function ContactDetailView({ id }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const U = () => window.App.util;
  const D = () => window.App.derived;
  const C = () => window.App.commission;

  const [loading, setLoading] = useState(false);
  const [emailStatus, setEmailStatus] = useState(undefined); // undefined=loading, null=hidden, object=ready, "error"
  const [emailBusy, setEmailBusy] = useState(false);
  const [, setVersion] = useState(0);
  const oneTapRef = useRef(null);

  const reload = useCallback(async () => {
    await S().ensureLoaded(DETAIL_DEPS);
    setVersion((v) => v + 1);
  }, []);

  const loadEmailStatus = useCallback(async () => {
    const runtime = S().automationRuntime;
    if (!runtime || typeof runtime.contactEmailStatus !== "function") {
      setEmailStatus(null);
      return;
    }
    try {
      const res = await runtime.contactEmailStatus(id);
      setEmailStatus(res || null);
    } catch {
      setEmailStatus("error");
    }
  }, [id]);

  useEffect(() => {
    let alive = true;
    S()
      .ensureLoaded(DETAIL_DEPS)
      .then(() => {
        if (alive) setLoading(false);
      });
    loadEmailStatus();
    return () => {
      alive = false;
    };
  }, [id, loadEmailStatus]);

  const state = S().getState();
  const contact = !loading ? state.contacts.find((c) => c.id === id) : null;

  useEffect(() => {
    if (loading) return;
    if (!contact) {
      window.App.app.setBreadcrumbs([
        { get label() { return window.App.i18n.t("Contacts"); }, route: "/contacts" },
        { get label() { return window.App.i18n.t("Not Found"); } },
      ]);
      window.App.app.setTopActions("");
      return;
    }
    window.App.app.setBreadcrumbs([
      { get label() { return window.App.i18n.t("Contacts"); }, route: "/contacts" },
      { label: contact.name || "(unnamed)" },
    ]);
    window.App.app.setTopActions(
      window.App.i18n.html`
        <button class="btn" id="editContactBtn">${window.App.i18n.value(() => window.App.app.icon("edit"))} Edit</button>
        <button class="btn btn-danger" id="deleteContactBtn">${window.App.i18n.value(() => window.App.app.icon("trash"))} Delete</button>
      `,
    );
    const editBtn = document.getElementById("editContactBtn");
    const delBtn = document.getElementById("deleteContactBtn");
    if (editBtn) editBtn.onclick = () => openContactModal(id);
    if (delBtn) delBtn.onclick = () => openDeleteContactConfirm(id);
  }, [loading, contact, id]);

  useEffect(() => {
    if (!contact || !oneTapRef.current || !window.App.followUp) return;
    window.App.followUp.wireBar(oneTapRef.current, {
      onLogged: () => reload(),
    });
  }, [contact, reload]);

  if (loading) return <LoadingState />;

  if (!contact) {
    return (
      <div class="empty">
        <h3>{t("Contact not found")}</h3>
        <p>{t("This contact may have been deleted or the link is out of date.")}</p>
        <a href="#/contacts" class="btn btn-primary">
          {t("Back to Contacts")}
        </a>
      </div>
    );
  }

  const fuStatus = D().contactFollowUpStatus(contact);
  const relatedProperties = state.properties.filter((p) => p.contactId === id);
  const relatedDeals = state.deals.filter((d) => d.contactId === id);
  const relatedActivities = state.activities
    .filter((a) => a.contactId === id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const relatedTasks = state.tasks.filter((task) => task.contactId === id);
  const relatedShowings = state.showings
    .filter((sh) => sh.contactId === id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const relatedReferralsA = state.referrals.filter((r) => r.referrerId === id);
  const relatedReferralsB = state.referrals.filter((r) => r.referredContactId === id);
  const openTasks = relatedTasks.filter((task) => task.status !== "Completed");
  const doneTasks = relatedTasks.filter((task) => task.status === "Completed");

  async function openAddToPlanModal() {
    const canQuery = S().automationRules && typeof S().automationRules.list === "function";
    const canAdd = S().automationRuntime && typeof S().automationRuntime.manualEnroll === "function";
    if (!canQuery || !canAdd) {
      window.App.app.navigate("/automation");
      return;
    }
    let manualRules = [];
    try {
      const rules = await S().automationRules.list();
      // A plan this contact is already on cannot be started again
      // (the server rejects it as a duplicate), so it is not offered.
      const openRuleIds = new Set(
        (emailStatus && Array.isArray(emailStatus.enrollments) ? emailStatus.enrollments : [])
          .filter((e) => e.status === "active" || e.status === "paused")
          .map((e) => e.ruleId),
      );
      manualRules = (Array.isArray(rules) ? rules : []).filter(
        (r) => r && r.status === "active" && r.trigger_type === "manual" && !openRuleIds.has(r.id),
      );
    } catch (err) {
      window.App.app.toast((err && err.message) || t("Could not load Follow-up Plans."), "danger");
      return;
    }
    if (!manualRules.length) {
      openPreactModal({
        title: t("Add to a Follow-up Plan"),
        renderContent: (h) => (
          <>
            <div class="modal-body">
              <p class="form-help">
                {t("No active manual Follow-up Plans yet. Create or activate a manual plan in Follow-up Plans first.")}
              </p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn" onClick={() => h.close()}>
                {t("Close")}
              </button>
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => {
                  h.close();
                  window.App.app.navigate("/automation");
                }}
              >
                {t("Open Follow-up Plans")}
              </button>
            </div>
          </>
        ),
      });
      return;
    }
    if (!contact.email) {
      openPreactModal({
        title: t("Add to a Follow-up Plan"),
        renderContent: (h) => (
          <>
            <div class="modal-body">
              <p class="form-help">
                {t("Add an email address to this contact first before starting an email follow-up plan.")}
              </p>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn" onClick={() => h.close()}>
                {t("Close")}
              </button>
            </div>
          </>
        ),
      });
      return;
    }

    openPreactModal({
      title: t("Add to a Follow-up Plan"),
      renderContent: (h) => {
        let picked = manualRules[0].id;
        return (
          <>
            <div class="modal-body">
              <p class="form-help">
                Start an active Follow-up Plan for {contact.name || contact.email}.
              </p>
              {emailStatus &&
                Array.isArray(emailStatus.enrollments) &&
                emailStatus.enrollments.some((e) => e.status === "active" || e.status === "paused") && (
                  <p class="form-help">
                    {t("This starts the new plan. The current plan keeps running.")}
                  </p>
                )}
              <label class="field full">
                <span>{t("Choose a Follow-up Plan")}</span>
                <select id="cManualPlanSelect" onChange={(e) => { picked = e.target.value; }}>
                  {manualRules.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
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
                data-role="confirm"
                onClick={(ev) => {
                  const btn = ev.currentTarget;
                  if (btn.disabled) return;
                  const selEl = document.getElementById("cManualPlanSelect");
                  const chosenId = (selEl && selEl.value) || picked;
                  const chosenPlan = manualRules.find((rule) => rule.id === chosenId);
                  window.App.app.confirmDialog(
                    {
                      title: `${t("Start")} “${chosenPlan ? chosenPlan.name : t("Follow-up Plan")}”?`,
                      message: `${contact.name || contact.email} ${t("will be enrolled. This plan may send automated emails and create tasks on its schedule. Continue only if this contact expects these messages.")}`,
                      okLabel: t("Start Plan"),
                    },
                    async () => {
                      btn.disabled = true;
                      try {
                        await S().automationRuntime.manualEnroll(chosenId, contact.id);
                        window.App.app.toast(t("Contact added to the follow-up plan."), "success");
                        h.close();
                        loadEmailStatus();
                      } catch (err) {
                        window.App.app.toast((err && err.message) || t("Could not add contact to plan."), "danger");
                        btn.disabled = false;
                      }
                    },
                  );
                }}
              >
                {t("Start Plan")}
              </button>
            </div>
          </>
        );
      },
    });
  }

  function confirmEmailStatusAction(kind) {
    const isReply = kind === "replied";
    window.App.app.confirmDialog(
      {
        title: isReply ? "Mark as replied?" : "Mark as unsubscribed?",
        message: isReply
          ? "Automations set to stop when a contact replies will stop for this contact. This is noted on their timeline and can't be undone from here."
          : "This contact won't receive any more follow-up emails, and automations set to stop on unsubscribe will stop. This is noted on their timeline and can't be undone from here.",
        okLabel: isReply ? "Mark as replied" : "Mark as unsubscribed",
        danger: !isReply,
      },
      async () => {
        if (emailBusy) return;
        setEmailBusy(true);
        try {
          if (isReply) await S().automationRuntime.markReplied(id);
          else await S().automationRuntime.markUnsubscribed(id);
          window.App.app.toast(isReply ? t("Marked as replied.") : t("Marked as unsubscribed."), "success");
          await loadEmailStatus();
        } catch (err) {
          const code = err && err.code;
          const known = {
            try_again: "Something went wrong. Please try again.",
            contact_not_found: "This contact no longer exists.",
            request_ambiguous: "We couldn't confirm that was saved. Refresh the page to check before trying again.",
          };
          window.App.app.toast(
            Object.prototype.hasOwnProperty.call(known, code) ? known[code] : t("That couldn't be saved. Please try again."),
            "danger",
          );
        } finally {
          setEmailBusy(false);
        }
      },
    );
  }

  const dash = <span style={{ color: "var(--text-soft)" }}>—</span>;

  return (
    <div>
      <div dangerouslySetInnerHTML={{ __html: window.App.app.backLink("/contacts", "Contacts") }} />

      <div class="detail-grid contact-detail-grid">
        <div class="col">
          {/* Hero */}
          <div class="card contact-profile-card">
            <div class="profile-hero contact-profile-hero">
              <div class="avatar">{avatarInitials(contact.name)}</div>
              <div class="contact-profile-copy">
                <div class="name">{contact.name || t("(unnamed)")}</div>
                <div class="subline">
                  <span>{contact.role || "—"}</span>
                  <StagePill stage={contact.stage} />
                  <TempBadge temp={contact.temperature} />
                </div>
              </div>
              <div
                class="contact-channel-actions"
                ref={oneTapRef}
                dangerouslySetInnerHTML={{
                  __html: window.App.followUp ? window.App.followUp.barHtml(contact) : "",
                }}
              />
              <p class="form-help contact-channel-help">
                {t("Calls and messages open your own app. Logging an action records it in the timeline.")}
              </p>
            </div>

            <div class="card-body">
              <div class="meta contact-primary-meta">
                <div>
                  <div class="k">{t("Email")}</div>
                  <div class="v">{contact.email || dash}</div>
                </div>
                <div>
                  <div class="k">{t("Phone")}</div>
                  <div class="v">{contact.phone || dash}</div>
                </div>
                <div>
                  <div class="k">{t("Budget")}</div>
                  <div class="v">
                    {contact.budget ? U().formatCurrency(contact.budget, state.settings.currency) : dash}
                  </div>
                </div>
                <div>
                  <div class="k">{t("Preferred Area")}</div>
                  <div class="v">{contact.preferredArea || dash}</div>
                </div>
              </div>

              <details class="contact-more-details">
                <summary>{t("More details")}</summary>
                <div class="meta">
                  <div>
                    <div class="k">{t("Birthday")}</div>
                    <div class="v">{contact.birthday ? U().formatDate(contact.birthday) : dash}</div>
                  </div>
                  <div>
                    <div class="k">{t("Home purchase")}</div>
                    <div class="v">{contact.homePurchaseDate ? U().formatDate(contact.homePurchaseDate) : dash}</div>
                  </div>
                  <div>
                    <div class="k">{t("Source")}</div>
                    <div class="v">{contact.source || dash}</div>
                  </div>
                  <div>
                    <div class="k">{t("Assigned Agent")}</div>
                    <div class="v">{contact.assignedAgent || dash}</div>
                  </div>
                  {showsOwners() && (
                    <div>
                      <div class="k">{t("Belongs to")}</div>
                      <div class="v">
                        {canAssign() ? (
                          <select
                            aria-label={t("Who this lead belongs to")}
                            value={contact.assignedToId || ""}
                            onChange={async (e) => {
                              const next = e.target.value || null;
                              try {
                                await S().contacts.update(contact.id, { assignedToId: next });
                                window.App.app.toast(
                                  next
                                    ? `${t("Handed over to ")}${memberNameById(next) || "them"}.`
                                    : t("Back in the pool."),
                                  "success",
                                );
                                reload();
                              } catch {
                                window.App.app.toast(t("Could not change who this belongs to."), "danger");
                              }
                            }}
                          >
                            <option value="">{t("Nobody yet")}</option>
                            {assignableMembers().map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        ) : !contact.assignedToId && canClaim() ? (
                          <>
                            <OwnerCell contact={contact} />{" "}
                            <button
                              type="button"
                              class="btn btn-sm"
                              onClick={async () => {
                                const me = window.App.workspace ? window.App.workspace.teamMemberId() : null;
                                if (!me) {
                                  window.App.app.toast(
                                    t("Your own team record is missing, so this cannot be claimed."),
                                    "danger",
                                  );
                                  return;
                                }
                                try {
                                  await S().contacts.update(contact.id, { assignedToId: me });
                                  window.App.app.toast(t("This lead is yours."), "success");
                                  reload();
                                } catch {
                                  window.App.app.toast(
                                    t("Somebody else may have taken it. Refresh to see."),
                                    "danger",
                                  );
                                }
                              }}
                            >
                              {t("Claim this lead")}
                            </button>
                          </>
                        ) : (
                          <OwnerCell contact={contact} />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </details>
            </div>
          </div>

          {/* Activity Timeline */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("History")}</div>
              <span class="badge badge-neutral">{relatedActivities.length}</span>
            </div>
            <div class="card-body zero">
              {relatedActivities.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t('No activities logged yet. Use "Log Activity" to record calls, emails, meetings, and notes.')}</p>
                </div>
              ) : (
                relatedActivities.slice(0, 10).map((a) => (
                  <div key={a.id} class="item-row">
                    <div class="icon-slot">{activityIcon(a.type)}</div>
                    <div class="body">
                      <div class="title">
                        {a.subject || a.type}{" "}
                        <span style={{ fontWeight: 500, color: "var(--text-muted)", fontSize: "var(--font-size-xs)" }}>
                          · {a.type}
                        </span>
                      </div>
                      {a.notes && <div class="sub">{U().truncate(a.notes, 120)}</div>}
                    </div>
                    <div class="meta-right">
                      {a.date ? U().relativeDayLabel(a.date.slice(0, 10)) : "—"}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <details class="card contact-related-records">
            <summary>
              <span>{t("Related")}</span>
              <span class="contact-related-counts">
                {t("Deals")} {relatedDeals.length} · {t("Properties")} {relatedProperties.length} · {t("Showings")} {relatedShowings.length}
              </span>
            </summary>
            <div class="contact-related-content">
          {/* Related Deals */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Related Deals")}</div>
              <span class="badge badge-neutral">{relatedDeals.length}</span>
            </div>
            <div class="card-body zero">
              {relatedDeals.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No deals for this contact yet.")}</p>
                </div>
              ) : (
                relatedDeals.map((d) => {
                  const p = d.propertyId ? state.properties.find((x) => x.id === d.propertyId) : null;
                  const net = C().netGCI(d);
                  const cur = state.settings.currency;
                  return (
                    <div key={d.id} class="item-row">
                      <div class="icon-slot">
                        <Icon name="dollar" />
                      </div>
                      <div class="body">
                        <div class="title">{d.name}</div>
                        <div class="sub">
                          {d.stage} · {d.side} side{p ? ` · ${p.address}` : ""}
                          {d.closeDate ? ` · Close ${U().formatDate(d.closeDate)}` : ""}
                        </div>
                      </div>
                      <div class="meta-right">
                        <div style={{ fontWeight: 600, color: "var(--text)" }}>
                          {U().formatCurrency(d.salePrice, cur)}
                        </div>
                        <div style={{ fontSize: "var(--font-size-xs)" }}>
                          Net {U().formatCurrency(net, cur)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Related Properties */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Related Properties")}</div>
              <span class="badge badge-neutral">{relatedProperties.length}</span>
            </div>
            <div class="card-body zero">
              {relatedProperties.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No properties linked to this contact.")}</p>
                </div>
              ) : (
                relatedProperties.map((p) => (
                  <div
                    key={p.id}
                    class="item-row clickable"
                    onClick={() => {
                      window.location.hash = `#/properties/${p.id}`;
                    }}
                  >
                    <div class="icon-slot">
                      <Icon name="home" />
                    </div>
                    <div class="body">
                      <div class="title">
                        {p.address}{" "}
                        {p.mls && (
                          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--text-soft)", fontWeight: 500 }}>
                            {p.mls}
                          </span>
                        )}
                      </div>
                      <div class="sub">
                        {p.status}
                        {p.beds ? ` · ${p.beds}bd` : ""}
                        {p.baths ? `/${p.baths}ba` : ""}
                        {p.sqft ? ` · ${p.sqft.toLocaleString()} sqft` : ""}
                      </div>
                    </div>
                    <div class="meta-right">
                      <div style={{ fontWeight: 600, color: "var(--text)" }}>
                        {p.listPrice ? U().formatCurrency(p.listPrice, state.settings.currency) : "—"}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Showings */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Showings")}</div>
              <span class="badge badge-neutral">{relatedShowings.length}</span>
            </div>
            <div class="card-body zero">
              {relatedShowings.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No showings scheduled.")}</p>
                </div>
              ) : (
                relatedShowings.map((sh) => {
                  const p = sh.propertyId ? state.properties.find((x) => x.id === sh.propertyId) : null;
                  return (
                    <div key={sh.id} class="item-row">
                      <div class="icon-slot">
                        <Icon name="home" />
                      </div>
                      <div class="body">
                        <div class="title">{p ? p.address : t("Property removed")}</div>
                        <div class="sub">
                          {U().formatDate(sh.date)} · {sh.startTime || ""} · {sh.status}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Referrals */}
          {relatedReferralsA.length + relatedReferralsB.length > 0 && (
            <div class="card">
              <div class="card-header">
                <div class="card-title">{t("Referrals")}</div>
                <span class="badge badge-neutral">
                  {relatedReferralsA.length + relatedReferralsB.length}
                </span>
              </div>
              <div class="card-body zero">
                {relatedReferralsA.map((r) => {
                  const to = state.contacts.find((x) => x.id === r.referredContactId);
                  return (
                    <div key={r.id} class="item-row">
                      <div class="icon-slot">
                        <Icon name="share" />
                      </div>
                      <div class="body">
                        <div class="title">Referred {to ? to.name : t("someone")}</div>
                        <div class="sub">
                          {U().formatDate(r.date)} · {r.status}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {relatedReferralsB.map((r) => {
                  const from = state.contacts.find((x) => x.id === r.referrerId);
                  return (
                    <div key={r.id} class="item-row">
                      <div class="icon-slot">
                        <Icon name="share" />
                      </div>
                      <div class="body">
                        <div class="title">Referred by {from ? from.name : t("someone")}</div>
                        <div class="sub">
                          {U().formatDate(r.date)} · {r.status}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
            </div>
          </details>
        </div>

        <div class="col">
          {/* ONE follow-up panel: plan status, choose/change plan,
              reminder date and email status together. Enrollment data
              comes from automationRuntime.contactEmailStatus (see
              getContactEmailStatus in data-service.js), which now
              loads the contact's enrollments — before that an
              enrolled contact still showed only "choose a plan". */}
          <div class="card contact-plan-card" id="contactEmailStatusCard" data-followup-panel>
            <div class="card-header">
              <div class="card-title">{t("Follow-up")}</div>
            </div>
            <div class="card-body" aria-live="polite">
              {(() => {
                const enrollments =
                  emailStatus && Array.isArray(emailStatus.enrollments) ? emailStatus.enrollments : [];
                const openEnrollments = enrollments.filter(
                  (e) => e.status === "active" || e.status === "paused",
                );
                const shownEnrollments = openEnrollments.length ? openEnrollments : enrollments.slice(0, 1);
                const emailReady = emailStatus && emailStatus !== "error";
                const blockedFromPlan = Boolean(
                  emailReady &&
                    (emailStatus.replyDetectedAt ||
                      emailStatus.unsubscribeDetectedAt ||
                      emailStatus.emailBlocked ||
                      emailStatus.emailOptedOut),
                );
                return (
                  <>
                    {emailStatus === undefined ? (
                      <p class="form-help" style={{ margin: 0 }}>
                        {t("Loading…")}
                      </p>
                    ) : emailStatus === "error" ? (
                      <p class="form-help" style={{ margin: 0 }}>
                        {t("Email status could not be loaded right now.")}
                      </p>
                    ) : shownEnrollments.length ? (
                      shownEnrollments.map((enrollment) => (
                        <div key={enrollment.id} class="contact-plan-status" data-plan-status={enrollment.status}>
                          <div class="contact-plan-status-head">
                            <strong>{enrollment.planName || t("Follow-up plan")}</strong>
                            <span class="badge badge-neutral">
                              <span class="dot" />
                              {t(ENROLLMENT_STATUS_LABELS[enrollment.status] || "Stopped")}
                            </span>
                          </div>
                          <div class="form-help">
                            {enrollment.currentStepOrder > 0
                              ? t("Step {0} completed", enrollment.currentStepOrder)
                              : t("No step completed yet")}
                            {" · "}
                            {enrollment.status === "active" || enrollment.status === "paused"
                              ? enrollment.nextEmailAt
                                ? t("Next email: {0}", shortDateTime(enrollment.nextEmailAt))
                                : t("No email scheduled")
                              : enrollment.completedAt
                                ? t("Completed {0}", shortDate(enrollment.completedAt))
                                : enrollment.stoppedAt
                                  ? t("Stopped {0}", shortDate(enrollment.stoppedAt))
                                  : t("No email scheduled")}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div class="contact-plan-status" data-plan-status="none">
                        <strong>{t("No plan yet")}</strong>
                        <div class="form-help">
                          {t("Choose a plan to enroll this contact. It may send scheduled emails and create tasks.")}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      class="btn btn-primary btn-block"
                      data-role="add-to-plan"
                      disabled={!contact.email || emailBusy || !emailReady || blockedFromPlan}
                      onClick={openAddToPlanModal}
                    >
                      {openEnrollments.length ? t("Change plan") : t("Choose a follow-up plan")}
                    </button>
                    {!contact.email && (
                      <p class="form-help contact-plan-note">{t("Add an email address before enrolling.")}</p>
                    )}

                    <div class="contact-reminder-row">
                      <div>
                        <strong>{t("Reminder")}</strong>
                        <div class="form-help">
                          {contact.nextFollowUp
                            ? `${fuStatus.status === "overdue" ? t("Follow-up overdue") : fuStatus.status === "due-today" ? t("Follow-up due today") : t("Follow-up scheduled")} · ${U().formatDate(contact.nextFollowUp)}`
                            : t("No reminder set. This sets a reminder only. It does not send an email.")}
                        </div>
                      </div>
                      <button type="button" class="btn btn-sm" onClick={() => openFollowUpDateModal(id)}>
                        {contact.nextFollowUp ? t("Change date") : t("Set follow-up date")}
                      </button>
                    </div>

                    {emailReady && (
                      <>
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                          {!emailStatus.replyDetectedAt &&
                            !emailStatus.unsubscribeDetectedAt &&
                            !emailStatus.emailBlocked &&
                            !emailStatus.emailOptedOut &&
                            (openEnrollments.length > 0 || emailStatus.hasSentFollowupEmail) && (
                              <p class="form-help" style={{ margin: 0 }}>
                                {t("Follow-up emails can be sent to this contact.")}
                              </p>
                            )}
                          {emailStatus.replyDetectedAt && (
                            <div>
                              <span class="badge badge-neutral">
                                <span class="dot" />
                                {t("Contact replied")}
                              </span>{" "}
                              <span class="form-help">on {shortDate(emailStatus.replyDetectedAt)}</span>
                            </div>
                          )}
                          {emailStatus.unsubscribeDetectedAt && (
                            <div>
                              <span class="badge badge-neutral">
                                <span class="dot" />
                                {t("Contact unsubscribed")}
                              </span>{" "}
                              <span class="form-help">
                                {Object.prototype.hasOwnProperty.call(UNSUBSCRIBE_HOW, emailStatus.optOutSource)
                                  ? `${UNSUBSCRIBE_HOW[emailStatus.optOutSource]} `
                                  : ""}
                                on {shortDate(emailStatus.unsubscribeDetectedAt)}
                              </span>
                            </div>
                          )}
                          {emailStatus.emailBlocked ? (
                            <div>
                              <span class="badge badge-warning">
                                <span class="dot" />
                                {t("Email blocked")}
                              </span>{" "}
                              <span class="form-help">
                                because{" "}
                                {Object.prototype.hasOwnProperty.call(BLOCK_REASON_LABELS, emailStatus.blockedReason)
                                  ? BLOCK_REASON_LABELS[emailStatus.blockedReason]
                                  : BLOCK_REASON_LABELS.manual}
                                .
                              </span>
                            </div>
                          ) : (
                            emailStatus.emailOptedOut &&
                            !emailStatus.unsubscribeDetectedAt && (
                              <div>
                                <span class="badge badge-warning">
                                  <span class="dot" />
                                  {t("Email blocked")}
                                </span>{" "}
                                <span class="form-help">because the contact opted out of email.</span>
                              </div>
                            )
                          )}
                        </div>
                        {/* Only once a follow-up email has actually been
                            sent is there anything to reply to or
                            unsubscribe from. */}
                        {emailStatus.hasSentFollowupEmail &&
                          (!emailStatus.replyDetectedAt || !emailStatus.unsubscribeDetectedAt) && (
                            <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "14px" }}>
                              {!emailStatus.replyDetectedAt && (
                                <button
                                  type="button"
                                  class="btn btn-block"
                                  data-role="mark-replied"
                                  disabled={emailBusy}
                                  onClick={() => confirmEmailStatusAction("replied")}
                                >
                                  {t("Mark as replied")}
                                </button>
                              )}
                              {!emailStatus.unsubscribeDetectedAt && (
                                <button
                                  type="button"
                                  class="btn btn-block"
                                  data-role="mark-unsubscribed"
                                  disabled={emailBusy}
                                  onClick={() => confirmEmailStatusAction("unsubscribed")}
                                >
                                  {t("Mark as unsubscribed")}
                                </button>
                              )}
                            </div>
                          )}
                      </>
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          <Card title={t("Summary")} className="contact-summary-card">
            <div class="contact-summary-row">
              <span>{t("Last contact")}</span>
              <strong>{contact.lastContact ? U().formatDate(contact.lastContact) : t("Not recorded")}</strong>
            </div>
            <div class="contact-summary-row">
              <span>{t("Related deals")}</span>
              <strong>{relatedDeals.length}</strong>
            </div>
            <button
              type="button"
              class="btn btn-block"
              onClick={() => {
                const side = contact.role === "Seller" ? "Seller" : "Buyer";
                window.App.pages.deals.openDealModal(null, {
                  contactId: id,
                  side,
                  name: `${contact.name} — New Deal`,
                });
              }}
            >
              <Icon name="plus" /> {t("Create Deal")}
            </button>
          </Card>

          {/* Related Tasks */}
          <div class="card">
            <div class="card-header">
              <div class="card-title">{t("Tasks")}</div>
              <span class="badge badge-neutral">
                {openTasks.length} open · {doneTasks.length} done
              </span>
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => openTaskModal({ contactId: id })}
              >
                <Icon name="plus" /> {t("Add task")}
              </button>
            </div>
            <div class="card-body zero">
              {relatedTasks.length === 0 ? (
                <div class="empty" style={{ padding: "var(--empty-padding)" }}>
                  <p>{t("No tasks yet.")}</p>
                </div>
              ) : (
                relatedTasks.map((task) => {
                  const overdue =
                    task.dueDate && task.dueDate < U().todayISO() && task.status !== "Completed";
                  return (
                    <div key={task.id} class="item-row">
                      <div
                        class="icon-slot"
                        style={{
                          background:
                            task.status === "Completed" ? "var(--success-soft)" : "var(--accent-soft)",
                          color: task.status === "Completed" ? "var(--success)" : "var(--accent)",
                        }}
                      >
                        <Icon name="check" />
                      </div>
                      <div class="body">
                        <div
                          class="title"
                          style={
                            task.status === "Completed"
                              ? { textDecoration: "line-through", color: "var(--text-muted)" }
                              : undefined
                          }
                        >
                          {task.title}
                        </div>
                        <div class="sub">
                          {task.priority} priority · {task.status}
                          {task.dueDate ? ` · Due ${U().formatDate(task.dueDate)}` : ""}
                          {overdue && (
                            <>
                              {" "}
                              <span class="badge badge-overdue">{t("Overdue")}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <Card title={t("Notes")} className="contact-notes-card">
            {contact.notes ? (
              <div class="contact-notes-text">{contact.notes}</div>
            ) : (
              <p class="form-help" style={{ margin: 0 }}>
                {t("No notes yet. Edit this contact to add details worth remembering.")}
              </p>
            )}
          </Card>

          <details class="card contact-more-actions">
            <summary>{t("More actions")}</summary>
            <div class="contact-more-actions-list">
              <button type="button" class="btn btn-block" onClick={() => openActivityModal({ contactId: id })}>
                <Icon name="plus" /> {t("Log Activity")}
              </button>
              <button type="button" class="btn btn-block" onClick={() => openShowingModal({ contactId: id })}>
                <Icon name="plus" /> {t("Schedule Showing")}
              </button>
              <button
                type="button"
                class="btn btn-block"
                onClick={() => window.App.pages.properties.openPropertyModal(null, { contactId: id })}
              >
                <Icon name="plus" /> {t("Add Property")}
              </button>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

async function renderList(container) {
  if (pastClientsOnly) pastClientsOnly = false;
  listFilters = allFilters;
  await window.App.store.ensureLoaded(["contacts", "teamMembers"]);
  mountPage(container, <ContactsListView key="all" pastOnly={false} container={container} />);
}

async function renderPastClients(container) {
  pastClientsOnly = true;
  listFilters = pastFilters;
  await window.App.store.ensureLoaded(["contacts", "teamMembers"]);
  mountPage(container, <ContactsListView key="past" pastOnly container={container} />);
}

function renderDetail(container, id) {
  mountPage(container, <ContactDetailView id={id} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.contacts = {
  showUnassigned,
  renderList,
  renderPastClients,
  renderDetail,
  openFileImport,
  openContactModal,
  openActivityModal,
  openTaskModal,
  openShowingModal,
  openFollowUpModal,
};
