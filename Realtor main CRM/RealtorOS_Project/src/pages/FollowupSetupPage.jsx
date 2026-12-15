import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { LoadingState, PageHeader } from "../components/index.js";
import {
  DEFAULT_PACK_IDS,
  PACK_UI,
  agentIdentity,
  fillPreview,
  mailboxConnected,
  openAddLeads,
  packLabel,
  packState,
  personalMailbox,
  plainFollowupError,
  rulesForPack,
  turnOnFollowups,
} from "../components/followup.js";

/* ============================================================
   FollowupSetupPage — easy follow-up setup (#/followup-setup).

   Three steps, about two minutes (DESIGN.md):
   1. Connect Gmail (existing mailbox OAuth; no profile form —
      the sender profile is saved silently on Turn on).
   2. Turn on follow-ups (pack toggles are selection only; one
      button installs the picked packs and switches each plan
      on, keeping successes on and naming any failure inline).
   3. Add your leads (existing import; Phase 2 owns its insides).

   Plain language only: no sequence / trigger / draft /
   enrollment / sender profile / Resend on this page. Those
   live in Advanced plans (/automation), untouched.
   ============================================================ */

function StepBar({ gmailDone, gmailText, turnedOn }) {
  const { t } = useI18n();
  const steps = [
    {
      n: 1,
      title: t("Connect Gmail"),
      sub: gmailText,
      state: gmailDone ? "done" : "active",
    },
    {
      n: 2,
      title: t("Turn on follow-ups"),
      sub: turnedOn ? t("On — plans are sending") : t("Ready-made emails, in your name"),
      state: turnedOn ? "done" : gmailDone ? "active" : "",
    },
    {
      n: 3,
      title: t("Add your leads"),
      sub: t("Import a file or add one by one"),
      state: turnedOn ? "active" : "",
    },
  ];
  return (
    <ol class="fu-steps" aria-label={t("Follow-up setup steps")}>
      {steps.map((step) => (
        <li
          key={step.n}
          class={`fu-step${step.state ? ` is-${step.state}` : ""}`}
          aria-current={step.state === "active" ? "step" : undefined}
        >
          <span class="fu-step-num" aria-hidden="true">
            {step.state === "done" ? "✓" : step.n}
          </span>
          <span>
            <strong>
              {step.n} · {step.title}
            </strong>
            <span class="fu-step-sub">{step.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function PackToggle({ ui, pack, state, checked, disabled, onToggle }) {
  const { t } = useI18n();
  return (
    <div class="fu-pack">
      <div>
        <strong>{t(ui.label)}</strong>
        {state === "on" && (
          <span class="badge badge-success" style={{ marginLeft: "8px" }}>
            <span class="dot" />
            {t("Already on")}
          </span>
        )}
        {state === "paused" && (
          <span class="badge badge-warning" style={{ marginLeft: "8px" }}>
            <span class="dot" />
            {t("Paused")}
          </span>
        )}
        <span class="fu-pack-outcome">{t(ui.outcome)}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked ? "true" : "false"}
        aria-label={t(ui.label)}
        data-pack-toggle={ui.id}
        class={`fu-toggle${checked ? " is-on" : ""}`}
        disabled={disabled}
        onClick={() => onToggle(ui.id)}
      >
        <span class="fu-toggle-knob" aria-hidden="true" />
      </button>
      {pack && pack.note ? <span class="fu-pack-outcome">{pack.note}</span> : null}
    </div>
  );
}

function FollowupSetupPage() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mailbox, setMailbox] = useState(null);
  const [mailboxError, setMailboxError] = useState("");
  const [profile, setProfile] = useState(null);
  const [rules, setRules] = useState([]);
  const [picked, setPicked] = useState(DEFAULT_PACK_IDS);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [failures, setFailures] = useState([]);
  const [done, setDone] = useState(null); // { activated, resumed, alreadyOn }
  const [showEmails, setShowEmails] = useState(false);

  const packs = useMemo(
    () => (window.App.starterPacks && window.App.starterPacks.all()) || [],
    [],
  );
  const packById = useMemo(() => {
    const map = {};
    packs.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [packs]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError("");
    setMailboxError("");
    const store = S();
    const [rulesRes, mailboxRes, profileRes] = await Promise.allSettled([
      store.automationRules.list(),
      store.mailbox && typeof store.mailbox.status === "function"
        ? store.mailbox.status()
        : Promise.resolve(null),
      store.emailSenderProfile && typeof store.emailSenderProfile.get === "function"
        ? store.emailSenderProfile.get()
        : Promise.resolve(null),
    ]);
    if (rulesRes.status === "fulfilled") {
      const loaded = rulesRes.value || [];
      setRules(loaded);
      // Plans already on (or paused) start switched on here too,
      // so the toggles never claim an on plan is off.
      const alreadyPicked = PACK_UI.filter((ui) => {
        const state = packState(rulesForPack(loaded, packById[ui.id], window.App.starterPacks));
        return state === "on" || state === "paused";
      }).map((ui) => ui.id);
      setPicked((prev) => Array.from(new Set([...prev, ...alreadyPicked])));
    } else {
      setLoadError(plainFollowupError(rulesRes.reason));
    }
    if (mailboxRes.status === "fulfilled") setMailbox(mailboxRes.value);
    else setMailboxError(plainFollowupError(mailboxRes.reason));
    if (profileRes.status === "fulfilled") setProfile(profileRes.value);
    if (!silent) setLoading(false);
  }, [packById]);

  useEffect(() => {
    window.App.app.setBreadcrumbs([
      { get label() { return window.App.i18n.t("Follow-up Plans"); }, route: "/automation" },
      { get label() { return window.App.i18n.t("Set up"); } },
    ]);
    window.App.app.setTopActions("");
    load();
  }, [load]);

  const connected = mailboxConnected(mailbox);
  const mailboxInfo = personalMailbox(mailbox);
  const needsAttention = Boolean(mailboxInfo && mailboxInfo.status !== "connected");
  const identity = agentIdentity(S(), profile);
  const fromEmail =
    (connected && mailboxInfo && mailboxInfo.email) || identity.email || "";
  const turnedOn = Boolean(done && !failures.length);

  const packStates = useMemo(() => {
    const states = {};
    PACK_UI.forEach((ui) => {
      states[ui.id] = packState(rulesForPack(rules, packById[ui.id], window.App.starterPacks));
    });
    return states;
  }, [rules, packById]);

  // Preview: first email of the first picked pack (buyer by default).
  const previewPackId = PACK_UI.map((ui) => ui.id).find((id) => picked.includes(id)) || "buyer";
  const previewPack = packById[previewPackId];
  const previewItem = previewPack
    ? (window.App.starterPacks.itemsOf(previewPack) || [])[0]
    : null;
  const previewTemplate = previewItem && previewItem.template;

  function togglePack(id) {
    if (busy) return;
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function connectGmail(provider = "gmail") {
    if (connectBusy) return;
    setConnectBusy(true);
    setConnectError("");
    setProgress(
      provider === "microsoft" ? t("Opening Microsoft sign-in…") : t("Opening Google sign-in…"),
    );
    try {
      const { authUrl } = await S().mailbox.start("personal", provider);
      window.location.assign(authUrl);
    } catch (err) {
      setConnectBusy(false);
      setProgress("");
      setConnectError(plainFollowupError(err));
    }
  }

  async function turnOn() {
    if (busy) return;
    if (!picked.length) {
      setFailures([
        {
          packLabel: t("Follow-ups"),
          message: t("Switch on at least one plan above, then press Turn on follow-ups."),
        },
      ]);
      return;
    }
    setBusy(true);
    setFailures([]);
    setDone(null);
    try {
      const result = await turnOnFollowups({
        store: S(),
        starterPacks: window.App.starterPacks,
        pickedIds: picked,
        mailbox,
        onProgress: setProgress,
      });
      setDone(result);
      setFailures(result.failures);
      if (!result.failures.length) {
        window.App.app.toast(t("Follow-ups are on."), "success");
      }
      await load(true);
    } catch (err) {
      // Install itself couldn't run (e.g. existing plans couldn't
      // be read). Stay on the page and say so — never silent.
      setFailures([{ packLabel: t("Follow-ups"), message: plainFollowupError(err) }]);
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  const gmailStepText = connected
    ? `${t("Connected")} — ${mailboxInfo.email}`
    : needsAttention
      ? t("Needs attention — reconnect below")
      : t("So emails come from you");

  return (
    <div>
      <PageHeader
        title={t("Follow-ups that send themselves")}
        subtitle={t(
          "Three steps, about two minutes. Ready-made emails in your name — nothing technical to configure.",
        )}
      />

      <StepBar gmailDone={connected} gmailText={gmailStepText} turnedOn={turnedOn} />

      {loadError && (
        <div class="release-callout release-callout-warning" role="alert" style={{ marginBottom: "16px" }}>
          <strong>{t("We couldn't check your current plans.")}</strong>
          <p style={{ margin: "6px 0 10px" }}>{loadError}</p>
          <button type="button" class="btn btn-sm" onClick={() => load()}>
            {t("Retry")}
          </button>
        </div>
      )}

      {loading ? (
        <LoadingState label={t("your follow-up setup")} />
      ) : (
        <div class="fu-grid">
          <div>
            {/* ── Step 1 ─────────────────────────────────────────── */}
            <section class="card" style={{ marginBottom: "16px" }} data-fu-step="gmail">
              <div class="card-body">
                <div class="card-title">{t("1 · Connect Gmail")}</div>
                {connected ? (
                  <p class="form-help" style={{ margin: "8px 0 0" }}>
                    <span class="badge badge-success">
                      <span class="dot" />
                      {t("Connected")}
                    </span>{" "}
                    {mailboxInfo.email} —{" "}
                    {t("follow-up emails will be sent from your mailbox, and replies come back to your inbox.")}
                  </p>
                ) : (
                  <>
                    <p class="form-help" style={{ margin: "8px 0 12px" }}>
                      {needsAttention
                        ? t("Your mailbox connection needs attention. Reconnect to keep sending from your Gmail.")
                        : t("Connect your Gmail so follow-up emails come from your address. Replies come back to your own inbox.")}
                    </p>
                    <div class="fu-card-actions" style={{ marginTop: 0 }}>
                      <button
                        type="button"
                        class="btn btn-primary"
                        data-connect-gmail
                        disabled={connectBusy}
                        onClick={() => connectGmail("gmail")}
                      >
                        {needsAttention ? t("Reconnect Gmail") : t("Connect Gmail")}
                      </button>
                      <button
                        type="button"
                        class="btn"
                        disabled={connectBusy}
                        onClick={() => connectGmail("microsoft")}
                      >
                        {t("Use Outlook instead")}
                      </button>
                    </div>
                  </>
                )}
                {mailboxError && (
                  <div class="release-callout release-callout-warning" role="alert" style={{ marginTop: "12px" }}>
                    <p style={{ margin: "0 0 10px" }}>
                      {t("We couldn't check your Gmail connection.")} {mailboxError}
                    </p>
                    <button type="button" class="btn btn-sm" onClick={() => load()}>
                      {t("Retry")}
                    </button>
                  </div>
                )}
                {connectError && (
                  <div class="release-callout release-callout-warning" role="alert" style={{ marginTop: "12px" }}>
                    <p style={{ margin: 0 }}>{connectError}</p>
                  </div>
                )}
              </div>
            </section>

            {/* ── Step 2 ─────────────────────────────────────────── */}
            <section class="card" data-fu-step="turn-on">
              <div class="card-body">
                <div class="card-title">{t("2 · Turn on follow-ups")}</div>
                <p class="form-help" style={{ margin: "8px 0 4px" }}>
                  {t(
                    "We add the ready-made plans below and switch them on. Emails go from your Gmail, signed with your name. You can read, edit or pause any plan later.",
                  )}
                </p>

                <div>
                  {PACK_UI.map((ui) => (
                    <PackToggle
                      key={ui.id}
                      ui={ui}
                      pack={packById[ui.id]}
                      state={packStates[ui.id]}
                      checked={picked.includes(ui.id)}
                      disabled={busy || packStates[ui.id] === "on"}
                      onToggle={togglePack}
                    />
                  ))}
                </div>

                {failures.length > 0 && (
                  <div
                    class="release-callout release-callout-warning"
                    role="alert"
                    data-fu-failures
                    style={{ marginTop: "16px" }}
                  >
                    <strong>
                      {done && (done.activated.length || done.resumed.length || done.alreadyOn.length)
                        ? t("Some plans are on — these ones need attention:")
                        : t("These plans couldn't be switched on:")}
                    </strong>
                    <ul style={{ margin: "8px 0 10px", paddingLeft: "18px" }}>
                      {failures.map((failure, i) => (
                        <li key={i}>
                          <strong>{failure.packLabel}:</strong> {failure.message}
                        </li>
                      ))}
                    </ul>
                    <button type="button" class="btn btn-sm btn-primary" disabled={busy} onClick={turnOn}>
                      {t("Retry")}
                    </button>
                  </div>
                )}

                {turnedOn && (
                  <div class="release-callout" role="status" data-fu-done style={{ marginTop: "16px" }}>
                    <strong>{t("Follow-ups are ON.")}</strong>
                    <p style={{ margin: "6px 0 0" }}>
                      {t("Nothing sends until a new lead is added. Add your leads next — the first welcome email goes out within minutes.")}
                    </p>
                  </div>
                )}

                <div class="fu-card-actions">
                  <button
                    type="button"
                    class="btn btn-primary"
                    data-turn-on
                    disabled={busy}
                    onClick={turnOn}
                  >
                    {busy ? t("Turning on…") : t("Turn on follow-ups")}
                  </button>
                  <button
                    type="button"
                    class="btn"
                    aria-expanded={showEmails ? "true" : "false"}
                    onClick={() => setShowEmails((v) => !v)}
                  >
                    {showEmails ? t("Hide the emails") : t("Read the emails first")}
                  </button>
                </div>

                {progress && (
                  <p class="form-help" aria-live="polite" role="status" style={{ marginTop: "10px" }}>
                    {progress}
                  </p>
                )}

                <p class="form-help" style={{ marginTop: "12px" }}>
                  {t(
                    "Nothing sends until a new lead is added. Replies stop the plan automatically, and every email has an unsubscribe link.",
                  )}
                </p>

                {showEmails && (
                  <div data-fu-emails style={{ marginTop: "16px" }}>
                    {PACK_UI.filter((ui) => picked.includes(ui.id)).map((ui) => {
                      const pack = packById[ui.id];
                      const items = pack ? window.App.starterPacks.itemsOf(pack) || [] : [];
                      return (
                        <div key={ui.id} style={{ marginBottom: "16px" }}>
                          <strong>{t(ui.label)}</strong>
                          {items.map((item, i) => (
                            <div key={i} class="fu-mail" style={{ marginTop: "10px" }}>
                              <div class="fu-mail-subject">
                                {fillPreview(item.template.subject, { agentName: identity.name })}
                              </div>
                              <p class="fu-mail-body">
                                {fillPreview(item.template.bodyText, { agentName: identity.name })}
                              </p>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                    {!picked.length && (
                      <p class="form-help">{t("Switch a plan on above to read its emails.")}</p>
                    )}
                    <p class="form-help">
                      {t("Want different wording? You can edit every email later in")}{" "}
                      <a href="#/automation">{t("Advanced plans")}</a>.
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* ── Step 3 ─────────────────────────────────────────── */}
            <section class="card" style={{ marginTop: "16px" }} data-fu-step="leads">
              <div class="card-body">
                <div class="card-title">{t("3 · Add your leads")}</div>
                <p class="form-help" style={{ margin: "8px 0 12px" }}>
                  {t(
                    "Import an Excel or CSV file, or add leads one by one. Only include people who agreed to hear from you.",
                  )}
                </p>
                <div class="fu-card-actions" style={{ marginTop: 0 }}>
                  <button type="button" class="btn btn-primary" data-add-leads onClick={() => openAddLeads()}>
                    {t("Add leads")}
                  </button>
                  <button
                    type="button"
                    class="btn"
                    onClick={() => window.App.app.navigate("/contacts")}
                  >
                    {t("Add one lead")}
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* ── Preview ──────────────────────────────────────────── */}
          <div>
            <section class="card" data-fu-preview>
              <div class="card-body">
                <span class="badge badge-success">{t("Preview · first email")}</span>
                {previewTemplate ? (
                  <div class="fu-mail" style={{ marginTop: "14px" }}>
                    <div class="fu-mail-from">
                      {t("From:")} <strong>{identity.name}</strong>
                      {fromEmail ? ` <${fromEmail}>` : ""}
                      <br />
                      {t("To:")} Ahmed Khan
                    </div>
                    <div class="fu-mail-subject">
                      {fillPreview(previewTemplate.subject, { agentName: identity.name })}
                    </div>
                    <p class="fu-mail-body">
                      {fillPreview(previewTemplate.bodyText, { agentName: identity.name })}
                    </p>
                    {identity.agency && <p class="fu-mail-agency">{identity.agency}</p>}
                  </div>
                ) : (
                  <p class="form-help" style={{ marginTop: "12px" }}>
                    {t("Switch a plan on to preview its first email.")}
                  </p>
                )}
                <p class="form-help" style={{ marginTop: "12px" }}>
                  {t("Your name, agency and the lead's first name fill in automatically.")}
                  {previewPack ? ` ${t("Showing:")} ${t(packLabel(previewPackId))}.` : ""}
                </p>
                <div style={{ marginTop: "18px", borderTop: "1px solid var(--border-inset)", paddingTop: "16px" }}>
                  <strong style={{ fontSize: "var(--font-size-sm)" }}>
                    {t("What happens after you turn it on")}
                  </strong>
                  <p class="form-help" style={{ marginTop: "10px", lineHeight: 1.7 }}>
                    {t("Today — welcome email to each new lead")}
                    <br />
                    {t("Day 2 — we remind you to call")}
                    <br />
                    {t("Day 5 — gentle check-in email")}
                    <br />
                    {t("Any reply — plan pauses, you get a notification")}
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <FollowupSetupPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.followupSetup = { render };
