import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { EmptyState, FilterBar, Icon, PageHeader } from "../components/index.js";

const NAME_MAX = 100;
const SUBJECT_MAX = 200;
const BODY_MAX = 50000;

function copyPlainText(text, t) {
  const done = () => window.App.app.toast(t("Copied to clipboard."), "success");
  const fail = () => {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch {
      window.App.app.toast(t("Copy failed. Select the text manually."), "danger");
    }
    document.body.removeChild(ta);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text || "").then(done).catch(fail);
  } else {
    fail();
  }
}

/* ─── Preview Modal ──────────────────────────────────────────────────────────── */
function PreviewModalBody({ tpl }) {
  const { t } = useI18n();
  return (
    <div>
      <div class="release-callout" style={{ marginBottom: "12px" }}>
        <strong>{t("Plain-text preview only.")}</strong>
        <p style={{ margin: "6px 0 0" }}>
          {t("This shows exactly what is saved. No HTML is rendered from the body, and previewing never sends anything.")}
        </p>
      </div>
      <label class="field full">
        <span>{t("Template name")}</span>
      </label>
      <p style={{ margin: "0 0 10px", wordBreak: "break-word" }}>{tpl.name}</p>
      <label class="field full">
        <span>{t("Subject")}</span>
      </label>
      <p style={{ margin: "0 0 10px", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
        {tpl.subject ? tpl.subject : t("(no subject yet)")}
      </p>
      <label class="field full">
        <span>{t("Body")}</span>
      </label>
      <p style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word", maxHeight: "50vh", overflow: "auto" }}>
        {tpl.body_text || ""}
      </p>
    </div>
  );
}

function openPreviewModal(tpl) {
  openPreactModal({
    title: window.App.i18n.t("Preview"),
    wide: true,
    renderContent: (handle) => (
      <>
        <div class="modal-body">
          <PreviewModalBody tpl={tpl} />
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-primary" onClick={() => handle.close()}>
            {window.App.i18n.t("Close")}
          </button>
        </div>
      </>
    ),
  });
}

/* ─── Create / Edit / Duplicate Modal ───────────────────────────────────────── */
function TemplateFormModal({ existing, duplicateFrom, onSaved, handle }) {
  const { t } = useI18n();
  const source = existing || duplicateFrom;
  const isEdit = Boolean(existing);

  const [name, setName] = useState(
    duplicateFrom ? `${duplicateFrom.name || ""} (Copy)`.slice(0, NAME_MAX) : existing ? existing.name : "",
  );
  const [subject, setSubject] = useState(source ? source.subject || "" : "");
  const [body, setBody] = useState(source ? source.body_text || "" : "");
  const [isActive, setIsActive] = useState(existing ? Boolean(existing.is_active) : true);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (saving) return;
    const trimmedName = name.trim();
    const trimmedSubject = subject.trim();
    const trimmedBody = body.trim();

    if (!trimmedName || trimmedName.length > NAME_MAX) {
      window.App.app.toast(t("Template name must be 1-100 characters."), "danger");
      return;
    }
    if (!trimmedSubject || trimmedSubject.length > SUBJECT_MAX) {
      window.App.app.toast(t("Subject must be 1-200 characters."), "danger");
      return;
    }
    if (!trimmedBody || trimmedBody.length > BODY_MAX) {
      window.App.app.toast(t("Email body must be non-empty and at most 50,000 characters."), "danger");
      return;
    }

    setSaving(true);
    try {
      const S = window.App.store;
      if (isEdit) {
        await S.messageTemplates.update(existing.id, {
          name: trimmedName,
          subject: trimmedSubject,
          bodyText: trimmedBody,
          isActive,
        });
        window.App.app.toast(t("Template saved."), "success");
      } else {
        await S.messageTemplates.create({
          name: trimmedName,
          subject: trimmedSubject,
          bodyText: trimmedBody,
          isActive,
        });
        window.App.app.toast(t("Template created."), "success");
      }
      handle.close();
      await onSaved();
    } catch (err) {
      window.App.app.toast(t("Could not save: ") + ((err && err.message) || "Unknown error"), "danger");
      setSaving(false);
    }
  }

  return (
    <div>
      <div class="release-callout" style={{ marginBottom: "12px" }}>
        <strong>{t("Saving does not send an email.")}</strong>
        <p style={{ margin: "6px 0 0" }}>
          {t("Sending only happens from a test send, a Scheduler item, or an active Automation sequence step that uses this template.")}
        </p>
      </div>
      <div class="form-grid">
        <label class="field full">
          <span>{t("Template name")}</span>
          <input
            id="etName"
            maxLength={NAME_MAX}
            value={name}
            onInput={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label class="field full">
          <span>{t("Subject")}</span>
          <input
            id="etSubject"
            maxLength={SUBJECT_MAX}
            value={subject}
            onInput={(e) => setSubject(e.target.value)}
            required
          />
        </label>
        <label class="field full">
          <span>{t("Email body")}</span>
          <textarea
            id="etBody"
            rows={10}
            value={body}
            onInput={(e) => setBody(e.target.value)}
            required
          />
        </label>
        <p class="form-help full" style={{ margin: "-6px 0 0" }}>
          {t("Merge fields (Automation sequences only):")} <code>{"{{first_name}}"}</code>,{" "}
          <code>{"{{full_name}}"}</code>, <code>{"{{email}}"}</code>, <code>{"{{agent_name}}"}</code>.{" "}
          {t("Plain text only — a missing value is left blank, and any other")} <code>{"{{tag}}"}</code>{" "}
          {t("will block activation of a sequence using this template.")}
        </p>
        <label class="field" style={{ flexDirection: "row", alignItems: "center", gap: "10px" }}>
          <span>{t("Active")}</span>
          <span class="toggle-switch">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <span class="toggle-track" />
          </span>
        </label>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "16px" }}>
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Cancel")}
        </button>
        <button type="button" class="btn btn-primary" data-role="save" disabled={saving} onClick={save}>
          {isEdit ? t("Save Changes") : t("Create Template")}
        </button>
      </div>
    </div>
  );
}

function openTemplateModal(existing, duplicateFrom, onSaved) {
  const t = window.App.i18n.t;
  openPreactModal({
    title: existing ? t("Edit Template") : duplicateFrom ? t("Duplicate Template") : t("Create Template"),
    wide: true,
    renderContent: (handle) => (
      <div class="modal-body">
        <TemplateFormModal
          existing={existing}
          duplicateFrom={duplicateFrom}
          onSaved={onSaved}
          handle={handle}
        />
      </div>
    ),
  });
}

/* ─── Legacy Script Import Modal ─────────────────────────────────────────────── */
function ImportScriptsModal({ onImported, handle }) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [eligible, setEligible] = useState([]);
  const [totalScripts, setTotalScripts] = useState(0);
  const [alreadyImportedCount, setAlreadyImportedCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await window.App.store.legacyScriptImport.listEligible();
        if (!alive) return;
        setEligible(res.eligible || []);
        setTotalScripts(res.totalScripts || 0);
        setAlreadyImportedCount(res.alreadyImportedCount || 0);
        setSelectedIds((res.eligible || []).map((s) => s.id));
      } catch (err) {
        if (alive) setError((err && err.message) || t("Unknown error"));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [t]);

  const allChecked = eligible.length > 0 && selectedIds.length === eligible.length;

  function toggleAll(checked) {
    setSelectedIds(checked ? eligible.map((s) => s.id) : []);
  }

  function toggleOne(id) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function startConfirm() {
    if (!selectedIds.length) {
      window.App.app.toast(t("Select at least one Script to import."), "danger");
      return;
    }
    setConfirming(true);
  }

  async function runImport() {
    if (importing) return;
    setImporting(true);
    setResultMsg(t("Importing…"));
    try {
      const result = await window.App.store.legacyScriptImport.importByIds(selectedIds);
      const summary = `Imported ${result.imported} (inactive — add a subject, review, then activate), skipped ${result.skipped}, failed ${result.failed}.`;
      setResultMsg(summary);
      window.App.app.toast(summary, result.failed ? "danger" : "success");
      setConfirming(false);
      await onImported();
    } catch (err) {
      const msg = `Import failed: ${(err && err.message) || "Unknown error"}`;
      setResultMsg(msg);
      window.App.app.toast(msg, "danger");
      setConfirming(false);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div>
      {loading && (
        <p class="form-help">{t("Loading eligible Scripts…")}</p>
      )}
      {!loading && error && (
        <div class="empty-state" role="alert">
          <div class="empty-title">{t("Could not load Scripts")}</div>
          <div class="empty-desc">{error}</div>
        </div>
      )}
      {!loading && !error && !eligible.length && (
        <p class="form-help">
          No eligible Scripts to import right now ({totalScripts} Script(s) total, {alreadyImportedCount} already imported).
        </p>
      )}
      {!loading && !error && eligible.length > 0 && (
        <>
          <p class="form-help">
            {eligible.length} eligible Script(s) found — {totalScripts} total, {alreadyImportedCount} already imported. Importing copies each selected Script into Email Templates; the original Script is never changed or deleted, and importing again never creates a duplicate.
          </p>
          <p class="form-help">
            Legacy Scripts don't have an email subject, so every imported template is created{" "}
            <strong>inactive</strong> with an empty subject and needs review — add a subject, review the body, then activate it before it can be used in a Scheduler item or a Send Email step.
          </p>
          <label class="release-maintenance" style={{ alignItems: "center" }}>
            <input
              type="checkbox"
              checked={allChecked}
              disabled={importing}
              onChange={(e) => toggleAll(e.target.checked)}
            />
            <span>{t("Select all")}</span>
          </label>
          <div style={{ maxHeight: "320px", overflow: "auto", marginTop: "8px" }}>
            {eligible.map((s) => (
              <label key={s.id} class="release-maintenance" style={{ alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(s.id)}
                  disabled={importing}
                  onChange={() => toggleOne(s.id)}
                />
                <span>
                  {s.title || t("Untitled")}{" "}
                  <span class="badge badge-neutral">{s.category || t("General")}</span>
                </span>
              </label>
            ))}
          </div>

          {confirming && (
            <div style={{ marginTop: "12px" }}>
              <div class="release-callout release-callout-warning">
                <strong>
                  Import {selectedIds.length} Script{selectedIds.length === 1 ? "" : "s"}?
                </strong>
                <p style={{ margin: "6px 0 10px" }}>
                  Each selected Script is copied into Email Templates as an <strong>inactive</strong>, needs-review draft (empty subject). The original Script is not changed or deleted.
                </p>
                <button
                  type="button"
                  class="btn"
                  disabled={importing}
                  onClick={() => setConfirming(false)}
                >
                  {t("Cancel / Keep Editing")}
                </button>{" "}
                <button
                  type="button"
                  class="btn btn-primary"
                  disabled={importing}
                  onClick={runImport}
                >
                  {t("Yes, Import")}
                </button>
              </div>
            </div>
          )}

          {resultMsg && (
            <p aria-live="polite" class="profile-edit-message" style={{ marginTop: "10px" }}>
              {resultMsg}
            </p>
          )}
        </>
      )}

      <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "16px" }}>
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Close")}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          disabled={loading || Boolean(error) || !eligible.length || confirming || importing}
          onClick={startConfirm}
        >
          {t("Import Selected")}
        </button>
      </div>
    </div>
  );
}

function openImportModal(onImported) {
  openPreactModal({
    title: window.App.i18n.t("Import Existing Scripts"),
    wide: true,
    renderContent: (handle) => (
      <div class="modal-body">
        <ImportScriptsModal onImported={onImported} handle={handle} />
      </div>
    ),
  });
}

/* ─── Template Card ──────────────────────────────────────────────────────────── */
function TemplateCard({
  tpl,
  menuOpen,
  onToggleMenu,
  onCloseMenu,
  onEdit,
  onDuplicate,
  onToggleActive,
  onDelete,
}) {
  const { t } = useI18n();
  const U = window.App.util;
  const [busy, setBusy] = useState(false);

  return (
    <article class="card release-library-card" data-tpl-id={tpl.id}>
      <div class="card-body">
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, wordBreak: "break-word" }}>{tpl.name}</h3>
          {tpl.is_active ? (
            <span class="badge badge-success">
              <span class="dot" />
              {t("Active")}
            </span>
          ) : (
            <span class="badge badge-neutral">
              <span class="dot" />
              {t("Inactive")}
            </span>
          )}
        </div>

        <div class="form-help" style={{ margin: "8px 0 2px" }}>{t("Subject")}</div>
        <p style={{ margin: 0 }}>
          {tpl.subject ? tpl.subject : <em>{t("(no subject yet — edit to add one)")}</em>}
        </p>

        <div class="form-help" style={{ margin: "8px 0 2px" }}>{t("Body")}</div>
        <p>{U.truncate(tpl.body_text || "", 220)}</p>

        <div class="release-card-actions">
          <button type="button" class="btn btn-sm" onClick={() => onEdit(tpl)}>
            {t("Edit")}
          </button>
          <button
            type="button"
            class="btn btn-sm"
            data-toggle-active={tpl.id}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await onToggleActive(tpl);
              setBusy(false);
            }}
          >
            {tpl.is_active ? t("Deactivate") : t("Activate")}
          </button>
          <button type="button" class="btn btn-sm btn-danger" onClick={() => onDelete(tpl)}>
            {t("Delete")}
          </button>
          <span class="action-more">
            <button
              type="button"
              class="btn btn-sm action-more-toggle"
              aria-haspopup="true"
              aria-expanded={String(menuOpen)}
              aria-label={`More actions for ${tpl.name}`}
              title={t("More actions")}
              onClick={(e) => {
                e.stopPropagation();
                onToggleMenu(tpl.id);
              }}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16" aria-hidden="true">
                <circle cx="5" cy="12" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="19" cy="12" r="1.6" />
              </svg>
            </button>
            <span class="action-more-menu" role="menu" hidden={!menuOpen}>
              <button
                type="button"
                class="dropdown-action"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  openPreviewModal(tpl);
                }}
              >
                {t("Preview")}
              </button>
              <button
                type="button"
                class="dropdown-action"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  copyPlainText(tpl.subject || "", t);
                }}
              >
                {t("Copy Subject")}
              </button>
              <button
                type="button"
                class="dropdown-action"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  copyPlainText(tpl.body_text || "", t);
                }}
              >
                {t("Copy Body")}
              </button>
              <button
                type="button"
                class="dropdown-action"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  onDuplicate(tpl);
                }}
              >
                {t("Duplicate")}
              </button>
            </span>
          </span>
        </div>
      </div>
    </article>
  );
}

/* ─── EmailTemplatesPage ─────────────────────────────────────────────────────── */
function EmailTemplatesPage() {
  const { t } = useI18n();
  const [templates, setTemplates] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [openMenuId, setOpenMenuId] = useState(null);
  const [liveStatus, setLiveStatus] = useState({ text: "", kind: "" });

  const loadTemplates = useCallback(async () => {
    setLiveStatus({ text: t("Loading templates…"), kind: "" });
    try {
      const list = await window.App.store.messageTemplates.list({ orderBy: "name" });
      setTemplates(list || []);
      setLoaded(true);
      setError(null);
      setLiveStatus({
        text: list.length
          ? `Loaded ${list.length} template${list.length === 1 ? "" : "s"}.`
          : t("No templates yet."),
        kind: "",
      });
    } catch (err) {
      setError((err && err.message) || "Unknown error");
      setLiveStatus({ text: t("Could not load templates."), kind: "error" });
    }
  }, [t]);

  useEffect(() => {
    window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Email Templates"); } }]);
    window.App.app.setTopActions("");
    loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    const closeOnOutside = (ev) => {
      if (ev.target.closest && ev.target.closest(".action-more")) return;
      setOpenMenuId(null);
    };
    const closeOnEsc = (ev) => {
      if (ev.key === "Escape") setOpenMenuId(null);
    };
    const closeOnScroll = () => setOpenMenuId(null);
    document.addEventListener("click", closeOnOutside);
    document.addEventListener("keydown", closeOnEsc);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => {
      document.removeEventListener("click", closeOnOutside);
      document.removeEventListener("keydown", closeOnEsc);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnScroll);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (statusFilter === "active" && !tpl.is_active) return false;
      if (statusFilter === "inactive" && tpl.is_active) return false;
      if (!q) return true;
      return [tpl.name, tpl.subject, tpl.body_text].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }, [templates, search, statusFilter]);

  async function toggleActive(tpl) {
    const nextActive = !tpl.is_active;
    try {
      const S = window.App.store;
      if (nextActive) await S.messageTemplates.activate(tpl.id);
      else await S.messageTemplates.setActive(tpl.id, false);
      window.App.app.toast(nextActive ? t("Template activated.") : t("Template deactivated."), "success");
      await loadTemplates();
    } catch (err) {
      window.App.app.toast(t("Could not update: ") + ((err && err.message) || "Unknown error"), "danger");
    }
  }

  function confirmDelete(tpl) {
    window.App.app.confirmDialog(
      {
        title: t("Delete template?"),
        message: `Delete “${tpl.name}”? This cannot be undone. No email has ever been sent from this template.`,
        okLabel: t("Delete"),
        danger: true,
      },
      async () => {
        try {
          await window.App.store.messageTemplates.delete(tpl.id);
          window.App.app.toast(t("Deleted."), "success");
          await loadTemplates();
        } catch (err) {
          window.App.app.toast(t("Could not delete: ") + ((err && err.message) || "Unknown error"), "danger");
        }
      },
    );
  }

  return (
    <div>
      <PageHeader
        title={t("Email Templates")}
        subtitle={t("Create reusable emails for manual follow-up and future RealtorCRM automation.")}
      >
        <button type="button" class="btn" onClick={() => openImportModal(loadTemplates)}>
          {t("Import Existing Scripts")}
        </button>
        <button
          type="button"
          id="etCreateBtn"
          class="btn btn-primary"
          onClick={() => openTemplateModal(null, null, loadTemplates)}
        >
          <Icon name="plus" /> {t("Create Template")}
        </button>
      </PageHeader>

      <div class="release-callout" style={{ marginBottom: "16px" }}>
        <strong>{t("Saving a template does not send an email.")}</strong>
        <p style={{ margin: "6px 0 0" }}>
          {t("Active templates are what automation sequences send. Nothing on this page sends a message on its own — delivery only happens when a sequence you have activated runs.")}
        </p>
      </div>

      <FilterBar
        search={search}
        onSearch={setSearch}
        searchPlaceholder={t("Search templates…")}
      >
        <label class="field" style={{ margin: 0 }}>
          <span class="sr-only">{t("Status")}</span>
          <select
            aria-label={t("Filter by status")}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">{t("All templates")}</option>
            <option value="active">{t("Active only")}</option>
            <option value="inactive">{t("Inactive only")}</option>
          </select>
        </label>
      </FilterBar>

      <p
        class={`profile-edit-message${liveStatus.kind ? ` ${liveStatus.kind}` : ""}`}
        aria-live="polite"
        role="status"
      >
        {liveStatus.text}
      </p>

      <div class="release-library-grid">
        {error ? (
          <div class="empty-state" role="alert">
            <div class="empty-title">{t("Could not load templates")}</div>
            <div class="empty-desc">{error}</div>
            <button type="button" class="btn btn-primary" onClick={loadTemplates}>
              {t("Retry")}
            </button>
          </div>
        ) : loaded && !templates.length ? (
          <EmptyState
            title={t("No email templates yet")}
            description={t("Create your first template, or import your existing Scripts using the button above.")}
          />
        ) : loaded && !filtered.length ? (
          <EmptyState
            title={t("No templates match")}
            description={t("Try a different search or status filter.")}
          />
        ) : (
          filtered.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              tpl={tpl}
              menuOpen={openMenuId === tpl.id}
              onToggleMenu={(id) => setOpenMenuId((cur) => (cur === id ? null : id))}
              onCloseMenu={() => setOpenMenuId(null)}
              onEdit={(item) => openTemplateModal(item, null, loadTemplates)}
              onDuplicate={(item) => openTemplateModal(null, item, loadTemplates)}
              onToggleActive={toggleActive}
              onDelete={confirmDelete}
            />
          ))
        )}
      </div>
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <EmailTemplatesPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.emailTemplates = { render };
