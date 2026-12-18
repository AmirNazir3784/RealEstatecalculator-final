import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";

const IMPORT_HISTORY_ROUTE = "/settings/sheet-imports";
const fmt = (n) => Number(n).toLocaleString("en-US");

function quotaMessage(quota, L) {
  if (!quota) return "";
  if (quota.remaining <= 0) {
    return `You've reached today's limit of ${fmt(quota.limit)} new contacts from files. You can add more after ${L.resetTimeText(quota.resetsAt)}.`;
  }
  return `You can add ${fmt(quota.remaining)} more contact${quota.remaining === 1 ? "" : "s"} from files today.`;
}

function LeadFileImportModal({ handle, onImportedRef }) {
  const { t } = useI18n();
  const L = () => window.App.leadFile;
  const S = () => window.App.store;

  const [step, setStep] = useState("choose"); // choose | map | review | result
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState([]);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headers, setHeaders] = useState([]);
  const [dataRows, setDataRows] = useState([]);
  const [mapping, setMapping] = useState([]);
  const [analysis, setAnalysis] = useState(null);
  const [importId, setImportId] = useState(null);
  // Easy follow-up Phase 2: follow-ups default ON (consent wording below
  // stays explicit; unticking, or "Import without emails", imports only).
  // Existing contacts are still never auto-enrolled (server-side).
  const [startAutomation, setStartAutomation] = useState(true);
  const [submittedAutomation, setSubmittedAutomation] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [quota, setQuota] = useState(null);
  const [error, setError] = useState("");
  const [statusText, setStatusText] = useState("");
  const [fileDisabled, setFileDisabled] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef(null);
  const headingRef = useRef(null);
  const sheetSelectRef = useRef(null);

  const templateUrl = useMemo(() => {
    return URL.createObjectURL(new Blob([L().templateCsv()], { type: "text/csv" }));
  }, []);

  useEffect(() => {
    return () => {
      URL.revokeObjectURL(templateUrl);
    };
  }, [templateUrl]);

  useEffect(() => {
    const readQuota = S().leadFileImport && S().leadFileImport.quota;
    if (typeof readQuota === "function") {
      Promise.resolve()
        .then(readQuota)
        .then((q) => {
          if (q) setQuota(q);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (headingRef.current) {
        try {
          headingRef.current.focus();
        } catch {
          // ignore
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [step]);

  function resetFileInput() {
    setFileDisabled(false);
    if (fileInputRef.current) {
      try {
        fileInputRef.current.value = "";
      } catch {
        // ignore
      }
    }
  }

  function chooseSheet(index, nextSheets) {
    const list = nextSheets || sheets;
    setSheetIndex(index);
    const split = L().splitSheet(list[index].rows);
    if (!split.dataRows.length) {
      setError(t("That sheet has headings but no rows under them."));
      return;
    }
    if (split.dataRows.length > L().MAX_ROWS) {
      setError(L().ROW_LIMIT_MESSAGE);
      resetFileInput();
      return;
    }
    const nextMapping = L().autoMap(split.headers);
    setHeaders(split.headers);
    setDataRows(split.dataRows);
    setMapping(nextMapping);
    setError("");
    setShowColumns(false);
    // Auto-mapped columns stay collapsed behind "Check columns" on the
    // review step; only a file with no email/phone column needs the
    // matching step up front.
    if (L().hasContactColumn(nextMapping)) {
      try {
        setAnalysis(L().analyze(split.dataRows, nextMapping, S().getState().contacts || []));
        setImportId(L().newImportId());
        setStep("review");
        return;
      } catch {
        // fall through to the matching step
      }
    }
    setStep("map");
  }

  function onFileChosen(e) {
    handleFile(e.target.files && e.target.files[0]);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragOver(false);
    if (fileDisabled) return;
    handleFile(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
  }

  async function handleFile(file) {
    setError("");
    const check = L().checkFile(file);
    if (!check.ok) {
      setError(check.reason);
      return;
    }
    setStatusText(t("Reading your file…"));
    setFileDisabled(true);
    try {
      const readSheets = await L().readFile(file);
      const nonEmpty = readSheets.filter((s) => s.rows.some((r) => r.some((c) => c !== "")));
      if (!nonEmpty.length) {
        setStatusText("");
        setError(t("That file has no rows to import."));
        setFileDisabled(false);
        return;
      }
      setFileName(file.name);
      setSheets(nonEmpty);
      setStatusText("");
      if (nonEmpty.length > 1) {
        setSheetIndex(0);
        setTimeout(() => {
          if (sheetSelectRef.current) sheetSelectRef.current.focus();
        }, 0);
      } else {
        chooseSheet(0, nonEmpty);
      }
    } catch (err) {
      setStatusText("");
      setError(
        err && err.userMessage
          ? err.userMessage
          : err && err.message === "load_failed"
            ? t("The file reader couldn't be loaded. Check your connection and try again.")
            : t("That file couldn't be read. Make sure it's a valid Excel or CSV file."),
      );
      setFileDisabled(false);
    }
  }

  function handleMappingChange(colIdx, nextValue) {
    const nextMapping = mapping.map((m, j) => {
      if (j === colIdx) return nextValue;
      if (nextValue && m === nextValue) return "";
      return m;
    });
    setMapping(nextMapping);
    setError("");
    // Changing a column from the review step re-checks the rows at once.
    if (step === "review") {
      try {
        setAnalysis(L().analyze(dataRows, nextMapping, S().getState().contacts || []));
      } catch (err) {
        setError(err && err.userMessage ? err.userMessage : t("This file couldn't be checked."));
      }
    }
  }

  function goReview() {
    if (!L().hasContactColumn(mapping)) {
      setError(t("Choose which column has the email address or the phone number — every row needs one of them."));
      return;
    }
    try {
      const nextAnalysis = L().analyze(dataRows, mapping, S().getState().contacts || []);
      setAnalysis(nextAnalysis);
      setImportId(L().newImportId());
      setError("");
      setStatusText("");
      setStep("review");
    } catch (err) {
      setError(err && err.userMessage ? err.userMessage : t("This file couldn't be checked."));
    }
  }

  async function submit(withFollowups = startAutomation) {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatusText(t("Importing…"));
    try {
      const res = await S().leadFileImport.submit({
        importId,
        fileName,
        rows: L().toSubmission(analysis),
        startAutomation: withFollowups,
      });
      setSubmittedAutomation(withFollowups);
      setResult(res);
      if (res.quota) setQuota(res.quota);
      if (res && (res.imported || res.updated)) {
        onImportedRef.current = true;
      }
      try {
        await S().leadFileImport.refreshContacts();
      } catch {
        // list refreshes on next visit
      }
      setBusy(false);
      setStatusText("");
      setStep("result");
    } catch (err) {
      setBusy(false);
      setStatusText("");
      const code = err && err.code;
      const minutes =
        err && err.retryAfterSeconds ? Math.max(1, Math.ceil(err.retryAfterSeconds / 60)) : null;
      setError(
        code === "rate_limited"
          ? `You've imported several files recently. Please try again${minutes ? ` in about ${minutes} minute${minutes === 1 ? "" : "s"}` : " later"}.`
          : code === "too_many_rows"
            ? L().ROW_LIMIT_MESSAGE
            : code === "request_too_large"
              ? t("This file has too much data for one import. Split it into smaller files.")
              : t("Something went wrong. Please try again — nothing will be imported twice."),
      );
    }
  }

  const quotaMsg = quotaMessage(quota, L());

  function renderMappingTable() {
    const sample = (i) => {
      const v = (dataRows.find((r) => r[i]) || [])[i] || "";
      return v.length > 40 ? `${v.slice(0, 40)}…` : v;
    };
    return (
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th scope="col">{t("Column in your file")}</th>
                <th scope="col">{t("Example")}</th>
                <th scope="col">{t("Import as")}</th>
              </tr>
            </thead>
            <tbody>
              {headers.map((h, i) => {
                const s = sample(i);
                return (
                  <tr key={i}>
                    <td class="primary-cell" id={`lfi-col-${i}`}>
                      {h}
                    </td>
                    <td>{s || <span class="form-help">—</span>}</td>
                    <td>
                      <select
                        data-col={i}
                        aria-labelledby={`lfi-col-${i}`}
                        value={mapping[i] || ""}
                        onChange={(e) => handleMappingChange(i, e.target.value)}
                      >
                        <option value="">{t("Don't import")}</option>
                        {L().FIELDS.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
    );
  }


  // 1 Choose file → 2 Check leads (match + review) → 3 Import (result).
  function renderSteps(current) {
    const labels = [t("Choose file"), t("Check leads"), t("Import")];
    return (
      <ol
        data-role="lfi-steps"
        style={{ display: "flex", gap: "8px", margin: "16px 0", padding: 0, listStyle: "none" }}
      >
        {labels.map((label, i) => {
          const n = i + 1;
          const on = n === current;
          return (
            <li
              key={label}
              aria-current={on ? "step" : undefined}
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "12px",
                fontWeight: 600,
                color: on ? "var(--accent)" : "var(--text-soft)",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: "22px",
                  height: "22px",
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  fontSize: "11px",
                  flex: "none",
                  background: on ? "var(--accent)" : "var(--surface-sunk)",
                  color: on ? "var(--accent-text)" : "var(--text-soft)",
                }}
              >
                {n < current ? "✓" : n}
              </span>
              {label}
            </li>
          );
        })}
      </ol>
    );
  }

  /* ── Step 1: Choose ──────────────────────────────────────────────────────── */
  if (step === "choose") {
    return (
      <div>
        <h3 ref={headingRef} data-step-heading tabIndex={-1} class="sr-only">
          {t("Choose a file")}
        </h3>
        <p class="form-help" style={{ margin: 0 }}>
          {t("Excel or CSV file, up to 500 rows.")}
        </p>
        {renderSteps(1)}
        <div
          data-role="lfi-drop"
          onDragOver={(e) => {
            e.preventDefault();
            if (!fileDisabled) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          onClick={() => {
            if (!fileDisabled && fileInputRef.current) fileInputRef.current.click();
          }}
          style={{
            border: `1.5px dashed ${dragOver ? "var(--accent)" : "color-mix(in srgb, var(--accent) 45%, transparent)"}`,
            background: dragOver
              ? "color-mix(in srgb, var(--accent) 14%, transparent)"
              : "color-mix(in srgb, var(--accent) 6%, transparent)",
            borderRadius: "12px",
            padding: "34px 20px",
            textAlign: "center",
            cursor: fileDisabled ? "default" : "pointer",
          }}
        >
          <svg
            width="40"
            height="40"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            style={{ marginBottom: "10px" }}
          >
            <path d="M12 16V4m0 0 4 4m-4-4L8 8" />
            <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
          </svg>
          <strong style={{ display: "block", fontSize: "15px" }}>{t("Drag your file here")}</strong>
          <p class="form-help" style={{ margin: "5px 0 14px" }}>
            {t("or")}
          </p>
          <button
            type="button"
            class="btn btn-primary"
            data-role="lfi-choose"
            disabled={fileDisabled}
            onClick={(e) => {
              e.stopPropagation();
              if (fileInputRef.current) fileInputRef.current.click();
            }}
          >
            {t("Choose file")}
          </button>
          <input
            ref={fileInputRef}
            data-role="lfi-file"
            type="file"
            disabled={fileDisabled}
            aria-label={t("Choose file")}
            style={{ display: "none" }}
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
            onChange={onFileChosen}
          />
        </div>
        <p class="form-help" style={{ margin: "14px 0 0", fontSize: "12px", textAlign: "center" }}>
          {t("Not sure how to lay it out?")}{" "}
          <a href={templateUrl} download="realtoros-leads-template.csv">
            {t("Download a blank template")}
          </a>{" "}
          {t("with the expected headings.")}{" "}
          {t("For leads that keep arriving, use the automatic sync from Google Sheets instead.")}
        </p>

        {sheets.length > 1 && (
          <label class="field" style={{ marginTop: "14px" }}>
            <span>{t("This workbook has several sheets. Which one has your leads?")}</span>
            <select
              ref={sheetSelectRef}
              data-role="lfi-sheet"
              value={sheetIndex}
              onChange={(e) => setSheetIndex(Number(e.target.value) || 0)}
            >
              {sheets.map((s, i) => {
                const n = Math.max(0, s.rows.length - 1);
                return (
                  <option key={i} value={i}>
                    {s.name} ({n} row{n === 1 ? "" : "s"})
                  </option>
                );
              })}
            </select>
          </label>
        )}

        {statusText && (
          <p class="form-help" aria-live="polite" style={{ margin: "10px 0 0" }}>
            {statusText}
          </p>
        )}
        <p class="release-callout release-callout-warning" data-role="lfi-error" role="alert" hidden={!error} style={{ marginTop: "12px" }}>
          {error}
        </p>

        <div
          data-role="lfi-footer"
          style={{
            display: "flex",
            gap: "8px",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            marginTop: "20px",
            paddingTop: "16px",
            borderTop: "1px solid var(--border)",
          }}
        >
          {quotaMsg ? (
            <span class="form-help" data-role="lfi-quota" aria-live="polite" style={{ fontSize: "11px" }}>
              {quotaMsg}
            </span>
          ) : (
            <span />
          )}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button type="button" class="btn" onClick={() => handle.close()}>
              {t("Cancel")}
            </button>
            {sheets.length > 1 && (
              <button
                type="button"
                class="btn btn-primary"
                data-role="lfi-next"
                onClick={() => chooseSheet(sheetSelectRef.current ? Number(sheetSelectRef.current.value) || 0 : sheetIndex)}
              >
                {t("Continue")}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ── Step 2: Match columns ───────────────────────────────────────────────── */
  if (step === "map") {
    const formatInfo = L().detectFormat(headers);
    const unsupported = L().unsupportedColumns(headers, mapping);
    const mappedCount = mapping.filter(Boolean).length;

    return (
      <div>
        <h3 ref={headingRef} data-step-heading tabIndex={-1} style={{ margin: "0 0 6px" }}>
          {t("Match your columns")}
        </h3>
        {renderSteps(2)}
        <p class="form-help" style={{ margin: "0 0 12px" }}>
          {formatInfo.id === "generic"
            ? `We matched ${mappedCount} of your ${headers.length} columns from their headings.`
            : `This looks like a ${formatInfo.label} export, so we matched ${mappedCount} of your ${headers.length} columns for you.`}{" "}
          {t('Change any column, or choose "Don\'t import" to leave it out. Every row needs an email address or a phone number.')}
        </p>

        {unsupported.length > 0 && (
          <div class="release-callout release-callout-warning" style={{ margin: "0 0 12px" }}>
            <strong>
              {unsupported.length === 1
                ? t("One column cannot be imported yet")
                : `${unsupported.length} columns cannot be imported yet`}
              : {unsupported.map((c) => `${c.header} (${c.label})`).join(", ")}.
            </strong>
            <p style={{ margin: "6px 0 0" }}>
              Everything else below imports normally. You can add{" "}
              {unsupported.length === 1 ? t("this") : t("these")} to a contact by hand afterwards.
            </p>
          </div>
        )}

        {renderMappingTable()}

        {error && (
          <p class="release-callout release-callout-warning" data-role="lfi-error" role="alert" style={{ marginTop: "12px" }}>
            {error}
          </p>
        )}

        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap", marginTop: "16px" }}>
          <button
            type="button"
            class="btn"
            onClick={() => {
              setError("");
              setStep("choose");
            }}
          >
            {t("Back")}
          </button>
          <button type="button" class="btn btn-primary" data-role="lfi-next" onClick={goReview}>
            {t("Review")}
          </button>
        </div>
      </div>
    );
  }

  /* ── Step 3: Review ──────────────────────────────────────────────────────── */
  if (step === "review" && analysis) {
    const a = analysis;
    const cols = L().FIELDS.filter(
      (f) =>
        ["first_name", "last_name"].indexOf(f.key) === -1 &&
        (mapping.indexOf(f.key) !== -1 ||
          (f.key === "full_name" &&
            (mapping.indexOf("first_name") !== -1 || mapping.indexOf("last_name") !== -1))),
    );
    const cell = (row, key) => (key === "tags" ? row.data.tags.join(", ") : row.data[key]);
    const invalid = a.rows.filter((r) => !r.valid);
    const shownInvalid = invalid.slice(0, 50);
    const overQuota = quota && quota.remaining > 0 && a.newCount > quota.remaining;
    const importDisabled = busy || !a.validCount || !L().hasContactColumn(mapping) || Boolean(quota && quota.remaining <= 0);

    return (
      <div>
        <h3 ref={headingRef} data-step-heading tabIndex={-1} style={{ margin: "0 0 10px" }}>
          {t("Review before importing")}
        </h3>
        {renderSteps(2)}

        <div class="settings-status-grid" style={{ marginBottom: "12px" }}>
          <div class="settings-status-card">
            <div class="k">{t("New — ready to import")}</div>
            <div class="v">{a.newCount}</div>
          </div>
          <div class="settings-status-card">
            <div class="k">{t("Need attention")}</div>
            <div class="v">{a.invalidCount}</div>
          </div>
          <div class="settings-status-card">
            <div class="k">{t("Already exist — will be skipped")}</div>
            <div class="v">{a.duplicateCount}</div>
          </div>
        </div>

        <p class="form-help" style={{ margin: "0 0 10px" }}>
          {t(
            "People already in your contacts are matched by email or phone and will be skipped — nothing is overwritten. Row 1 is the first row under your headings.",
          )}
        </p>

        <div style={{ margin: "0 0 12px" }}>
          <button
            type="button"
            class="btn"
            data-role="lfi-check-columns"
            aria-expanded={showColumns}
            onClick={() => setShowColumns((v) => !v)}
          >
            {showColumns ? t("Hide columns") : t("Check columns")}
          </button>
          {showColumns && <div style={{ marginTop: "10px" }}>{renderMappingTable()}</div>}
        </div>

        <div class="table-wrap">
          <table class="tbl tbl-compact">
            <caption class="sr-only">
              First {a.preview.length} rows of your file
            </caption>
            <thead>
              <tr>
                <th scope="col">{t("Row")}</th>
                {cols.map((c) => (
                  <th key={c.key} scope="col">
                    {c.label}
                  </th>
                ))}
                <th scope="col">{t("Status")}</th>
              </tr>
            </thead>
            <tbody>
              {a.preview.map((r) => (
                <tr key={r.rowNumber}>
                  <td>{r.rowNumber}</td>
                  {cols.map((c) => (
                    <td key={c.key}>{cell(r, c.key)}</td>
                  ))}
                  <td>
                    {!r.valid ? (
                      <span class="badge badge-warning">{r.reason}</span>
                    ) : r.duplicate === "file" ? (
                      <span class="badge badge-neutral">Same as row {r.duplicateOf}</span>
                    ) : r.duplicate === "existing" ? (
                      <span class="badge badge-neutral">{t("Already a contact")}</span>
                    ) : (
                      <span class="badge badge-success">{t("Ready")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {a.total > a.preview.length && (
          <p class="form-help" style={{ margin: "6px 0 0" }}>
            Showing the first {a.preview.length} of {a.total} rows.
          </p>
        )}

        {invalid.length > 0 && (
          <div class="release-callout release-callout-warning" style={{ marginTop: "12px" }}>
            <strong>
              {invalid.length} row{invalid.length === 1 ? "" : "s"} won't be imported:
            </strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
              {shownInvalid.map((r) => (
                <li key={r.rowNumber}>
                  Row {r.rowNumber}: {r.reason}
                </li>
              ))}
            </ul>
            {invalid.length > shownInvalid.length && (
              <p class="form-help" style={{ margin: "6px 0 0" }}>
                …and {invalid.length - shownInvalid.length} more.
              </p>
            )}
          </div>
        )}

        <label style={{ display: "flex", gap: "8px", alignItems: "flex-start", marginTop: "14px" }}>
          <input
            type="checkbox"
            data-role="lfi-automation"
            checked={startAutomation}
            onChange={(e) => setStartAutomation(e.target.checked)}
          />
          <span>
            <strong>
              {t("Start follow-up emails for these leads — only include people who agreed to hear from you")}
            </strong>
          </span>
        </label>

        {startAutomation && (
          <p class="release-callout release-callout-warning" data-role="lfi-email-warning" role="alert" style={{ marginTop: "10px" }}>
            {t("Emails will be sent to the {0} new people in this import. Turn this off, or use Import without emails, if you do not want emails sent.", a.newCount)}
          </p>
        )}

        {quotaMsg && (
          <p class="form-help" data-role="lfi-quota" aria-live="polite" style={{ margin: "10px 0 0" }}>
            {quotaMsg}
          </p>
        )}

        <p class="release-callout release-callout-warning" data-role="lfi-quota-warning" hidden={!overQuota} style={{ marginTop: "10px" }}>
          {overQuota ? (
            <>
              {t("Only the first ")}
              {fmt(quota.remaining)}
              {t(" new contacts will be added today. The rest can be added by uploading the same file again after ")}
              {L().resetTimeText(quota.resetsAt)}.
            </>
          ) : null}
        </p>

        <p class="form-help" data-role="lfi-status" aria-live="polite" hidden={!statusText} style={{ margin: "10px 0 0" }}>
          {statusText}
        </p>

        <p class="release-callout release-callout-warning" data-role="lfi-error" role="alert" hidden={!error} style={{ marginTop: "12px" }}>
          {error}
        </p>

        <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap", marginTop: "16px" }}>
          <button
            type="button"
            class="btn"
            disabled={busy}
            onClick={() => {
              setError("");
              setStep("choose");
            }}
          >
            {t("Back")}
          </button>
          <button
            type="button"
            class="btn"
            data-role="lfi-import-no-emails"
            disabled={importDisabled}
            onClick={() => submit(false)}
          >
            {t("Import without emails")}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            data-role="lfi-import"
            disabled={importDisabled}
            onClick={() => submit()}
          >
            {busy
              ? t("Importing…")
              : error
                ? t("Try again")
                : startAutomation
                  ? `Import ${a.newCount} lead${a.newCount === 1 ? "" : "s"} & start follow-ups`
                  : `Import ${a.newCount} lead${a.newCount === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    );
  }

  /* ── Step 4: Result ──────────────────────────────────────────────────────── */
  const r = result || {};
  return (
    <div>
      <h3 ref={headingRef} data-step-heading tabIndex={-1} style={{ margin: "0 0 10px" }}>
        {r.replayed ? t("This import was already done") : t("Import complete")}
      </h3>
      {renderSteps(3)}
      {r.replayed && (
        <p class="form-help" style={{ margin: "0 0 10px" }}>
          {t("Nothing was imported twice. These are the results of the first attempt.")}
        </p>
      )}

      <div class="settings-status-grid" style={{ marginBottom: "12px" }}>
        <div class="settings-status-card">
          <div class="k">{t("New contacts")}</div>
          <div class="v">{r.imported}</div>
        </div>
        <div class="settings-status-card">
          <div class="k">{t("Existing contacts updated")}</div>
          <div class="v">{r.updated}</div>
        </div>
        <div class="settings-status-card">
          <div class="k">{t("Skipped (no changes)")}</div>
          <div class="v">{r.skipped}</div>
        </div>
        <div class="settings-status-card">
          <div class="k">{t("Couldn't import")}</div>
          <div class="v">{r.rejected}</div>
        </div>
        {Boolean(r.dailyLimitSkipped) && (
          <div class="settings-status-card">
            <div class="k">{t("Not added — daily limit")}</div>
            <div class="v">{r.dailyLimitSkipped}</div>
          </div>
        )}
      </div>

      {Boolean(r.dailyLimitSkipped) && (
        <div class="release-callout release-callout-warning" style={{ marginBottom: "10px" }}>
          {fmt(r.dailyLimitSkipped)} new contact{r.dailyLimitSkipped === 1 ? t(" wasn't") : t("s weren't")} added because of the daily limit of{" "}
          {fmt((r.quota && r.quota.limit) || 200)} new contacts from files. Upload the same file again after{" "}
          {L().resetTimeText(r.quota && r.quota.resetsAt)} to add the rest — people already added won't be duplicated.
        </div>
      )}

      {r.rejectedRows && r.rejectedRows.length > 0 && (
        <div class="release-callout release-callout-warning">
          <strong>{t("Rows that couldn't be imported")}</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
            {r.rejectedRows.slice(0, 100).map((x) => (
              <li key={x.rowNumber}>
                Row {x.rowNumber}: {x.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {r.skippedRows && r.skippedRows.length > 0 && (
        <div class="release-callout" style={{ marginTop: "10px" }}>
          <strong>{t("Repeated in this file")}</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
            {r.skippedRows.slice(0, 100).map((x) => (
              <li key={x.rowNumber}>
                Row {x.rowNumber}: {x.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p class="form-help" style={{ margin: "12px 0 0" }}>
        {submittedAutomation
          ? t("Automated follow-up will start for the new contacts that match an active automation.")
          : t("No automated follow-up was started for these contacts.")}
      </p>

      <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end", flexWrap: "wrap", marginTop: "16px" }}>
        <button
          type="button"
          class="btn"
          data-role="lfi-history"
          onClick={() => {
            handle.close();
            window.App.app.navigate(IMPORT_HISTORY_ROUTE);
          }}
        >
          {t("View import history")}
        </button>
        <button type="button" class="btn btn-primary" onClick={() => handle.close()}>
          {t("Done")}
        </button>
      </div>
    </div>
  );
}

function open(opts) {
  const options = opts || {};
  const onImportedRef = { current: false };
  const handle = openPreactModal({
    title: window.App.i18n.t("Import from file"),
    wide: true,
    renderContent: (h) => (
      <div class="modal-body">
        <LeadFileImportModal handle={h} onImportedRef={onImportedRef} />
      </div>
    ),
    onClose: () => {
      if (onImportedRef.current && typeof options.onImported === "function") {
        options.onImported();
      }
    },
  });
  return handle;
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.leadFileImport = { open };
