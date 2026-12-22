import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { LoadingState } from "../components/index.js";

const DISPLAY_NAME_MAX = 100;
const REPLY_TO_MAX = 254;
const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/;
const UNSAFE_HEADER_CHARS_RE = /[<>"\\,]/;
const EMAIL_SHAPE_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const STATUS_META = {
  queued:           { get label() { return window.App.i18n.t("Queued"); }, cls: "badge-neutral" },
  sent:             { get label() { return window.App.i18n.t("Sent"); }, cls: "badge-info" },
  delivered:        { get label() { return window.App.i18n.t("Delivered"); }, cls: "badge-success" },
  delivery_delayed: { get label() { return window.App.i18n.t("Delayed"); }, cls: "badge-warning" },
  opened:           { get label() { return window.App.i18n.t("Opened"); }, cls: "badge-success" },
  clicked:          { get label() { return window.App.i18n.t("Clicked"); }, cls: "badge-success" },
  replied:          { get label() { return window.App.i18n.t("Replied"); }, cls: "badge-success" },
  bounced:          { get label() { return window.App.i18n.t("Bounced"); }, cls: "badge-danger" },
  complained:       { get label() { return window.App.i18n.t("Complaint"); }, cls: "badge-danger" },
  suppressed:       { get label() { return window.App.i18n.t("Suppressed"); }, cls: "badge-danger" },
  failed:           { get label() { return window.App.i18n.t("Failed"); }, cls: "badge-danger" },
  unsubscribed:     { get label() { return window.App.i18n.t("Unsubscribed"); }, cls: "badge-neutral" },
};

const MAILBOX_PROVIDERS = [
  { id: "gmail", label: "Gmail", opening: "Opening Google sign-in\u2026" },
  { id: "microsoft", label: "Outlook", opening: "Opening Microsoft sign-in\u2026" },
];

const NON_SUCCESS_STATUSES = ["failed", "bounced", "complained", "suppressed", "unsubscribed"];

function safeLookup(map, key) {
  if (typeof key !== "string") return null;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

function StatusBadge({ status }) {
  const meta = safeLookup(STATUS_META, status);
  const label = meta ? meta.label : "Unknown";
  const cls = meta ? meta.cls : "badge-neutral";
  return (
    <span class={`badge ${cls}`}>
      <span class="dot" />
      {label}
    </span>
  );
}

function maskEmail(email) {
  if (typeof email !== "string" || !email) return "";
  const at = email.indexOf("@");
  if (at <= 1) return email;
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

function formatTimestamp(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

function isValidDisplayName(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    Boolean(trimmed) &&
    trimmed.length <= DISPLAY_NAME_MAX &&
    !CONTROL_CHARS_RE.test(trimmed) &&
    !UNSAFE_HEADER_CHARS_RE.test(trimmed)
  );
}

function isValidReplyTo(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (
    Boolean(trimmed) &&
    trimmed.length <= REPLY_TO_MAX &&
    !CONTROL_CHARS_RE.test(trimmed) &&
    trimmed.indexOf(",") === -1 &&
    EMAIL_SHAPE_RE.test(trimmed)
  );
}

function readMailboxCallbackNotice() {
  try {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("mailbox");
    if (outcome !== "connected" && outcome !== "error") return null;
    if (params.get("kind") === "shared") return null;
    const notice = {
      outcome,
      kind: "personal",
      provider: params.get("provider") === "microsoft" ? "microsoft" : "gmail",
      reason: params.get("reason") || "",
    };
    params.delete("mailbox");
    params.delete("kind");
    params.delete("provider");
    params.delete("reason");
    const qs = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash);
    return notice;
  } catch {
    return null;
  }
}

function connectedMailboxEmail(mailbox) {
  const p = mailbox && mailbox.personal;
  if (!p) return "";
  if (p.gmail && p.gmail.email_address) return String(p.gmail.email_address);
  if (p.microsoft && p.microsoft.email_address) return String(p.microsoft.email_address);
  return "";
}

function friendlyMailboxError(err) {
  const code = err && err.code;
  const map = {
    unauthorized: "Please sign in again to manage your mailbox connection.",
    no_workspace: "You are not part of a workspace yet, so there is nowhere to connect a mailbox.",
    admin_required: "Only a workspace owner or admin can manage the shared mailbox and sending policy.",
    not_configured: "Mailbox connections are not fully set up for this workspace yet. This card will work once the provider connection is configured.",
    provider_not_available_yet: "That mailbox provider is not available yet.",
    mailbox_request_failed: "Could not reach the mailbox service. Please try again.",
  };
  if (code && Object.prototype.hasOwnProperty.call(map, code)) return map[code];
  return `Something went wrong with the mailbox connection: ${(err && err.message) || "Unknown error"}`;
}

function friendlyTestSendError(code, err) {
  const retrySuffix =
    err && typeof err.retryAfterSeconds === "number" && err.retryAfterSeconds > 0
      ? ` (about ${Math.max(1, Math.ceil(err.retryAfterSeconds / 60))} minute(s)).`
      : ".";
  const map = {
    authentication_required: "Please sign in again to send a test email.",
    sender_profile_incomplete: "Your sender profile is incomplete — save a valid display name and Reply-To email first.",
    sender_profile_disabled: "Enable email sending in your sender profile first.",
    template_not_found: "That template could not be found.",
    template_inactive: "That template is no longer active.",
    invalid_template: "This template's saved subject or body isn't valid for sending — review and fix it on the Email Templates page.",
    suppressed_recipient: "This address is currently suppressed (a previous bounce, complaint, or provider suppression) and cannot receive a test email.",
    provider_not_configured: "Email sending isn't fully connected yet — email delivery still needs to be set up for this workspace. This page is ready and will work once that's done.",
    rate_limited: `Too many test sends recently — please wait before trying again${retrySuffix}`,
    send_in_progress: `A previous attempt for this template is still being confirmed — please wait a moment${retrySuffix}`,
    provider_ambiguous: "The delivery result could not be confirmed. Retry safely with the same request key.",
    request_ambiguous: "The delivery result could not be confirmed. Retry safely with the same request key.",
    provider_timeout: "The email provider did not respond in time. Please try again.",
    provider_error: "The email provider returned an error. Please try again shortly.",
    invalid_request: "That request could not be validated.",
  };
  if (code && Object.prototype.hasOwnProperty.call(map, code)) return map[code];
  return `Could not send the test email: ${(err && err.message) || "Unknown error"}`;
}

function EmailSendingSettingsPage() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [mailboxNotice] = useState(() => readMailboxCallbackNotice());

  const [profileLoading, setProfileLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [replyToEmail, setReplyToEmail] = useState("");
  const [isEnabled, setIsEnabled] = useState(false);
  const [profileStatus, setProfileStatus] = useState({ text: "", kind: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const userEditedNameRef = useRef(false);
  const userEditedReplyRef = useRef(false);

  const [mailboxLoading, setMailboxLoading] = useState(true);
  const [mailbox, setMailbox] = useState(null);
  const [mailboxError, setMailboxError] = useState("");
  const [mailboxStatus, setMailboxStatus] = useState({ text: "", kind: "" });
  const [mailboxBusy, setMailboxBusy] = useState(false);

  const [templatesLoading, setTemplatesLoading] = useState(true);
  const [templates, setTemplates] = useState([]);
  const [templatesError, setTemplatesError] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [activeAttempt, setActiveAttempt] = useState(null); // { templateId, idempotencyKey }
  const [sendingTest, setSendingTest] = useState(false);
  const [testStatus, setTestStatus] = useState({ text: "", kind: "" });

  const [historyLoading, setHistoryLoading] = useState(true);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");

  const mailboxCardRef = useRef(null);
  const profileCardRef = useRef(null);
  const testCardRef = useRef(null);

  const computeDefaults = useCallback((mb) => {
    const storeState = S().getState ? S().getState() : null;
    const user = window.App.cloud && window.App.cloud.getUser ? window.App.cloud.getUser() : null;
    const metaName = user && user.user_metadata ? user.user_metadata.full_name || user.user_metadata.name || "" : "";
    const defaultName = (storeState && storeState.settings && storeState.settings.agentName) || metaName || "";
    const mbEmail = connectedMailboxEmail(mb);
    const defaultReplyTo = mbEmail || (user && user.email) || "";
    return {
      defaultName: String(defaultName).slice(0, DISPLAY_NAME_MAX),
      defaultReplyTo: String(defaultReplyTo).slice(0, REPLY_TO_MAX),
    };
  }, []);

  const loadProfile = useCallback(async () => {
    setProfileLoading(true);
    try {
      const p = await S().emailSenderProfile.get();
      setProfile(p);
      setProfileError("");
      if (p) {
        setDisplayName(p.display_name || "");
        setReplyToEmail(p.reply_to_email || "");
        setIsEnabled(Boolean(p.is_enabled));
      }
    } catch (err) {
      setProfileError((err && err.message) || "Unknown error");
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const loadMailbox = useCallback(async () => {
    setMailboxLoading(true);
    try {
      const mb = await S().mailbox.status();
      setMailbox(mb);
      setMailboxError("");
    } catch (err) {
      setMailboxError((err && err.message) || "Unknown error");
    } finally {
      setMailboxLoading(false);
    }
  }, []);

  const loadTemplates = useCallback(async () => {
    setTemplatesLoading(true);
    try {
      const list = await S().messageTemplates.list({ activeOnly: true, orderBy: "name" });
      setTemplates(list || []);
      setTemplatesError("");
      if (list && list.length) {
        setSelectedTemplateId((cur) => (cur && list.some((x) => x.id === cur) ? cur : list[0].id));
      }
    } catch (err) {
      setTemplatesError((err && err.message) || "Unknown error");
    } finally {
      setTemplatesLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const list = await S().testEmail.listRecent({ limit: 20 });
      setHistory(list || []);
      setHistoryError("");
    } catch (err) {
      setHistoryError((err && err.message) || "Unknown error");
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    loadMailbox();
    loadTemplates();
    loadHistory();
  }, [loadProfile, loadMailbox, loadTemplates, loadHistory]);

  // Apply defaults for unsaved profile when mailbox/profile load settles
  useEffect(() => {
    if (profileLoading || profile) return;
    const { defaultName, defaultReplyTo } = computeDefaults(mailbox);
    if (!userEditedNameRef.current && defaultName) setDisplayName(defaultName);
    if (!userEditedReplyRef.current && defaultReplyTo) setReplyToEmail(defaultReplyTo);
  }, [profileLoading, profile, mailbox, computeDefaults]);

  async function saveProfile() {
    if (savingProfile) return;
    const trimmedName = displayName.trim();
    const trimmedReply = replyToEmail.trim();

    if (!isValidDisplayName(trimmedName)) {
      setProfileStatus({
        text: 'Sender display name must be 1-100 characters, with no <, >, ", \\, comma, or control characters.',
        kind: "error",
      });
      return;
    }
    if (!isValidReplyTo(trimmedReply)) {
      setProfileStatus({
        text: t("Reply-To must be exactly one valid email address (no comma-separated lists)."),
        kind: "error",
      });
      return;
    }

    setSavingProfile(true);
    setProfileStatus({ text: t("Saving…"), kind: "" });
    try {
      const saved = await S().emailSenderProfile.save({
        displayName: trimmedName,
        replyToEmail: trimmedReply,
        isEnabled,
      });
      setProfile(saved);
      setProfileStatus({ text: t("Sender profile saved."), kind: "success" });
      window.App.app.toast(t("Sender profile saved."), "success");
    } catch (err) {
      setProfileStatus({
        text: t("Could not save: ") + ((err && err.message) || "Unknown error"),
        kind: "error",
      });
      window.App.app.toast(t("Could not save sender profile."), "danger");
    } finally {
      setSavingProfile(false);
    }
  }

  async function connectMailbox(kind, provider) {
    if (mailboxBusy) return;
    const meta = MAILBOX_PROVIDERS.find((pm) => pm.id === provider) || MAILBOX_PROVIDERS[0];
    setMailboxBusy(true);
    setMailboxStatus({ text: t(meta.opening), kind: "" });
    try {
      const { authUrl } = await S().mailbox.start(kind, provider);
      window.location.assign(authUrl);
    } catch (err) {
      const msg = friendlyMailboxError(err);
      setMailboxStatus({ text: msg, kind: "error" });
      window.App.app.toast(msg, "danger");
      setMailboxBusy(false);
    }
  }

  function disconnectMailbox(kind, provider) {
    window.App.app.confirmDialog(
      {
        title: t("Disconnect this mailbox?"),
        message: t("Follow-up emails will no longer be sent from this mailbox. You can reconnect at any time."),
        okLabel: t("Disconnect"),
      },
      async () => {
        setMailboxBusy(true);
        try {
          const result = await S().mailbox.disconnect(kind, provider);
          if (result && result.googleRevoked === false) {
            const warning = t("Mailbox disconnected here, but Google did not confirm revoking access. Remove RealtorCRM from your Google Account's third-party access page to be sure.");
            setMailboxStatus({ text: warning, kind: "error" });
            window.App.app.toast(warning, "danger");
          } else {
            window.App.app.toast(t("Mailbox disconnected."), "success");
          }
          await loadMailbox();
        } catch (err) {
          const msg = friendlyMailboxError(err);
          setMailboxStatus({ text: msg, kind: "error" });
          window.App.app.toast(msg, "danger");
        } finally {
          setMailboxBusy(false);
        }
      },
    );
  }

  async function runTestSend(templateId, idempotencyKey) {
    if (sendingTest) return;
    setSendingTest(true);
    setTestStatus({ text: t("Sending test email…"), kind: "" });
    try {
      const message = await S().testEmail.send({ templateId, idempotencyKey });
      setActiveAttempt(null);
      if (NON_SUCCESS_STATUSES.includes(message.status)) {
        setTestStatus({
          text: `${t("Test email did not succeed — status: ")}${message.status}${
            message.error_message ? ` (${message.error_message})` : ""
          }.`,
          kind: "error",
        });
        window.App.app.toast(t("Test email did not succeed."), "danger");
      } else {
        setTestStatus({
          text: `${t("Test email request accepted — status: ")}${message.status}.`,
          kind: "success",
        });
        window.App.app.toast(t("Test email request sent."), "success");
      }
      await loadHistory();
    } catch (err) {
      const code = err && err.code;
      if (code === "provider_ambiguous" || code === "request_ambiguous") {
        setActiveAttempt({ templateId, idempotencyKey });
      } else if (code !== "send_in_progress" && code !== "rate_limited") {
        setActiveAttempt(null);
      }
      const friendly = friendlyTestSendError(code, err);
      setTestStatus({ text: friendly, kind: "error" });
      window.App.app.toast(friendly, "danger");
    } finally {
      setSendingTest(false);
    }
  }

  function handleTestSendClick() {
    if (sendingTest) return;
    if (activeAttempt && activeAttempt.templateId === selectedTemplateId) {
      runTestSend(activeAttempt.templateId, activeAttempt.idempotencyKey);
      return;
    }
    const tpl = templates.find((item) => item.id === selectedTemplateId);
    if (!tpl || !profile) return;
    const recipient = profile.reply_to_email;
    window.App.app.confirmDialog(
      {
        title: t("Send test email?"),
        message: `A real email may be delivered once email delivery is configured. It will be sent only to your saved Reply-To address (${maskEmail(recipient)}). This does not enroll any contacts and does not activate an automation sequence.`,
        okLabel: t("Send Test Email"),
      },
      () => {
        const key = crypto.randomUUID();
        setActiveAttempt({ templateId: selectedTemplateId, idempotencyKey: key });
        runTestSend(selectedTemplateId, key);
      },
    );
  }

  const mailboxEmail = connectedMailboxEmail(mailbox);
  const profileReady = Boolean(profile && profile.is_enabled && isValidReplyTo(profile.reply_to_email));
  const templatesCount = templates.length;
  const canSendTest = Boolean(profileReady && templatesCount > 0);
  const isRetryPending = Boolean(activeAttempt && activeAttempt.templateId === selectedTemplateId);

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Email Sending")}</div>
        <p class="form-help">
          {t("Connect your mailbox, set your sender profile, and verify email delivery in 3 quick steps.")}
        </p>
      </div>

      {/* ── Readiness Strip ─────────────────────────────────────────────────── */}
      <div id="epReadiness" class="ep-readiness" style={{ marginBottom: "16px" }}>
        <button
          type="button"
          class={`ep-step-pill${mailboxEmail ? " is-ready" : ""}`}
          onClick={() => mailboxCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" })}
        >
          <div class="ep-step-head">
            <span class="ep-step-num">{t("Step 1")}</span>
            {mailboxEmail ? (
              <span class="badge badge-success"><span class="dot" />{t("Connected")}</span>
            ) : (
              <span class="badge badge-neutral"><span class="dot" />{t("Optional")}</span>
            )}
          </div>
          <div class="ep-step-title">{t("Connected Mailbox")}</div>
          <div class="ep-step-sub">{mailboxEmail ? maskEmail(mailboxEmail) : t("Connect Gmail below")}</div>
        </button>

        <button
          type="button"
          class={`ep-step-pill${profileReady ? " is-ready" : profile ? " is-warn" : ""}`}
          onClick={() => profileCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" })}
        >
          <div class="ep-step-head">
            <span class="ep-step-num">{t("Step 2")}</span>
            {profileReady ? (
              <span class="badge badge-success"><span class="dot" />{t("Ready")}</span>
            ) : profile ? (
              <span class="badge badge-warning"><span class="dot" />{t("Disabled")}</span>
            ) : (
              <span class="badge badge-neutral"><span class="dot" />{t("Not saved")}</span>
            )}
          </div>
          <div class="ep-step-title">{t("Sender Profile")}</div>
          <div class="ep-step-sub">
            {profile && profile.reply_to_email
              ? mailboxEmail && profile.reply_to_email.toLowerCase() !== mailboxEmail.toLowerCase()
                ? `${maskEmail(profile.reply_to_email)} (${t("differs from connected mailbox")})`
                : maskEmail(profile.reply_to_email)
              : t("Save your name and Reply-To email")}
          </div>
        </button>

        <button
          type="button"
          class={`ep-step-pill${templatesCount > 0 ? " is-ready" : " is-warn"}`}
          onClick={() => testCardRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" })}
        >
          <div class="ep-step-head">
            <span class="ep-step-num">{t("Step 3")}</span>
            {templatesCount > 0 ? (
              <span class="badge badge-success"><span class="dot" />{t("Ready")}</span>
            ) : (
              <span class="badge badge-warning"><span class="dot" />{t("Needed")}</span>
            )}
          </div>
          <div class="ep-step-title">{t("Email Templates & Test")}</div>
          <div class="ep-step-sub">
            {templatesCount > 0
              ? `${templatesCount} ${t("active template(s) ready")}`
              : t("Create an active template first")}
          </div>
        </button>
      </div>

      {/* ── Step 1: Connected Mailbox ───────────────────────────────────────── */}
      <section class="card" ref={mailboxCardRef} id="epMailboxCard" style={{ marginBottom: "16px" }}>
        <div class="card-header">
          <div class="card-title">{t("Connected Mailbox")}</div>
          <span class="badge badge-neutral">{t("Step 1")}</span>
        </div>
        <div class="card-body">
          {mailboxLoading ? (
            <LoadingState label={t("your mailbox connection")} />
          ) : mailboxError ? (
            <div class="empty-state" role="alert">
              <div class="empty-title">{t("Could not load your mailbox connection")}</div>
              <div class="empty-desc">{mailboxError}</div>
              <button type="button" class="btn btn-primary" onClick={loadMailbox}>
                {t("Retry")}
              </button>
            </div>
          ) : mailbox ? (
            <>
              {mailboxNotice && (
                <div
                  class={`release-callout${mailboxNotice.outcome !== "connected" ? " release-callout-warning" : ""}`}
                  style={{ marginBottom: "12px" }}
                >
                  <p style={{ margin: 0 }}>
                    {mailboxNotice.outcome === "connected"
                      ? mailboxNotice.provider === "microsoft"
                        ? t("Outlook connected. Your follow-up emails will now be sent from your mailbox.")
                        : t("Gmail connected. Your follow-up emails will now be sent from your mailbox.")
                      : mailboxNotice.reason === "expired"
                        ? t("The connection link expired. Please try connecting again.")
                        : t("The mailbox connection did not complete. Please try connecting again.")}
                  </p>
                </div>
              )}

              <p class="form-help" style={{ marginTop: 0 }}>
                {t(
                  "Connect your own Gmail so follow-up emails are sent from your address. Replies come back to your own inbox. If no mailbox is connected, RealtorCRM's sending service is used instead.",
                )}
              </p>

              <div class="form-grid" style={{ marginTop: "12px" }}>
                <label class="field full">
                  <span>{t("Your mailbox")}</span>
                </label>
              </div>

              <div class="mailbox-cards">
                {MAILBOX_PROVIDERS.filter((pm) => pm.id === "gmail" || (mailbox.personal && mailbox.personal[pm.id])).map((pm) => {
                  const conn = mailbox.personal && mailbox.personal[pm.id];
                  const connectLabel = conn
                    ? t(pm.id === "microsoft" ? "Reconnect Outlook" : "Reconnect Gmail")
                    : t(pm.id === "microsoft" ? "Connect Outlook" : "Connect Gmail");
                  return (
                    <div key={pm.id} class="mailbox-card">
                      <div class="mailbox-card-head">
                        <span class="mailbox-card-name">{pm.label}</span>
                        {!conn ? (
                          <span class="mailbox-status"><span class="dot" />{t("Not connected")}</span>
                        ) : conn.status === "connected" ? (
                          <span class="mailbox-status is-connected"><span class="dot" />{t("Connected")}</span>
                        ) : (
                          <span class="mailbox-status is-attention"><span class="dot" />{t("Needs attention")}</span>
                        )}
                      </div>
                      <div class="mailbox-email">{conn ? maskEmail(conn.email_address) : ""}</div>
                      {conn && conn.status !== "connected" && (
                        <p class="form-help" style={{ margin: 0 }}>
                          {t("This connection needs attention. Reconnect to keep sending from your mailbox.")}
                        </p>
                      )}
                      <div class="mailbox-card-actions">
                        {pm.id === "gmail" && (!conn || conn.status !== "connected") && (
                          <button
                            type="button"
                            class="btn btn-primary"
                            disabled={mailboxBusy}
                            onClick={() => connectMailbox("personal", pm.id)}
                          >
                            {connectLabel}
                          </button>
                        )}
                        {conn && (
                          <button
                            type="button"
                            class="btn btn-mailbox-disconnect"
                            disabled={mailboxBusy}
                            onClick={() => disconnectMailbox("personal", pm.id)}
                          >
                            {t("Disconnect")}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div class="mailbox-secure">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
                <span>{t("Secure email connection")}</span>
              </div>

              <hr style={{ margin: "16px 0", border: "none", borderTop: "1px solid var(--border, #e5e7eb)" }} />
              <p class="form-help">{t("Shared mailbox and sending policy are managed in Team Access.")}</p>
              <div style={{ marginTop: "8px" }}>
                <button
                  type="button"
                  class="btn"
                  onClick={() => window.App.app.navigate("/settings/team-access")}
                >
                  {t("Team & Access")}
                </button>
              </div>
              <p
                class={`profile-edit-message${mailboxStatus.kind ? ` ${mailboxStatus.kind}` : ""}`}
                aria-live="polite"
                role="status"
                style={{ marginTop: "10px" }}
              >
                {mailboxStatus.text}
              </p>
            </>
          ) : null}
        </div>
      </section>

      {/* ── Step 2: Sender Profile ──────────────────────────────────────────── */}
      <section class="card" ref={profileCardRef} id="epProfileCard" style={{ marginBottom: "16px" }}>
        <div class="card-header">
          <div class="card-title">{t("Sender Profile")}</div>
          <span class="badge badge-neutral">{t("Step 2")}</span>
        </div>
        <div class="card-body">
          {profileLoading ? (
            <LoadingState label={t("your sender profile")} />
          ) : profileError ? (
            <div class="empty-state" role="alert">
              <div class="empty-title">{t("Could not load your sender profile")}</div>
              <div class="empty-desc">{profileError}</div>
              <button type="button" class="btn btn-primary" onClick={loadProfile}>
                {t("Retry")}
              </button>
            </div>
          ) : (
            <>
              <div class="form-grid">
                <label class="field full">
                  <span>{t("Sender display name")}</span>
                  <input
                    id="epDisplayName"
                    maxLength={DISPLAY_NAME_MAX}
                    value={displayName}
                    onInput={(e) => {
                      userEditedNameRef.current = true;
                      setDisplayName(e.target.value);
                    }}
                    placeholder={t("e.g. Jane Smith")}
                  />
                </label>
                <label class="field full">
                  <span>{t("Reply-To email")}</span>
                  <input
                    id="epReplyTo"
                    type="email"
                    maxLength={REPLY_TO_MAX}
                    value={replyToEmail}
                    onInput={(e) => {
                      userEditedReplyRef.current = true;
                      setReplyToEmail(e.target.value);
                    }}
                    placeholder="you@yourbrokerage.com"
                  />
                </label>
                <label class="field" style={{ flexDirection: "row", alignItems: "center", gap: "10px" }}>
                  <span>{t("Enable email sending")}</span>
                  <span class="toggle-switch">
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onChange={(e) => setIsEnabled(e.target.checked)}
                    />
                    <span class="toggle-track" />
                  </span>
                </label>
              </div>
              <p
                class={`profile-edit-message${profileStatus.kind ? ` ${profileStatus.kind}` : ""}`}
                aria-live="polite"
                role="status"
                style={{ marginTop: "10px" }}
              >
                {profileStatus.text}
              </p>
              <div style={{ marginTop: "10px", display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center" }}>
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={savingProfile}
                  onClick={saveProfile}
                >
                  {t("Save Sender Profile")}
                </button>
                <button
                  type="button"
                  class="btn"
                  onClick={() => window.App.app.navigate("/automation")}
                >
                  {t("Open Follow-up Plans")}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* ── Step 3: Send a Test Email ───────────────────────────────────────── */}
      <section class="card" ref={testCardRef} id="epTestCard" style={{ marginBottom: "16px" }}>
        <div class="card-header">
          <div class="card-title">{t("Send a Test Email")}</div>
          <span class="badge badge-neutral">{t("Step 3")}</span>
        </div>
        <div class="card-body">
          {templatesLoading ? (
            <LoadingState label="templates" />
          ) : templatesError ? (
            <div class="empty-state" role="alert">
              <div class="empty-title">{t("Could not load Email Templates")}</div>
              <div class="empty-desc">{templatesError}</div>
              <button type="button" class="btn btn-primary" onClick={loadTemplates}>
                {t("Retry")}
              </button>
            </div>
          ) : !templates.length ? (
            <div class="empty-state">
              <div class="empty-title">{t("No active Email Templates yet")}</div>
              <div class="empty-desc">
                {t("Create and activate an email template before testing or sending follow-up plans.")}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", justifyContent: "center", marginTop: "10px" }}>
                <button
                  id="epManageTemplatesBtn"
                  type="button"
                  class="btn btn-primary"
                  onClick={() => window.App.app.navigate("/email-templates")}
                >
                  {t("Manage Email Templates")}
                </button>
                <button
                  id="epGoPlansBtn"
                  type="button"
                  class="btn"
                  onClick={() => window.App.app.navigate("/automation")}
                >
                  {t("Open Follow-up Plans")}
                </button>
              </div>
            </div>
          ) : !profile || !profile.is_enabled ? (
            <>
              <p class="form-help">
                {t("Save and enable your sender profile above to send a test email or activate automated follow-up plans.")}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "10px" }}>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => window.App.app.navigate("/email-templates")}
                >
                  {t("Manage Email Templates")}
                </button>
                <button
                  type="button"
                  class="btn btn-sm"
                  onClick={() => window.App.app.navigate("/automation")}
                >
                  {t("Open Follow-up Plans")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div class="form-grid">
                <label class="field full">
                  <span>{t("Email Template")}</span>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedTemplateId(nextId);
                      if (activeAttempt && activeAttempt.templateId !== nextId) {
                        setActiveAttempt(null);
                        setTestStatus({ text: "", kind: "" });
                      }
                    }}
                  >
                    {templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label class="field full">
                  <span>{t("Destination")}</span>
                  <div class="form-help">
                    {maskEmail(profile.reply_to_email)} {t("(your saved Reply-To address — not editable here)")}
                  </div>
                </label>
              </div>
              <p
                class={`profile-edit-message${isRetryPending ? " error" : testStatus.kind ? ` ${testStatus.kind}` : ""}`}
                aria-live="polite"
                role="status"
                style={{ marginTop: "10px" }}
              >
                {isRetryPending && !testStatus.text
                  ? t("The delivery result could not be confirmed. Retry safely with the same request key.")
                  : testStatus.text}
              </p>
              <div style={{ marginTop: "10px" }}>
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={!canSendTest || sendingTest}
                  onClick={handleTestSendClick}
                >
                  {isRetryPending ? t("Retry Test Email (same request)") : t("Send Test Email")}
                </button>
              </div>
            </>
          )}
        </div>
      </section>

      {/* ── Recent Test Sends ───────────────────────────────────────────────── */}
      <section class="card">
        <div class="card-header">
          <div class="card-title">{t("Recent Test Sends")}</div>
        </div>
        <div class="card-body">
          {historyLoading ? (
            <LoadingState label={t("test history")} />
          ) : historyError ? (
            <div class="empty-state" role="alert">
              <div class="empty-title">{t("Could not load test history")}</div>
              <div class="empty-desc">{historyError}</div>
              <button type="button" class="btn btn-primary" onClick={loadHistory}>
                {t("Retry")}
              </button>
            </div>
          ) : !history.length ? (
            <div class="empty-state">
              <div class="empty-title">{t("No test sends yet")}</div>
              <div class="empty-desc">
                {t("Send a test email above to see its delivery status here.")}
              </div>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <div class="release-library-grid">
                {history.map((m) => {
                  const detailParts = [];
                  if (m.bounced_at) detailParts.push(`Bounced ${formatTimestamp(m.bounced_at)}`);
                  if (m.complained_at) detailParts.push(`Complaint ${formatTimestamp(m.complained_at)}`);
                  if (m.suppressed_at) detailParts.push(`Suppressed ${formatTimestamp(m.suppressed_at)}`);
                  if (m.error_code || m.error_message) {
                    detailParts.push(
                      `Error: ${m.error_code || ""}${m.error_message ? ` — ${m.error_message}` : ""}`,
                    );
                  }
                  return (
                    <article key={m.id} class="card release-library-card">
                      <div class="card-body">
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "space-between" }}>
                          <h3 style={{ margin: 0, wordBreak: "break-word" }}>
                            {m.subject || t("(no subject)")}
                          </h3>
                          <StatusBadge status={m.status} />
                        </div>
                        <div class="form-help" style={{ margin: "6px 0 2px" }}>
                          To: {maskEmail(m.recipient)}
                        </div>
                        <div class="form-help">
                          From: {m.sender_display_name || ""} &lt;{m.sender_address || t("pending")}&gt;
                        </div>
                        <div class="form-help" style={{ marginTop: "6px" }}>
                          Queued {formatTimestamp(m.queued_at)}
                          {m.sent_at ? ` · Sent ${formatTimestamp(m.sent_at)}` : ""}
                          {m.delivered_at ? ` · Delivered ${formatTimestamp(m.delivered_at)}` : ""}
                        </div>
                        {detailParts.length > 0 && (
                          <div class="release-callout release-callout-warning" style={{ marginTop: "8px" }}>
                            <p style={{ margin: 0 }}>{detailParts.join(" · ")}</p>
                          </div>
                        )}
                        {m.provider_message_id && (
                          <div class="form-help" style={{ marginTop: "6px", wordBreak: "break-all" }}>
                            Provider reference: {m.provider_message_id}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <EmailSendingSettingsPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.emailSendingSettings = { render };
