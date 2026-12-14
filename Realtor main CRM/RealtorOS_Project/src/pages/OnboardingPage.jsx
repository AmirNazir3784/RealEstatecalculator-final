import { useEffect, useState } from "preact/hooks";
import { openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";

const LAST_STEP = 5;
const COUNTRY_CODE = /^\+?[0-9]{1,4}$/;
let draft = null;

function getSettings() {
  return (window.App.store.getState() && window.App.store.getState().settings) || {};
}

export function isDone() {
  return getSettings().onboardingDone === true;
}

function storedStep() {
  const n = Number(getSettings().onboardingStep);
  return Number.isInteger(n) && n >= 1 && n <= LAST_STEP ? n : 1;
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

function WizardStepBody({ initialStep, solo, initialOptional, handle }) {
  const { t } = useI18n();
  const s = getSettings();
  if (draft === null) draft = { packs: [] };

  const [step, setStep] = useState(initialStep);
  const [optional, setOptional] = useState(initialOptional);
  const [agentName, setAgentName] = useState(draft.agentName != null ? draft.agentName : (s.agentName || ""));
  const [defaultCountryCode, setDefaultCountryCode] = useState(
    draft.defaultCountryCode != null ? draft.defaultCountryCode : (s.defaultCountryCode || ""),
  );
  const [timezone, setTimezone] = useState(draft.timezone || s.timezone || browserZone() || "UTC");
  const [zoneList, setZoneList] = useState([]);
  const [packs, setPacks] = useState(draft.packs || []);
  const [senderName, setSenderName] = useState(draft.senderName != null ? draft.senderName : (draft.agentName || s.agentName || ""));
  const [senderReply, setSenderReply] = useState(draft.senderReply != null ? draft.senderReply : (s.agentEmail || ""));
  const [stepError, setStepError] = useState("");
  const [busy, setBusy] = useState(false);

  const nextStep = () => (solo && !optional && step === 2 ? LAST_STEP : step + 1);
  const allPacks = (window.App.starterPacks && window.App.starterPacks.all()) || [];

  useEffect(() => {
    setStepError("");
    const titleEl = handle.modal && handle.modal.querySelector(".modal-title");
    if (titleEl) {
      const titles = {
        1: t("Your business"),
        2: t("Bring in your contacts"),
        3: t("Follow-ups to start from"),
        4: t("Who your emails come from"),
        5: t("That is it"),
      };
      const curNum = solo && !optional ? (step === LAST_STEP ? 3 : step) : step;
      const totNum = solo && !optional ? 3 : LAST_STEP;
      titleEl.textContent = `${titles[step]}  (${curNum} of ${totNum})`;
    }
  }, [step, optional]);

  useEffect(() => {
    if (step !== 1 || zoneList.length || !window.App.store.settings.listTimezones) return;
    window.App.store.settings.listTimezones().then((names) => {
      if (Array.isArray(names)) setZoneList(names);
    }).catch(() => {});
  }, [step]);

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
    window.App.app.navigate("/daily");
    return true;
  }

  async function handleActionStep2(what) {
    await saveStepNumber(2);
    handle.close();
    if (what === "file") {
      if (!window.App.pages.leadFileImport && typeof window.App.loadPage === "function") {
        await window.App.loadPage("leadFileImport");
      }
      if (window.App.pages.leadFileImport) window.App.pages.leadFileImport.open();
    } else if (what === "sheets") {
      window.App.app.navigate("/settings/google-sheets");
    } else if (what === "manual" && window.App.quickAdd && (!window.App.workspace || window.App.workspace.canCreate("contacts"))) {
      window.App.quickAdd.open();
    } else {
      window.App.app.navigate("/contacts");
    }
  }

  async function commitCurrentStep() {
    setStepError("");
    try {
      if (step === 1) {
        const m = handle.modal;
        const rawName = m && m.querySelector("#obName") ? m.querySelector("#obName").value : agentName;
        const rawCode = m && m.querySelector("#obCountry") ? m.querySelector("#obCountry").value : defaultCountryCode;
        const rawZone = m && m.querySelector("#obZone") ? m.querySelector("#obZone").value : timezone;
        setAgentName(rawName);
        setDefaultCountryCode(rawCode);
        setTimezone(rawZone);
        const name = rawName.trim();
        const code = rawCode.trim();
        const zone = rawZone.trim();
        if (code && !COUNTRY_CODE.test(code)) {
          setStepError(t("A country code is an optional + and 1 to 4 digits, like +971."));
          return false;
        }
        draft.agentName = name;
        draft.defaultCountryCode = code;
        draft.timezone = zone;
        const patch = { onboardingStep: 2 };
        if (name) patch.agentName = name;
        if (code) patch.defaultCountryCode = code.charAt(0) === "+" ? code : `+${code}`;
        if (zone) { patch.timezone = zone; patch.timezoneConfirmed = true; }
        await window.App.store.settings.update(patch);
        return true;
      }

      if (step === 3) {
        draft.packs = packs;
        if (!packs.length) return true;
        const result = await window.App.starterPacks.install(packs, {
          timezone: draft.timezone || getSettings().timezone || "UTC",
        });
        const summary = window.App.starterPacks.summarize(result);
        window.App.app.toast(summary, result.failed.length ? "danger" : "success");
        if (result.failed.length) {
          // Stay on this step with the reason showing, rather than
          // advancing as if the sequences were added. Skip still works.
          setStepError(summary);
          return false;
        }
        return true;
      }

      if (step === 4) {
        const m = handle.modal;
        const rawName = m && m.querySelector("#obSenderName") ? m.querySelector("#obSenderName").value : senderName;
        const rawReply = m && m.querySelector("#obSenderReply") ? m.querySelector("#obSenderReply").value : senderReply;
        setSenderName(rawName);
        setSenderReply(rawReply);
        const name = rawName.trim();
        const reply = rawReply.trim();
        draft.senderName = name;
        draft.senderReply = reply;
        if (!name && !reply) return true;
        if (!name || !reply) {
          setStepError(t("Fill in both, or leave both blank to do this later."));
          return false;
        }
        await window.App.store.emailSenderProfile.save({
          displayName: name,
          replyToEmail: reply,
          isEnabled: false,
        });
        return true;
      }

      return true;
    } catch (err) {
      const message = (err && err.message) || "Unknown error";
      if (step === 1 || step === 4) setStepError(message);
      else window.App.app.toast(t("Could not save: ") + message, "danger");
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
    const target = nextStep();
    await saveStepNumber(target);
    setBusy(false);
    setStep(target);
  }

  async function onSkip() {
    if (step === LAST_STEP) {
      if (await finish(true)) handle.close();
      return;
    }
    const target = nextStep();
    await saveStepNumber(target);
    setStep(target);
  }

  return (
    <>
      <div class="modal-body">
        {step === 1 ? (
          <>
            <p class="form-help">{t("Three things, then we are out of your way.")}</p>
            <div class="form-grid">
              <label class="field full">
                <span>{t("Your name")}</span>
                <input id="obName" maxlength="120" defaultValue={agentName} onInput={(e) => setAgentName(e.target.value)} />
                <span class="form-help">{t("Used to sign the emails you send.")}</span>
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
            <p class="form-help">{t("However you have them now. You can do this later, or more than once.")}</p>
            <div class="form-grid">
              <button type="button" class="btn btn-block" data-ob-action="file" onClick={() => handleActionStep2("file")}>
                {t("Import a spreadsheet or CSV")}
              </button>
              <button type="button" class="btn btn-block" data-ob-action="sheets" onClick={() => handleActionStep2("sheets")}>
                {t("Connect a Google Sheet")}
              </button>
              <button type="button" class="btn btn-block" data-ob-action="manual" onClick={() => handleActionStep2("manual")}>
                {t("Add one by hand")}
              </button>
            </div>
            <p class="form-help">
              {t("Each of these opens the normal screen for it. Your place is saved. Reopen the Setup Guide in Settings when you are ready to continue.")}
            </p>
          </>
        ) : step === 3 ? (
          <>
            <p class="form-help">
              {t("Added as")} <strong>{t("drafts")}</strong>. {t("Nothing sends until you read it and switch it on.")}
            </p>
            {stepError ? (
              <div class="release-callout release-callout-warning" role="alert" data-role="install-error" style={{ marginBottom: "12px" }}>
                {stepError}
              </div>
            ) : null}
            <div class="form-grid">
              {allPacks.map((pack) => {
                const checked = packs.indexOf(pack.id) >= 0;
                return (
                  <label key={pack.id} class="field full" style={{ flexDirection: "row", alignItems: "flex-start", gap: "10px" }}>
                    <input
                      type="checkbox"
                      class="ob-pack"
                      value={pack.id}
                      checked={checked}
                      style={{ marginTop: "4px" }}
                      onChange={(e) => {
                        if (e.target.checked) setPacks((prev) => [...prev, pack.id]);
                        else setPacks((prev) => prev.filter((x) => x !== pack.id));
                      }}
                    />
                    <span style={{ fontWeight: 400 }}>
                      <strong>{pack.name}</strong>
                      <div class="form-help" style={{ margin: "2px 0 0" }}>{pack.blurb}</div>
                    </span>
                  </label>
                );
              })}
              {allPacks.length ? null : <p class="form-help">{t("No starter sequences are available.")}</p>}
            </div>
          </>
        ) : step === 4 ? (
          <>
            <div class="release-callout release-callout-warning" style={{ marginBottom: "12px" }}>
              <strong>{t("This does not start sending.")}</strong>
              <p style={{ margin: "6px 0 0" }}>
                {t("Email delivery is set up separately, later. This just records the name and address your follow-ups will use when it is.")}
              </p>
            </div>
            <div class="form-grid">
              <label class="field full">
                <span>{t("From name")}</span>
                <input id="obSenderName" maxlength="120" defaultValue={senderName} onInput={(e) => setSenderName(e.target.value)} />
              </label>
              <label class="field full">
                <span>{t("Reply-to address")}</span>
                <input id="obSenderReply" type="email" maxlength="254" defaultValue={senderReply} onInput={(e) => setSenderReply(e.target.value)} />
                <span class="form-help">{t("Where replies go. Your own address is fine.")}</span>
              </label>
            </div>
            {stepError ? (
              <span class="field-error" id="obStep4Error" role="alert" style={{ display: "block", color: "var(--danger)" }}>
                {stepError}
              </span>
            ) : null}
          </>
        ) : (
          <>
            <p>
              {t("You are set up. Next stop is")} <strong>{t("Today")}</strong> - {t("who to contact, and what is due.")}
            </p>
            <p class="form-help">
              {t("Anything you skipped is in Settings, and you can reopen this guide from Settings. Follow-up plans and email setup are optional and available there later.")}
            </p>
          </>
        )}
      </div>
      <div class="modal-footer">
        {solo && step === 2 ? (
          <button
            type="button"
            class="btn"
            data-role="optional"
            onClick={async () => {
              setOptional(true);
              setStep(3);
              await saveStepNumber(3);
            }}
          >
            {t("Optional follow-up setup")}
          </button>
        ) : null}
        {step > 1 ? (
          <button
            type="button"
            class="btn"
            data-role="back"
            onClick={() => setStep(solo && !optional && step === LAST_STEP ? 2 : step - 1)}
          >
            {t("Back")}
          </button>
        ) : null}
        <button type="button" class="btn" data-role="skip" onClick={onSkip}>
          {step === LAST_STEP ? t("Close") : t("Skip for now")}
        </button>
        <button type="button" class="btn btn-primary" data-role="next" disabled={busy} onClick={onNext}>
          {step === LAST_STEP ? t("Go to Today") : t("Continue")}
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
  const initialStep = Number.isInteger(startStep) ? startStep : storedStep();
  const s = getSettings();
  const solo = !(window.App.customization
    ? window.App.customization.isTeamMode()
    : (s.customization && s.customization.teamMode));
  const initialOptional = !solo || initialStep === 3 || initialStep === 4;
  if (draft === null) draft = { packs: [] };

  return openPreactModal({
    title: window.App.i18n.t("Your business"),
    wide: true,
    renderContent: (handle) => (
      <WizardStepBody
        initialStep={initialStep}
        solo={solo}
        initialOptional={initialOptional}
        handle={handle}
      />
    ),
  });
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
