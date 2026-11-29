/* ============================================================
   email-sending-settings.js — Settings → Email Sending (Phase 4C).
   Configuration + a single controlled test send. This page never calls
   Resend directly — every send goes through the authenticated
   send-test-email Supabase Edge Function via App.store.testEmail.send(),
   and no browser code here ever inserts/updates/deletes an
   outbound_messages row. Saving settings never starts automation: a
   sequence only sends once it is activated AND the scheduled follow-up
   worker is deployed for this workspace.

   Depends on: app.js, store.js (App.store.emailSenderProfile,
   App.store.testEmail, App.store.messageTemplates), util.js
   ============================================================ */

window.App = window.App || {};
App.pages = App.pages || {};

App.pages.emailSendingSettings = (function () {
  "use strict";

  const U = () => App.util;
  const S = () => App.store;

  const DISPLAY_NAME_MAX = 100;
  const REPLY_TO_MAX = 254;
  const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/;
  const UNSAFE_HEADER_CHARS_RE = /[<>"\\,]/;
  const EMAIL_SHAPE_RE =
    /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

  const STATUS_META = {
    queued: { get label() { return App.i18n.t("Queued"); }, cls: "badge-neutral" },
    sent: { get label() { return App.i18n.t("Sent"); }, cls: "badge-info" },
    delivered: { get label() { return App.i18n.t("Delivered"); }, cls: "badge-success" },
    delivery_delayed: { get label() { return App.i18n.t("Delayed"); }, cls: "badge-warning" },
    opened: { get label() { return App.i18n.t("Opened"); }, cls: "badge-success" },
    clicked: { get label() { return App.i18n.t("Clicked"); }, cls: "badge-success" },
    replied: { get label() { return App.i18n.t("Replied"); }, cls: "badge-success" },
    bounced: { get label() { return App.i18n.t("Bounced"); }, cls: "badge-danger" },
    complained: { get label() { return App.i18n.t("Complaint"); }, cls: "badge-danger" },
    suppressed: { get label() { return App.i18n.t("Suppressed"); }, cls: "badge-danger" },
    failed: { get label() { return App.i18n.t("Failed"); }, cls: "badge-danger" },
    unsubscribed: { get label() { return App.i18n.t("Unsubscribed"); }, cls: "badge-neutral" }
  };

  function safeLookup(map, key) {
    if (typeof key !== "string") return null;
    return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
  }
  function statusBadge(status) {
    const meta = safeLookup(STATUS_META, status);
    const label = meta ? meta.label : "Unknown";
    const cls = meta ? meta.cls : "badge-neutral";
    // Text label carries the meaning — never color alone.
    return App.i18n.html`<span class="badge ${App.i18n.value(() => (cls))}"><span class="dot"></span>${App.i18n.value(() => (U().esc(label)))}</span>`;
  }
  function maskEmail(email) {
    if (typeof email !== "string" || !email) return "";
    const at = email.indexOf("@");
    if (at <= 1) return U().esc(email);
    return U().esc(email.slice(0, 1) + "***" + email.slice(at));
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
    return !!trimmed && trimmed.length <= DISPLAY_NAME_MAX &&
      !CONTROL_CHARS_RE.test(trimmed) && !UNSAFE_HEADER_CHARS_RE.test(trimmed);
  }
  function isValidReplyTo(value) {
    if (typeof value !== "string") return false;
    const trimmed = value.trim();
    return !!trimmed && trimmed.length <= REPLY_TO_MAX &&
      !CONTROL_CHARS_RE.test(trimmed) && trimmed.indexOf(",") === -1 && EMAIL_SHAPE_RE.test(trimmed);
  }

  /* ============================================================
   * RENDER ENTRY POINT
   * ========================================================== */

  async function render(pane) {
    if (!pane) return;

    const state = {
      profile: null,
      profileError: null,
      mailbox: null,
      mailboxError: null,
      // Set once from the mailbox-connect callback redirect
      // (?mailbox=connected|error&kind=&reason=), then stripped from the
      // URL — never persisted anywhere.
      mailboxNotice: readMailboxCallbackNotice(),
      templates: [],
      templatesError: null,
      history: [],
      historyError: null,
      sending: false,
      // { templateId, idempotencyKey } for an attempt whose provider result
      // is still unconfirmed (timeout/network/malformed response/our own
      // status-update failure) — never persisted anywhere but this
      // in-memory page state; never localStorage/sessionStorage/URL/logs.
      activeAttempt: null
    };

    pane.innerHTML = App.app.loadingHtml ? App.app.loadingHtml(App.i18n.t("email sending settings")) : "";
    renderShell(pane, state);
    await Promise.all([loadProfile(pane, state), loadMailbox(pane, state), loadTemplates(pane, state), loadHistory(pane, state)]);
  }

  // The mailbox-connect Edge Function redirects the browser back here
  // after Google's consent screen with a coarse outcome only — no email
  // address, no token, nothing sensitive in the URL.
  function readMailboxCallbackNotice() {
    try {
      const params = new URLSearchParams(window.location.search);
      const outcome = params.get("mailbox");
      if (outcome !== "connected" && outcome !== "error") return null;
      // A shared-mailbox outcome belongs to Team & Access, which renders
      // that section now: leave the parameters in the URL for it to
      // consume instead of swallowing them here.
      if (params.get("kind") === "shared") return null;
      const notice = {
        outcome,
        kind: params.get("kind") === "shared" ? "shared" : "personal",
        provider: params.get("provider") === "microsoft" ? "microsoft" : "gmail",
        reason: params.get("reason") || ""
      };
      params.delete("mailbox");
      params.delete("kind");
      params.delete("provider");
      params.delete("reason");
      const qs = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash);
      return notice;
    } catch (err) {
      return null;
    }
  }

  function connectedMailboxEmail(state) {
    const p = state && state.mailbox && state.mailbox.personal;
    if (!p) return "";
    if (p.gmail && p.gmail.email_address) return String(p.gmail.email_address);
    if (p.microsoft && p.microsoft.email_address) return String(p.microsoft.email_address);
    return "";
  }

  function profileDefaults(state) {
    const storeState = S().getState ? S().getState() : null;
    const user = (App.cloud && App.cloud.getUser) ? App.cloud.getUser() : null;
    const metaName = user && user.user_metadata ? (user.user_metadata.full_name || user.user_metadata.name || "") : "";
    const defaultName = (storeState && storeState.settings && storeState.settings.agentName) || metaName || "";
    const mailboxEmail = connectedMailboxEmail(state);
    const defaultReplyTo = mailboxEmail || (user && user.email) || "";
    return { defaultName: String(defaultName).slice(0, DISPLAY_NAME_MAX), defaultReplyTo: String(defaultReplyTo).slice(0, REPLY_TO_MAX) };
  }

  function applyMailboxPrefill(pane, state) {
    if (state.profile) return;
    const replyEl = pane.querySelector("#epReplyTo");
    const nameEl = pane.querySelector("#epDisplayName");
    const { defaultName, defaultReplyTo } = profileDefaults(state);
    if (nameEl && defaultName && (!nameEl.value.trim() || nameEl.dataset.autoPrefilled === "1") && nameEl.dataset.userEdited !== "1") {
      nameEl.value = defaultName;
      nameEl.dataset.autoPrefilled = "1";
    }
    if (replyEl && defaultReplyTo && (!replyEl.value.trim() || replyEl.dataset.autoPrefilled === "1") && replyEl.dataset.userEdited !== "1") {
      replyEl.value = defaultReplyTo;
      replyEl.dataset.autoPrefilled = "1";
    }
  }

  function renderReadiness(pane, state) {
    const strip = pane.querySelector("#epReadiness");
    if (!strip) return;
    const mailboxEmail = connectedMailboxEmail(state);
    const profile = state.profile;
    const profileReady = !!(profile && profile.is_enabled && isValidReplyTo(profile.reply_to_email));
    const templatesCount = Array.isArray(state.templates) ? state.templates.length : 0;

    const mailboxBadge = mailboxEmail
      ? App.i18n.markup('<span class="badge badge-success"><span class="dot"></span>Connected</span>')
      : App.i18n.markup('<span class="badge badge-neutral"><span class="dot"></span>Optional</span>');
    const profileBadge = profileReady
      ? App.i18n.markup('<span class="badge badge-success"><span class="dot"></span>Ready</span>')
      : (profile
          ? App.i18n.markup('<span class="badge badge-warning"><span class="dot"></span>Disabled</span>')
          : App.i18n.markup('<span class="badge badge-neutral"><span class="dot"></span>Not saved</span>'));
    const tplBadge = templatesCount > 0
      ? App.i18n.markup('<span class="badge badge-success"><span class="dot"></span>Ready</span>')
      : App.i18n.markup('<span class="badge badge-warning"><span class="dot"></span>Needed</span>');

    strip.innerHTML = App.i18n.html`
      <button type="button" class="ep-step-pill ${App.i18n.value(() => (mailboxEmail ? "is-ready" : ""))}" data-ep-scroll="#epMailboxCard">
        <div class="ep-step-head">
          <span class="ep-step-num">Step 1</span>
          ${App.i18n.value(() => (mailboxBadge))}
        </div>
        <div class="ep-step-title">Connected Mailbox</div>
        <div class="ep-step-sub">${App.i18n.value(() => (mailboxEmail ? U().esc(mailboxEmail) : App.i18n.t("Connect Gmail or Outlook below")))}</div>
      </button>
      <button type="button" class="ep-step-pill ${App.i18n.value(() => (profileReady ? "is-ready" : (profile ? "is-warn" : "")))}" data-ep-scroll="#epProfileCard">
        <div class="ep-step-head">
          <span class="ep-step-num">Step 2</span>
          ${App.i18n.value(() => (profileBadge))}
        </div>
        <div class="ep-step-title">Sender Profile</div>
        <div class="ep-step-sub">${App.i18n.value(() => (profile && profile.reply_to_email ? U().esc(profile.reply_to_email) : App.i18n.t("Save your name and Reply-To email")))}</div>
      </button>
      <button type="button" class="ep-step-pill ${App.i18n.value(() => (templatesCount > 0 ? "is-ready" : "is-warn"))}" data-ep-scroll="#epTestCard">
        <div class="ep-step-head">
          <span class="ep-step-num">Step 3</span>
          ${App.i18n.value(() => (tplBadge))}
        </div>
        <div class="ep-step-title">Email Templates &amp; Test</div>
        <div class="ep-step-sub">${App.i18n.value(() => (templatesCount > 0 ? (templatesCount + " " + App.i18n.t("active template(s) ready")) : App.i18n.t("Create an active template first")))}</div>
      </button>
    `;

    strip.querySelectorAll("[data-ep-scroll]").forEach(btn => {
      btn.addEventListener("click", () => {
        const target = pane.querySelector(btn.getAttribute("data-ep-scroll"));
        if (target && typeof target.scrollIntoView === "function") {
          target.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
      });
    });
  }

  function observeMailboxForReadiness(pane, state) {
    const mbBody = pane.querySelector("#epMailboxBody");
    if (!mbBody || typeof MutationObserver !== "function") return;
    const obs = new MutationObserver(() => {
      applyMailboxPrefill(pane, state);
      renderReadiness(pane, state);
    });
    obs.observe(mbBody, { childList: true, subtree: true });
  }

  function renderShell(pane, state) {
    pane.innerHTML = App.i18n.html`
      <div class="settings-category-head">
        <div class="settings-category-title">Email Sending</div>
        <p class="form-help">Connect your mailbox, set your sender profile, and verify email delivery in 3 quick steps.</p>
      </div>

      <div id="epReadiness" class="ep-readiness" style="margin-bottom:16px"></div>

      <section class="card" id="epMailboxCard" style="margin-bottom:16px">
        <div class="card-header"><div class="card-title">Connected Mailbox</div><span class="badge badge-neutral">Step 1</span></div>
        <div class="card-body">
          <div id="epMailboxBody">${App.i18n.value(() => (App.app.loadingHtml ? App.app.loadingHtml(App.i18n.t("your mailbox connection")) : ""))}</div>
        </div>
      </section>

      <section class="card" id="epProfileCard" style="margin-bottom:16px">
        <div class="card-header"><div class="card-title">Sender Profile</div><span class="badge badge-neutral">Step 2</span></div>
        <div class="card-body">
          <div id="epProfileBody">${App.i18n.value(() => (App.app.loadingHtml ? App.app.loadingHtml(App.i18n.t("your sender profile")) : ""))}</div>
        </div>
      </section>

      <section class="card" id="epTestCard" style="margin-bottom:16px">
        <div class="card-header"><div class="card-title">Send a Test Email</div><span class="badge badge-neutral">Step 3</span></div>
        <div class="card-body">
          <div id="epTestBody">${App.i18n.value(() => (App.app.loadingHtml ? App.app.loadingHtml("templates") : ""))}</div>
        </div>
      </section>

      <section class="card">
        <div class="card-header"><div class="card-title">Recent Test Sends</div></div>
        <div class="card-body">
          <div id="epHistoryBody">${App.i18n.value(() => (App.app.loadingHtml ? App.app.loadingHtml(App.i18n.t("test history")) : ""))}</div>
        </div>
      </section>
    `;
    renderReadiness(pane, state);
    observeMailboxForReadiness(pane, state);
  }

  /* ============================================================
   * SENDER PROFILE
   * ========================================================== */

  async function loadProfile(pane, state) {
    try {
      state.profile = await S().emailSenderProfile.get();
      state.profileError = null;
    } catch (err) {
      state.profileError = (err && err.message) ? err.message : "Unknown error";
    }
    renderProfile(pane, state);
    renderTestCard(pane, state); // depends on whether a profile exists
  }

  function renderProfile(pane, state) {
    const el = pane.querySelector("#epProfileBody");
    if (!el) return;

    if (state.profileError) {
      el.innerHTML = App.i18n.html`
        <div class="empty-state" role="alert">
          <div class="empty-title">Could not load your sender profile</div>
          <div class="empty-desc">${App.i18n.value(() => (U().esc(state.profileError)))}</div>
          <button type="button" class="btn btn-primary" id="epProfileRetry">Retry</button>
        </div>`;
      el.querySelector("#epProfileRetry").addEventListener("click", () => loadProfile(pane, state));
      return;
    }

    const p = state.profile;
    const defaults = p ? null : profileDefaults(state);
    const displayValue = p ? p.display_name : defaults.defaultName;
    const replyToValue = p ? p.reply_to_email : defaults.defaultReplyTo;
    const autoNameAttr = (!p && defaults.defaultName) ? 'data-auto-prefilled="1"' : "";
    const autoReplyAttr = (!p && defaults.defaultReplyTo) ? 'data-auto-prefilled="1"' : "";
    el.innerHTML = App.i18n.html`
      <div class="form-grid">
        <label class="field full"><span>Sender display name</span>
          <input id="epDisplayName" maxlength="${App.i18n.value(() => (DISPLAY_NAME_MAX))}" value="${App.i18n.value(() => (U().esc(displayValue)))}" ${App.i18n.value(() => (autoNameAttr))} placeholder="e.g. Jane Smith">
        </label>
        <label class="field full"><span>Reply-To email</span>
          <input id="epReplyTo" type="email" maxlength="${App.i18n.value(() => (REPLY_TO_MAX))}" value="${App.i18n.value(() => (U().esc(replyToValue)))}" ${App.i18n.value(() => (autoReplyAttr))} placeholder="you@yourbrokerage.com">
        </label>
        <label class="field" style="flex-direction:row;align-items:center;gap:10px">
          <span>Enable email sending</span>
          <span class="toggle-switch"><input type="checkbox" id="epEnabled" ${App.i18n.value(() => (p && p.is_enabled ? "checked" : ""))}><span class="toggle-track"></span></span>
        </label>
      </div>
      <p id="epProfileStatus" class="profile-edit-message" aria-live="polite" role="status" style="margin-top:10px"></p>
      <div style="margin-top:10px;display:flex;flex-wrap:wrap;gap:8px;justify-content:center">
        <button type="button" class="btn btn-primary" id="epProfileSave">Save Sender Profile</button>
        <button type="button" class="btn" id="epGoPlansBtn">Open Follow-up Plans</button>
      </div>
    `;
    ["#epDisplayName", "#epReplyTo"].forEach(sel => {
      const inp = el.querySelector(sel);
      if (inp) inp.addEventListener("input", () => { inp.dataset.userEdited = "1"; delete inp.dataset.autoPrefilled; });
    });
    const plansBtn = el.querySelector("#epGoPlansBtn");
    if (plansBtn) plansBtn.addEventListener("click", () => { if (App.app && App.app.navigate) App.app.navigate("/automation"); });
    renderReadiness(pane, state);

    const nameInput = el.querySelector("#epDisplayName");
    const statusEl = el.querySelector("#epProfileStatus");
    const saveBtn = el.querySelector("#epProfileSave");
    saveBtn.addEventListener("click", async () => {
      if (saveBtn.disabled) return; // prevent duplicate submission
      const displayName = nameInput.value.trim();
      const replyToEmail = el.querySelector("#epReplyTo").value.trim();
      const isEnabled = el.querySelector("#epEnabled").checked;

      if (!isValidDisplayName(displayName)) {
        App.i18n.setText(statusEl, App.i18n.value(() => ("Sender display name must be 1-100 characters, with no <, >, \", \\, comma, or control characters.")));
        statusEl.className = "profile-edit-message error";
        return;
      }
      if (!isValidReplyTo(replyToEmail)) {
        App.i18n.setText(statusEl, App.i18n.message("Reply-To must be exactly one valid email address (no comma-separated lists)."));
        statusEl.className = "profile-edit-message error";
        return;
      }

      saveBtn.disabled = true;
      App.i18n.setText(statusEl, App.i18n.message("Saving…"));
      statusEl.className = "profile-edit-message";
      try {
        state.profile = await S().emailSenderProfile.save({ displayName, replyToEmail, isEnabled });
        App.i18n.setText(statusEl, App.i18n.message("Sender profile saved."));
        statusEl.className = "profile-edit-message success";
        App.app.toast(App.i18n.t("Sender profile saved."), "success");
        renderTestCard(pane, state);
      } catch (err) {
        App.i18n.setText(statusEl, App.i18n.value(() => (App.i18n.t("Could not save: ") + ((err && err.message) || "Unknown error"))));
        statusEl.className = "profile-edit-message error";
        App.app.toast(App.i18n.t("Could not save sender profile."), "danger");
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  /* ============================================================
   * CONNECTED MAILBOX
   * ========================================================== */

  async function loadMailbox(pane, state) {
    try {
      state.mailbox = await S().mailbox.status();
      state.mailboxError = null;
    } catch (err) {
      state.mailboxError = (err && err.message) ? err.message : "Unknown error";
    }
    renderMailbox(pane, state);
  }

  const MAILBOX_PROVIDERS = [
    { id: "gmail", label: "Gmail", opening: "Opening Google sign-in\u2026" },
    { id: "microsoft", label: "Outlook", opening: "Opening Microsoft sign-in\u2026" }
  ];

  function mailboxNoticeHtml(state) {
    const notice = state.mailboxNotice;
    if (!notice) return "";
    if (notice.outcome === "connected") {
      const outlook = notice.provider === "microsoft";
      const text = App.i18n.t(outlook ? "Outlook connected. Your follow-up emails will now be sent from your mailbox." : "Gmail connected. Your follow-up emails will now be sent from your mailbox.");
      return App.i18n.html`<div class="release-callout" style="margin-bottom:12px"><p style="margin:0">${App.i18n.value(() => (U().esc(text)))}</p></div>`;
    }
    const text = notice.reason === "expired"
      ? App.i18n.t("The connection link expired. Please try connecting again.")
      : App.i18n.t("The mailbox connection did not complete. Please try connecting again.");
    return App.i18n.html`<div class="release-callout release-callout-warning" style="margin-bottom:12px"><p style="margin:0">${App.i18n.value(() => (U().esc(text)))}</p></div>`;
  }

  function mailboxStatusHtml(conn) {
    if (!conn) {
      return App.i18n.html`<span class="mailbox-status"><span class="dot"></span>${App.i18n.value(() => (U().esc(App.i18n.t("Not connected"))))}</span>`;
    }
    if (conn.status === "connected") {
      return App.i18n.html`<span class="mailbox-status is-connected"><span class="dot"></span>${App.i18n.value(() => (U().esc(App.i18n.t("Connected"))))}</span>`;
    }
    return App.i18n.html`<span class="mailbox-status is-attention"><span class="dot"></span>${App.i18n.value(() => (U().esc(App.i18n.t("Needs attention"))))}</span>`;
  }

  // One provider as a small card: name and status on the top line, the
  // masked address on its own bar, full-width actions at the bottom.
  // The .mailbox-cards grid places these two-across on a wide pane and
  // stacked on a narrow one (see realtoros.css).
  function providerCardHtml(kind, providerMeta, conn) {
    const pid = providerMeta.id;
    const connectLabel = conn
      ? App.i18n.t(pid === "microsoft" ? "Reconnect Outlook" : "Reconnect Gmail")
      : App.i18n.t(pid === "microsoft" ? "Connect Outlook" : "Connect Gmail");
    return App.i18n.html`
      <div class="mailbox-card">
        <div class="mailbox-card-head">
          <span class="mailbox-card-name">${App.i18n.value(() => (U().esc(providerMeta.label)))}</span>
          ${App.i18n.value(() => (mailboxStatusHtml(conn)))}
        </div>
        <div class="mailbox-email">${App.i18n.value(() => (conn ? maskEmail(conn.email_address) : ""))}</div>
        ${App.i18n.value(() => (conn && conn.status !== "connected" ? App.i18n.html`<p class="form-help" style="margin:0">This connection needs attention. Reconnect to keep sending from your mailbox.</p>` : ""))}
        <div class="mailbox-card-actions">
          ${App.i18n.value(() => (!conn || conn.status !== "connected" ? App.i18n.html`<button type="button" class="btn btn-primary" data-mb-connect="${App.i18n.value(() => (kind))}:${App.i18n.value(() => (pid))}">${App.i18n.value(() => (U().esc(connectLabel)))}</button>` : ""))}
          ${App.i18n.value(() => (conn ? App.i18n.html`<button type="button" class="btn btn-mailbox-disconnect" data-mb-disconnect="${App.i18n.value(() => (kind))}:${App.i18n.value(() => (pid))}">Disconnect</button>` : ""))}
        </div>
      </div>`;
  }

  function secureStripHtml() {
    return App.i18n.html`
      <div class="mailbox-secure">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
        <span>Secure email connection</span>
      </div>`;
  }

  function renderMailbox(pane, state) {
    const el = pane.querySelector("#epMailboxBody");
    if (!el) return;

    if (state.mailboxError) {
      el.innerHTML = App.i18n.html`
        <div class="empty-state" role="alert">
          <div class="empty-title">Could not load your mailbox connection</div>
          <div class="empty-desc">${App.i18n.value(() => (U().esc(state.mailboxError)))}</div>
          <button type="button" class="btn btn-primary" id="epMailboxRetry">Retry</button>
        </div>`;
      el.querySelector("#epMailboxRetry").addEventListener("click", () => loadMailbox(pane, state));
      return;
    }

    const mb = state.mailbox;
    if (!mb) return;
    const personalCards = MAILBOX_PROVIDERS.map((pm) => providerCardHtml("personal", pm, mb.personal[pm.id])).join("");

    el.innerHTML = App.i18n.html`
      ${App.i18n.value(() => (mailboxNoticeHtml(state)))}
      <p class="form-help" style="margin-top:0">Connect your own Gmail or Outlook so follow-up emails are sent from your address. Replies come back to your own inbox. If no mailbox is connected, RealtorCRM's sending service is used instead.</p>

      <div class="form-grid" style="margin-top:12px">
        <label class="field full"><span>Your mailbox</span></label>
      </div>
      <div class="mailbox-cards">${App.i18n.value(() => (personalCards))}</div>
      ${App.i18n.value(() => (secureStripHtml()))}

      <hr style="margin:16px 0;border:none;border-top:1px solid var(--border, #e5e7eb)">
      <p class="form-help">Shared mailbox and sending policy are managed in Team Access.</p>
      <div style="margin-top:8px">
        <button type="button" class="btn" id="epMailboxTeamLink">Team &amp; Access</button>
      </div>
      <p id="epMailboxStatus" class="profile-edit-message" aria-live="polite" role="status" style="margin-top:10px"></p>
    `;

    const statusEl = el.querySelector("#epMailboxStatus");
    const setStatus = (text, cls) => {
      if (!statusEl) return;
      App.i18n.setText(statusEl, App.i18n.value(() => (text)));
      statusEl.className = "profile-edit-message" + (cls ? " " + cls : "");
    };

    el.querySelectorAll("[data-mb-connect]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (btn.disabled) return;
        const [kind, provider] = String(btn.getAttribute("data-mb-connect") || "").split(":");
        const meta = MAILBOX_PROVIDERS.find((pm) => pm.id === provider) || MAILBOX_PROVIDERS[0];
        btn.disabled = true;
        setStatus(App.i18n.t(meta.opening));
        try {
          const { authUrl } = await S().mailbox.start(kind, provider);
          window.location.assign(authUrl);
        } catch (err) {
          setStatus(friendlyMailboxError(err), "error");
          App.app.toast(friendlyMailboxError(err), "danger");
          btn.disabled = false;
        }
      });
    });
    el.querySelectorAll("[data-mb-disconnect]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const [kind, provider] = String(btn.getAttribute("data-mb-disconnect") || "").split(":");
        App.app.confirmDialog({
          title: App.i18n.t("Disconnect this mailbox?"),
          message: App.i18n.t("Follow-up emails will no longer be sent from this mailbox. You can reconnect at any time."),
          okLabel: App.i18n.t("Disconnect")
        }, async () => {
          btn.disabled = true;
          try {
            await S().mailbox.disconnect(kind, provider);
            App.app.toast(App.i18n.t("Mailbox disconnected."), "success");
            await loadMailbox(pane, state);
          } catch (err) {
            setStatus(friendlyMailboxError(err), "error");
            App.app.toast(friendlyMailboxError(err), "danger");
            btn.disabled = false;
          }
        });
      });
    });

    const teamLink = el.querySelector("#epMailboxTeamLink");
    if (teamLink) {
      teamLink.addEventListener("click", () => App.app.navigate("/settings/team-access"));
    }
  }

  function friendlyMailboxError(err) {
    const code = err && err.code;
    const map = {
      unauthorized: "Please sign in again to manage your mailbox connection.",
      no_workspace: "You are not part of a workspace yet, so there is nowhere to connect a mailbox.",
      admin_required: "Only a workspace owner or admin can manage the shared mailbox and sending policy.",
      not_configured: "Mailbox connections are not fully set up for this workspace yet. This card will work once the provider connection is configured.",
      provider_not_available_yet: "That mailbox provider is not available yet.",
      mailbox_request_failed: "Could not reach the mailbox service. Please try again."
    };
    if (code && Object.prototype.hasOwnProperty.call(map, code)) return map[code];
    return "Something went wrong with the mailbox connection: " + ((err && err.message) || "Unknown error");
  }

  /* ============================================================
   * TEST SEND
   * ========================================================== */

  async function loadTemplates(pane, state) {
    try {
      state.templates = await S().messageTemplates.list({ activeOnly: true, orderBy: "name" });
      state.templatesError = null;
    } catch (err) {
      state.templatesError = (err && err.message) ? err.message : "Unknown error";
    }
    renderTestCard(pane, state);
  }

  function renderTestCard(pane, state) {
    const el = pane.querySelector("#epTestBody");
    if (!el) return;

    if (state.templatesError) {
      el.innerHTML = App.i18n.html`
        <div class="empty-state" role="alert">
          <div class="empty-title">Could not load Email Templates</div>
          <div class="empty-desc">${App.i18n.value(() => (U().esc(state.templatesError)))}</div>
          <button type="button" class="btn btn-primary" id="epTemplatesRetry">Retry</button>
        </div>`;
      el.querySelector("#epTemplatesRetry").addEventListener("click", () => loadTemplates(pane, state));
      return;
    }

    renderReadiness(pane, state);
    const profile = state.profile;
    const canSend = !!(profile && profile.is_enabled && isValidReplyTo(profile.reply_to_email) && state.templates.length);

    if (!state.templates.length) {
      el.innerHTML = App.i18n.html`
        <div class="empty-state">
          <div class="empty-title">No active Email Templates yet</div>
          <div class="empty-desc">Create and activate an email template before testing or sending follow-up plans.</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px">
            <button type="button" class="btn btn-primary" id="epManageTemplatesBtn">Manage Email Templates</button>
            <button type="button" class="btn" id="epEmptyPlansBtn">Open Follow-up Plans</button>
          </div>
        </div>`;
      const tplBtn = el.querySelector("#epManageTemplatesBtn");
      if (tplBtn) tplBtn.addEventListener("click", () => { if (App.app && App.app.navigate) App.app.navigate("/email-templates"); });
      const plansBtn = el.querySelector("#epEmptyPlansBtn");
      if (plansBtn) plansBtn.addEventListener("click", () => { if (App.app && App.app.navigate) App.app.navigate("/automation"); });
      return;
    }
    if (!profile || !profile.is_enabled) {
      el.innerHTML = App.i18n.html`
        <p class="form-help">Save and enable your sender profile above to send a test email or activate automated follow-up plans.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
          <button type="button" class="btn btn-sm" id="epManageTemplatesBtn">Manage Email Templates</button>
          <button type="button" class="btn btn-sm" id="epDisabledPlansBtn">Open Follow-up Plans</button>
        </div>`;
      const tplBtn = el.querySelector("#epManageTemplatesBtn");
      if (tplBtn) tplBtn.addEventListener("click", () => { if (App.app && App.app.navigate) App.app.navigate("/email-templates"); });
      const plansBtn = el.querySelector("#epDisabledPlansBtn");
      if (plansBtn) plansBtn.addEventListener("click", () => { if (App.app && App.app.navigate) App.app.navigate("/automation"); });
      return;
    }

    // A pending ambiguous attempt (ATT.templateId) keeps its idempotency
    // key alive across re-renders — the select defaults to that template
    // and the button switches into "retry the same request" mode, never
    // generating a new key for it.
    const pending = state.activeAttempt;
    el.innerHTML = App.i18n.html`
      <div class="form-grid">
        <label class="field full"><span>Email Template</span><select id="epTestTemplate">
          ${App.i18n.value(() => (state.templates.map(t => App.i18n.html`<option value="${App.i18n.value(() => (U().esc(t.id)))}" ${App.i18n.value(() => (pending && pending.templateId === t.id ? "selected" : ""))}>${App.i18n.value(() => (U().esc(t.name)))}</option>`).join("")))}
        </select></label>
        <label class="field full"><span>Destination</span>
          <div class="form-help">${App.i18n.value(() => (maskEmail(profile.reply_to_email)))} (your saved Reply-To address — not editable here)</div>
        </label>
      </div>
      <p id="epTestStatus" class="profile-edit-message${App.i18n.value(() => (pending ? " error" : ""))}" aria-live="polite" role="status" style="margin-top:10px">${App.i18n.value(() => (pending ? App.i18n.t("The delivery result could not be confirmed. Retry safely with the same request key.") : ""))}</p>
      <div style="margin-top:10px">
        <button type="button" class="btn btn-primary" id="epTestSend" ${App.i18n.value(() => (canSend ? "" : "disabled"))}>${App.i18n.value(() => (pending ? App.i18n.t("Retry Test Email (same request)") : App.i18n.t("Send Test Email")))}</button>
      </div>
    `;

    const templateSelect = el.querySelector("#epTestTemplate");
    // Changing the template abandons any unused prior key for a
    // different template — nothing meaningful to retry there anymore.
    templateSelect.addEventListener("change", () => {
      if (state.activeAttempt && state.activeAttempt.templateId !== templateSelect.value) {
        state.activeAttempt = null;
        renderTestCard(pane, state);
      }
    });

    const sendBtn = el.querySelector("#epTestSend");
    sendBtn.addEventListener("click", () => {
      if (sendBtn.disabled || state.sending) return;
      if (state.activeAttempt && state.activeAttempt.templateId === templateSelect.value) {
        // Retry of an unresolved ambiguous attempt: no re-confirmation,
        // and critically the SAME idempotency key.
        runTestSend(pane, state, el, sendBtn, state.activeAttempt.templateId, state.activeAttempt.idempotencyKey);
      } else {
        confirmAndSendTest(pane, state, el, sendBtn, templateSelect);
      }
    });
  }

  function confirmAndSendTest(pane, state, el, sendBtn, templateSelect) {
    if (sendBtn.disabled || state.sending) return;
    const templateId = templateSelect.value;
    const template = state.templates.find(t => t.id === templateId);
    if (!template) return;
    const recipient = state.profile.reply_to_email;

    App.app.confirmDialog({
      get title() { return App.i18n.t("Send test email?"); },
      message: `A real email may be delivered once email delivery is configured. It will be sent only to your saved Reply-To address (${U().esc(maskEmail(recipient))}). This does not enroll any contacts and does not activate an automation sequence.`,
      okLabel: "Send Test Email"
    }, () => {
      // Exactly one new UUID per user-confirmed attempt.
      const idempotencyKey = crypto.randomUUID();
      state.activeAttempt = { templateId, idempotencyKey };
      runTestSend(pane, state, el, sendBtn, templateId, idempotencyKey);
    });
  }

  // Statuses that must never be reported to the user as a plain success,
  // even though the request itself completed and returned a validated
  // message row.
  const NON_SUCCESS_STATUSES_ = ["failed", "bounced", "complained", "suppressed", "unsubscribed"];

  async function runTestSend(pane, state, el, sendBtn, templateId, idempotencyKey) {
    if (state.sending) return; // prevents duplicate clicks during an active request
    state.sending = true;
    sendBtn.disabled = true;
    const statusEl = el.querySelector("#epTestStatus");
    if (statusEl) { App.i18n.setText(statusEl, App.i18n.message("Sending test email…")); statusEl.className = "profile-edit-message"; }

    try {
      const message = await S().testEmail.send({ templateId, idempotencyKey });
      // A message row is always a DEFINITIVE, strictly-validated outcome
      // (data-service.js never returns a partial/malformed one) — the
      // attempt is resolved either way, so the preserved key is done.
      state.activeAttempt = null;
      if (NON_SUCCESS_STATUSES_.indexOf(message.status) !== -1) {
        if (statusEl) {
          App.i18n.setText(statusEl, App.i18n.value(() => (App.i18n.t("Test email did not succeed — status: ") + message.status +
            (message.error_message ? " (" + message.error_message + ")" : "") + ".")));
          statusEl.className = "profile-edit-message error";
        }
        App.app.toast(App.i18n.t("Test email did not succeed."), "danger");
      } else {
        if (statusEl) {
          App.i18n.setText(statusEl, App.i18n.value(() => (App.i18n.t("Test email request accepted — status: ") + message.status + ".")));
          statusEl.className = "profile-edit-message success";
        }
        App.app.toast(App.i18n.t("Test email request sent."), "success");
      }
      await loadHistory(pane, state);
    } catch (err) {
      const code = err && err.code;
      if (code === "provider_ambiguous" || code === "request_ambiguous") {
        // Preserve the SAME key — delivery may already have happened,
        // whether the ambiguity was on the provider side or was a
        // browser-to-Edge transport failure.
        state.activeAttempt = { templateId, idempotencyKey };
      } else if (code !== "send_in_progress" && code !== "rate_limited") {
        // A definitive rejection before any provider call (validation,
        // suppression, sender/template problems, provider not
        // configured, etc.) — nothing to retry with this same key.
        state.activeAttempt = null;
      }
      // send_in_progress/rate_limited: leave state.activeAttempt exactly
      // as it was — still safely retryable once the wait is over.
      const friendly = friendlyTestSendError(code, err);
      if (statusEl) { App.i18n.setText(statusEl, App.i18n.value(() => (friendly))); statusEl.className = "profile-edit-message error"; }
      App.app.toast(friendly, "danger");
    } finally {
      state.sending = false;
      // Update just the button's enabled state/label to reflect the
      // (possibly changed) activeAttempt, WITHOUT rebuilding #epTestBody —
      // a full renderTestCard() would discard the status message just
      // shown above.
      const currentSelect = el.querySelector("#epTestTemplate");
      const stillPending = !!(state.activeAttempt && currentSelect && state.activeAttempt.templateId === currentSelect.value);
      sendBtn.disabled = false;
      App.i18n.setText(sendBtn, App.i18n.value(() => (stillPending ? App.i18n.t("Retry Test Email (same request)") : App.i18n.t("Send Test Email"))));
    }
  }

  function friendlyTestSendError(code, err) {
    const retrySuffix = (err && typeof err.retryAfterSeconds === "number" && err.retryAfterSeconds > 0)
      ? " (about " + Math.max(1, Math.ceil(err.retryAfterSeconds / 60)) + " minute(s))."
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
      rate_limited: "Too many test sends recently — please wait before trying again" + retrySuffix,
      send_in_progress: "A previous attempt for this template is still being confirmed — please wait a moment" + retrySuffix,
      provider_ambiguous: "The delivery result could not be confirmed. Retry safely with the same request key.",
      request_ambiguous: "The delivery result could not be confirmed. Retry safely with the same request key.",
      provider_timeout: "The email provider did not respond in time. Please try again.",
      provider_error: "The email provider returned an error. Please try again shortly.",
      invalid_request: "That request could not be validated."
    };
    if (code && Object.prototype.hasOwnProperty.call(map, code)) return map[code];
    return "Could not send the test email: " + ((err && err.message) || "Unknown error");
  }

  /* ============================================================
   * TEST HISTORY
   * ========================================================== */

  async function loadHistory(pane, state) {
    try {
      state.history = await S().testEmail.listRecent({ limit: 20 });
      state.historyError = null;
    } catch (err) {
      state.historyError = (err && err.message) ? err.message : "Unknown error";
    }
    renderHistory(pane, state);
  }

  function renderHistory(pane, state) {
    const el = pane.querySelector("#epHistoryBody");
    if (!el) return;

    if (state.historyError) {
      el.innerHTML = App.i18n.html`
        <div class="empty-state" role="alert">
          <div class="empty-title">Could not load test history</div>
          <div class="empty-desc">${App.i18n.value(() => (U().esc(state.historyError)))}</div>
          <button type="button" class="btn btn-primary" id="epHistoryRetry">Retry</button>
        </div>`;
      el.querySelector("#epHistoryRetry").addEventListener("click", () => loadHistory(pane, state));
      return;
    }
    if (!state.history.length) {
      el.innerHTML = App.i18n.markup(`<div class="empty-state"><div class="empty-title">No test sends yet</div><div class="empty-desc">Send a test email above to see its delivery status here.</div></div>`);
      return;
    }

    el.innerHTML = App.i18n.html`<div style="overflow-x:auto"><div class="release-library-grid">${App.i18n.value(() => (state.history.map(renderHistoryCard).join("")))}</div></div>`;
  }

  function renderHistoryCard(m) {
    const detailParts = [];
    if (m.bounced_at) detailParts.push("Bounced " + U().esc(formatTimestamp(m.bounced_at)));
    if (m.complained_at) detailParts.push("Complaint " + U().esc(formatTimestamp(m.complained_at)));
    if (m.suppressed_at) detailParts.push("Suppressed " + U().esc(formatTimestamp(m.suppressed_at)));
    if (m.error_code || m.error_message) {
      detailParts.push("Error: " + U().esc(m.error_code || "") + (m.error_message ? " — " + U().esc(m.error_message) : ""));
    }
    return App.i18n.html`
      <article class="card release-library-card">
        <div class="card-body">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:space-between">
            <h3 style="margin:0;word-break:break-word">${App.i18n.value(() => (U().esc(m.subject || App.i18n.t("(no subject)"))))}</h3>
            ${App.i18n.value(() => (statusBadge(m.status)))}
          </div>
          <div class="form-help" style="margin:6px 0 2px">To: ${App.i18n.value(() => (maskEmail(m.recipient)))}</div>
          <div class="form-help">From: ${App.i18n.value(() => (U().esc(m.sender_display_name || "")))} &lt;${App.i18n.value(() => (U().esc(m.sender_address || App.i18n.t("pending"))))}&gt;</div>
          <div class="form-help" style="margin-top:6px">Queued ${App.i18n.value(() => (U().esc(formatTimestamp(m.queued_at))))}${App.i18n.value(() => (m.sent_at ? " · Sent " + U().esc(formatTimestamp(m.sent_at)) : ""))}${App.i18n.value(() => (m.delivered_at ? " · Delivered " + U().esc(formatTimestamp(m.delivered_at)) : ""))}</div>
          ${App.i18n.value(() => (detailParts.length ? App.i18n.html`<div class="release-callout release-callout-warning" style="margin-top:8px"><p style="margin:0">${App.i18n.value(() => (detailParts.join(" · ")))}</p></div>` : ""))}
          ${App.i18n.value(() => (m.provider_message_id ? App.i18n.html`<div class="form-help" style="margin-top:6px;word-break:break-all">Provider reference: ${App.i18n.value(() => (U().esc(m.provider_message_id)))}</div>` : ""))}
        </div>
      </article>`;
  }

  return { render };
})();
