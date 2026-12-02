import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, LoadingState } from "../components/index.js";

const BATCH_PAGE_SIZE = 20;
const ROW_PAGE_SIZE = 50;

const BATCH_STATUS_META = {
  received:   { get label() { return window.App.i18n.t("Received"); }, cls: "badge-info" },
  processing: { get label() { return window.App.i18n.t("Processing"); }, cls: "badge-warning" },
  completed:  { get label() { return window.App.i18n.t("Completed"); }, cls: "badge-success" },
  partial:    { get label() { return window.App.i18n.t("Completed with rejected rows"); }, cls: "badge-warning" },
  failed:     { get label() { return window.App.i18n.t("Failed"); }, cls: "badge-danger" },
};
const BATCH_STATUSES = ["received", "processing", "completed", "partial", "failed"];

const ROW_STATUS_META = {
  accepted:  { get label() { return window.App.i18n.t("Accepted"); }, cls: "badge-info" },
  imported:  { get label() { return window.App.i18n.t("Imported"); }, cls: "badge-success" },
  duplicate: { get label() { return window.App.i18n.t("Duplicate (matched existing contact)"); }, cls: "badge-neutral" },
  rejected:  { get label() { return window.App.i18n.t("Rejected"); }, cls: "badge-danger" },
  failed:    { get label() { return window.App.i18n.t("Failed"); }, cls: "badge-danger" },
};
const ROW_STATUSES = ["accepted", "imported", "duplicate", "rejected", "failed"];

const REJECTION_GUIDANCE = {
  missing_lead_id: "This row has no usable lead identifier. Leave the ID column blank so RealtorCRM can create one, or fix the value in Raw Leads.",
  missing_full_name: "Add the lead's full name in Raw Leads.",
  missing_contact_channel: "Add at least an email address or phone number in Raw Leads.",
  identity_conflict: "Check that the email and phone belong to the same person and correct the conflicting value in Raw Leads.",
  row_not_object: "This row could not be read as expected. Re-check the row's data in Raw Leads.",
};

const CONTACT_ID_PATTERN = /^ct_[A-Za-z0-9_-]{1,100}$/;

function safeLookup(map, key) {
  if (typeof key !== "string") return null;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

function StatusBadge({ meta }) {
  const label = meta ? meta.label : "Unknown";
  const cls = meta ? meta.cls : "badge-neutral";
  return (
    <span class={`badge ${cls}`}>
      <span class="dot" />
      {label}
    </span>
  );
}

function formatTimestamp(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

function BatchRowPanel({ batch }) {
  const { t } = useI18n();
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [liveText, setLiveText] = useState("");
  const tokenRef = useRef(0);

  const loadRows = useCallback(async (nextStatus, nextOffset) => {
    const myToken = ++tokenRef.current;
    setLoading(true);
    setError("");
    setLiveText(t("Loading row results…"));
    try {
      const result = await window.App.store.sheetImportHistory.listRows(batch.id, {
        status: nextStatus || undefined,
        limit: ROW_PAGE_SIZE,
        offset: nextOffset,
      });
      if (myToken !== tokenRef.current) return;
      setRows(result.rows || []);
      setTotal(result.total || 0);
      setOffset(result.offset || 0);
      setLiveText(
        result.rows && result.rows.length
          ? `Loaded ${result.rows.length} of ${result.total} row(s).`
          : t("No row details are currently available for this import."),
      );
    } catch (err) {
      if (myToken !== tokenRef.current) return;
      setError((err && err.message) || t("Unknown error"));
      setLiveText(t("Could not load row results."));
    } finally {
      if (myToken === tokenRef.current) setLoading(false);
    }
  }, [batch.id, t]);

  useEffect(() => {
    loadRows("", 0);
  }, [loadRows]);

  const shown = rows.length;
  const from = shown ? offset + 1 : 0;
  const to = offset + shown;
  const hasPrev = offset > 0;
  const hasNext = offset + ROW_PAGE_SIZE < total;

  return (
    <div class="gsih-row-panel">
      <div class="gsih-row-toolbar">
        <label class="field">
          <span>{t("Row status")}</span>
          <select
            value={status}
            disabled={loading}
            onChange={(e) => {
              const val = e.target.value;
              setStatus(val);
              setOffset(0);
              loadRows(val, 0);
            }}
          >
            <option value="">{t("All rows")}</option>
            {ROW_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ROW_STATUS_META[s].label}
              </option>
            ))}
          </select>
        </label>
        <p class="form-help" style={{ margin: 0, flex: "1 1 260px" }}>
          Rows show each source row's <strong>latest</strong> synced outcome, not a frozen snapshot of this import.
        </p>
      </div>

      <p
        class={`profile-edit-message${error ? " error" : ""}`}
        aria-live="polite"
        role="status"
      >
        {liveText}
      </p>

      {loading ? (
        <LoadingState label={t("row results")} />
      ) : error ? (
        <div class="empty-state">
          <div class="empty-title">{t("Could not load row results")}</div>
          <div class="empty-desc">{error}</div>
          <button
            type="button"
            class="btn btn-primary"
            onClick={() => loadRows(status, offset)}
          >
            {t("Retry Loading")}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div class="empty-state">
          <div class="empty-title">{t("No row details currently available")}</div>
          <div class="empty-desc">
            {status
              ? t("No rows currently match this status for this import.")
              : t("This import's rows may have since moved to a newer import after a later sync — see the note above.")}
          </div>
        </div>
      ) : (
        <>
          <div>
            {rows.map((row, idx) => {
              const guidance =
                row.source_type === "file_upload" ? null : safeLookup(REJECTION_GUIDANCE, row.error_code);
              const showContact = typeof row.contact_id === "string" && CONTACT_ID_PATTERN.test(row.contact_id);
              return (
                <div key={row.id || idx} class="gsih-row-item">
                  <div class="gsih-row-item-head">
                    <span class="gsih-row-num">
                      Row {row.source_row_number != null ? `#${row.source_row_number}` : t("(unnumbered)")}
                    </span>
                    {row.source_type !== "file_upload" && (
                      <span class="gsih-row-key">{row.source_row_key || "—"}</span>
                    )}
                    <StatusBadge meta={safeLookup(ROW_STATUS_META, row.status)} />
                  </div>

                  {(row.error_code || row.error_message) && (
                    <div class="release-callout release-callout-danger gsih-row-error">
                      {guidance ? (
                        <p class="gsih-row-guidance">{guidance}</p>
                      ) : (
                        <>
                          {row.error_message && <p class="gsih-row-guidance">{row.error_message}</p>}
                          {row.error_code !== "daily_limit_reached" && (
                            <p class="gsih-row-guidance">
                              {row.source_type === "file_upload"
                                ? t("Fix this row in your file and import it again.")
                                : t("Correct this row in Raw Leads and synchronize again.")}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  <div class="form-help">Last seen: {formatTimestamp(row.last_seen_at)}</div>
                  {showContact && (
                    <div style={{ marginTop: "4px" }}>
                      <a class="link" href={`#/contacts/${row.contact_id}`}>
                        {t("View Contact")}
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {total > 0 && (
            <div class="gsih-pagination">
              <button
                type="button"
                class="btn btn-sm"
                disabled={!hasPrev}
                onClick={() => {
                  const next = Math.max(0, offset - ROW_PAGE_SIZE);
                  setOffset(next);
                  loadRows(status, next);
                }}
              >
                {t("Previous")}
              </button>
              <span class="form-help" aria-live="polite">
                {from}-{to} of {total}
              </span>
              <button
                type="button"
                class="btn btn-sm"
                disabled={!hasNext}
                onClick={() => {
                  const next = offset + ROW_PAGE_SIZE;
                  setOffset(next);
                  loadRows(status, next);
                }}
              >
                {t("Next")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function GoogleSheetsImportHistoryPage() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [initLoading, setInitLoading] = useState(true);
  const [connections, setConnections] = useState([]);
  const [connectionsError, setConnectionsError] = useState("");
  const [connBusy, setConnBusy] = useState(false);

  const [connectionId, setConnectionId] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [status, setStatus] = useState("");

  const [summaryBatch, setSummaryBatch] = useState(null);
  const [batches, setBatches] = useState([]);
  const [batchTotal, setBatchTotal] = useState(0);
  const [batchOffset, setBatchOffset] = useState(0);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState("");
  const [liveStatus, setLiveStatus] = useState({ text: "", kind: "" });
  const [expandedBatchId, setExpandedBatchId] = useState(null);

  const batchTokenRef = useRef(0);
  const summaryTokenRef = useRef(0);
  const connTokenRef = useRef(0);

  function connectionName(connId) {
    const conn = connections.find((c) => c.id === connId);
    if (conn && conn.name) return conn.name;
    return conn ? "Google Sheets" : "Unknown connection";
  }

  function batchSourceLabel(b) {
    if (b && b.source_type === "file_upload") return `File upload · ${b.file_name || "file"}`;
    return `Google Sheet · ${connectionName(b && b.connection_id)}`;
  }

  const loadSummary = useCallback(async () => {
    const myToken = ++summaryTokenRef.current;
    try {
      const result = await S().sheetImportHistory.listBatches({ limit: 1, offset: 0 });
      if (myToken !== summaryTokenRef.current) return;
      setSummaryBatch((result.rows && result.rows[0]) || null);
    } catch {
      if (myToken !== summaryTokenRef.current) return;
      setSummaryBatch(null);
    }
  }, []);

  const loadBatches = useCallback(
    async (opts) => {
      const myToken = ++batchTokenRef.current;
      setExpandedBatchId(null);
      setBatchLoading(true);
      setBatchError("");
      setLiveStatus({ text: t("Loading imports…"), kind: "" });
      try {
        const result = await S().sheetImportHistory.listBatches({
          connectionId: opts.connectionId || undefined,
          sourceType: opts.sourceType || undefined,
          status: opts.status || undefined,
          limit: BATCH_PAGE_SIZE,
          offset: opts.batchOffset,
        });
        if (myToken !== batchTokenRef.current) return;
        const rows = result.rows || [];
        setBatches(rows);
        setBatchTotal(result.total || 0);
        setBatchOffset(result.offset || 0);
        setLiveStatus({
          text: rows.length
            ? `Loaded ${rows.length} of ${result.total} import(s).`
            : t("No imports match the current filters."),
          kind: "",
        });
      } catch (err) {
        if (myToken !== batchTokenRef.current) return;
        setBatchError((err && err.message) || t("Unknown error"));
        setLiveStatus({ text: t("Could not load import history."), kind: "error" });
      } finally {
        if (myToken === batchTokenRef.current) setBatchLoading(false);
      }
    },
    [t],
  );

  const reloadConnections = useCallback(async () => {
    const myToken = ++connTokenRef.current;
    setExpandedBatchId(null);
    setConnBusy(true);
    try {
      const rows = await S().sheetConnections.list();
      if (myToken !== connTokenRef.current) return null;
      const list = rows || [];
      setConnections(list);
      setConnectionsError("");
      if (connectionId && !list.some((c) => c.id === connectionId)) {
        setConnectionId("");
        setBatchOffset(0);
        return true;
      }
      return false;
    } catch (err) {
      if (myToken !== connTokenRef.current) return null;
      setConnectionsError((err && err.message) || "Unknown error");
      return false;
    } finally {
      if (myToken === connTokenRef.current) setConnBusy(false);
    }
  }, [connectionId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await S().sheetConnections.list();
        if (!alive) return;
        setConnections(list || []);
      } catch (err) {
        if (!alive) return;
        setConnections([]);
        setConnectionsError((err && err.message) || "Unknown error");
      } finally {
        if (alive) setInitLoading(false);
      }
      if (alive) {
        await Promise.all([
          loadSummary(),
          loadBatches({ connectionId: "", sourceType: "", status: "", batchOffset: 0 }),
        ]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadSummary, loadBatches]);

  if (initLoading) return <LoadingState label={t("your import history")} />;

  const shown = batches.length;
  const from = shown ? batchOffset + 1 : 0;
  const to = batchOffset + shown;
  const hasPrev = batchOffset > 0;
  const hasNext = batchOffset + BATCH_PAGE_SIZE < batchTotal;
  const isFiltered = Boolean(connectionId || sourceType || status);

  return (
    <div>
      <div class="settings-category-head">
        <div class="settings-category-title">{t("Import History")}</div>
        <p class="form-help">
          {t("Review imports from Google Sheets and from uploaded files, and fix rejected leads.")}
        </p>
      </div>
      <div style={{ marginBottom: "16px" }}>
        <button
          type="button"
          class="btn btn-sm"
          onClick={() => window.App.app.navigate("/settings/google-sheets")}
        >
          {t("Manage Google Sheets")}
        </button>
      </div>

      <div class="release-callout gsih-disclosure">
        <strong>{t("Row details reflect the latest sync, not a frozen snapshot.")}</strong>
        <p style={{ margin: "6px 0 0" }}>
          Each Raw Leads row is tracked by its lead identifier. When a row is corrected and synced again, its record moves to the newest import — so an older import's row list may no longer show every row that was originally part of it. Import totals above always reflect what happened in that specific import; individual results are always the current, latest outcome for that row.
        </p>
      </div>

      {connectionsError && (
        <div class="release-callout release-callout-warning">
          <strong>{t("Connection names could not be loaded.")}</strong>
          <p style={{ margin: "6px 0 10px" }}>{connectionsError}</p>
          <p class="form-help" style={{ margin: "0 0 10px" }}>
            {t('Imports below are still shown using "Unknown connection" where a name could not be found.')}
          </p>
          <button
            type="button"
            class="btn btn-sm"
            disabled={connBusy}
            onClick={async () => {
              const changed = await reloadConnections();
              if (changed) {
                await loadBatches({ connectionId: "", sourceType, status, batchOffset: 0 });
              }
            }}
          >
            {t("Retry Connections")}
          </button>
        </div>
      )}

      {summaryBatch && (
        <Card title={t("Most recent sync")}>
          <div class="settings-status-grid">
            <div class="settings-status-card">
              <div class="k">{t("Source")}</div>
              <div class="v">{batchSourceLabel(summaryBatch)}</div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Status")}</div>
              <div class="v">
                <StatusBadge meta={safeLookup(BATCH_STATUS_META, summaryBatch.status)} />
              </div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Started")}</div>
              <div class="v">{formatTimestamp(summaryBatch.started_at)}</div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Completed")}</div>
              <div class="v">{formatTimestamp(summaryBatch.completed_at)}</div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Source rows")}</div>
              <div class="v">{summaryBatch.source_row_count}</div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Imported")}</div>
              <div class="v">{summaryBatch.imported_count}</div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Duplicate / matched")}</div>
              <div class="v">{summaryBatch.duplicate_count}</div>
            </div>
            <div class="settings-status-card">
              <div class="k">{t("Rejected")}</div>
              <div class="v">{summaryBatch.rejected_count}</div>
            </div>
          </div>
          {summaryBatch.error_summary && (
            <div class="release-callout release-callout-danger" style={{ marginTop: "12px" }}>
              {summaryBatch.error_summary}
            </div>
          )}
        </Card>
      )}

      <Card>
        <div class="gsih-filter-bar">
          <label class="field">
            <span>{t("Source")}</span>
            <select
              id="gsihSourceFilter"
              value={sourceType}
              onChange={(e) => {
                const val = e.target.value;
                setSourceType(val);
                setBatchOffset(0);
                loadBatches({ connectionId, sourceType: val, status, batchOffset: 0 });
              }}
            >
              <option value="">{t("All sources")}</option>
              <option value="google_sheet">{t("Google Sheet")}</option>
              <option value="file_upload">{t("File upload")}</option>
            </select>
          </label>
          <label class="field">
            <span>{t("Connection")}</span>
            <select
              value={connectionId}
              onChange={(e) => {
                const val = e.target.value;
                setConnectionId(val);
                setBatchOffset(0);
                loadBatches({ connectionId: val, sourceType, status, batchOffset: 0 });
              }}
            >
              <option value="">{t("All connections")}</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || t("Google Sheets")}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            <span>{t("Import status")}</span>
            <select
              value={status}
              onChange={(e) => {
                const val = e.target.value;
                setStatus(val);
                setBatchOffset(0);
                loadBatches({ connectionId, sourceType, status: val, batchOffset: 0 });
              }}
            >
              <option value="">{t("All statuses")}</option>
              {BATCH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {BATCH_STATUS_META[s].label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            class="btn"
            disabled={batchLoading}
            onClick={async () => {
              await reloadConnections();
              await Promise.all([
                loadSummary(),
                loadBatches({ connectionId, sourceType, status, batchOffset }),
              ]);
            }}
          >
            {t("Refresh History")}
          </button>
        </div>
        <p
          class={`profile-edit-message${liveStatus.kind ? ` ${liveStatus.kind}` : ""}`}
          aria-live="polite"
          role="status"
        >
          {liveStatus.text}
        </p>
      </Card>

      <section class="card">
        <div class="card-header">
          <div class="card-title">{t("Imports")}</div>
        </div>
        <div class="card-body">
          {batchLoading ? (
            <LoadingState label="imports" />
          ) : batchError ? (
            <div class="empty-state">
              <div class="empty-title">{t("Could not load import history")}</div>
              <div class="empty-desc">{batchError}</div>
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => loadBatches({ connectionId, sourceType, status, batchOffset })}
              >
                {t("Retry Loading")}
              </button>
            </div>
          ) : !connectionsError && connections.length === 0 ? (
            <div class="empty-state">
              <div class="empty-title">{t("No Google Sheets connections yet")}</div>
              <div class="empty-desc">
                {t("Connect a Google Sheet first to start seeing import history here.")}
              </div>
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => window.App.app.navigate("/settings/google-sheets")}
              >
                {t("Manage Google Sheets")}
              </button>
            </div>
          ) : batches.length === 0 ? (
            <div class="empty-state">
              <div class="empty-title">
                {isFiltered ? t("No imports match these filters") : t("No imports yet")}
              </div>
              <div class="empty-desc">
                {isFiltered
                  ? t("Try All connections / All statuses, or check back after the next sync.")
                  : t("Once a Google Sheet syncs leads, its imports will appear here.")}
              </div>
            </div>
          ) : (
            batches.map((b) => {
              const isExpanded = expandedBatchId === b.id;
              return (
                <div key={b.id} class="gsih-batch-card">
                  <div class="gsih-batch-head">
                    <div>
                      <div class="gsih-batch-conn">{batchSourceLabel(b)}</div>
                      <div class="form-help">Created {formatTimestamp(b.created_at)}</div>
                    </div>
                    <StatusBadge meta={safeLookup(BATCH_STATUS_META, b.status)} />
                  </div>
                  <div class="settings-status-grid">
                    <div class="settings-status-card">
                      <div class="k">{t("Started")}</div>
                      <div class="v">{formatTimestamp(b.started_at)}</div>
                    </div>
                    <div class="settings-status-card">
                      <div class="k">{t("Completed")}</div>
                      <div class="v">{formatTimestamp(b.completed_at)}</div>
                    </div>
                    <div class="settings-status-card">
                      <div class="k">{t("Source rows")}</div>
                      <div class="v">{b.source_row_count}</div>
                    </div>
                    <div class="settings-status-card">
                      <div class="k">{t("Imported")}</div>
                      <div class="v">{b.imported_count}</div>
                    </div>
                    <div class="settings-status-card">
                      <div class="k">{t("Duplicate")}</div>
                      <div class="v">{b.duplicate_count}</div>
                    </div>
                    <div class="settings-status-card">
                      <div class="k">{t("Rejected")}</div>
                      <div class="v">{b.rejected_count}</div>
                    </div>
                  </div>
                  {b.error_summary && (
                    <div class="release-callout release-callout-danger" style={{ marginTop: "10px" }}>
                      {b.error_summary}
                    </div>
                  )}
                  <div class="gsih-batch-actions">
                    <button
                      type="button"
                      class="btn btn-sm"
                      data-view-rows={b.id}
                      onClick={() => setExpandedBatchId(isExpanded ? null : b.id)}
                    >
                      {isExpanded ? t("Hide Row Results") : t("View Row Results")}
                    </button>
                  </div>
                  {isExpanded && <BatchRowPanel batch={b} />}
                </div>
              );
            })
          )}
        </div>

        {!batchLoading && !batchError && batchTotal > 0 && (
          <div class="gsih-pagination">
            <button
              type="button"
              class="btn btn-sm"
              disabled={!hasPrev}
              onClick={() => {
                const next = Math.max(0, batchOffset - BATCH_PAGE_SIZE);
                setBatchOffset(next);
                loadBatches({ connectionId, sourceType, status, batchOffset: next });
              }}
            >
              {t("Previous")}
            </button>
            <span class="form-help" aria-live="polite">
              {from}-{to} of {batchTotal}
            </span>
            <button
              type="button"
              class="btn btn-sm"
              disabled={!hasNext}
              onClick={() => {
                const next = batchOffset + BATCH_PAGE_SIZE;
                setBatchOffset(next);
                loadBatches({ connectionId, sourceType, status, batchOffset: next });
              }}
            >
              {t("Next")}
            </button>
          </div>
        )}
      </section>

      <Card title={t("Troubleshooting")}>
        <ol class="gs-install-steps">
          <li>Open the connected Google Sheet.</li>
          <li>
            Correct rejected information in <strong>Raw Leads</strong>.
          </li>
          <li>
            Do not edit <strong>Ready</strong> — it is fully script-managed.
          </li>
          <li>
            Use <strong>RealtorCRM → Sync Now</strong> in the Sheet for an immediate synchronization.
          </li>
          <li>Alternatively, wait for the approximate 15-minute installed trigger.</li>
          <li>
            Return here and select <strong>Refresh History</strong>.
          </li>
        </ol>
        <div class="release-callout" style={{ marginTop: "10px" }}>
          <ul class="gs-explainer-list">
            <li>Duplicate rows generally mean RealtorCRM matched an existing contact by email or phone — nothing was lost.</li>
            <li>Rejected rows were not imported until the underlying value is corrected.</li>
            <li>Ready is rebuilt automatically from Raw Leads on every sync.</li>
            <li>The Sheet can remain closed while a triggered synchronization runs.</li>
            <li>Only the connection owner should configure the connector token and install the trigger.</li>
            <li>This page cannot safely replay or retry an import — there is no such request it's allowed to make.</li>
          </ul>
        </div>
      </Card>
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <GoogleSheetsImportHistoryPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.googleSheetsImportHistory = { render };
