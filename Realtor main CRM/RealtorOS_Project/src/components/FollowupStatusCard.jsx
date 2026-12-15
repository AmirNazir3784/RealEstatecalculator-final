import { useCallback, useEffect, useState } from "preact/hooks";
import { useI18n } from "../hooks/useI18n.js";
import {
  formatNextEmail,
  loadFollowupStats,
  mailboxConnected,
  openAddLeads,
  personalMailbox,
  plainFollowupError,
  setRulesPaused,
} from "./followup.js";

/* ============================================================
   FollowupStatusCard — the Today card (Phase 3) and, when
   follow-ups are not set up yet, the entry point into
   #/followup-setup (Phase 1).

   States:
   - no plans on      -> "Follow-ups that send themselves" + set up
   - plans paused     -> "Follow-ups are paused" + switch back on
   - plans on         -> status, 4 counts, Add leads / Pause all /
                         Advanced plans
   - sending blocked  -> warning with one fix button (Reconnect)
   Load failures are shown inline with Retry, never silent.
   If the automation APIs are unavailable (older bundle / test
   stub) the card renders nothing rather than a broken promise.
   ============================================================ */

function Stat({ value, label }) {
  return (
    <div class="stat-card fu-stat">
      <div class="v">{value}</div>
      <div class="sub">{label}</div>
    </div>
  );
}

export function FollowupStatusCard() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [state, setState] = useState({ phase: "loading" });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    const store = S();
    if (!store || !store.automationRules || typeof store.automationRules.list !== "function") {
      setState({ phase: "unavailable" });
      return;
    }
    try {
      const [rules, mailbox, profile] = await Promise.all([
        store.automationRules.list(),
        store.mailbox && typeof store.mailbox.status === "function"
          ? store.mailbox.status().catch(() => null)
          : Promise.resolve(null),
        store.emailSenderProfile && typeof store.emailSenderProfile.get === "function"
          ? store.emailSenderProfile.get().catch(() => null)
          : Promise.resolve(null),
      ]);
      const allRules = rules || [];
      const active = allRules.filter((r) => r.status === "active");
      const paused = allRules.filter((r) => r.status === "paused");
      let stats = null;
      if (active.length) {
        stats = await loadFollowupStats(store, allRules).catch(() => null);
      }
      setState({ phase: "ready", rules: allRules, active, paused, mailbox, profile, stats });
    } catch (err) {
      setState({ phase: "error", message: plainFollowupError(err) });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function navigate(path) {
    window.App.app.navigate(path);
  }

  async function pauseAll() {
    if (busy || state.phase !== "ready") return;
    window.App.app.confirmDialog(
      {
        title: t("Pause all follow-ups?"),
        message: t(
          "No new leads will get follow-up emails, and emails already lined up will wait, until you switch follow-ups back on. Nothing already sent is undone.",
        ),
        okLabel: t("Pause all"),
      },
      async () => {
        setBusy(true);
        setActionError("");
        try {
          const { failures } = await setRulesPaused(S(), state.active, true, setProgress);
          if (failures.length) {
            setActionError(
              failures.map((f) => `${f.ruleName}: ${f.message}`).join(" "),
            );
          } else {
            window.App.app.toast(t("Follow-ups paused."), "success");
          }
          await load();
        } finally {
          setBusy(false);
          setProgress("");
        }
      },
    );
  }

  async function resumeAll() {
    if (busy || state.phase !== "ready") return;
    setBusy(true);
    setActionError("");
    try {
      const { failures } = await setRulesPaused(S(), state.paused, false, setProgress);
      if (failures.length) {
        setActionError(failures.map((f) => `${f.ruleName}: ${f.message}`).join(" "));
      } else {
        window.App.app.toast(t("Follow-ups are back on."), "success");
      }
      await load();
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  if (state.phase === "loading" || state.phase === "unavailable") return null;

  if (state.phase === "error") {
    return (
      <section class="card fu-card" data-followup-card="error" style={{ marginBottom: "16px" }}>
        <div class="card-body">
          <div class="release-callout release-callout-warning" role="alert">
            <strong>{t("We couldn't check your follow-ups.")}</strong>
            <p style={{ margin: "6px 0 10px" }}>{state.message}</p>
            <button type="button" class="btn btn-sm" onClick={load}>
              {t("Retry")}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const { active, paused, mailbox, profile, stats } = state;
  const connected = mailboxConnected(mailbox);
  const mailboxInfo = personalMailbox(mailbox);
  const needsAttention = Boolean(mailboxInfo && mailboxInfo.status !== "connected");
  // Warn only when sending really has no route we can see: no
  // connected mailbox and no enabled profile. An enabled profile
  // may be sending through the fallback route, so don't cry wolf.
  const sendingBlocked = active.length > 0 && !connected && !(profile && profile.is_enabled);

  const errorBox = actionError ? (
    <div class="release-callout release-callout-warning" role="alert" style={{ marginTop: "12px" }}>
      <strong>{t("Some follow-ups couldn't be changed.")}</strong>
      <p style={{ margin: "6px 0 0" }}>{actionError}</p>
    </div>
  ) : null;

  const progressLine = progress ? (
    <p class="form-help" aria-live="polite" role="status" style={{ marginTop: "10px" }}>
      {progress}
    </p>
  ) : null;

  if (!active.length && !paused.length) {
    return (
      <section class="card fu-card" data-followup-card="setup" style={{ marginBottom: "16px" }}>
        <div class="card-body">
          <div class="fu-card-head">
            <div>
              <div class="card-title">{t("Follow-ups that send themselves")}</div>
              <p class="form-help" style={{ margin: "6px 0 0" }}>
                {t(
                  "Connect your Gmail, switch on ready-made follow-ups, and add your leads. New leads get a welcome email from you within minutes — about two minutes to set up.",
                )}
              </p>
            </div>
            <span class="badge badge-neutral">
              <span class="dot" />
              {t("Not set up")}
            </span>
          </div>
          <div class="fu-card-actions">
            <button
              type="button"
              class="btn btn-primary"
              data-followup-setup
              onClick={() => navigate("/followup-setup")}
            >
              {t("Set up follow-ups")}
            </button>
            <button type="button" class="btn" onClick={() => navigate("/automation")}>
              {t("Advanced plans")}
            </button>
          </div>
          {errorBox}
        </div>
      </section>
    );
  }

  if (!active.length && paused.length) {
    return (
      <section class="card fu-card" data-followup-card="paused" style={{ marginBottom: "16px" }}>
        <div class="card-body">
          <div class="fu-card-head">
            <div>
              <div class="card-title">{t("Follow-ups are paused")}</div>
              <p class="form-help" style={{ margin: "6px 0 0" }}>
                {t("New leads won't get follow-up emails until you switch them back on.")}
              </p>
            </div>
            <span class="badge badge-warning">
              <span class="dot" />
              {t("Paused")}
            </span>
          </div>
          <div class="fu-card-actions">
            <button type="button" class="btn btn-primary" disabled={busy} onClick={resumeAll}>
              {t("Switch follow-ups back on")}
            </button>
            <button type="button" class="btn" onClick={() => navigate("/followup-setup")}>
              {t("Set up follow-ups")}
            </button>
            <button type="button" class="btn" onClick={() => navigate("/automation")}>
              {t("Advanced plans")}
            </button>
          </div>
          {progressLine}
          {errorBox}
        </div>
      </section>
    );
  }

  const statValue = (value) => (value === null || value === undefined ? "—" : value);

  return (
    <section class="card fu-card" data-followup-card="on" style={{ marginBottom: "16px" }}>
      <div class="card-body">
        <div class="fu-card-head">
          <div>
            <div class="card-title">{t("Follow-ups are ON")}</div>
            <p class="form-help" style={{ margin: "6px 0 0" }}>
              {connected
                ? t("New leads get a welcome email from your Gmail within minutes. Replies pause the plan and notify you.")
                : t("New leads get a welcome email within minutes. Replies pause the plan and notify you.")}
            </p>
          </div>
          <span class={`badge ${sendingBlocked || needsAttention ? "badge-warning" : "badge-success"}`}>
            <span class="dot" />
            {sendingBlocked || needsAttention ? t("Needs attention") : t("Sending")}
          </span>
        </div>

        {(sendingBlocked || needsAttention) && (
          <div class="release-callout release-callout-warning" role="alert" style={{ marginTop: "12px" }}>
            <strong>
              {needsAttention
                ? t("Your Gmail connection needs attention.")
                : t("Email sending is not connected.")}
            </strong>
            <p style={{ margin: "6px 0 10px" }}>
              {t("Follow-ups are on, but emails can't go out until Gmail is connected again.")}
            </p>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              onClick={() => navigate("/followup-setup")}
            >
              {t("Reconnect Gmail")}
            </button>
          </div>
        )}

        <div class="stat-row fu-stat-row">
          <Stat value={statValue(stats && stats.leadsInFollowup)} label={t("leads in follow-up")} />
          <Stat value={statValue(stats && stats.sentThisWeek)} label={t("emails sent this week")} />
          <Stat value={statValue(stats && stats.repliesPaused)} label={t("replies — plan paused")} />
          <Stat value={formatNextEmail(stats && stats.nextEmailAt)} label={t("next email due")} />
        </div>

        <div class="fu-card-actions">
          <button type="button" class="btn btn-primary" onClick={() => openAddLeads()}>
            {t("Add leads")}
          </button>
          <button type="button" class="btn" disabled={busy} onClick={pauseAll}>
            {t("Pause all follow-ups")}
          </button>
          <button type="button" class="btn" onClick={() => navigate("/automation")}>
            {t("Advanced plans")}
          </button>
        </div>
        {progressLine}
        {errorBox}
      </div>
    </section>
  );
}
