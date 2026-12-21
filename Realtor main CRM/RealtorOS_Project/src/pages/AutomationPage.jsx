import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { EmptyState, Icon, LoadingState, PageHeader } from "../components/index.js";

const TRIGGER_LABELS = {
  new_lead: "New Lead",
  contact_created: "Contact Created",
  contact_status_changed: "Contact Status Changed",
  manual: "Manual",
  follow_up_due: "Follow-up date arrives",
  no_contact: "No contact for X days",
  status_stale: "Stuck in a status for X days",
  deal_stage_changed: "Deal moves to a stage",
  birthday: "Birthday",
  home_anniversary: "Home purchase anniversary",
};

const TRIGGER_CONFIG_TYPES = [
  "follow_up_due",
  "no_contact",
  "status_stale",
  "deal_stage_changed",
  "birthday",
  "home_anniversary",
];
const YEARLY_TRIGGER_TYPES = ["birthday", "home_anniversary"];
const DEAL_SIDES = ["Buyer", "Seller"];
const ACTION_LABELS = { send_email: "Send Email", wait: "Wait", create_task: "Create Task" };
const TASK_PRIORITIES = ["High", "Medium", "Low"];
const CONTACT_STATUS_OPTIONS = ["New Lead", "Qualified", "Nurturing", "Client", "Past Client", "Lost"];
const CONTACT_TYPE_OPTIONS = ["Buyer", "Seller", "Investor", "Referral Partner"];
const TEMPERATURE_OPTIONS = ["Hot", "Warm", "Cold"];

const RULE_STATUS_META = {
  draft:    { get label() { return window.App.i18n.t("Draft"); }, cls: "badge-neutral" },
  active:   { get label() { return window.App.i18n.t("Active"); }, cls: "badge-success" },
  paused:   { get label() { return window.App.i18n.t("Paused"); }, cls: "badge-warning" },
  archived: { get label() { return window.App.i18n.t("Archived"); }, cls: "badge-neutral" },
};

const ENROLLMENT_STATUS_META = {
  active:    { get label() { return window.App.i18n.t("Active"); }, cls: "badge-success" },
  paused:    { get label() { return window.App.i18n.t("Paused"); }, cls: "badge-warning" },
  completed: { get label() { return window.App.i18n.t("Completed"); }, cls: "badge-neutral" },
  stopped:   { get label() { return window.App.i18n.t("Stopped"); }, cls: "badge-neutral" },
  failed:    { get label() { return window.App.i18n.t("Failed"); }, cls: "badge-danger" },
};

const STOP_REASON_META = {
  reply:               { get label() { return window.App.i18n.t("Contact replied"); }, cls: "badge-neutral" },
  unsubscribe:         { get label() { return window.App.i18n.t("Contact unsubscribed"); }, cls: "badge-neutral" },
  complaint:           { get label() { return window.App.i18n.t("Contact reported spam"); }, cls: "badge-neutral" },
  bounce:              { get label() { return window.App.i18n.t("Email bounced"); }, cls: "badge-neutral" },
  suppression:         { get label() { return window.App.i18n.t("Email blocked"); }, cls: "badge-neutral" },
  rule_archived:       { get label() { return window.App.i18n.t("Plan archived"); }, cls: "badge-neutral" },
  contact_opted_out:   { get label() { return window.App.i18n.t("Contact opted out"); }, cls: "badge-neutral" },
  contact_suppressed:  { get label() { return window.App.i18n.t("Email blocked"); }, cls: "badge-neutral" },
  enrollment_inactive: { get label() { return window.App.i18n.t("Follow-up already stopped"); }, cls: "badge-neutral" },
  contact_not_found:   { get label() { return window.App.i18n.t("Contact deleted"); }, cls: "badge-neutral" },
  contact_ineligible:  { get label() { return window.App.i18n.t("Contact not eligible"); }, cls: "badge-neutral" },
};

const SKIP_REASON_META = {
  contact_unsubscribed: "Emails paused — contact unsubscribed",
  consent_revoked: "Emails paused — contact opted out of email",
  suppressed: "Email blocked for this address",
};

const STEP_TYPE_LABELS = { send_email: "Email", create_task: "Task", advance_enrollment: "Wait" };

const JOB_STATUS_META = {
  pending:    { get label() { return window.App.i18n.t("Pending"); }, cls: "badge-neutral" },
  processing: { get label() { return window.App.i18n.t("Processing"); }, cls: "badge-warning" },
  completed:  { get label() { return window.App.i18n.t("Completed"); }, cls: "badge-success" },
  failed:     { get label() { return window.App.i18n.t("Failed"); }, cls: "badge-danger" },
  cancelled:  { get label() { return window.App.i18n.t("Cancelled"); }, cls: "badge-neutral" },
};

function safeLookup(map, key) {
  if (typeof key !== "string") return null;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

function stepTypeLabel(type) {
  return safeLookup(STEP_TYPE_LABELS, type) || "Step";
}

function shortDate(value) {
  const d = value ? new Date(value) : null;
  if (!d || isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function stopReasonLabel(reason) {
  const meta = safeLookup(STOP_REASON_META, reason);
  if (meta) return meta.label;
  return reason ? String(reason) : "Stopped";
}

function stoppedSentence(e) {
  const when = shortDate(
    e.reply_detected_at && e.stop_reason === "reply"
      ? e.reply_detected_at
      : e.unsubscribe_detected_at && (e.stop_reason === "unsubscribe" || e.stop_reason === "complaint")
        ? e.unsubscribe_detected_at
        : e.stopped_at,
  );
  const phrase = {
    reply: "contact replied",
    unsubscribe: "contact unsubscribed",
    complaint: "contact reported spam",
    bounce: "email bounced",
    suppression: "email blocked",
    rule_archived: "plan archived",
  };
  const what = safeLookup(phrase, e.stop_reason) || stopReasonLabel(e.stop_reason).toLowerCase();
  return `Stopped — ${what}${when ? ` on ${when}` : ""}`;
}

function maskEmail(email) {
  if (typeof email !== "string" || !email || email.indexOf("@") === -1) return "—";
  const [localPart, domain] = email.split("@");
  const maskedLocal = localPart.length <= 1 ? `${localPart}•••` : `${localPart.slice(0, 1)}•••`;
  const domainDot = domain.indexOf(".");
  const maskedDomain = domainDot > 0 ? `•••${domain.slice(domainDot)}` : "•••";
  return `${maskedLocal}@${maskedDomain}`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

function hourText(hr) {
  const h = Number.isInteger(hr) ? hr : 8;
  const suffix = h < 12 ? "AM" : "PM";
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:00 ${suffix}`;
}

function triggerSummaryText(triggerType, config, timezone, audience) {
  const cfg = config || {};
  const tz = timezone || "UTC";
  const daily = ` checked daily at ${hourText(cfg.fire_hour)} (${tz}).`;
  let sentence = "";
  if (triggerType === "follow_up_due") {
    sentence = `Starts when a contact's follow-up date arrives,${daily}`;
  } else if (triggerType === "no_contact") {
    const d = Number.isInteger(cfg.days) ? cfg.days : null;
    sentence = d
      ? `Starts when a contact hasn't been contacted for ${d}${d === 1 ? " day," : " days,"}${daily}`
      : "Enter how many days of silence should start this plan.";
  } else if (triggerType === "status_stale") {
    const d = Number.isInteger(cfg.days) ? cfg.days : null;
    if (!d) {
      sentence = "Enter how many days in the same status should start this plan.";
    } else {
      const which =
        Array.isArray(cfg.statuses) && cfg.statuses.length ? ` in ${cfg.statuses.join(" or ")}` : "";
      sentence = `Starts when a contact has stayed${which} for ${d}${d === 1 ? " day," : " days,"}${daily}`;
    }
  } else if (triggerType === "birthday" || triggerType === "home_anniversary") {
    const before = Number.isInteger(cfg.days_before) ? cfg.days_before : 0;
    const what =
      triggerType === "birthday"
        ? "a contact's birthday"
        : "the anniversary of a contact buying their home";
    const when =
      before === 0 ? "on the day" : before === 1 ? "1 day before" : `${before} days before`;
    sentence =
      `Sends ${when} ${what}, at ${hourText(cfg.fire_hour)} (${tz}).` +
      (triggerType === "home_anniversary" ? " The purchase year itself is skipped." : "");
  } else if (triggerType === "deal_stage_changed") {
    const stage = cfg.to_stage ? `to ${cfg.to_stage}` : "to any stage";
    const side = cfg.side ? ` on a ${cfg.side.toLowerCase()} deal` : "";
    sentence = `Starts when a deal linked to a contact moves ${stage}${side}.`;
  } else if (triggerType === "manual") {
    sentence = "Starts only when you add someone to it yourself.";
  } else if (triggerType === "new_lead") {
    sentence = "Starts when a new contact is added with the status New Lead.";
  } else if (triggerType === "contact_created") {
    sentence = "Starts when a contact is added.";
  } else if (triggerType === "contact_status_changed") {
    sentence = "Starts when a contact's status changes to the status you picked.";
  }
  if (cfg.include_existing === true && TRIGGER_CONFIG_TYPES.includes(triggerType)) {
    sentence += " Contacts who already match will be included, up to your daily limit.";
  }
  if (audience && Array.isArray(audience.tags_any) && audience.tags_any.length) {
    sentence += ` Only contacts tagged ${audience.tags_any.join(" or ")}.`;
  }
  if (audience && Array.isArray(audience.type_in) && audience.type_in.length) {
    sentence += ` Only ${audience.type_in.join(" or ")} contacts.`;
  }
  if (audience && Array.isArray(audience.temperature_in) && audience.temperature_in.length) {
    sentence += ` Only contacts marked ${audience.temperature_in.join(" or ")}.`;
  }
  return sentence;
}

function activationErrorMessage(err) {
  const code = err && err.code;
  const known = {
    invalid_timezone: "Timezone must be a valid IANA timezone.",
    invalid_audience_filter: "Audience filter is invalid for this trigger type.",
    no_active_steps: "This plan needs at least one active step.",
    invalid_step_template: "A Send Email step's template is missing, inactive, or not an email template.",
    invalid_step_subject: "A Send Email step's subject is invalid or too long.",
    invalid_step_body: "A Send Email step's template body is empty or too long.",
    unsupported_merge_tag:
      "A Send Email step uses a merge tag that isn't supported. Only {{first_name}}, {{full_name}}, {{email}}, and {{agent_name}} are allowed.",
    invalid_step_task_title: "A Create Task step's title is missing or invalid.",
    invalid_step_task_priority: "A Create Task step's priority must be High, Medium, or Low.",
    sender_profile_unavailable: "Email sending is switched off in your sender profile — enable it in Email Sending Settings before activating.",
    provider_not_configured: "No email route is ready yet: connect your Gmail mailbox in Email Sending Settings, or configure Resend, then activate.",
    invalid_transition: "This plan can no longer be activated from its current status.",
    invalid_trigger_config: "This plan's trigger settings are incomplete or out of range — reopen it and check them.",
    request_ambiguous: "The request may or may not have completed — check this plan's status before retrying.",
  };
  return safeLookup(known, code) || ((err && err.message) || "Could not activate this plan.");
}

function nextStepOrder(existingSteps) {
  if (!existingSteps || !existingSteps.length) return 1;
  return Math.max(...existingSteps.map((s) => s.step_order)) + 1;
}

function offerUnique(seed, fromContacts, selected) {
  const seen = Object.create(null);
  const out = [];
  seed.concat(fromContacts).concat(selected).forEach((raw) => {
    const value = String(raw == null ? "" : raw).trim();
    if (!value) return;
    const key = value.toLowerCase();
    if (seen[key]) return;
    seen[key] = true;
    out.push(value);
  });
  return out;
}

/* ─── Starter Packs Modal ────────────────────────────────────────────────────── */
function StarterPackModalBody({ packs, onInstalled, handle }) {
  const { t } = useI18n();
  const [selected, setSelected] = useState(() => packs.map((p) => p.id));
  const [busy, setBusy] = useState(false);
  const [installError, setInstallError] = useState("");

  function toggle(id) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function install() {
    if (busy) return;
    const boxes = Array.from(document.querySelectorAll(".pack-pick"));
    const picked = boxes.length ? boxes.filter((c) => c.checked).map((c) => c.value) : selected;
    if (!picked.length) {
      window.App.app.toast(t("Tick at least one, or cancel."), "danger");
      return;
    }
    setBusy(true);
    setInstallError("");
    try {
      const settings = (window.App.store.getState() && window.App.store.getState().settings) || {};
      const result = await window.App.starterPacks.install(picked, {
        timezone: settings.timezone || "UTC",
      });
      const summary = window.App.starterPacks.summarize(result);
      if (result.failed.length) {
        // Stay open with the reason on screen. Closing here and relying
        // on a 2.8-second toast made a total failure look exactly like
        // success: dialog gone, nothing created, no error seen.
        setBusy(false);
        setInstallError(summary);
        window.App.app.toast(summary, "danger");
        await onInstalled();
        return;
      }
      handle.close();
      window.App.app.toast(summary, "success");
      if (result.created.length) {
        window.App.app.toast(t("They are all drafts - read them, then activate."), "info");
      }
      await onInstalled();
    } catch (err) {
      setBusy(false);
      const message = t("Could not add: ") + ((err && err.message) || "Unknown error");
      setInstallError(message);
      window.App.app.toast(message, "danger");
    }
  }

  return (
    <>
      <div class="modal-body">
        <div class="release-callout release-callout-warning" style={{ marginBottom: "12px" }}>
          <strong>{t("Everything here is added as a draft.")}</strong>
          <p style={{ margin: "6px 0 0" }}>
            {t("Nothing sends until you read it, make it sound like you, and activate it yourself.")}
          </p>
        </div>
        {installError && (
          <div class="release-callout release-callout-warning" role="alert" data-role="install-error" style={{ marginBottom: "12px" }}>
            <strong>{t("Some plans could not be added.")}</strong>
            <p style={{ margin: "6px 0 0" }}>{installError}</p>
          </div>
        )}
        <div class="form-grid">
          {packs.map((pack) => (
            <label key={pack.id} class="field full" style={{ flexDirection: "row", alignItems: "flex-start", gap: "10px" }}>
              <input
                type="checkbox"
                class="pack-pick"
                value={pack.id}
                defaultChecked={selected.includes(pack.id)}
                onChange={() => toggle(pack.id)}
                style={{ marginTop: "4px" }}
              />
              <span style={{ fontWeight: 400 }}>
                <strong>{pack.name}</strong>
                <div class="form-help" style={{ margin: "2px 0 0" }}>{pack.blurb}</div>
                {pack.note && (
                  <div class="form-help" style={{ margin: "2px 0 0" }}>
                    <em>{pack.note}</em>
                  </div>
                )}
              </span>
            </label>
          ))}
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="add" disabled={busy} onClick={install}>
          {t("Add as drafts")}
        </button>
      </div>
    </>
  );
}

/* ─── Manual Enroll Modal ────────────────────────────────────────────────────── */
function ManualEnrollModalBody({ rule, onEnrolled, handle }) {
  const { t } = useI18n();
  const allContacts = useMemo(
    () =>
      (window.App.store.getState().contacts || [])
        .slice()
        .sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [],
  );

  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [lifecycleNotes, setLifecycleNotes] = useState([]);
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return allContacts;
    return allContacts
      .filter((c) => {
        const name = (c.name || "").toLowerCase();
        const email = (c.email || "").toLowerCase();
        return name.includes(term) || email.includes(term);
      })
      .slice(0, 50);
  }, [allContacts, search]);

  async function selectContact(contactId) {
    setSelectedId(contactId);
    setLifecycleNotes([]);
    if (!contactId) return;
    try {
      const lifecycle = await window.App.store.automationRuntime.contactLifecycle(contactId);
      if (!lifecycle) return;
      const notes = [];
      if (lifecycle.unsubscribeDetectedAt) {
        notes.push(
          `This contact unsubscribed on ${formatDateTime(lifecycle.unsubscribeDetectedAt)}. Email consent was revoked, so no automated email can be sent to them${
            rule.stop_on_unsubscribe ? ", and this plan stops on unsubscribe." : "."
          }`,
        );
      }
      if (lifecycle.replyDetectedAt) {
        notes.push(
          `This contact replied on ${formatDateTime(lifecycle.replyDetectedAt)}.${
            rule.stop_on_reply ? " This plan stops on reply, so they will not be enrolled." : ""
          }`,
        );
      }
      setLifecycleNotes(notes);
    } catch {
      // non-essential
    }
  }

  async function enroll() {
    if (busy || !selectedId) return;
    setBusy(true);
    try {
      await window.App.store.automationRuntime.manualEnroll(rule.id, selectedId);
      window.App.app.toast(t("Contact added to this plan."), "success");
      handle.close();
      await onEnrolled();
    } catch (err) {
      const code = err && err.code;
      const known = {
        duplicate_enrollment: "This contact is already in this plan.",
        contact_opted_out: "This contact has opted out of email, so they can't be added.",
        contact_suppressed: "Email to this contact is blocked, so they can't be added.",
        contact_unsubscribed: "This contact unsubscribed, so they can't be added to this plan.",
        contact_replied: "This contact already replied, and this plan stops when a contact replies, so they can't be added.",
        contact_not_found: "This contact no longer exists.",
        rate_limited: "This automation's daily limit has been reached. Try again later.",
        rule_not_eligible: "This automation can't take contacts manually right now.",
        invalid_contact_email: "This contact has no valid email address.",
      };
      window.App.app.toast(safeLookup(known, code) || t("The contact couldn't be added. Please try again."), "danger");
      setBusy(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <p class="form-help">
          Enroll one contact into “{rule.name}”. Only contacts you own are shown, and their email is masked here for privacy.
        </p>
        <label class="field full">
          <span>{t("Search contacts")}</span>
          <input
            value={search}
            onInput={(e) => setSearch(e.target.value)}
            placeholder={t("Search by name or email…")}
            autoComplete="off"
          />
        </label>
        <div class="release-maintenance-list" style={{ maxHeight: "280px", overflowY: "auto", marginTop: "8px" }}>
          {!filtered.length ? (
            <p class="form-help">{t("No matching contacts.")}</p>
          ) : (
            filtered.map((c) => (
              <label key={c.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "6px 4px", cursor: "pointer" }}>
                <input
                  type="radio"
                  name="autoEnrollContact"
                  checked={selectedId === c.id}
                  onChange={() => selectContact(c.id)}
                />
                <span>
                  {c.name || t("Unnamed contact")} · {maskEmail(c.email)}
                </span>
              </label>
            ))
          )}
        </div>
        <div role="status" aria-live="polite">
          {lifecycleNotes.length > 0 && (
            <div class="release-callout release-callout-warning" style={{ marginTop: "8px" }}>
              {lifecycleNotes.map((n, i) => (
                <p key={i} style={{ margin: 0 }}>{n}</p>
              ))}
            </div>
          )}
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" disabled={!selectedId || busy} onClick={enroll}>
          {t("Enroll Contact")}
        </button>
      </div>
    </>
  );
}

/* ─── Rule Modal (Create / Edit Draft) ───────────────────────────────────────── */
function RuleModalBody({ existing, onSaved, handle }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const isEdit = Boolean(existing);

  const cfg = (existing && existing.trigger_config && typeof existing.trigger_config === "object") ? existing.trigger_config : {};
  const contactsNow = (S().getState() && S().getState().contacts) || [];
  const settings = (S().getState() && S().getState().settings) || {};

  const stageNames = useMemo(
    () =>
      (Array.isArray(settings.pipelineStages) ? settings.pipelineStages : [])
        .map((st) => (st && typeof st === "object" ? st.name : st))
        .filter((n) => typeof n === "string" && n.trim()),
    [settings.pipelineStages],
  );

  const audienceList = (key) =>
    existing && existing.audience_filter && Array.isArray(existing.audience_filter[key])
      ? existing.audience_filter[key].slice()
      : [];

  const [name, setName] = useState(existing ? existing.name : "");
  const [triggerType, setTriggerType] = useState(existing ? existing.trigger_type : "new_lead");
  const [timezone, setTimezone] = useState(existing ? existing.timezone : "UTC");
  const [dailyLimit, setDailyLimit] = useState(existing ? existing.daily_enrollment_limit : 100);
  const [stopOnReply, setStopOnReply] = useState(existing ? existing.stop_on_reply !== false : true);
  const [stopOnUnsub, setStopOnUnsub] = useState(existing ? existing.stop_on_unsubscribe !== false : true);
  const [statusEquals, setStatusEquals] = useState(
    existing && existing.audience_filter && typeof existing.audience_filter.status_equals === "string"
      ? existing.audience_filter.status_equals
      : "",
  );

  const [cfgDays, setCfgDays] = useState(Number.isInteger(cfg.days) ? cfg.days : 30);
  const [cfgHour, setCfgHour] = useState(Number.isInteger(cfg.fire_hour) ? cfg.fire_hour : 8);
  const [cfgStatuses, setCfgStatuses] = useState(Array.isArray(cfg.statuses) ? cfg.statuses : []);
  const [cfgToStage, setCfgToStage] = useState(typeof cfg.to_stage === "string" ? cfg.to_stage : "");
  const [cfgSide, setCfgSide] = useState(typeof cfg.side === "string" ? cfg.side : "");
  const [cfgIncludeExisting, setCfgIncludeExisting] = useState(cfg.include_existing === true);
  const [cfgDaysBefore, setCfgDaysBefore] = useState(Number.isInteger(cfg.days_before) ? cfg.days_before : 0);

  const [selTags, setSelTags] = useState(() => audienceList("tags_any"));
  const [selTypes, setSelTypes] = useState(() => audienceList("type_in"));
  const [selTemps, setSelTemps] = useState(() => audienceList("temperature_in"));
  const [saving, setSaving] = useState(false);
  const [, setSummaryTick] = useState(0);
  const bodyRef = useRef(null);
  const bumpSummary = () => setSummaryTick((n) => n + 1);

  const knownTags = useMemo(() => {
    const tagsInUse = [];
    contactsNow.forEach((c) => (Array.isArray(c.tags) ? c.tags : []).forEach((tag) => tagsInUse.push(tag)));
    tagsInUse.sort((a, b) => String(a).localeCompare(String(b)));
    return offerUnique([], tagsInUse, audienceList("tags_any"));
  }, []);
  const knownTypes = useMemo(() => offerUnique(CONTACT_TYPE_OPTIONS, contactsNow.map((c) => c.role), audienceList("type_in")), []);
  const knownTemps = useMemo(() => offerUnique(TEMPERATURE_OPTIONS, contactsNow.map((c) => c.temperature), audienceList("temperature_in")), []);

  function toggleInList(setter, value) {
    setter((prev) =>
      prev.some((v) => String(v).toLowerCase() === value.toLowerCase())
        ? prev.filter((v) => String(v).toLowerCase() !== value.toLowerCase())
        : [...prev, value],
    );
  }
  const isTicked = (list, val) => list.some((v) => String(v).toLowerCase() === val.toLowerCase());

  const currentTriggerConfig = useMemo(() => {
    if (!TRIGGER_CONFIG_TYPES.includes(triggerType)) return {};
    if (YEARLY_TRIGGER_TYPES.includes(triggerType)) {
      return { days_before: Number(cfgDaysBefore), fire_hour: Number(cfgHour) };
    }
    const out = { include_existing: Boolean(cfgIncludeExisting) };
    if (triggerType === "deal_stage_changed") {
      if (cfgToStage) out.to_stage = cfgToStage;
      if (cfgSide) out.side = cfgSide;
      return out;
    }
    out.fire_hour = Number(cfgHour);
    if (triggerType === "no_contact" || triggerType === "status_stale") {
      out.days = Number(cfgDays);
    }
    if (triggerType === "status_stale" && cfgStatuses.length) {
      out.statuses = cfgStatuses.slice().sort();
    }
    return out;
  }, [triggerType, cfgDaysBefore, cfgHour, cfgIncludeExisting, cfgToStage, cfgSide, cfgDays, cfgStatuses]);

  const currentAudienceLists = useMemo(() => {
    const out = {};
    if (selTags.length) out.tags_any = selTags;
    if (selTypes.length) out.type_in = selTypes;
    if (selTemps.length) out.temperature_in = selTemps;
    return out;
  }, [selTags, selTypes, selTemps]);

  const isYearly = YEARLY_TRIGGER_TYPES.includes(triggerType);
  const showHour =
    triggerType === "follow_up_due" || triggerType === "no_contact" || triggerType === "status_stale" || isYearly;
  const showIncludeExisting = TRIGGER_CONFIG_TYPES.includes(triggerType) && !isYearly;

  function readLiveTrigger() {
    const root = bodyRef.current;
    const val = (sel, fallback) => {
      const el = root && root.querySelector(sel);
      return el ? el.value : fallback;
    };
    const liveTrigger = val("#autoTrigger", triggerType);
    const liveTz = val("#autoTimezone", timezone).trim();
    const liveYearly = YEARLY_TRIGGER_TYPES.includes(liveTrigger);
    const liveHour = Number(val("#autoCfgHour", cfgHour));
    const liveInclude = root && root.querySelector("#autoCfgIncludeExisting")
      ? Boolean(root.querySelector("#autoCfgIncludeExisting").checked)
      : Boolean(cfgIncludeExisting);
    const liveToStage = val("#autoCfgToStage", cfgToStage);
    const liveSide = val("#autoCfgSide", cfgSide);
    const liveDays = Number(
      liveTrigger === "no_contact"
        ? val("#autoCfgDaysNoContact", cfgDays)
        : liveTrigger === "status_stale"
          ? val("#autoCfgDaysStale", cfgDays)
          : cfgDays,
    );
    const liveDaysBefore = Number(
      liveTrigger === "birthday"
        ? val("#autoCfgDaysBeforeBd", cfgDaysBefore)
        : liveTrigger === "home_anniversary"
          ? val("#autoCfgDaysBeforeHa", cfgDaysBefore)
          : cfgDaysBefore,
    );
    const liveStatuses = root
      ? Array.from(root.querySelectorAll(".auto-cfg-status:checked")).map((c) => c.value).sort()
      : cfgStatuses.slice().sort();

    let cfgOut = {};
    if (TRIGGER_CONFIG_TYPES.includes(liveTrigger)) {
      if (liveYearly) {
        cfgOut = { days_before: liveDaysBefore, fire_hour: liveHour };
      } else if (liveTrigger === "deal_stage_changed") {
        cfgOut = { include_existing: liveInclude };
        if (liveToStage) cfgOut.to_stage = liveToStage;
        if (liveSide) cfgOut.side = liveSide;
      } else {
        cfgOut = { include_existing: liveInclude, fire_hour: liveHour };
        if (liveTrigger === "no_contact" || liveTrigger === "status_stale") {
          cfgOut.days = liveDays;
        }
        if (liveTrigger === "status_stale" && liveStatuses.length) {
          cfgOut.statuses = liveStatuses;
        }
      }
    }
    return { liveTrigger, liveTz, liveYearly, cfgOut };
  }

  const liveSummary = (() => {
    const { liveTrigger, liveTz, cfgOut } = readLiveTrigger();
    return triggerSummaryText(liveTrigger, cfgOut, liveTz, currentAudienceLists);
  })();

  async function save() {
    if (saving) return;
    const root = bodyRef.current;
    const val = (sel, fallback) => {
      const el = root && root.querySelector(sel);
      return el ? el.value : fallback;
    };
    const liveName = val("#autoName", name);
    const liveTrigger = val("#autoTrigger", triggerType);
    const liveTz = val("#autoTimezone", timezone);
    const trimmedName = liveName.trim();
    const trimmedTz = liveTz.trim();
    const limitNum = Number(dailyLimit);

    const liveYearly = YEARLY_TRIGGER_TYPES.includes(liveTrigger);
    const liveHour = Number(val("#autoCfgHour", cfgHour));
    const liveInclude = root && root.querySelector("#autoCfgIncludeExisting")
      ? Boolean(root.querySelector("#autoCfgIncludeExisting").checked)
      : Boolean(cfgIncludeExisting);
    const liveToStage = val("#autoCfgToStage", cfgToStage);
    const liveSide = val("#autoCfgSide", cfgSide);
    const liveDays = Number(
      liveTrigger === "no_contact"
        ? val("#autoCfgDaysNoContact", cfgDays)
        : liveTrigger === "status_stale"
          ? val("#autoCfgDaysStale", cfgDays)
          : cfgDays,
    );
    const liveStatuses = root
      ? Array.from(root.querySelectorAll(".auto-cfg-status:checked")).map((c) => c.value).sort()
      : cfgStatuses.slice().sort();

    const liveDaysBefore = Number(
      liveTrigger === "birthday"
        ? val("#autoCfgDaysBeforeBd", cfgDaysBefore)
        : liveTrigger === "home_anniversary"
          ? val("#autoCfgDaysBeforeHa", cfgDaysBefore)
          : cfgDaysBefore,
    );
    let liveTriggerConfig = {};
    if (TRIGGER_CONFIG_TYPES.includes(liveTrigger)) {
      if (liveYearly) {
        liveTriggerConfig = { days_before: liveDaysBefore, fire_hour: liveHour };
      } else if (liveTrigger === "deal_stage_changed") {
        liveTriggerConfig = { include_existing: liveInclude };
        if (liveToStage) liveTriggerConfig.to_stage = liveToStage;
        if (liveSide) liveTriggerConfig.side = liveSide;
      } else {
        liveTriggerConfig = { include_existing: liveInclude, fire_hour: liveHour };
        if (liveTrigger === "no_contact" || liveTrigger === "status_stale") {
          liveTriggerConfig.days = liveDays;
        }
        if (liveTrigger === "status_stale" && liveStatuses.length) {
          liveTriggerConfig.statuses = liveStatuses;
        }
      }
    }

    if (!trimmedName || trimmedName.length > 100) {
      window.App.app.toast(t("Plan name must be 1-100 characters."), "danger");
      return;
    }
    if (!trimmedTz) {
      window.App.app.toast(t("Timezone is required."), "danger");
      return;
    }
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 10000) {
      window.App.app.toast(t("Daily limit must be an integer between 1 and 10,000."), "danger");
      return;
    }

    const audienceFilter = {};
    if (liveTrigger === "contact_status_changed") {
      if (!CONTACT_STATUS_OPTIONS.includes(statusEquals)) {
        window.App.app.toast(t("Select the status this plan should match."), "danger");
        return;
      }
      audienceFilter.status_equals = statusEquals;
    }
    Object.assign(audienceFilter, currentAudienceLists);

    if (liveTrigger === "no_contact" || liveTrigger === "status_stale") {
      if (!Number.isInteger(liveTriggerConfig.days) || liveTriggerConfig.days < 1 || liveTriggerConfig.days > 365) {
        window.App.app.toast(t("Days must be a whole number between 1 and 365."), "danger");
        return;
      }
    }
    if (liveYearly) {
      if (
        !Number.isInteger(liveTriggerConfig.days_before) ||
        liveTriggerConfig.days_before < 0 ||
        liveTriggerConfig.days_before > 30
      ) {
        window.App.app.toast(t("Days before must be a whole number between 0 and 30."), "danger");
        return;
      }
    }

    setSaving(true);
    const payload = {
      name: trimmedName,
      triggerType: liveTrigger,
      timezone: trimmedTz,
      dailyEnrollmentLimit: limitNum,
      stopOnReply,
      stopOnUnsubscribe: stopOnUnsub,
      audienceFilter,
      triggerConfig: liveTriggerConfig,
    };
    try {
      if (isEdit) {
        await S().automationRules.update(existing.id, payload);
        window.App.app.toast(t("Plan saved."), "success");
      } else {
        await S().automationRules.create(payload);
        window.App.app.toast(t("Draft plan created."), "success");
      }
      handle.close();
      await onSaved();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body" ref={bodyRef}>
        <div class="release-callout release-callout-warning" style={{ marginBottom: "12px" }}>
          <strong>
            {isEdit ? t("This plan stays a draft.") : t("New plans are always saved as drafts.")}
          </strong>
          <p style={{ margin: "6px 0 0" }}>
            {t("Saving here never sends an email or enrolls a contact — a plan only starts running after you activate it.")}
          </p>
        </div>

        <div class="form-grid">
          <label class="field full">
            <span>{t("Plan name")}</span>
            <input id="autoName" maxLength={100} defaultValue={name} onInput={(e) => setName(e.target.value)} required />
          </label>

          <label class="field">
            <span>{t("Trigger")}</span>
            <select id="autoTrigger" value={triggerType} onChange={(e) => setTriggerType(e.target.value)}>
              {Object.keys(TRIGGER_LABELS).map((k) => (
                <option key={k} value={k}>
                  {TRIGGER_LABELS[k]}
                </option>
              ))}
            </select>
          </label>

          <label class="field">
            <span>{t("Timezone")}</span>
            <input
              id="autoTimezone"
              defaultValue={timezone}
              onInput={(e) => { setTimezone(e.target.value); bumpSummary(); }}
              placeholder="e.g. America/New_York or UTC"
              required
            />
          </label>

          <label class="field">
            <span>{t("Daily enrollment limit")}</span>
            <input
              type="number"
              min={1}
              max={10000}
              value={dailyLimit}
              onInput={(e) => setDailyLimit(e.target.value)}
            />
          </label>

          {triggerType === "contact_status_changed" && (
            <div class="full" style={{ display: "flex", flexDirection: "column" }}>
              <label class="field">
                <span>{t("New status equals")}</span>
                <select value={statusEquals} onChange={(e) => setStatusEquals(e.target.value)}>
                  <option value="">{t("Select a status…")}</option>
                  {CONTACT_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {t(s)}
                    </option>
                  ))}
                </select>
              </label>
              <p class="form-help">
                {t("This plan only matches when a contact's status changes to exactly this value.")}
              </p>
            </div>
          )}

          <div
            class="full"
            style={{ display: (TRIGGER_CONFIG_TYPES.includes(triggerType) || isYearly) ? "" : "none" }}
          >
            <div
              class="full"
              data-audience-group="no_contact"
              style={{ display: triggerType === "no_contact" ? "flex" : "none", flexDirection: "column" }}
            >
              <label class="field">
                <span>{t("Days without contact")}</span>
                <input
                  id="autoCfgDaysNoContact"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={cfgDays}
                  onInput={(e) => { setCfgDays(e.target.value); bumpSummary(); }}
                />
              </label>
              <p class="form-help">
                {t("Counts from the last contact date on the contact, or from when it was added if there is none.")}
              </p>
            </div>

            <div
              class="full"
              data-audience-group="status_stale"
              style={{ display: triggerType === "status_stale" ? "flex" : "none", flexDirection: "column" }}
            >
              <label class="field">
                <span>{t("Days in the same status")}</span>
                <input
                  id="autoCfgDaysStale"
                  type="number"
                  min={1}
                  max={365}
                  defaultValue={cfgDays}
                  onInput={(e) => { setCfgDays(e.target.value); bumpSummary(); }}
                />
              </label>
              <fieldset class="field" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend style={{ font: "inherit", padding: 0 }}>{t("Only these statuses (optional)")}</legend>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                  {CONTACT_STATUS_OPTIONS.map((st) => (
                    <label key={st} style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 400 }}>
                      <input
                        type="checkbox"
                        class="auto-cfg-status"
                        value={st}
                        checked={cfgStatuses.includes(st)}
                        onChange={() =>
                          setCfgStatuses((prev) =>
                            prev.includes(st) ? prev.filter((x) => x !== st) : [...prev, st],
                          )
                        }
                      />
                      {st}
                    </label>
                  ))}
                </div>
                <p class="form-help">{t("Leave all unticked to watch every status.")}</p>
              </fieldset>
            </div>

            <div
              class="full"
              data-audience-group="deal_stage_changed"
              style={{ display: triggerType === "deal_stage_changed" ? "flex" : "none", flexDirection: "column", gap: "10px" }}
            >
              <label class="field">
                <span>{t("Deal stage")}</span>
                <select id="autoCfgToStage" value={cfgToStage} onChange={(e) => setCfgToStage(e.target.value)}>
                  <option value="">{t("Any stage")}</option>
                  {stageNames.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                  {cfgToStage && !stageNames.includes(cfgToStage) && (
                    <option value={cfgToStage}>{cfgToStage}</option>
                  )}
                </select>
              </label>
              <label class="field">
                <span>{t("Deal side")}</span>
                <select id="autoCfgSide" value={cfgSide} onChange={(e) => setCfgSide(e.target.value)}>
                  <option value="">{t("Buyer or seller")}</option>
                  {DEAL_SIDES.map((sd) => (
                    <option key={sd} value={sd}>
                      {t(sd)}
                    </option>
                  ))}
                </select>
              </label>
              <p class="form-help">
                {t("Starts when a deal linked to a contact moves to this stage. A deal with no contact attached starts nothing.")}
              </p>
            </div>

            <div
              class="full"
              data-audience-group="birthday"
              style={{ display: triggerType === "birthday" ? "flex" : "none", flexDirection: "column" }}
            >
              <label class="field">
                <span>{t("Send how many days before?")}</span>
                <input
                  id="autoCfgDaysBeforeBd"
                  type="number"
                  min={0}
                  max={30}
                  defaultValue={cfgDaysBefore}
                  onInput={(e) => setCfgDaysBefore(e.target.value)}
                  onChange={(e) => setCfgDaysBefore(e.target.value)}
                />
              </label>
              <p class="form-help">
                {t("0 sends on the day itself. Needs a birthday on the contact; only the day and month are used.")}
              </p>
            </div>

            <div
              class="full"
              data-audience-group="home_anniversary"
              style={{ display: triggerType === "home_anniversary" ? "flex" : "none", flexDirection: "column" }}
            >
              <label class="field">
                <span>{t("Send how many days before?")}</span>
                <input
                  id="autoCfgDaysBeforeHa"
                  type="number"
                  min={0}
                  max={30}
                  defaultValue={cfgDaysBefore}
                  onInput={(e) => setCfgDaysBefore(e.target.value)}
                  onChange={(e) => setCfgDaysBefore(e.target.value)}
                />
              </label>
              <p class="form-help">
                {t("0 sends on the day itself. Starts from the first anniversary, never the purchase year.")}
              </p>
            </div>

            <div class="full" data-trigger-hour-group style={{ display: showHour ? "" : "none" }}>
              <label class="field">
                <span id="autoCfgHourLabel">{isYearly ? t("Send at") : t("Check each day at")}</span>
                <select id="autoCfgHour" value={cfgHour} onChange={(e) => setCfgHour(Number(e.target.value))}>
                  {Array.from({ length: 24 }, (_, hr) => (
                    <option key={hr} value={hr}>
                      {hourText(hr)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div class="full" data-trigger-config-group style={{ display: showIncludeExisting ? "" : "none" }}>
              <label class="field" style={{ flexDirection: "row", alignItems: "flex-start", gap: "10px" }}>
                <input
                  id="autoCfgIncludeExisting"
                  type="checkbox"
                  checked={cfgIncludeExisting}
                  onChange={(e) => setCfgIncludeExisting(e.target.checked)}
                  style={{ marginTop: "4px" }}
                />
                <span style={{ fontWeight: 400 }}>{t("Also include contacts who already match today")}</span>
              </label>
              <p class="form-help">
                <strong>{t("Careful.")}</strong>{" "}
                {t(
                  "Normally this plan only starts for someone who newly matches after you turn it on. Tick this and everyone who already matches can be added at once — your daily limit above is what caps how many per day.",
                )}
              </p>
            </div>
          </div>

          <fieldset class="field full" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ font: "inherit", padding: 0 }}>{t("Only contacts tagged (optional)")}</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {knownTags.length ? (
                knownTags.map((v) => (
                  <label key={v} style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 400 }}>
                    <input
                      type="checkbox"
                      class="auto-cfg-tag"
                      value={v}
                      checked={isTicked(selTags, v)}
                      onChange={() => toggleInList(setSelTags, v)}
                    />
                    {v}
                  </label>
                ))
              ) : (
                <p class="form-help" style={{ margin: 0 }}>
                  {t("No tags on your contacts yet. Add tags to a contact and they will appear here.")}
                </p>
              )}
            </div>
            <p class="form-help">
              {t("Leave all unticked to include everybody this plan can reach. Tags are matched whatever the capitalisation.")}
            </p>
          </fieldset>

          <fieldset class="field full" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ font: "inherit", padding: 0 }}>{t("Only these contact types (optional)")}</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {knownTypes.map((v) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 400 }}>
                  <input
                    type="checkbox"
                    class="auto-cfg-type"
                    value={v}
                    checked={isTicked(selTypes, v)}
                    onChange={() => toggleInList(setSelTypes, v)}
                  />
                  {v}
                </label>
              ))}
            </div>
            <p class="form-help">
              {t("The type on the contact itself — the one you pick on the Add Contact form. Leave all unticked for every type.")}
            </p>
          </fieldset>

          <fieldset class="field full" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ font: "inherit", padding: 0 }}>{t("Only these temperatures (optional)")}</legend>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              {knownTemps.map((v) => (
                <label key={v} style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: 400 }}>
                  <input
                    type="checkbox"
                    class="auto-cfg-temp"
                    value={v}
                    checked={isTicked(selTemps, v)}
                    onChange={() => toggleInList(setSelTemps, v)}
                  />
                  {v}
                </label>
              ))}
            </div>
            <p class="form-help">{t("Leave all unticked for every temperature.")}</p>
          </fieldset>

          <p id="autoTriggerSummary" class="form-help full" aria-live="polite">
            {liveSummary}
          </p>

          <label class="field" style={{ flexDirection: "row", alignItems: "center", gap: "10px" }}>
            <span>{t("Stop on reply")}</span>
            <span class="toggle-switch">
              <input type="checkbox" checked={stopOnReply} onChange={(e) => setStopOnReply(e.target.checked)} />
              <span class="toggle-track" />
            </span>
          </label>
          <label class="field" style={{ flexDirection: "row", alignItems: "center", gap: "10px" }}>
            <span>{t("Stop on unsubscribe")}</span>
            <span class="toggle-switch">
              <input type="checkbox" checked={stopOnUnsub} onChange={(e) => setStopOnUnsub(e.target.checked)} />
              <span class="toggle-track" />
            </span>
          </label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={save}>
          {isEdit ? t("Save Changes") : t("Create Draft")}
        </button>
      </div>
    </>
  );
}

/* ─── Quick New Email Template Modal ─────────────────────────────────────────── */
function QuickTemplateModalBody({ onCreated, handle }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    const nEl = document.getElementById("autoQtName");
    const sEl = document.getElementById("autoQtSubject");
    const bEl = document.getElementById("autoQtBody");
    const n = (nEl ? nEl.value : name).trim();
    const s = (sEl ? sEl.value : subject).trim();
    const b = (bEl ? bEl.value : body).trim();
    if (!n || n.length > 100) {
      window.App.app.toast(t("Template name must be 1-100 characters."), "danger");
      return;
    }
    if (!s || s.length > 200) {
      window.App.app.toast(t("Subject must be 1-200 characters."), "danger");
      return;
    }
    if (!b || b.length > 50000) {
      window.App.app.toast(t("Email body must be non-empty and at most 50,000 characters."), "danger");
      return;
    }
    setSaving(true);
    try {
      const created = await window.App.store.messageTemplates.create({
        name: n,
        subject: s,
        bodyText: b,
        isActive,
      });
      window.App.app.toast(t("Template created and selected."), "success");
      if (created && created.id) onCreated(created);
      handle.close();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <div class="form-grid">
          <label class="field full">
            <span>{t("Template name")}</span>
            <input
              id="autoQtName"
              maxLength={100}
              defaultValue={name}
              onInput={(e) => setName(e.target.value)}
              placeholder={t("e.g. Day 1 Welcome Email")}
              required
            />
          </label>
          <label class="field full">
            <span>{t("Subject")}</span>
            <input
              id="autoQtSubject"
              maxLength={200}
              defaultValue={subject}
              onInput={(e) => setSubject(e.target.value)}
              placeholder={t("e.g. Quick question about your home search")}
              required
            />
          </label>
          <label class="field full">
            <span>{t("Email body")}</span>
            <textarea
              id="autoQtBody"
              rows={7}
              defaultValue={body}
              onInput={(e) => setBody(e.target.value)}
              placeholder="Hi {{first_name}},"
              required
            />
          </label>
          <p class="form-help full" style={{ margin: "-6px 0 0" }}>
            {t("Merge fields:")} <code>{"{{first_name}}"}</code>, <code>{"{{full_name}}"}</code>,{" "}
            <code>{"{{email}}"}</code>, <code>{"{{agent_name}}"}</code>.
          </p>
          <label class="field" style={{ flexDirection: "row", alignItems: "center", gap: "10px" }}>
            <span>{t("Active")}</span>
            <span class="toggle-switch">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
              <span class="toggle-track" />
            </span>
          </label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={save}>
          {t("Create Template")}
        </button>
      </div>
    </>
  );
}

/* ─── Step Modal (Create / Edit) ─────────────────────────────────────────────── */
function StepModalBody({ rule, existingStep, currentSteps, initialTemplates, onTemplateCreated, onSaved, handle }) {
  const { t } = useI18n();
  const isEdit = Boolean(existingStep);

  const [actionType, setActionType] = useState(existingStep ? existingStep.action_type : "send_email");
  const [delayMinutes, setDelayMinutes] = useState(existingStep ? existingStep.delay_minutes : 0);
  const [templates, setTemplates] = useState(initialTemplates);
  const [templateId, setTemplateId] = useState(existingStep ? existingStep.template_id || "" : "");
  const [subjectOverride, setSubjectOverride] = useState(
    (existingStep && existingStep.subject_override) || "",
  );
  const [taskTitle, setTaskTitle] = useState(
    (existingStep && existingStep.config && existingStep.config.title) || "",
  );
  const [taskPriority, setTaskPriority] = useState(
    (existingStep && existingStep.config && existingStep.config.priority) || "Medium",
  );
  const [saving, setSaving] = useState(false);

  const templateOptions = useMemo(
    () => templates.filter((tpl) => tpl.is_active || (existingStep && tpl.id === existingStep.template_id)),
    [templates, existingStep],
  );

  function openQuickTemplate() {
    openPreactModal({
      title: t("Create Email Template"),
      wide: true,
      renderContent: (qh) => (
        <QuickTemplateModalBody
          handle={qh}
          onCreated={(created) => {
            setTemplates((prev) =>
              prev
                .filter((item) => item.id !== created.id)
                .concat([created])
                .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""))),
            );
            setTemplateId(created.id);
            onTemplateCreated(created);
          }}
        />
      ),
    });
  }

  async function save() {
    if (saving) return;
    const delayNum = Number(delayMinutes);
    if (!Number.isInteger(delayNum) || delayNum < 0 || delayNum > 525600) {
      window.App.app.toast(t("Delay must be an integer between 0 and 525,600 minutes."), "danger");
      return;
    }

    const payload = { actionType, delayMinutes: delayNum };
    if (actionType === "send_email") {
      if (!templateId) {
        window.App.app.toast(t("Select an active email template."), "danger");
        return;
      }
      payload.templateId = templateId;
      const trimmedSub = subjectOverride.trim();
      if (trimmedSub) payload.subjectOverride = trimmedSub;
    } else if (actionType === "create_task") {
      const trimmedTitle = taskTitle.trim();
      if (!trimmedTitle) {
        window.App.app.toast(t("Task title is required."), "danger");
        return;
      }
      payload.config = { title: trimmedTitle, priority: taskPriority };
    }

    setSaving(true);
    try {
      const S = window.App.store;
      if (isEdit) {
        await S.automationSteps.update(existingStep.id, payload);
        window.App.app.toast(t("Step saved."), "success");
      } else {
        payload.stepOrder = nextStepOrder(currentSteps);
        await S.automationSteps.create(rule.id, payload);
        window.App.app.toast(t("Step added."), "success");
      }
      handle.close();
      await onSaved();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
      setSaving(false);
    }
  }

  return (
    <>
      <div class="modal-body">
        <div class="form-grid">
          <label class="field">
            <span>{t("Step type")}</span>
            <select value={actionType} onChange={(e) => setActionType(e.target.value)}>
              <option value="send_email">{t("Send Email")}</option>
              <option value="wait">{t("Wait")}</option>
              <option value="create_task">{t("Create Task")}</option>
            </select>
          </label>
          <label class="field">
            <span>{t("Delay (minutes)")}</span>
            <input
              type="number"
              min={0}
              max={525600}
              value={delayMinutes}
              onInput={(e) => setDelayMinutes(e.target.value)}
            />
          </label>

          {actionType === "send_email" && (
            <div class="full" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div class="field">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
                  <label for="stepTemplate" style={{ margin: 0 }}>
                    <span>{t("Email template")}</span>
                  </label>
                  <button id="stepNewTemplateBtn" type="button" class="btn btn-sm" onClick={openQuickTemplate}>
                    + {t("New Email Template")}
                  </button>
                </div>
                <select id="stepTemplate" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                  <option value="">{t("Select a template…")}</option>
                  {templateOptions.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                      {tpl.is_active ? "" : t(" (inactive)")}
                    </option>
                  ))}
                </select>
              </div>
              {!templateOptions.length && (
                <p class="form-help">
                  {t("No active email templates yet — click + New Email Template above to create one now.")}
                </p>
              )}
              <label class="field">
                <span>{t("Subject override (optional)")}</span>
                <input
                  maxLength={200}
                  value={subjectOverride}
                  onInput={(e) => setSubjectOverride(e.target.value)}
                />
              </label>
            </div>
          )}

          {actionType === "create_task" && (
            <div class="full" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <label class="field">
                <span>{t("Task title")}</span>
                <input maxLength={200} value={taskTitle} onInput={(e) => setTaskTitle(e.target.value)} />
              </label>
              <label class="field">
                <span>{t("Priority")}</span>
                <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value)}>
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {t(p)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {actionType === "wait" && (
            <div class="full">
              <p class="form-help">
                {t("Wait steps only use the delay above — no template or task details are needed.")}
              </p>
            </div>
          )}
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" disabled={saving} onClick={save}>
          {isEdit ? t("Save Changes") : t("Add Step")}
        </button>
      </div>
    </>
  );
}

/* ─── Steps Panel ────────────────────────────────────────────────────────────── */
function StepsPanel({ rule, templates, onTemplateCreated }) {
  const { t } = useI18n();
  const [steps, setSteps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const tokenRef = useRef(0);

  const loadSteps = useCallback(async () => {
    const myToken = ++tokenRef.current;
    setLoading(true);
    setError("");
    try {
      const list = await window.App.store.automationSteps.list(rule.id);
      if (myToken !== tokenRef.current) return;
      setSteps(list || []);
    } catch (err) {
      if (myToken !== tokenRef.current) return;
      setError((err && err.message) || t("Unknown error"));
    } finally {
      if (myToken === tokenRef.current) setLoading(false);
    }
  }, [rule.id, t]);

  useEffect(() => {
    loadSteps();
  }, [loadSteps]);

  const isDraft = rule.status === "draft";
  const sorted = useMemo(() => steps.slice().sort((a, b) => a.step_order - b.step_order), [steps]);

  function openStepModal(existingStep) {
    openPreactModal({
      title: existingStep ? t("Edit Step") : t("Add Step"),
      wide: true,
      renderContent: (handle) => (
        <StepModalBody
          rule={rule}
          existingStep={existingStep}
          currentSteps={sorted}
          initialTemplates={templates}
          onTemplateCreated={onTemplateCreated}
          onSaved={loadSteps}
          handle={handle}
        />
      ),
    });
  }

  function deleteStep(step) {
    window.App.app.confirmDialog(
      {
        title: t("Delete step?"),
        message: `Delete step #${step.step_order} (${safeLookup(ACTION_LABELS, step.action_type) || "Unknown"})? This cannot be undone.`,
        okLabel: t("Delete"),
        danger: true,
      },
      async () => {
        try {
          await window.App.store.automationSteps.delete(step.id);
          window.App.app.toast(t("Step deleted."), "success");
          await loadSteps();
        } catch (err) {
          window.App.app.toast(t("Could not delete: ") + ((err && err.message) || "Unknown error"), "danger");
        }
      },
    );
  }

  if (loading) {
    return (
      <div class="gsih-row-panel">
        <LoadingState label="steps" />
      </div>
    );
  }

  if (error) {
    return (
      <div class="gsih-row-panel">
        <div class="empty-state" role="alert">
          <div class="empty-title">{t("Could not load steps")}</div>
          <div class="empty-desc">{error}</div>
        </div>
      </div>
    );
  }

  return (
    <div class="gsih-row-panel" data-activity-panel-for={rule.id}>
      <p class="form-help">
        {t("Steps run in the order shown, using each step's own delay. Reordering isn't available yet — delete and re-add steps in the order you want.")}
      </p>
      {sorted.length ? (
        sorted.map((step) => {
          const tplName = step.template_id
            ? (templates.find((item) => item.id === step.template_id) || {}).name || "Unknown template"
            : null;
          const actionLabel = safeLookup(ACTION_LABELS, step.action_type) || "Unknown";
          let detail = "No template or task needed.";
          if (step.action_type === "send_email") {
            detail = `Template: ${tplName || "—"}${
              step.subject_override ? ` · Subject override: ${step.subject_override}` : ""
            }`;
          } else if (step.action_type === "create_task") {
            const title = (step.config && step.config.title) || "—";
            const priority = (step.config && step.config.priority) || "Medium";
            detail = `Task: ${title} · Priority: ${priority}`;
          }

          return (
            <div key={step.id} class="release-maintenance" style={{ alignItems: "center" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>
                  #{step.step_order} — {actionLabel}
                </strong>
                <div class="form-help">
                  {detail} · {step.delay_minutes ? `Delay: ${step.delay_minutes} min` : t("No delay")}
                </div>
              </div>
              {isDraft && (
                <span style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap" }}>
                  <button type="button" class="btn btn-sm" onClick={() => openStepModal(step)}>
                    {t("Edit")}
                  </button>
                  <button type="button" class="btn btn-sm btn-danger" onClick={() => deleteStep(step)}>
                    {t("Delete")}
                  </button>
                </span>
              )}
            </div>
          );
        })
      ) : (
        <p class="form-help">{t("No steps yet.")}</p>
      )}
      {isDraft && (
        <button
          type="button"
          class="btn btn-sm"
          data-add-step
          style={{ marginTop: "8px" }}
          onClick={() => openStepModal(null)}
        >
          {t("Add Step")}
        </button>
      )}
    </div>
  );
}

/* ─── Activity Panel (Read-Only Runtime View) ─────────────────────────────────── */
function ActivityPanel({ rule, reloadSignal }) {
  const { t } = useI18n();
  const S = () => window.App.store;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [bucket, setBucket] = useState({ enrollments: [], failures: [], stops: null, jobsByEnrollment: {} });
  const [retryingJobId, setRetryingJobId] = useState(null);
  const tokenRef = useRef(0);

  const loadActivity = useCallback(async () => {
    const myToken = ++tokenRef.current;
    setLoading(true);
    setError("");
    try {
      const [enrollments, failures, stops] = await Promise.all([
        S().automationRuntime.listEnrollments(rule.id, { limit: 20 }),
        S().automationRuntime.listFailures(rule.id, { limit: 20 }),
        S().automationRuntime.stopSummary(rule.id, { limit: 20 }).catch(() => null),
      ]);
      if (myToken !== tokenRef.current) return;
      const jobsByEnrollment = {};
      for (const enrollment of enrollments.slice(0, 8)) {
        try {
          jobsByEnrollment[enrollment.id] = await S().automationRuntime.listJobs(enrollment.id, { limit: 5 });
        } catch {
          jobsByEnrollment[enrollment.id] = null;
        }
      }
      if (myToken !== tokenRef.current) return;
      setBucket({ enrollments, failures, stops, jobsByEnrollment });
    } catch (err) {
      if (myToken !== tokenRef.current) return;
      setError((err && err.message) || "Unknown error");
    } finally {
      if (myToken === tokenRef.current) setLoading(false);
    }
  }, [rule.id]);

  useEffect(() => {
    loadActivity();
  }, [loadActivity, reloadSignal]);

  async function retryJob(jobId) {
    if (retryingJobId) return;
    setRetryingJobId(jobId);
    try {
      await S().automationRuntime.retryJob(jobId);
      window.App.app.toast(t("Step will be tried again."), "success");
      await loadActivity();
    } catch (err) {
      const code = err && err.code;
      window.App.app.toast(
        code === "job_not_eligible"
          ? t("This step can no longer be tried again.")
          : t("That couldn't be retried. Please try again."),
        "danger",
      );
    } finally {
      setRetryingJobId(null);
    }
  }

  if (loading) {
    return (
      <div class="gsih-row-panel" data-activity-panel-for={rule.id}>
        <LoadingState label="activity" />
      </div>
    );
  }

  if (error) {
    return (
      <div class="gsih-row-panel" data-activity-panel-for={rule.id}>
        <div class="empty-state" role="alert">
          <div class="empty-title">{t("Could not load activity")}</div>
          <div class="empty-desc">{error}</div>
          <button type="button" class="btn btn-primary" onClick={loadActivity}>
            {t("Retry")}
          </button>
        </div>
      </div>
    );
  }

  const contactsById = {};
  (S().getState().contacts || []).forEach((c) => {
    contactsById[c.id] = c;
  });

  const stops = bucket.stops;
  const stopCounts = stops && stops.stoppedCounts ? stops.stoppedCounts : {};
  const stopCountKeys = Object.keys(stopCounts).filter((k) => Number(stopCounts[k]) > 0);
  const cancelledJobs = stops && stops.cancelledJobs ? stops.cancelledJobs : [];
  const skippedJobs = stops && stops.skippedJobs ? stops.skippedJobs : [];

  return (
    <div class="gsih-row-panel" data-activity-panel-for={rule.id}>
      {stopCountKeys.length > 0 && (
        <div style={{ marginBottom: "12px" }}>
          <strong>{t("Stopped follow-ups")}</strong>
          <div class="settings-status-grid" style={{ marginTop: "6px" }}>
            {stopCountKeys.map((reason) => (
              <div key={reason} class="settings-status-card">
                <div class="k">{stopReasonLabel(reason)}</div>
                <div class="v">{stopCounts[reason]}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {cancelledJobs.length > 0 && (
        <div style={{ marginBottom: "12px" }}>
          <strong>{t("Cancelled steps")}</strong>
          <p class="form-help" style={{ margin: "2px 0 6px" }}>
            {t("These steps were deliberately cancelled because the plan stopped for that contact. They are not failures and need no action.")}
          </p>
          {cancelledJobs.map((j, idx) => (
            <div key={j.id || idx} class="form-help">
              {stepTypeLabel(j.job_type)} ·{" "}
              <span class="badge badge-neutral">{stopReasonLabel(j.cancelled_reason)}</span> ·{" "}
              {formatDateTime(j.cancelled_at)}
            </div>
          ))}
        </div>
      )}

      {skippedJobs.length > 0 && (
        <div style={{ marginBottom: "12px" }}>
          <strong>{t("Skipped emails")}</strong>
          <p class="form-help" style={{ margin: "2px 0 6px" }}>
            {t("No email was sent for these steps. The rest of the plan carried on for that contact.")}
          </p>
          {skippedJobs.map((j, idx) => {
            const c = contactsById[j.contact_id];
            return (
              <div key={j.id || idx} class="form-help">
                {c ? c.name || t("Unnamed contact") : t("Contact")} ·{" "}
                <span class="badge badge-neutral">
                  {safeLookup(SKIP_REASON_META, j.skipped_reason) || t("Email skipped")}
                </span>
                {j.completed_at ? ` · ${formatDateTime(j.completed_at)}` : ""}
              </div>
            );
          })}
        </div>
      )}

      {bucket.failures.length > 0 && (
        <div style={{ marginBottom: "12px" }}>
          <strong>{t("Unresolved failures")}</strong>
          {bucket.failures.map((f) => (
            <div key={f.job_id || f.id} class="release-maintenance" style={{ alignItems: "center" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div>
                  {f.category} · {f.error_code || "—"}
                </div>
                <div class="form-help">
                  {f.error_message || ""} · {formatDateTime(f.created_at)}
                </div>
              </div>
              {f.retriable ? (
                <button
                  type="button"
                  class="btn btn-sm"
                  disabled={retryingJobId === f.job_id}
                  onClick={() => retryJob(f.job_id)}
                >
                  {t("Retry")}
                </button>
              ) : (
                <span class="form-help">{t("Not retriable")}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {!bucket.enrollments.length ? (
        <p class="form-help">{t("No contacts in this plan yet.")}</p>
      ) : (
        <>
          <strong>{t("Recent contacts")}</strong>
          {bucket.enrollments.map((e) => {
            const contact = contactsById[e.contact_id];
            const contactLabel = contact ? contact.name || "Unnamed contact" : e.contact_id;
            const meta = safeLookup(ENROLLMENT_STATUS_META, e.status);
            const jobs = bucket.jobsByEnrollment[e.id];
            return (
              <div
                key={e.id}
                class="release-maintenance"
                style={{ flexDirection: "column", alignItems: "stretch", gap: "6px" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                  <div>
                    <strong>{contactLabel}</strong>
                    <div class="form-help">
                      Step {e.current_step_order} · Started {formatDateTime(e.started_at)}
                    </div>
                  </div>
                  <span class={`badge ${meta ? meta.cls : "badge-neutral"}`}>
                    <span class="dot" />
                    {meta ? meta.label : e.status}
                  </span>
                </div>
                <div class="form-help">
                  {(e.status === "active" || e.status === "paused") && `Next action: ${formatDateTime(e.next_action_at)}`}
                  {e.status === "completed" && `Completed: ${formatDateTime(e.completed_at)}`}
                  {e.status === "stopped" && stoppedSentence(e)}
                  {e.status === "failed" &&
                    `Failed: ${formatDateTime(e.stopped_at)}${
                      e.stop_reason ? ` (${e.stop_reason})` : ""
                    } — see the failure below, or use Retry on the eligible job.`}
                </div>
                {jobs === null ? (
                  <p class="form-help">{t("Could not load recent steps.")}</p>
                ) : jobs && jobs.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    {jobs.map((j, idx) => {
                      const jm = safeLookup(JOB_STATUS_META, j.status);
                      const cancelled = j.status === "cancelled";
                      const skipped = j.status === "completed" && j.skipped_reason;
                      const detail = cancelled
                        ? (j.cancelled_reason ? ` · ${stopReasonLabel(j.cancelled_reason)}` : "") +
                          (j.cancelled_at ? ` · ${formatDateTime(j.cancelled_at)}` : "")
                        : skipped
                          ? ` · ${safeLookup(SKIP_REASON_META, j.skipped_reason) || "Email skipped"}`
                          : j.last_error
                            ? ` · ${j.last_error}`
                            : "";
                      const label = skipped ? "Skipped" : jm ? jm.label : j.status;
                      return (
                        <div key={j.id || idx} class="form-help">
                          {stepTypeLabel(j.job_type)}:{" "}
                          <span class={`badge ${jm ? jm.cls : "badge-neutral"}`}>{label}</span> · attempt{" "}
                          {j.attempts}/{j.max_attempts}
                          {detail}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p class="form-help">{t("No steps yet.")}</p>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

/* ─── AutomationPage ─────────────────────────────────────────────────────────── */
function AutomationPage({ activityOnly = false }) {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [rules, setRules] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [profile, setProfile] = useState(null);
  const [mailbox, setMailbox] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [liveStatus, setLiveStatus] = useState({ text: "", kind: "" });

  const [expandedRuleId, setExpandedRuleId] = useState(null);
  const [expandedActivityRuleId, setExpandedActivityRuleId] = useState(null);
  const [activityReloadSignal, setActivityReloadSignal] = useState(0);
  const [resumingId, setResumingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [planSearch, setPlanSearch] = useState("");
  const [openMenuRuleId, setOpenMenuRuleId] = useState(null);
  const [openMenuPos, setOpenMenuPos] = useState(null);

  // Professional overflow-menu behaviour: the fixed-position Delete
  // menu closes on scroll/resize (it would otherwise float away from
  // its button), on any click outside the menu/button, and on Escape.
  // Opening another card's menu replaces this one (single state).
  useEffect(() => {
    if (!openMenuRuleId) return undefined;
    const close = () => { setOpenMenuRuleId(null); setOpenMenuPos(null); };
    const closeOnOutside = (ev) => {
      if (ev.target.closest && ev.target.closest(".plan-overflow")) return;
      close();
    };
    const closeOnEsc = (ev) => { if (ev.key === "Escape") close(); };
    document.addEventListener("click", closeOnOutside);
    document.addEventListener("keydown", closeOnEsc);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("click", closeOnOutside);
      document.removeEventListener("keydown", closeOnEsc);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [openMenuRuleId]);

  const loadRules = useCallback(async () => {
    await Promise.resolve();
    setExpandedRuleId(null);
    setExpandedActivityRuleId(null);
    // No live-status text while loading: the centered LoadingState
    // spinner below already says "Loading automation plans…".
    setLiveStatus({ text: "", kind: "" });
    try {
      const [rulesRes, templatesRes, profileRes, mailboxRes] = await Promise.all([
        S().automationRules.list(),
        S().messageTemplates.list({ orderBy: "name" }),
        S().emailSenderProfile && typeof S().emailSenderProfile.get === "function"
          ? S().emailSenderProfile.get().catch(() => null)
          : Promise.resolve(null),
        S().mailbox && typeof S().mailbox.status === "function"
          ? S().mailbox.status().catch(() => null)
          : Promise.resolve(null),
      ]);
      setProfile(profileRes);
      setMailbox(mailboxRes);
      setRules(rulesRes || []);
      setTemplates(templatesRes || []);
      setLoaded(true);
      setError("");
      // No visible "Loaded N plans." line: the cards themselves
      // show the result, and empty states explain themselves below.
      setLiveStatus({ text: "", kind: "" });
    } catch (err) {
      setError((err && err.message) || "Unknown error");
      setLiveStatus({ text: t("Could not load follow-up plans."), kind: "error" });
    }
  }, [t]);

  useEffect(() => {
    // Single title like other pages; Plans/Activity tabs show the view.
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Follow-up Plans"); } }]);
    window.App.app.setTopActions("");
    loadRules();
  }, [activityOnly, loadRules]);

  function openRuleModal(existing) {
    openPreactModal({
      title: existing ? t("Edit Draft Plan") : t("Create Draft Plan"),
      wide: true,
      renderContent: (handle) => (
        <RuleModalBody existing={existing} onSaved={loadRules} handle={handle} />
      ),
    });
  }

  function openStarterPackModal() {
    const packs = (window.App.starterPacks && window.App.starterPacks.all()) || [];
    if (!packs.length) {
      window.App.app.toast(t("No starter packs are available."), "danger");
      return;
    }
    openPreactModal({
      title: t("Add starter plans"),
      wide: true,
      renderContent: (handle) => (
        <StarterPackModalBody packs={packs} onInstalled={loadRules} handle={handle} />
      ),
    });
  }

  function openManualEnroll(rule) {
    openPreactModal({
      title: t("Manually Enroll a Contact"),
      wide: true,
      renderContent: (handle) => (
        <ManualEnrollModalBody
          rule={rule}
          handle={handle}
          onEnrolled={() => {
            if (expandedActivityRuleId === rule.id) setActivityReloadSignal((x) => x + 1);
          }}
        />
      ),
    });
  }

  function confirmDeleteRule(rule) {
    window.App.app.confirmDialog(
      {
        title: t("Delete draft plan?"),
        message: `Delete “${rule.name}”? This also deletes its steps. This cannot be undone, and nothing was ever sent from it.`,
        okLabel: t("Delete"),
        danger: true,
      },
      async () => {
        try {
          await S().automationRules.delete(rule.id);
          window.App.app.toast(t("Deleted."), "success");
          await loadRules();
        } catch (err) {
          window.App.app.toast(t("Could not delete: ") + ((err && err.message) || "Unknown error"), "danger");
        }
      },
    );
  }

  function confirmActivateRule(rule) {
    window.App.app.confirmDialog(
      {
        title: t("Activate this plan?"),
        message: `Activate “${rule.name}”? Once email delivery is configured, RealtorCRM will begin automatically enrolling new matching contacts and running this plan's steps — including sending real emails and creating real tasks. Its steps and settings will be locked: you can still pause, resume, or archive it, but you can't edit a non-draft plan's configuration. Continue?`,
        okLabel: t("Activate"),
      },
      async () => {
        try {
          await S().automationRuntime.activate(rule.id);
          window.App.app.toast(t("Plan activated."), "success");
          await loadRules();
        } catch (err) {
          window.App.app.toast(activationErrorMessage(err), "danger");
        }
      },
    );
  }

  function confirmPauseRule(rule) {
    window.App.app.confirmDialog(
      {
        title: t("Pause this plan?"),
        message: `Pause “${rule.name}”? No new contacts will be enrolled and no further steps will run for contacts already in this plan until you resume it. Nothing already sent is undone. Continue?`,
        okLabel: t("Pause"),
      },
      async () => {
        try {
          await S().automationRuntime.pause(rule.id);
          window.App.app.toast(t("Plan paused."), "success");
          await loadRules();
        } catch (err) {
          window.App.app.toast(t("Could not pause: ") + ((err && err.message) || "Unknown error"), "danger");
        }
      },
    );
  }

  async function resumeRule(rule) {
    if (resumingId) return;
    setResumingId(rule.id);
    try {
      await S().automationRuntime.resume(rule.id);
      window.App.app.toast(t("Plan resumed."), "success");
      await loadRules();
    } catch (err) {
      window.App.app.toast(t("Could not resume: ") + ((err && err.message) || "Unknown error"), "danger");
    } finally {
      setResumingId(null);
    }
  }

  function confirmArchiveRule(rule) {
    window.App.app.confirmDialog(
      {
        title: t("Archive this plan?"),
        message: `Archive “${rule.name}”? Every contact currently active or paused in this plan will be stopped, and their next scheduled step will be cancelled. This plan can never be reactivated afterward. Its history (past enrollments, sends, and errors) is preserved and stays visible. This cannot be undone. Continue?`,
        okLabel: t("Archive"),
        danger: true,
      },
      async () => {
        try {
          await S().automationRuntime.archive(rule.id);
          window.App.app.toast(t("Plan archived."), "success");
          await loadRules();
        } catch (err) {
          window.App.app.toast(t("Could not archive: ") + ((err && err.message) || "Unknown error"), "danger");
        }
      },
    );
  }

  const profileEnabled = Boolean(profile && profile.is_enabled === true);
  const personalConnected = Boolean(
    mailbox &&
      mailbox.personal &&
      ((mailbox.personal.gmail && mailbox.personal.gmail.status === "connected") ||
        (mailbox.personal.microsoft && mailbox.personal.microsoft.status === "connected")),
  );

  const visibleRules = activityOnly ? rules.filter((r) => r.status !== "draft") : rules;
  const planCounts = {
    all: rules.length,
    active: rules.filter((r) => r.status === "active").length,
    draft: rules.filter((r) => r.status === "draft").length,
    paused: rules.filter((r) => r.status === "paused").length,
    archived: rules.filter((r) => r.status === "archived").length,
  };
  const planSearchTerm = planSearch.trim().toLowerCase();
  // Compact plan-card actions: one nowrap row pinned to the card bottom.
  const planActionBtnStyle = { padding: "7px 11px", fontSize: "13px", whiteSpace: "nowrap", flex: "none" };
  const filteredRules = activityOnly
    ? visibleRules
    : rules.filter(
        (r) =>
          (statusFilter === "all" || r.status === statusFilter) &&
          (!planSearchTerm || String(r.name || "").toLowerCase().includes(planSearchTerm)),
      );

  return (
    <div class="plans-page">
      {activityOnly ? (
        <PageHeader
          title={t("Activity")}
          subtitle={t("View enrollments, delivery history and failures for your follow-up plans.")}
        />
      ) : (
        <div>
          {/* No subtitle/stat cards: the shell relocates these actions
              into the Plans/Activity hub-tab row, counts live in chips. */}
          <PageHeader title={t("Follow-up Plans")}>
            <button type="button" id="autoStarterPackBtn" class="btn" onClick={openStarterPackModal}>
              {t("Add starter plans")}
            </button>
            <button type="button" id="autoCreateBtn" class="btn btn-primary" onClick={() => openRuleModal(null)}>
              {t("Create plan")}
            </button>
          </PageHeader>

          {loaded && !(profileEnabled && personalConnected) && (
            <div style={{ marginBottom: "16px" }}>
              {profileEnabled ? (
                <div class="release-callout">
                  <strong>{t("Sender profile enabled (Resend fallback).")}</strong>
                  <p style={{ margin: "6px 0 10px" }}>
                    {t("Connect your personal Gmail mailbox in Email Sending Settings to send follow-ups from your own inbox first.")}
                  </p>
                  <button
                    id="autoEmailSettingsBtn"
                    type="button"
                    class="btn btn-sm"
                    onClick={() => window.App.app.navigate("/settings/email-sending")}
                  >
                    {t("Open Email Sending Settings")}
                  </button>
                </div>
              ) : (
                <div class="release-callout release-callout-warning">
                  <strong>{t("Connect Gmail or configure Resend to start sending.")}</strong>
                  <p style={{ margin: "6px 0 10px" }}>
                    {t("Plans send from your connected Gmail mailbox first, with Resend as an optional fallback. Until one route is ready, drafts can be built but activation will wait. Editing a draft never sends anything.")}
                  </p>
                  <button
                    id="autoEmailSettingsBtn"
                    type="button"
                    class="btn btn-sm"
                    onClick={() => window.App.app.navigate("/settings/email-sending")}
                  >
                    {t("Open Email Sending Settings")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <p
        class={`profile-edit-message${liveStatus.kind ? ` ${liveStatus.kind}` : ""}`}
        aria-live="polite"
        role="status"
      >
        {liveStatus.text}
      </p>

      <div>
        {!loaded && !error ? (
          <LoadingState label={t("automation plans")} />
        ) : error ? (
          <div class="empty-state" role="alert">
            <div class="empty-title">{t("Could not load follow-up plans")}</div>
            <div class="empty-desc">{error}</div>
            <button type="button" class="btn btn-primary" onClick={loadRules}>
              {t("Retry")}
            </button>
          </div>
        ) : activityOnly && !visibleRules.length ? (
          <div key="empty-activity">
            <EmptyState
              title={t("No plan activity yet")}
              description={t("Activity is available after a plan leaves draft status.")}
            />
          </div>
        ) : !rules.length ? (
          <div key="empty-rules">
            <EmptyState
              icon={<Icon name="zap" />}
              title={t("No follow-up plans yet")}
              description={t("The easy way: connect Gmail, switch on ready-made follow-ups, and add your leads — about two minutes. Or build your own plan below.")}
              exampleLabel={t("Example")}
              example={(
                <>
                  <strong>{t("New Buyer Lead")}</strong>
                  <span>{t("3 emails · over 14 days")}</span>
                </>
              )}
            >
              <div style={{ display: "flex", gap: "8px", justifyContent: "center", flexWrap: "wrap", marginTop: "12px" }}>
                <button
                  type="button"
                  class="btn btn-primary"
                  data-followup-setup
                  onClick={() => window.App.app.navigate("/followup-setup")}
                >
                  {t("Set up follow-ups")}
                </button>
                <button type="button" class="btn" onClick={() => openRuleModal(null)}>
                  <Icon name="plus" /> {t("Create Draft Plan")}
                </button>
                <button type="button" class="btn" onClick={openStarterPackModal}>
                  <Icon name="plus" /> {t("Add starter plans")}
                </button>
              </div>
            </EmptyState>
          </div>
        ) : (
          <div key="rules-list">
            {!activityOnly && (
              <>
                <div
                  class="plan-toolbar"
                  style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "nowrap", marginBottom: "14px" }}
                >
                  <div
                    class="plan-filters"
                    role="group"
                    aria-label={t("Follow-up Plans")}
                    style={{ display: "flex", gap: "8px", flexWrap: "nowrap", overflowX: "auto", minWidth: 0 }}
                  >
                    {[
                      ["all", t("All")],
                      ["active", t("Active")],
                      ["draft", t("Draft")],
                      ["paused", t("Paused")],
                      ["archived", t("Archived")],
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        class={`plan-filter${statusFilter === key ? " is-active" : ""}`}
                        style={{ whiteSpace: "nowrap", flex: "none", padding: "7px 14px" }}
                        data-plan-filter={key}
                        aria-pressed={String(statusFilter === key)}
                        onClick={() => setStatusFilter(key)}
                      >
                        {label} · {planCounts[key]}
                      </button>
                    ))}
                  </div>
                  <div
                    class="plan-search search-wrap"
                    style={{ marginLeft: "auto", width: "300px", flex: "0 1 300px", minWidth: "150px" }}
                  >
                    <Icon name="search" />
                    <input
                      id="autoPlanSearch"
                      type="search"
                      value={planSearch}
                      onInput={(e) => setPlanSearch(e.target.value)}
                      placeholder={t("Search plans by name")}
                      aria-label={t("Search plans by name")}
                    />
                  </div>
                </div>
              </>
            )}
            {!filteredRules.length ? (
              <EmptyState
                title={t("No plans match your search.")}
                description={t("Try a different name or status filter.")}
              >
                <button
                  type="button"
                  class="btn"
                  style={{ marginTop: "12px" }}
                  onClick={() => {
                    setStatusFilter("all");
                    setPlanSearch("");
                  }}
                >
                  {t("Clear filters")}
                </button>
              </EmptyState>
            ) : (
              <div class="plan-grid" style={{ gap: "14px", alignItems: "stretch" }}>
                {filteredRules.map((rule) => {
                  const isDraft = rule.status === "draft";
                  const expanded = expandedRuleId === rule.id;
                  const activityExpanded = expandedActivityRuleId === rule.id;
                  const isExpanded = expanded || activityExpanded;
                  const statusMeta = safeLookup(RULE_STATUS_META, rule.status) || { label: "Unknown", cls: "badge-neutral" };
                  const readOnlyNote = {
                    active: "This plan is active: its steps are locked so an already-running plan can't silently change. Pause or archive it to stop it.",
                    paused: "This plan is paused: no new contacts are being enrolled and no further steps run until you resume it. Its steps stay locked while paused.",
                    archived: "This plan is archived: it can never run again. Its history stays visible below.",
                  }[rule.status];
                  const audience = rule.audience_filter || {};
                  const audienceParts = []
                    .concat(Array.isArray(audience.type_in) ? audience.type_in : [])
                    .concat(Array.isArray(audience.tags_any) ? audience.tags_any : [])
                    .concat(Array.isArray(audience.temperature_in) ? audience.temperature_in : []);

                  return (
                    <article
                      key={rule.id}
                      class={`plan-card${isExpanded ? " is-expanded" : ""}`}
                      style={{ padding: "16px 18px", height: "100%", boxSizing: "border-box" }}
                      data-rule-id={rule.id}
                      data-rule-status={rule.status}
                    >
                      <div class="plan-card-head" style={{ alignItems: "center", gap: "10px" }}>
                        <h2 class="plan-card-title" style={{ fontSize: "1.0625rem", lineHeight: 1.25 }}>{rule.name}</h2>
                        <span class={`badge plan-status-badge plan-status-${rule.status}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <p class="plan-card-desc" style={{ margin: "6px 0 10px", lineHeight: 1.45 }}>
                        {triggerSummaryText(rule.trigger_type, rule.trigger_config, rule.timezone, rule.audience_filter)}
                      </p>
                      <div class="plan-meta" style={{ gap: "6px", marginBottom: "10px" }}>
                        {audienceParts.length > 0 && (
                          <span class="plan-meta-badge">
                            <strong>{audienceParts.join(" · ")}</strong>
                          </span>
                        )}
                        <span class="plan-meta-badge">
                          {t("Trigger")}:{" "}
                          <strong>{safeLookup(TRIGGER_LABELS, rule.trigger_type) || t("Unknown")}</strong>
                        </span>
                        <span class="plan-meta-badge">
                          {t("Timezone")}: <strong>{rule.timezone}</strong>
                        </span>
                      </div>
                      <div
                        class="plan-settings"
                        style={{ marginTop: "auto", paddingTop: "10px", gap: "6px 12px" }}
                      >
                        <span>
                          {t("Daily limit")} <strong>{rule.daily_enrollment_limit}</strong>
                        </span>
                        <span>
                          <span class="plan-setting-mark" aria-hidden="true">
                            {rule.stop_on_reply ? "✓" : "—"}
                          </span>{" "}
                          {t("Stop on reply")}
                          {rule.stop_on_reply ? "" : ` (${t("Off")})`}
                        </span>
                        <span>
                          <span class="plan-setting-mark" aria-hidden="true">
                            {rule.stop_on_unsubscribe ? "✓" : "—"}
                          </span>{" "}
                          {t("Stop on unsubscribe")}
                          {rule.stop_on_unsubscribe ? "" : ` (${t("Off")})`}
                        </span>
                      </div>

                      <div
                        class="plan-card-actions"
                        style={{ flexWrap: "nowrap", overflowX: "auto", gap: "8px", marginTop: "12px", scrollbarWidth: "none" }}
                      >
                        <button
                          type="button"
                          class="btn btn-sm" style={planActionBtnStyle}
                          data-view-steps={rule.id}
                          aria-expanded={String(expanded)}
                          onClick={() => setExpandedRuleId(expanded ? null : rule.id)}
                        >
                          {expanded ? t("Hide Steps") : t("View Steps")}
                        </button>
                        {!isDraft && (
                          <button
                            type="button"
                            class="btn btn-sm" style={planActionBtnStyle}
                            data-view-activity={rule.id}
                            aria-expanded={String(activityExpanded)}
                            onClick={() => setExpandedActivityRuleId(activityExpanded ? null : rule.id)}
                          >
                            {activityExpanded ? t("Hide Activity") : t("View Activity")}
                          </button>
                        )}
                        {isDraft && (
                          <button type="button" class="btn btn-sm" style={planActionBtnStyle} data-edit-rule={rule.id} onClick={() => openRuleModal(rule)}>
                            {t("Edit")}
                          </button>
                        )}
                        <span class="plan-actions-spacer" style={{ flex: "1 1 auto", minWidth: "4px" }} />
                        {rule.status === "active" && rule.trigger_type === "manual" && (
                          <button type="button" class="btn btn-sm" style={planActionBtnStyle} onClick={() => openManualEnroll(rule)}>
                            {t("Manually Enroll…")}
                          </button>
                        )}
                        {isDraft && (
                          <button type="button" class="btn btn-sm btn-primary" style={planActionBtnStyle} onClick={() => confirmActivateRule(rule)}>
                            {t("Activate")}
                          </button>
                        )}
                        {rule.status === "active" && (
                          <button type="button" class="btn btn-sm" style={planActionBtnStyle} onClick={() => confirmPauseRule(rule)}>
                            {t("Pause")}
                          </button>
                        )}
                        {rule.status === "paused" && (
                          <button
                            type="button"
                            class="btn btn-sm btn-primary" style={planActionBtnStyle}
                            disabled={resumingId === rule.id}
                            onClick={() => resumeRule(rule)}
                          >
                            {t("Resume")}
                          </button>
                        )}
                        {(rule.status === "active" || rule.status === "paused") && (
                          <button type="button" class="btn btn-sm" style={planActionBtnStyle} onClick={() => confirmArchiveRule(rule)}>
                            {t("Archive")}
                          </button>
                        )}
                        {isDraft && (
                          <span class="plan-overflow">
                            <button
                              type="button"
                              class="btn btn-sm plan-overflow-btn" style={{ flex: "none" }}
                              data-plan-overflow={rule.id}
                              aria-label={t("More actions")}
                              aria-haspopup="menu"
                              aria-expanded={String(openMenuRuleId === rule.id)}
                              onClick={(e) => {
                                // Fixed menu: the nowrap actions row scrolls
                                // horizontally and would clip an absolute menu.
                                const r = e.currentTarget.getBoundingClientRect();
                                setOpenMenuPos({ top: r.top - 6, left: r.right });
                                setOpenMenuRuleId(openMenuRuleId === rule.id ? null : rule.id);
                              }}
                            >
                              ⋯
                            </button>
                            {openMenuRuleId === rule.id && (
                              <span
                                class="plan-overflow-menu"
                                role="menu"
                                style={openMenuPos ? {
                                  position: "fixed", top: `${openMenuPos.top}px`, left: `${openMenuPos.left}px`,
                                  right: "auto", bottom: "auto", transform: "translate(-100%, -100%)",
                                } : undefined}
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  class="plan-overflow-item plan-overflow-item-danger"
                                  data-delete-rule={rule.id}
                                  onClick={() => {
                                    setOpenMenuRuleId(null);
                                    confirmDeleteRule(rule);
                                  }}
                                >
                                  {t("Delete")}
                                </button>
                              </span>
                            )}
                          </span>
                        )}
                      </div>

                      {isExpanded && readOnlyNote && (
                        <div class="release-callout release-callout-warning" style={{ marginTop: "14px" }}>
                          <p style={{ margin: 0 }}>{readOnlyNote}</p>
                        </div>
                      )}
                      {expanded && (
                        <StepsPanel
                          rule={rule}
                          templates={templates}
                          onTemplateCreated={(created) =>
                            setTemplates((prev) =>
                              prev
                                .filter((item) => item.id !== created.id)
                                .concat([created])
                                .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""))),
                            )
                          }
                        />
                      )}
                      {activityExpanded && (
                        <ActivityPanel rule={rule} reloadSignal={activityReloadSignal} />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function render(pane, activityOnly = false) {
  if (!pane) return;
  mountPage(pane, <AutomationPage activityOnly={activityOnly} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.automation = {
  render,
  renderActivity: (pane) => render(pane, true),
};
