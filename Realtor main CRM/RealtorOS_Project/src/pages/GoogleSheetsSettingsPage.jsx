import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, Icon, LoadingState } from "../components/index.js";

const CANONICAL_INGEST_URL = "https://yanasorwmaybnabfuepn.supabase.co/functions/v1/ingest-sheet-leads";
const TOKEN_PATTERN = /^ros_[A-Za-z0-9_-]{40,100}$/;
const TOKEN_PREFIX_PATTERN = /^[A-Za-z0-9_-]{4,16}$/;
const CONNECTION_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SPREADSHEET_ID_PATTERN = /^[A-Za-z0-9_-]{10,300}$/;

const DEFAULT_NAME = "Google Sheets";
const DEFAULT_RAW_TAB = "Raw Leads";
const DEFAULT_READY_TAB = "Ready";

const ROTATION_CONFIRM_MESSAGE =
  "The previous token for this connection will stop working immediately. The new token is shown only " +
  "once — you must run RealtorCRM → Setup Connection inside the Google Sheet with the new " +
  "token afterward. Only continue if you're ready to update the Sheet right away.";

const ERROR_MESSAGES = {
  authentication_required: "Your session has expired. Sign in again and retry.",
  invalid_spreadsheet: "That Sheet ID or URL wasn't accepted. Double-check it and try again.",
  invalid_sync_mode: "An unsupported sync mode was submitted — this is a RealtorCRM bug, please report it.",
  invalid_sync_interval: "An unsupported sync interval was submitted — this is a RealtorCRM bug, please report it.",
  connection_lookup_failed: "RealtorCRM couldn't check for an existing connection. Please try again.",
  connection_create_failed: "RealtorCRM couldn't create this connection. Please try again.",
  connection_update_failed: "RealtorCRM couldn't update this connection. Please try again.",
  request_too_large: "That request was too large. Try a shorter connection name or tab names.",
  invalid_json: "RealtorCRM couldn't read that request. Please try again.",
  internal_error: "RealtorCRM hit an unexpected error. Please try again shortly.",
};

function parseGoogleSheetsUrl(value) {
  if (typeof value !== "string" || !value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (url.hostname !== "docs.google.com") return null;
  if (url.port !== "") return null;
  const match = url.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{10,300})(?:\/|$)/);
  if (!match) return null;
  return { id: match[1], href: url.href };
}

function isSafeGoogleSheetsUrl(value) {
  return parseGoogleSheetsUrl(value) !== null;
}

function parseSpreadsheetInput(raw) {
  const trimmed = String(raw == null ? "" : raw).trim();
  if (!trimmed) return { ok: false, error: "Enter a Google Sheets URL or Sheet ID." };

  const looksLikeUrl = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(trimmed);
  if (looksLikeUrl) {
    const parsed = parseGoogleSheetsUrl(trimmed);
    if (!parsed) {
      return {
        ok: false,
        error:
          "Enter an https://docs.google.com Google Sheets URL (no username/password) containing /spreadsheets/d/{id}, or paste the Sheet ID directly.",
      };
    }
    return { ok: true, id: parsed.id, url: parsed.href };
  }

  if (!SPREADSHEET_ID_PATTERN.test(trimmed)) {
    return {
      ok: false,
      error: 'Enter a valid Sheet ID (10-300 letters, digits, "_" or "-") or a docs.google.com Sheets URL.',
    };
  }
  return { ok: true, id: trimmed, url: "" };
}

function validateForm(fields) {
  const errors = {};
  let name = String(fields.name == null ? "" : fields.name).trim();
  if (!name) name = DEFAULT_NAME;
  if (name.length > 100) errors.name = "Connection name must be 100 characters or fewer.";

  const sheetResult = parseSpreadsheetInput(fields.spreadsheetInput);
  if (!sheetResult.ok) errors.spreadsheetInput = sheetResult.error;

  let rawTab = String(fields.rawTabName == null ? "" : fields.rawTabName).trim();
  if (!rawTab) rawTab = DEFAULT_RAW_TAB;
  let readyTab = String(fields.readyTabName == null ? "" : fields.readyTabName).trim();
  if (!readyTab) readyTab = DEFAULT_READY_TAB;

  if (rawTab.length > 100) errors.rawTabName = "Raw tab name must be 100 characters or fewer.";
  if (readyTab.length > 100) errors.readyTabName = "Ready tab name must be 100 characters or fewer.";
  if (!errors.rawTabName && !errors.readyTabName && rawTab === readyTab) {
    errors.readyTabName = "Raw and Ready tab names must be different.";
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    values: {
      name,
      spreadsheet_id: sheetResult.id,
      spreadsheet_url: sheetResult.url || "",
      raw_tab_name: rawTab,
      ready_tab_name: readyTab,
      sync_mode: "push",
      sync_interval_minutes: 15,
    },
  };
}

function isValidTimestamp(value) {
  return typeof value === "string" && value.length > 0 && !isNaN(Date.parse(value));
}

function validateConnectionResponse(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, reason: "response_not_an_object" };
  if (typeof data.connection_id !== "string" || !CONNECTION_UUID_PATTERN.test(data.connection_id)) return { ok: false, reason: "invalid_connection_id" };
  if (typeof data.connector_token !== "string" || !TOKEN_PATTERN.test(data.connector_token)) return { ok: false, reason: "invalid_connector_token" };
  if (typeof data.connector_token_prefix !== "string" || !TOKEN_PREFIX_PATTERN.test(data.connector_token_prefix)) return { ok: false, reason: "invalid_connector_token_prefix" };
  if (data.connector_token.indexOf(data.connector_token_prefix) !== 0) return { ok: false, reason: "connector_token_prefix_mismatch" };
  if (data.ingest_url !== CANONICAL_INGEST_URL) return { ok: false, reason: "invalid_ingest_url" };
  if (!isValidTimestamp(data.configured_at)) return { ok: false, reason: "invalid_configured_at" };
  if (data.token_displayed_once !== true) return { ok: false, reason: "token_displayed_once_not_true" };
  return { ok: true };
}

function friendlyErrorMessage(err) {
  const code = err && err.code;
  if (code === "token_rotation_too_frequent") {
    const seconds = err && typeof err.retryAfterSeconds === "number" && err.retryAfterSeconds > 0 ? err.retryAfterSeconds : 60;
    return `This connection was rotated too recently. Wait about ${seconds} second${seconds === 1 ? "" : "s"} and try again.`;
  }
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (err && err.message) return err.message;
  return "Something went wrong. Please try again.";
}

function formatTimestamp(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

function copyToClipboard(text, successMessage) {
  const toast = window.App.app.toast;
  const fallback = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(successMessage || window.App.i18n.t("Copied to clipboard."), "success");
    } catch {
      toast(window.App.i18n.t("Copy failed. Select the text manually."), "danger");
    }
    document.body.removeChild(ta);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(text)
      .then(() => toast(successMessage || window.App.i18n.t("Copied to clipboard."), "success"))
      .catch(fallback);
  } else {
    fallback();
  }
}

/* ─── Credential Modal ───────────────────────────────────────────────────────── */
function CredentialModalContent({ payload, handle }) {
  const { t } = useI18n();
  const [warningOpen, setWarningOpen] = useState(false);

  const confirmedSavedRef = useRef(false);
  const closePermittedRef = useRef(false);
  const tokenInputRef = useRef(null);
  const doneBtnRef = useRef(null);
  const closeAnywayBtnRef = useRef(null);

  useEffect(() => {
    const modal = handle.modal;
    const overlay = handle.overlay;
    if (!modal || !overlay) return;

    const showWarning = () => {
      setWarningOpen(true);
      setTimeout(() => {
        if (closeAnywayBtnRef.current) closeAnywayBtnRef.current.focus();
      }, 0);
    };

    const oldCloseBtn = modal.querySelector(".modal-close");
    let newCloseBtn = null;
    const onXClick = () => {
      if (confirmedSavedRef.current || closePermittedRef.current) {
        handle.close();
        return;
      }
      showWarning();
    };
    if (oldCloseBtn && oldCloseBtn.parentNode) {
      newCloseBtn = oldCloseBtn.cloneNode(true);
      oldCloseBtn.parentNode.replaceChild(newCloseBtn, oldCloseBtn);
      newCloseBtn.addEventListener("click", onXClick);
    }

    const onOverlayCapture = (e) => {
      if (confirmedSavedRef.current || closePermittedRef.current) return;
      if (e.target === overlay) {
        e.preventDefault();
        e.stopImmediatePropagation();
        showWarning();
      }
    };
    const onKeyCapture = (e) => {
      if (confirmedSavedRef.current || closePermittedRef.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        showWarning();
      }
    };
    overlay.addEventListener("click", onOverlayCapture, true);
    document.addEventListener("keydown", onKeyCapture, true);

    return () => {
      overlay.removeEventListener("click", onOverlayCapture, true);
      document.removeEventListener("keydown", onKeyCapture, true);
      if (newCloseBtn) newCloseBtn.removeEventListener("click", onXClick);
      if (tokenInputRef.current) tokenInputRef.current.value = "";
    };
  }, [handle]);

  return (
    <>
      <div class="modal-body">
        <p>
          <strong>{t("This connector token is shown only once. Save it now before closing.")}</strong>
        </p>
        <label class="field full">
          <span>{t("Ingest URL")}</span>
          <input type="text" class="gs-cred-input" readOnly value={payload.ingest_url} />
        </label>
        <label class="field full">
          <span>{t("Connector token")}</span>
          <input ref={tokenInputRef} type="text" class="gs-cred-input" readOnly value={payload.connector_token} />
        </label>
        <div class="gs-cred-meta">
          <div>
            <span class="form-help">{t("Connection ID (reference only, not secret)")}</span>
            <div class="gs-cred-mono">{payload.connection_id}</div>
          </div>
          <div>
            <span class="form-help">{t("Configured at")}</span>
            <div>{formatTimestamp(payload.configured_at)}</div>
          </div>
        </div>
        <div class="gs-cred-actions">
          <button
            type="button"
            class="btn btn-sm"
            onClick={() => copyToClipboard(payload.ingest_url, t("Ingest URL copied."))}
          >
            {t("Copy Ingest URL")}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            onClick={() => copyToClipboard(payload.connector_token, t("Connector token copied."))}
          >
            {t("Copy Token")}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            onClick={() =>
              copyToClipboard(
                `Ingest URL: ${payload.ingest_url}\nConnector token: ${payload.connector_token}`,
                t("Ingest URL and token copied."),
              )
            }
          >
            {t("Copy Both")}
          </button>
        </div>
        {warningOpen && (
          <div class="release-callout release-callout-warning gs-cred-warning">
            <strong>{t("You haven't confirmed you saved the connector token.")}</strong>
            <p style={{ margin: "6px 0 0" }}>
              {t("It cannot be shown again — closing now means you'd need to rotate the token to get a new one.")}
            </p>
            <div class="gs-cred-warning-actions">
              <button
                type="button"
                class="btn btn-sm"
                onClick={() => {
                  setWarningOpen(false);
                  if (doneBtnRef.current) doneBtnRef.current.focus();
                }}
              >
                {t("Keep credentials open")}
              </button>
              <button
                ref={closeAnywayBtnRef}
                type="button"
                class="btn btn-sm btn-danger"
                onClick={() => {
                  closePermittedRef.current = true;
                  handle.close();
                }}
              >
                {t("Close anyway")}
              </button>
            </div>
          </div>
        )}
      </div>
      <div class="modal-footer">
        <button
          ref={doneBtnRef}
          type="button"
          class="btn btn-primary"
          onClick={() => {
            confirmedSavedRef.current = true;
            handle.close();
          }}
        >
          {t("I saved these details")}
        </button>
      </div>
    </>
  );
}

function openCredentialModal(payload, onDone) {
  openPreactModal({
    title: window.App.i18n.t("Connector credentials"),
    wide: true,
    renderContent: (handle) => <CredentialModalContent payload={payload} handle={handle} />,
    onClose: () => {
      if (typeof onDone === "function") onDone();
    },
  });
}

/* ─── Status Badge ───────────────────────────────────────────────────────────── */
function StatusBadge({ status }) {
  const { t } = useI18n();
  const s = String(status || "").toLowerCase();
  const cls = s === "active" ? "badge-success" : s === "paused" || s === "disabled" ? "badge-neutral" : "badge-warning";
  return (
    <span class={`badge ${cls}`}>
      <span class="dot" />
      {status || t("unknown")}
    </span>
  );
}

/* ─── GoogleSheetsSettingsPage ───────────────────────────────────────────────── */
function GoogleSheetsSettingsPage() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [connections, setConnections] = useState([]);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [spreadsheetInput, setSpreadsheetInput] = useState("");
  const [rawTabName, setRawTabName] = useState("");
  const [readyTabName, setReadyTabName] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [formMessage, setFormMessage] = useState({ text: "", kind: "" });

  const requestInFlightRef = useRef(false);
  const nameFieldRef = useRef(null);
  const createCardRef = useRef(null);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const list = await S().sheetConnections.list();
      setConnections(list || []);
    } catch (err) {
      setLoadError((err && err.message) || "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  async function runSubmit(payload, onError) {
    if (requestInFlightRef.current) return;
    requestInFlightRef.current = true;
    setBusy(true);
    try {
      const response = await S().sheetConnections.createOrRotate(payload);
      const validation = validateConnectionResponse(response);
      if (!validation.ok) {
        onError(
          `The connection may have been created or rotated, but the returned credentials could not be verified (${validation.reason}). Check Connection Status in the Google Sheet, or wait about 60 seconds and try again.`,
        );
        await loadConnections();
        return;
      }
      openCredentialModal(response, () => loadConnections());
    } catch (err) {
      onError(friendlyErrorMessage(err));
    } finally {
      requestInFlightRef.current = false;
      setBusy(false);
    }
  }

  function submitConnection(payload, matchedConnection, onError) {
    if (requestInFlightRef.current) return;
    if (matchedConnection) {
      window.App.app.confirmDialog(
        {
          title: t("Rotate connector token?"),
          message: ROTATION_CONFIRM_MESSAGE,
          okLabel: t("Rotate token"),
          danger: true,
        },
        () => runSubmit(payload, onError),
      );
      return;
    }
    runSubmit(payload, onError);
  }

  function handleCreateSubmit(e) {
    e.preventDefault();
    if (requestInFlightRef.current) return;
    setFieldErrors({});
    setFormMessage({ text: "", kind: "" });

    const result = validateForm({ name, spreadsheetInput, rawTabName, readyTabName });
    if (!result.ok) {
      setFieldErrors(result.errors);
      setFormMessage({ text: t("Please fix the highlighted fields."), kind: "error" });
      return;
    }

    const matched =
      connections.find(
        (c) =>
          c.spreadsheet_id === result.values.spreadsheet_id &&
          c.ready_tab_name === result.values.ready_tab_name,
      ) || null;

    submitConnection(result.values, matched, (msg) => setFormMessage({ text: msg, kind: "error" }));
  }

  function handleRotate(conn) {
    const payload = {
      name: conn.name || DEFAULT_NAME,
      spreadsheet_id: conn.spreadsheet_id,
      spreadsheet_url: conn.spreadsheet_url || "",
      raw_tab_name: conn.raw_tab_name || DEFAULT_RAW_TAB,
      ready_tab_name: conn.ready_tab_name || DEFAULT_READY_TAB,
      sync_mode: "push",
      sync_interval_minutes: 15,
    };
    submitConnection(payload, conn, (msg) => window.App.app.toast(msg, "danger"));
  }

  if (loading) return <LoadingState label={t("your Google Sheets connections")} />;

  if (loadError) {
    return (
      <div class="empty-state" role="alert">
        <div class="empty-title">
          {t("Could not load your Google Sheets connections: ")}
          {loadError}
        </div>
        <button type="button" class="btn btn-primary" onClick={loadConnections}>
          {t("Retry")}
        </button>
      </div>
    );
  }

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Google Sheets")}</div>
        <p class="form-help">
          {t("Automatically import leads from a permanent Google Sheet into RealtorCRM.")}
        </p>
      </div>

      <Card title={t("Two ways to import leads")}>
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div>
              <strong>{t("Import from file")}</strong>
              <div class="form-help">{t("One-time upload from a file (Excel or CSV).")}</div>
            </div>
            <button
              type="button"
              class="btn"
              onClick={async () => {
                if (!window.App.pages.leadFileImport && window.App.loadPage) {
                  await window.App.loadPage("leadFileImport");
                }
                if (window.App.pages.leadFileImport) window.App.pages.leadFileImport.open();
              }}
            >
              {t("Import from file")}
            </button>
          </div>
          <div>
            <strong>{t("Google Sheets")}</strong>
            <div class="form-help">{t("Automatic sync from Google Sheets — set up below.")}</div>
          </div>
        </div>
      </Card>

      <Card>
        <div class="settings-section-title">{t("How this works")}</div>
        <ul class="gs-explainer-list">
          <li>{t("RealtorCRM does not scrape or find leads for you.")}</li>
          <li>{t("You supply lead data you're permitted to use, in your own Google Sheet.")}</li>
          <li>
            Leads are pasted into a <strong>Raw Leads</strong> tab.
          </li>
          <li>
            A <strong>Ready</strong> tab is rebuilt automatically from Raw Leads before every sync.
          </li>
          <li>{t("New or changed content is synchronized securely, over HTTPS, with a per-connection token.")}</li>
          <li>
            {t("Existing contacts are deduplicated by normalized email and phone — a sync never creates duplicates for a lead you already have.")}
          </li>
        </ul>
      </Card>

      <Card title={t("Your connections")}>
        {connections.length === 0 ? (
          <div class="empty-state">
            <div class="empty-title">{t("No Google Sheets connections yet")}</div>
            <div class="empty-desc">
              {t("Connect a Google Sheet below to start importing leads automatically.")}
            </div>
            <button
              type="button"
              class="btn btn-primary"
              onClick={() => {
                if (nameFieldRef.current) nameFieldRef.current.focus();
                if (createCardRef.current && createCardRef.current.scrollIntoView) {
                  createCardRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }}
            >
              <Icon name="plus" /> {t("Connect Google Sheet")}
            </button>
          </div>
        ) : (
          connections.map((conn) => (
            <div key={conn.id} class="gs-connection-card">
              <div class="gs-connection-head">
                <div>
                  <div class="gs-connection-name">{conn.name || t("Google Sheets")}</div>
                  <div class="form-help">
                    {isSafeGoogleSheetsUrl(conn.spreadsheet_url) ? (
                      <>
                        <a
                          href={conn.spreadsheet_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          class="link"
                        >
                          {t("Open Sheet")}
                        </a>{" "}
                        <span class="form-help" style={{ display: "inline" }}>
                          ({conn.spreadsheet_id})
                        </span>
                      </>
                    ) : (
                      <span>{conn.spreadsheet_id || "—"}</span>
                    )}
                  </div>
                </div>
                <StatusBadge status={conn.status} />
              </div>
              <div class="settings-status-grid">
                <div class="settings-status-card">
                  <div class="k">{t("Raw tab")}</div>
                  <div class="v">{conn.raw_tab_name || "—"}</div>
                </div>
                <div class="settings-status-card">
                  <div class="k">{t("Ready tab")}</div>
                  <div class="v">{conn.ready_tab_name || "—"}</div>
                </div>
                <div class="settings-status-card">
                  <div class="k">{t("Sync")}</div>
                  <div class="v">Every {conn.sync_interval_minutes || 15} min (automatic)</div>
                </div>
                <div class="settings-status-card">
                  <div class="k">{t("Connector token")}</div>
                  <div class="v">{conn.connector_token_prefix || "—"}…</div>
                </div>
                <div class="settings-status-card">
                  <div class="k">{t("Last synchronized")}</div>
                  <div class="v">{formatTimestamp(conn.last_synced_at)}</div>
                </div>
                <div class="settings-status-card">
                  <div class="k">{t("Token rotated")}</div>
                  <div class="v">{formatTimestamp(conn.token_rotated_at)}</div>
                </div>
                {conn.last_error && (
                  <div class="settings-status-card" style={{ borderColor: "var(--danger)" }}>
                    <div class="k">{t("Last error")}</div>
                    <div class="v" style={{ color: "var(--danger)", fontSize: "var(--font-size-sm)", fontWeight: 500 }}>
                      {conn.last_error}
                    </div>
                  </div>
                )}
              </div>
              <div class="gs-connection-actions">
                <button
                  type="button"
                  class="btn btn-sm"
                  disabled={busy}
                  onClick={() => handleRotate(conn)}
                >
                  {t("Rotate Token")}
                </button>
              </div>
            </div>
          ))
        )}
      </Card>

      <section class="card" ref={createCardRef} id="gsCreateCard">
        <div class="card-header">
          <div class="card-title">{t("Connect a Google Sheet")}</div>
        </div>
        <div class="card-body">
          <p class="form-help">
            {t(
              "Using the same Sheet and the same Ready tab name as an existing connection rotates that connection's token instead of creating a duplicate.",
            )}
          </p>
          <form onSubmit={handleCreateSubmit} noValidate>
            <div class="form-grid">
              <label class={`field full${fieldErrors.name ? " has-field-error" : ""}`}>
                <span>{t("Connection name")}</span>
                <input
                  ref={nameFieldRef}
                  type="text"
                  maxLength={100}
                  value={name}
                  onInput={(e) => setName(e.target.value)}
                  placeholder={DEFAULT_NAME}
                  autoComplete="off"
                  aria-invalid={fieldErrors.name ? "true" : "false"}
                />
                <div class={`field-error-hint${fieldErrors.name ? " visible" : ""}`}>
                  {fieldErrors.name || ""}
                </div>
              </label>

              <label class={`field full${fieldErrors.spreadsheetInput ? " has-field-error" : ""}`}>
                <span>{t("Google Sheet URL or Sheet ID")}</span>
                <input
                  type="text"
                  value={spreadsheetInput}
                  onInput={(e) => setSpreadsheetInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/… or a Sheet ID"
                  autoComplete="off"
                  required
                  aria-invalid={fieldErrors.spreadsheetInput ? "true" : "false"}
                />
                <div class={`field-error-hint${fieldErrors.spreadsheetInput ? " visible" : ""}`}>
                  {fieldErrors.spreadsheetInput || ""}
                </div>
              </label>

              <label class={`field${fieldErrors.rawTabName ? " has-field-error" : ""}`}>
                <span>{t("Raw tab name")}</span>
                <input
                  type="text"
                  maxLength={100}
                  value={rawTabName}
                  onInput={(e) => setRawTabName(e.target.value)}
                  placeholder={DEFAULT_RAW_TAB}
                  autoComplete="off"
                  aria-invalid={fieldErrors.rawTabName ? "true" : "false"}
                />
                <div class={`field-error-hint${fieldErrors.rawTabName ? " visible" : ""}`}>
                  {fieldErrors.rawTabName || ""}
                </div>
              </label>

              <label class={`field${fieldErrors.readyTabName ? " has-field-error" : ""}`}>
                <span>{t("Ready tab name")}</span>
                <input
                  type="text"
                  maxLength={100}
                  value={readyTabName}
                  onInput={(e) => setReadyTabName(e.target.value)}
                  placeholder={DEFAULT_READY_TAB}
                  autoComplete="off"
                  aria-invalid={fieldErrors.readyTabName ? "true" : "false"}
                />
                <div class={`field-error-hint${fieldErrors.readyTabName ? " visible" : ""}`}>
                  {fieldErrors.readyTabName || ""}
                </div>
              </label>
            </div>

            <button type="submit" class="btn btn-primary" disabled={busy} style={{ marginTop: "14px" }}>
              {busy ? t("Connecting…") : <><Icon name="plus" /> {t("Connect Google Sheet")}</>}
            </button>
            <p
              class={`profile-edit-message${formMessage.kind ? ` ${formMessage.kind}` : ""}`}
              aria-live="polite"
            >
              {formMessage.text}
            </p>
          </form>
        </div>
      </section>

      <Card title={t("Installing the Apps Script connector")}>
        <ol class="gs-install-steps">
          <li>Open the permanent lead-intake Google Sheet.</li>
          <li>
            Open <strong>Extensions → Apps Script</strong>.
          </li>
          <li>
            Install the supplied RealtorCRM <code>Code.gs</code> and <code>appsscript.json</code> files.
          </li>
          <li>Reload the spreadsheet.</li>
          <li>
            Open <strong>RealtorCRM → Setup Connection</strong>.
          </li>
          <li>Paste the ingest URL and the one-time connector token shown below after connecting.</li>
          <li>Confirm the Raw Leads and Ready tab names.</li>
          <li>
            Open <strong>RealtorCRM → Install 15-Minute Trigger</strong>.
          </li>
          <li>Complete Google's authorization prompt.</li>
          <li>Paste leads only into Raw Leads.</li>
        </ol>
        <div class="release-callout" style={{ marginTop: "10px" }}>
          <strong>A few things worth knowing:</strong>
          <ul class="gs-explainer-list">
            <li>Ready is script-managed and must not be edited by hand — every sync rebuilds it from Raw Leads.</li>
            <li>All corrections belong in Raw Leads, including corrections to rejected rows.</li>
            <li>
              <strong>Sync Now</strong> in the Sheet's RealtorCRM menu can be used for an immediate sync at any time.
            </li>
            <li>The Sheet can stay closed while the scheduled 15-minute sync runs in the background.</li>
            <li>Google's 15-minute schedule is approximate, not exact.</li>
            <li>Only the connection owner should configure the token and install the trigger.</li>
            <li>Other editors of the spreadsheet must not install their own additional RealtorCRM trigger.</li>
          </ul>
        </div>
      </Card>
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <GoogleSheetsSettingsPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.googleSheetsSettings = { render };
