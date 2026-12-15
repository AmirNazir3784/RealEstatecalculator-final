import { useEffect, useState } from "preact/hooks";
import { openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import {
  DEFAULT_PACK_IDS,
  mailboxConnected,
  openAddLeads,
  personalMailbox,
  plainFollowupError,
  turnOnFollowups,
} from "../components/followup.js";

// Simple design (DESIGN.md §4): one merged 3-step wizard —
// 1 Your profile, 2 Connect Gmail, 3 Add leads. It replaces the
// old 5-step guide plus the separate follow-up setup entry: the
// Gmail step reuses the existing mailbox connect and the same
// turn-on helper as #/followup-setup, and Add leads reuses the
// existing lead-file import / quick-add. Completion is the same
// flag as before (settings.onboardingDone), so maybeOpen logic
// and workspaces that already finished are unaffected.
const LAST_STEP = 3;
const COUNTRY_CODE = /^\+?[0-9]{1,4}$/;
let draft = null;

function getSettings() {
  return (window.App.store.getState() && window.App.store.getState().settings) || {};
}

export function isDone() {
  return getSettings().onboardingDone === true;
}

// Legacy 5-step places map onto the merged wizard: old step 4
// (sender details) resumes at Connect Gmail, old step 5 (done
// screen) at Add leads. New places are only ever saved as 1-3.
function normalizeStep(n) {
  if (n === 4) return 2;
  if (Number.isInteger(n) && n >= 1 && n <= LAST_STEP) return n;
  if (n === 5) return LAST_STEP;
  return 1;
}

function storedStep() {
  return normalizeStep(Number(getSettings().onboardingStep));
}

function cloudUser() {
  return window.App.cloud && typeof window.App.cloud.getUser === "function"
    ? window.App.cloud.getUser()
    : null;
}

export function browserZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch (_) {
    return null;
  }
}

export function checklist(state) {
  const s = (state && state.settings) || {};
  const contacts = (state && state.contacts) || [];
  const activities = (state && state.activities) || [];
  const rules = (state && state.onboardingRules) || [];
  return [
    {
      id: "profile",
      get label() { return window.App.i18n.t("Add your name and time zone"); },
      done: Boolean(String(s.agentName || "").trim()) && s.timezoneConfirmed === true,
      route: "/settings/business-profile",
    },
    {
      id: "contacts",
      get label() { return window.App.i18n.t("Bring in your contacts"); },
      done: contacts.length > 0,
      route: "/contacts",
    },
    {
      id: "pack",
      get label() { return window.App.i18n.t("Add a starter sequence"); },
      done: rules.length > 0,
      route: "/automation",
    },
    {
      id: "review",
      get label() { return window.App.i18n.t("Read one sequence and make it sound like you"); },
      done: rules.some((r) => r.status && r.status !== "draft"),
      route: "/automation",
    },
    {
      id: "logged",
      get label() { return window.App.i18n.t("Log your first follow-up"); },
      done: activities.length > 0,
      route: "/daily",
    },
  ];
}

export function TimezoneNudgeCard({ onDone }) {
  const { t } = useI18n();
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);

  const s = getSettings();
  if (hidden || s.timezoneConfirmed === true || (s.timezone || "UTC") !== "UTC") return null;
  const zone = browserZone();
  if (!zone || zone === "UTC") return null;

  async function settle(tz) {
    setBusy(true);
    try {
      await window.App.store.settings.update(tz ? { timezone: tz, timezoneConfirmed: true } : { timezoneConfirmed: true });
      window.App.app.toast(tz ? `${t("Time zone set to ")}${tz}.` : t("Staying on UTC."), "success");
      setHidden(true);
      if (typeof onDone === "function") onDone();
    } catch (err) {
      setBusy(false);
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
    }
  }

  return (
    <section class="card" id="tzNudge" data-zone={zone}>
      <div class="card-body">
        <div class="split-row">
          <div class="split-row-main">
            <div class="split-row-label">
              <strong>{t("Your time zone is UTC. Use {0}?", zone)}</strong>
              <div class="form-help">
                {t("This decides what counts as \"today\" in your reminders, and when birthday messages go out.")}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button type="button" class="btn btn-primary btn-sm" id="tzNudgeUse" disabled={busy} onClick={() => settle(zone)}>
              {t("Use it")}
            </button>
            <button type="button" class="btn btn-sm" id="tzNudgeKeep" disabled={busy} onClick={() => settle(null)}>
              {t("Keep UTC")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function GettingStartedChecklistCard({ state, onChanged }) {
  const { t } = useI18n();
  const [dismissed, setDismissed] = useState(false);

  const s = (state && state.settings) || {};
  if (dismissed || s.gettingStartedDismissed === true) return null;
  const items = checklist(state);
  const doneCount = items.filter((i) => i.done).length;
  if (doneCount === items.length) return null;

  async function onDismiss() {
    try {
      await window.App.store.settings.update({ gettingStartedDismissed: true });
      setDismissed(true);
      if (typeof onChanged === "function") onChanged();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
    }
  }

  return (
    <section class="card" id="gettingStarted">
      <div class="card-header">
        <div class="card-title">
          {t("Getting started")} <span class="today-count">{t("{0} of {1}", doneCount, items.length)}</span>
        </div>
        <button type="button" class="btn btn-sm" id="gsDismiss" onClick={onDismiss}>{t("Hide this")}</button>
      </div>
      <div class="card-body zero">
        {items.map((i) => (
          <div key={i.id} class="today-row">
            <div class="today-row-main">
              <div class="today-row-name">{i.done ? "\u2713 " : ""}{i.label}</div>
            </div>
            {i.done ? null : (
              <div class="fu-bar">
                <button type="button" class="btn btn-sm" data-gs-go={i.route} onClick={() => window.App.app.navigate(i.route)}>
                  {t("Do it")}
                </button>
              </div>
            )}
          </div>
        ))}
        <div class="today-more">
          <button type="button" class="btn btn-sm" id="gsReopen" onClick={() => open(1)}>
            {t("Open the setup guide")}
          </button>
        </div>
      </div>
    </section>
  );
}

// Legacy HTML/wiring APIs preserved for any caller (e.g. non-Preact callers)
export function timezoneNudgeHtml() {
  const U = window.App.util;
  const s = getSettings();
  if (s.timezoneConfirmed === true || (s.timezone || "UTC") !== "UTC") return "";
  const zone = browserZone();
  if (!zone || zone === "UTC") return "";
  return window.App.i18n.html`
    <section class="card" id="tzNudge" data-zone="${window.App.i18n.value(() => U.esc(zone))}">
      <div class="card-body">
        <div class="split-row">
          <div class="split-row-main"><div class="split-row-label">
            <strong>Your time zone is UTC. Use ${window.App.i18n.value(() => U.esc(zone))}?</strong>
            <div class="form-help">This decides what counts as "today" in your reminders, and when birthday messages go out.</div>
          </div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm" id="tzNudgeUse">Use it</button>
            <button type="button" class="btn btn-sm" id="tzNudgeKeep">Keep UTC</button>
          </div>
        </div>
      </div>
    </section>`;
}

export function wireTimezoneNudge(container, onDone) {
  const card = container.querySelector("#tzNudge");
  if (!card) return;
  const zone = card.getAttribute("data-zone");
  const settle = async (tz) => {
    card.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    try {
      await window.App.store.settings.update(tz ? { timezone: tz, timezoneConfirmed: true } : { timezoneConfirmed: true });
      window.App.app.toast(tz ? `${window.App.i18n.t("Time zone set to ")}${tz}.` : window.App.i18n.t("Staying on UTC."), "success");
      card.remove();
      if (typeof onDone === "function") onDone();
    } catch (err) {
      card.querySelectorAll("button").forEach((b) => { b.disabled = false; });
      window.App.app.toast(window.App.i18n.t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
    }
  };
  const use = card.querySelector("#tzNudgeUse");
  const keep = card.querySelector("#tzNudgeKeep");
  if (use) use.addEventListener("click", () => settle(zone));
  if (keep) keep.addEventListener("click", () => settle(null));
}

export function checklistHtml(state) {
  const U = window.App.util;
  const s = (state && state.settings) || {};
  if (s.gettingStartedDismissed === true) return "";
  const items = checklist(state);
  const doneCount = items.filter((i) => i.done).length;
  if (doneCount === items.length) return "";
  return window.App.i18n.html`
    <section class="card" id="gettingStarted">
      <div class="card-header">
        <div class="card-title">Getting started
          <span class="today-count">${window.App.i18n.value(() => doneCount)} of ${window.App.i18n.value(() => items.length)}</span>
        </div>
        <button type="button" class="btn btn-sm" id="gsDismiss">Hide this</button>
      </div>
      <div class="card-body zero">
        ${window.App.i18n.value(() => items.map((i) => window.App.i18n.html`
          <div class="today-row">
            <div class="today-row-main">
              <div class="today-row-name">${window.App.i18n.value(() => (i.done ? "\u2713 " : ""))}${window.App.i18n.value(() => U.esc(i.label))}</div>
            </div>
            ${window.App.i18n.value(() => (i.done ? "" : window.App.i18n.html`<div class="fu-bar"><button type="button" class="btn btn-sm" data-gs-go="${window.App.i18n.value(() => U.esc(i.route))}">Do it</button></div>`))}
          </div>`).join(""))}
        <div class="today-more">
          <button type="button" class="btn btn-sm" id="gsReopen">Open the setup guide</button>
        </div>
      </div>
    </section>`;
}

export function wireChecklist(container, onChanged) {
  const card = container.querySelector("#gettingStarted");
  if (!card) return;
  card.addEventListener("click", async (e) => {
    const go = e.target.closest("[data-gs-go]");
    if (go) { window.App.app.navigate(go.getAttribute("data-gs-go")); return; }
    if (e.target.closest("#gsReopen")) { open(1); return; }
    if (e.target.closest("#gsDismiss")) {
      try {
        await window.App.store.settings.update({ gettingStartedDismissed: true });
        card.remove();
        if (typeof onChanged === "function") onChanged();
      } catch (err) {
        window.App.app.toast(window.App.i18n.t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
      }
    }
  });
}

function WhatYouGetCard() {
  const { t } = useI18n();
  const items = [
    [t("Welcome email in minutes"), t("Every new lead, from your Gmail")],
    [t("Call reminders"), t("Day 2 and day 5, on your Today page")],
    [t("Reply alerts"), t("Plan pauses, you get a notification")],
  ];
  return (
    <aside class="card simple-onboarding-get">
      <div class="card-body">
        <div class="card-title">{t("What you get")}</div>
        {items.map(([title, sub]) => (
          <div key={title} class="simple-onboarding-get-item">
            <div>
              <strong>{title}</strong>
              <span>{sub}</span>
            </div>
            <span class="badge badge-success">{t("Auto")}</span>
          </div>
        ))}
        <p class="form-help">{t("Skip anything and finish later from Settings.")}</p>
      </div>
    </aside>
  );
}

function WizardStepBody({ initialStep, handle }) {
  const { t } = useI18n();
  const s = getSettings();
  const user = cloudUser();
  const meta = (user && user.user_metadata) || {};
  if (draft === null) draft = {};

  const [step, setStep] = useState(initialStep);
  const [agentName, setAgentName] = useState(
    draft.agentName != null ? draft.agentName : (s.agentName || meta.full_name || meta.name || ""),
  );
  const [agencyName, setAgencyName] = useState(
    draft.agencyName != null ? draft.agencyName : (s.agencyName || ""),
  );
  const [agentEmail, setAgentEmail] = useState(
    draft.agentEmail != null ? draft.agentEmail : (s.agentEmail || (user && user.email) || ""),
  );
  const [defaultCountryCode, setDefaultCountryCode] = useState(
    draft.defaultCountryCode != null ? draft.defaultCountryCode : (s.defaultCountryCode || ""),
  );
  const [timezone, setTimezone] = useState(draft.timezone || s.timezone || browserZone() || "UTC");
  const [zoneList, setZoneList] = useState([]);
  const [stepError, setStepError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mailbox, setMailbox] = useState(null);
  const [mailboxChecked, setMailboxChecked] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [turnOnBusy, setTurnOnBusy] = useState(false);
  const [turnOnMsg, setTurnOnMsg] = useState("");
  const [turnOnFailures, setTurnOnFailures] = useState([]);
  const [autoTurnOnTried, setAutoTurnOnTried] = useState(false);

  const connected = mailboxConnected(mailbox);
  const mailboxInfo = personalMailbox(mailbox);
  const stepTitles = [t("Your profile"), t("Connect Gmail"), t("Add your leads")];

  useEffect(() => {
    setStepError("");
    const titleEl = handle.modal && handle.modal.querySelector(".modal-title");
    if (titleEl) titleEl.textContent = `${stepTitles[step - 1]}  (${step} of ${LAST_STEP})`;
  }, [step]);

  useEffect(() => {
    if (step !== 1 || zoneList.length || !window.App.store.settings.listTimezones) return;
    window.App.store.settings.listTimezones().then((names) => {
      if (Array.isArray(names)) setZoneList(names);
    }).catch(() => {});
  }, [step]);

  // Step 2 shows the real mailbox state, same status call the
  // follow-up setup page and Email Sending settings use.
  useEffect(() => {
    if (step !== 2 || mailboxChecked) return;
    const api = window.App.store.mailbox;
    if (!api || typeof api.status !== "function") {
      setMailboxChecked(true);
      return;
    }
    let live = true;
    api.status()
      .then((mb) => { if (live) { setMailbox(mb); setMailboxChecked(true); } })
      .catch(() => { if (live) setMailboxChecked(true); });
    return () => { live = false; };
  }, [step, mailboxChecked]);

  async function saveStepNumber(next) {
    try { await window.App.store.settings.update({ onboardingStep: next }); } catch (_) { /* ignore */ }
  }

  async function finish(skipped) {
    try {
      await window.App.store.settings.update({ onboardingDone: true, onboardingStep: LAST_STEP });
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
      return false;
    }
    if (!skipped) window.App.app.toast(t("You are set up. This is your day."), "success");
    const dailyOn = !window.App.customization
      || typeof window.App.customization.isRouteEnabled !== "function"
      || window.App.customization.isRouteEnabled("/daily");
    window.App.app.navigate(dailyOn ? "/daily" : "/dashboard");
    return true;
  }

  async function connectGmail() {
    if (connectBusy) return;
    const api = window.App.store.mailbox;
    if (!api || typeof api.start !== "function") {
      setConnectError(t("Gmail connecting is not available here yet. Open follow-up setup to connect."));
      return;
    }
    setConnectBusy(true);
    setConnectError("");
    // Resume on this step when Google sends the agent back.
    await saveStepNumber(2);
    try {
      const { authUrl } = await api.start("personal", "gmail");
      try { window.location.assign(authUrl); } catch (_) { /* test / blocked navigation */ }
    } catch (err) {
      setConnectBusy(false);
      setConnectError(plainFollowupError(err));
    }
  }

  async function turnOn() {
    if (turnOnBusy) return;
    setTurnOnBusy(true);
    setTurnOnMsg("");
    setTurnOnFailures([]);
    try {
      const result = await turnOnFollowups({
        store: window.App.store,
        starterPacks: window.App.starterPacks,
        pickedIds: DEFAULT_PACK_IDS,
        mailbox,
      });
      setTurnOnFailures(result.failures || []);
      if (!result.failures || !result.failures.length) {
        setTurnOnMsg(t("Follow-ups are ON. Nothing sends until a new lead is added."));
      }
    } catch (err) {
      setTurnOnFailures([{ packLabel: t("Follow-ups"), message: plainFollowupError(err) }]);
    } finally {
      setTurnOnBusy(false);
    }
  }

  // Mockup §4: follow-ups turn on automatically once Gmail is
  // connected. Only while onboarding is unfinished (the return
  // from Google sign-in resumes here); reopening the guide later
  // keeps the explicit button. turnOnFollowups is idempotent for
  // plans already on, and failures stay named inline.
  useEffect(() => {
    if (step !== 2 || !mailboxChecked || !connected || autoTurnOnTried) return;
    if (isDone()) return;
    setAutoTurnOnTried(true);
    turnOn();
  }, [step, mailboxChecked, connected, autoTurnOnTried]);

  async function openFollowupSetup() {
    await saveStepNumber(2);
    handle.close();
    window.App.app.navigate("/followup-setup");
  }

  async function handleLeadAction(what) {
    await saveStepNumber(LAST_STEP);
    handle.close();
    if (what === "file") {
      await openAddLeads();
    } else if (what === "manual" && window.App.quickAdd && (!window.App.workspace || window.App.workspace.canCreate("contacts"))) {
      window.App.quickAdd.open();
    } else {
      window.App.app.navigate("/contacts");
    }
  }

  async function commitCurrentStep() {
    setStepError("");
    if (step !== 1) return true;
    try {
      const m = handle.modal;
      const read = (sel, fallback) => (m && m.querySelector(sel) ? m.querySelector(sel).value : fallback);
      const rawName = read("#obName", agentName);
      const rawAgency = read("#obAgency", agencyName);
      const rawEmail = read("#obEmail", agentEmail);
      const rawCode = read("#obCountry", defaultCountryCode);
      const rawZone = read("#obZone", timezone);
      setAgentName(rawName);
      setAgencyName(rawAgency);
      setAgentEmail(rawEmail);
      setDefaultCountryCode(rawCode);
      setTimezone(rawZone);
      const name = rawName.trim();
      const agency = rawAgency.trim();
      const email = rawEmail.trim();
      const code = rawCode.trim();
      const zone = rawZone.trim();
      if (code && !COUNTRY_CODE.test(code)) {
        setStepError(t("A country code is an optional + and 1 to 4 digits, like +971."));
        return false;
      }
      draft.agentName = name;
      draft.agencyName = agency;
      draft.agentEmail = email;
      draft.defaultCountryCode = code;
      draft.timezone = zone;
      const patch = { onboardingStep: 2 };
      if (name) patch.agentName = name;
      if (agency) patch.agencyName = agency;
      if (email) patch.agentEmail = email;
      if (code) patch.defaultCountryCode = code.charAt(0) === "+" ? code : `+${code}`;
      if (zone) { patch.timezone = zone; patch.timezoneConfirmed = true; }
      await window.App.store.settings.update(patch);
      return true;
    } catch (err) {
      setStepError((err && err.message) || "Unknown error");
      return false;
    }
  }

  async function onNext() {
    if (busy) return;
    setBusy(true);
    const ok = await commitCurrentStep();
    if (!ok) { setBusy(false); return; }
    if (step === LAST_STEP) {
      if (await finish(false)) handle.close();
      else setBusy(false);
      return;
    }
    const target = step + 1;
    await saveStepNumber(target);
    setBusy(false);
    setStep(target);
  }

  async function onSkip() {
    if (step === LAST_STEP) {
      if (await finish(true)) handle.close();
      return;
    }
    const target = step + 1;
    await saveStepNumber(target);
    setStep(target);
  }

  return (
    <>
      <div class="modal-body">
        <ol class="fu-steps" aria-label={t("Setup steps")}>
          {stepTitles.map((title, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "active" : "";
            return (
              <li key={title} class={`fu-step${state ? ` is-${state}` : ""}`}
                aria-current={state === "active" ? "step" : undefined}>
                <span class="fu-step-num" aria-hidden="true">{n < step ? "\u2713" : n}</span>
                <strong>{n} · {title}</strong>
              </li>
            );
          })}
        </ol>
        <div class="simple-onboarding-layout">
          <div class="simple-onboarding-main">
            {step === 1 ? (
              <>
                <p class="form-help">{t("Pre-filled from your sign-in where we could — change anything that is wrong.")}</p>
                <div class="form-grid">
                  <label class="field full">
                    <span>{t("Your name")}</span>
                    <input id="obName" maxlength="120" defaultValue={agentName} onInput={(e) => setAgentName(e.target.value)} />
                    <span class="form-help">{t("Used to sign the emails you send.")}</span>
                  </label>
                  <label class="field full">
                    <span>{t("Agency")}</span>
                    <input id="obAgency" maxlength="120" defaultValue={agencyName} onInput={(e) => setAgencyName(e.target.value)} />
                  </label>
                  <label class="field full">
                    <span>{t("Your email")}</span>
                    <input id="obEmail" type="email" maxlength="254" defaultValue={agentEmail} onInput={(e) => setAgentEmail(e.target.value)} />
                    <span class="form-help">{t("Where replies go. Your own address is fine.")}</span>
                  </label>
                  <label class="field">
                    <span>{t("Default country code")}</span>
                    <input
                      id="obCountry"
                      maxlength="5"
                      inputmode="tel"
                      placeholder="e.g. +971"
                      defaultValue={defaultCountryCode}
                      onInput={(e) => setDefaultCountryCode(e.target.value)}
                    />
                    <span class="form-help">{t("So Call and WhatsApp reach numbers stored without one.")}</span>
                  </label>
                  <label class="field">
                    <span>{t("Time zone")}</span>
                    <input
                      id="obZone"
                      list="obZoneList"
                      maxlength="64"
                      defaultValue={timezone}
                      onInput={(e) => setTimezone(e.target.value)}
                    />
                    <datalist id="obZoneList">
                      {zoneList.map((n) => <option key={n} value={n} />)}
                    </datalist>
                    <span class="form-help">{t("Decides what counts as \"today\".")}</span>
                  </label>
                </div>
                {stepError ? (
                  <span class="field-error" id="obStep1Error" role="alert" style={{ display: "block", color: "var(--danger)" }}>
                    {stepError}
                  </span>
                ) : null}
              </>
            ) : step === 2 ? (
              <>
                <p class="form-help">
                  {t("One click. Follow-up emails go from your own Gmail, signed with your name. No passwords shared, disconnect anytime.")}
                </p>
                {connected ? (
                  <>
                    <p class="form-help">
                      <span class="badge badge-success"><span class="dot" />{t("Connected")}</span>{" "}
                      {mailboxInfo && mailboxInfo.email}
                    </p>
                    <p class="form-help">
                      {t("Turn follow-ups on now — Buyer, Seller and Past-client plans switch on here. Pause anytime.")}
                    </p>
                    <div class="simple-onboarding-actions">
                      <button type="button" class="btn btn-primary" data-ob-turn-on disabled={turnOnBusy} onClick={turnOn}>
                        {turnOnBusy ? t("Turning on…") : t("Turn on follow-ups")}
                      </button>
                    </div>
                    {turnOnMsg ? <p class="form-help" role="status">{turnOnMsg}</p> : null}
                    {turnOnFailures.length ? (
                      <div class="release-callout release-callout-warning" role="alert" data-ob-turn-on-failures>
                        <strong>{t("These plans couldn't be switched on:")}</strong>
                        <ul>
                          {turnOnFailures.map((f, i) => (
                            <li key={i}><strong>{f.packLabel}:</strong> {f.message}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <div class="simple-onboarding-actions">
                    <button
                      type="button"
                      class="btn btn-primary"
                      data-ob-connect-gmail
                      disabled={connectBusy}
                      onClick={connectGmail}
                    >
                      {connectBusy ? t("Opening Google sign-in…") : t("Connect Gmail")}
                    </button>
                    <button type="button" class="btn" data-ob-action="followup-setup" onClick={openFollowupSetup}>
                      {t("Open follow-up setup")}
                    </button>
                  </div>
                )}
                {connectError ? (
                  <div class="release-callout release-callout-warning" role="alert" style={{ marginTop: "12px" }}>
                    <p style={{ margin: 0 }}>{connectError}</p>
                  </div>
                ) : null}
                <p class="form-help">
                  {t("Follow-ups turn on once Gmail is connected. You can skip this and connect later in Settings.")}
                </p>
              </>
            ) : (
              <>
                <p class="form-help">
                  {t("Import an Excel or CSV file, or add leads one by one. Only include people who agreed to hear from you.")}
                </p>
                <div class="form-grid">
                  <button type="button" class="btn btn-block" data-ob-action="file" onClick={() => handleLeadAction("file")}>
                    {t("Import a spreadsheet or CSV")}
                  </button>
                  <button type="button" class="btn btn-block" data-ob-action="manual" onClick={() => handleLeadAction("manual")}>
                    {t("Add one by hand")}
                  </button>
                </div>
                <p class="form-help">
                  {t("Each of these opens the normal screen for it. Your place is saved. Reopen the Setup Guide in Settings when you are ready to continue.")}
                </p>
                <p class="form-help">
                  {t("Anything you skipped is in Settings, and you can reopen this guide from Settings.")}
                </p>
              </>
            )}
          </div>
          <WhatYouGetCard />
        </div>
      </div>
      <div class="modal-footer">
        {step > 1 ? (
          <button type="button" class="btn" data-role="back" onClick={() => setStep(step - 1)}>
            {t("Back")}
          </button>
        ) : null}
        <button type="button" class="btn" data-role="skip" onClick={onSkip}>
          {t("Skip for now")}
        </button>
        <button type="button" class="btn btn-primary" data-role="next" disabled={busy} onClick={onNext}>
          {step === LAST_STEP ? t("Finish") : t("Continue")}
        </button>
      </div>
    </>
  );
}

export function open(startStep) {
  try {
    return openWizard(startStep);
  } catch (err) {
    console.error("[onboarding.open] Failed:", err);
    if (window.App.app && window.App.app.toast) {
      window.App.app.toast(window.App.i18n.t("Could not open this action. Please try again."), "danger");
    }
    return null;
  }
}

function openWizard(startStep) {
  const initialStep = Number.isInteger(startStep) ? normalizeStep(startStep) : storedStep();
  if (draft === null) draft = {};

  return openPreactModal({
    title: window.App.i18n.t("Your profile"),
    wide: true,
    renderContent: (handle) => (
      <WizardStepBody initialStep={initialStep} handle={handle} />
    ),
  });
}

// Old /onboarding route: land on Today (or Dashboard) with the
// merged wizard open at the saved step — no separate page.
export function render() {
  const dailyOn = !window.App.customization
    || typeof window.App.customization.isRouteEnabled !== "function"
    || window.App.customization.isRouteEnabled("/daily");
  window.App.app.navigate(dailyOn ? "/daily" : "/dashboard");
  open(storedStep());
}

export function maybeOpen() {
  if (isDone()) return false;
  if (/^#\/join(?:\?|$)/.test(window.location.hash || "")) return false;
  if (window.App.workspace && !window.App.workspace.canEditSettings()) return false;
  open(storedStep());
  return true;
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.onboarding = {
  render,
  maybeOpen,
  open,
  isDone,
  timezoneNudgeHtml,
  wireTimezoneNudge,
  checklist,
  checklistHtml,
  wireChecklist,
  browserZone,
};
