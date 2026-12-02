import { useCallback, useEffect, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, LoadingState } from "../components/index.js";

const ENTITY_LABELS = {
  contact: "Contacts",
  property: "Properties",
  deal: "Deals",
  task: "Tasks",
};

const TYPE_LABELS = {
  get text() { return window.App.i18n.t("Short Text"); },
  longtext: "Long Text",
  number: "Number",
  currency: "Currency",
  percentage: "Percentage",
  date: "Date",
  boolean: "Yes / No",
  select: "Dropdown",
  multiselect: "Multi-Select",
};

function countValuesSync(fieldId) {
  return window.App.store.getState().customFieldValues.filter((v) => v.fieldId === fieldId).length;
}

function countOptionUsageSync(fieldId, optionId) {
  return window.App.store.getState().customFieldValues.filter(
    (v) => v.fieldId === fieldId && (Array.isArray(v.value) ? v.value.indexOf(optionId) !== -1 : v.value === optionId),
  ).length;
}

function FieldRow({
  field,
  index,
  total,
  activeEntity,
  onMove,
  onToggle,
  onDelete,
  onRename,
  onAddOption,
  onDeleteOption,
}) {
  const { t } = useI18n();
  const [renaming, setRenaming] = useState(false);
  const [draftLabel, setDraftLabel] = useState(field.label);
  const [newOption, setNewOption] = useState("");
  const [busy, setBusy] = useState(false);

  const usage = countValuesSync(field.id);
  const hasOptions = field.type === "select" || field.type === "multiselect";

  async function commitRename() {
    const trimmed = draftLabel.trim();
    setRenaming(false);
    if (trimmed && trimmed !== field.label) {
      await onRename(field.id, trimmed);
    } else {
      setDraftLabel(field.label);
    }
  }

  async function handleAddOpt() {
    const trimmed = newOption.trim();
    if (!trimmed) return;
    setBusy(true);
    const ok = await onAddOption(field.id, trimmed);
    setBusy(false);
    if (ok) setNewOption("");
  }

  return (
    <div class="release-maintenance" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: "220px" }}>
        {renaming ? (
          <input
            type="text"
            value={draftLabel}
            autoFocus
            onInput={(e) => setDraftLabel(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
              } else if (e.key === "Escape") {
                setDraftLabel(field.label);
                setRenaming(false);
              }
            }}
            style={{
              fontSize: "var(--font-size-sm)",
              fontWeight: 600,
              padding: "3px 6px",
              border: "1px solid var(--accent)",
              borderRadius: "var(--radius-xs)",
              width: "180px",
            }}
          />
        ) : (
          <>
            <strong>{field.label}</strong>{" "}
            <button
              type="button"
              class="btn-icon"
              title={t("Rename field")}
              onClick={() => {
                setDraftLabel(field.label);
                setRenaming(true);
              }}
              style={{ border: "none", background: "none", cursor: "pointer", color: "var(--text-muted)", padding: "2px" }}
              dangerouslySetInnerHTML={{ __html: window.App.app.icon("edit") }}
            />
          </>
        )}{" "}
        <span class="badge badge-neutral">{TYPE_LABELS[field.type] || field.type}</span>{" "}
        {field.required && <span class="badge badge-neutral">{t("Required")}</span>}{" "}
        {field.active === false && <span class="badge badge-neutral">{t("Inactive")}</span>}
        <div class="form-help" style={{ margin: "2px 0 0" }}>
          {t("Appears on:")} {t(ENTITY_LABELS[activeEntity])}
          {field.helpText ? ` · ${field.helpText}` : ""} · {usage}{" "}
          {usage === 1 ? t("record using this field") : t("records using this field")}
        </div>

        {hasOptions && (
          <div class="cf-options" style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
            {(field.options || []).map((o) => (
              <span
                key={o.id}
                class="badge badge-neutral"
                style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}
              >
                {o.label}
                <button
                  type="button"
                  class="btn-icon"
                  title={t("Delete option")}
                  disabled={busy}
                  onClick={() => onDeleteOption(field.id, o.id)}
                  style={{ border: "none", background: "none", cursor: "pointer", color: "var(--muted-text)" }}
                >
                  ✕
                </button>
              </span>
            ))}
            <span style={{ display: "inline-flex", gap: "4px" }}>
              <input
                type="text"
                value={newOption}
                onInput={(e) => setNewOption(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddOpt();
                  }
                }}
                placeholder={t("Add option…")}
                style={{ width: "120px", padding: "3px 6px", fontSize: "var(--font-size-xs)" }}
              />
              <button type="button" class="btn btn-sm" disabled={busy} onClick={handleAddOpt}>
                +
              </button>
            </span>
          </div>
        )}
      </div>

      <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
        <button
          type="button"
          class="btn btn-sm"
          disabled={index === 0 || busy}
          onClick={() => onMove(field.id, -1)}
          aria-label={t("Move up")}
        >
          ↑
        </button>
        <button
          type="button"
          class="btn btn-sm"
          disabled={index === total - 1 || busy}
          onClick={() => onMove(field.id, 1)}
          aria-label={t("Move down")}
        >
          ↓
        </button>
        <button
          type="button"
          class="btn btn-sm"
          data-cf-toggle={field.id}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onToggle(field);
            setBusy(false);
          }}
        >
          {field.active === false ? t("Reactivate") : t("Deactivate")}
        </button>
        <button
          type="button"
          class="btn btn-sm btn-danger"
          disabled={busy}
          onClick={() => onDelete(field)}
        >
          {t("Delete")}
        </button>
      </span>
    </div>
  );
}

function CustomFieldsSettingsPage() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [loading, setLoading] = useState(true);
  const [activeEntity, setActiveEntity] = useState("contact");
  const [, setVersion] = useState(0);

  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState(() => S().customFields.TYPES[0] || "text");
  const [newRequired, setNewRequired] = useState(false);
  const [newOptions, setNewOptions] = useState("");
  const [newHelp, setNewHelp] = useState("");
  const [adding, setAdding] = useState(false);

  const refresh = useCallback(async () => {
    await S().ensureLoaded(["customFieldValues"]);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      await S().ensureLoaded(["customFieldValues"]);
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (loading) return <LoadingState label={t("custom fields")} />;

  const entities = S().customFields.ENTITIES;
  const defs = S().customFields.definitionsFor(activeEntity);
  const showOptionsInput = newType === "select" || newType === "multiselect";

  async function handleAddField() {
    const labelEl = document.getElementById("cfNewLabel");
    const typeEl = document.getElementById("cfNewType");
    const label = (labelEl ? labelEl.value : newLabel).trim();
    const fieldType = typeEl ? typeEl.value : newType;
    if (!label) {
      window.App.app.toast(t("Enter a name for the field."), "danger");
      return;
    }
    setAdding(true);
    const options = newOptions.split("\n").map((s) => s.trim()).filter(Boolean);
    try {
      const field = await S().customFields.define(activeEntity, {
        label,
        type: fieldType,
        required: newRequired,
        helpText: newHelp.trim(),
        options,
      });
      if (!field) {
        window.App.app.toast(
          t("Could not add field — that name may already be in use, or options are missing for a dropdown type."),
          "danger",
        );
        setAdding(false);
        return;
      }
      window.App.app.toast(
        window.App.i18n.text`Added "${window.App.i18n.value(() => field.label)}" to ${window.App.i18n.value(() => ENTITY_LABELS[activeEntity])}.`,
        "success",
      );
      if (labelEl) labelEl.value = "";
      setNewLabel("");
      setNewRequired(false);
      setNewOptions("");
      setNewHelp("");
      await refresh();
    } catch (err) {
      window.App.app.toast(t("Could not add field: ") + err.message, "danger");
    } finally {
      setAdding(false);
    }
  }

  async function handleMove(id, dir) {
    const ids = defs.map((f) => f.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      const ok = await S().customFields.reorder(activeEntity, ids);
      if (!ok) {
        window.App.app.toast(t("Could not reorder fields."), "danger");
        return;
      }
      await refresh();
    } catch (err) {
      window.App.app.toast(t("Could not reorder fields: ") + err.message, "danger");
    }
  }

  async function handleToggle(field) {
    try {
      const ok = await S().customFields.setActive(field.id, field.active === false);
      if (!ok) {
        window.App.app.toast(t("Could not update field."), "danger");
        return;
      }
      await refresh();
    } catch (err) {
      window.App.app.toast(t("Could not update field: ") + err.message, "danger");
    }
  }

  function handleDelete(field) {
    const usage = countValuesSync(field.id);
    window.App.app.confirmDialog(
      {
        title: t("Delete this custom field?"),
        message:
          usage > 0
            ? `"${field.label}" has data recorded on ${usage} record${usage === 1 ? "" : "s"}. Deleting it permanently removes that field and all ${usage} value${usage === 1 ? "" : "s"}. This cannot be undone.`
            : `"${field.label}" has no recorded data yet. This cannot be undone.`,
        okLabel: t("Delete field"),
        danger: true,
      },
      async () => {
        try {
          const ok = await S().customFields.deleteDefinition(field.id, { force: true });
          if (!ok) {
            window.App.app.toast(t("Could not delete field."), "danger");
            return;
          }
          window.App.app.toast(t("Field deleted."), "success");
          await refresh();
        } catch (err) {
          window.App.app.toast(t("Could not delete field: ") + err.message, "danger");
        }
      },
    );
  }

  async function handleRename(fieldId, newName) {
    try {
      const ok = await S().customFields.update(fieldId, { label: newName });
      if (ok) window.App.app.toast(t("Field renamed."), "success");
      else window.App.app.toast(t("Could not rename field."), "danger");
    } catch (err) {
      window.App.app.toast(t("Could not rename field: ") + err.message, "danger");
    }
    await refresh();
  }

  async function handleAddOption(fieldId, label) {
    try {
      const ok = await S().customFields.addOption(fieldId, label);
      if (!ok) {
        window.App.app.toast(t("Could not add option — it may already exist."), "danger");
        return false;
      }
      await refresh();
      return true;
    } catch (err) {
      window.App.app.toast(t("Could not add option: ") + err.message, "danger");
      return false;
    }
  }

  async function handleDeleteOption(fieldId, optionId) {
    const usage = countOptionUsageSync(fieldId, optionId);
    if (usage > 0) {
      window.App.app.toast(
        window.App.i18n.text`Cannot delete: ${window.App.i18n.value(() => usage)} record(s) still use this option.`,
        "danger",
      );
      return;
    }
    try {
      const ok = await S().customFields.deleteOption(fieldId, optionId);
      if (!ok) {
        window.App.app.toast(t("Could not delete option."), "danger");
        return;
      }
      await refresh();
    } catch (err) {
      window.App.app.toast(t("Could not delete option: ") + err.message, "danger");
    }
  }

  return (
    <Card title={t("Custom Fields")}>
      <p class="form-help" style={{ marginTop: 0 }}>
        {t(
          "Add your own fields to Contacts, Properties, Deals, or Tasks — things like Referral Fee, Property Type, or Lead Source. They show up on that record's form automatically. Deactivating a field hides it without losing any data already entered; deleting it permanently removes its recorded values too.",
        )}
      </p>

      <div style={{ display: "flex", gap: "6px", marginBottom: "14px", flexWrap: "wrap" }}>
        {entities.map((e) => (
          <button
            key={e}
            type="button"
            class={`btn btn-sm ${e === activeEntity ? "btn-primary" : ""}`}
            data-cf-tab={e}
            onClick={() => setActiveEntity(e)}
          >
            {t(ENTITY_LABELS[e])}
          </button>
        ))}
      </div>

      <div>
        {defs.length ? (
          defs.map((f, i) => (
            <FieldRow
              key={f.id}
              field={f}
              index={i}
              total={defs.length}
              activeEntity={activeEntity}
              onMove={handleMove}
              onToggle={handleToggle}
              onDelete={handleDelete}
              onRename={handleRename}
              onAddOption={handleAddOption}
              onDeleteOption={handleDeleteOption}
            />
          ))
        ) : (
          <p class="form-help">
            {t("No custom fields on")} {t(ENTITY_LABELS[activeEntity])} {t("yet. Add one below.")}
          </p>
        )}
      </div>

      <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "16px 0" }} />

      <div class="form-grid">
        <label class="field">
          <span>{t("Field Name")}</span>
          <input
            id="cfNewLabel"
            defaultValue={newLabel}
            onInput={(e) => setNewLabel(e.target.value)}
            placeholder={t("e.g. Referral Fee")}
          />
        </label>
        <label class="field">
          <span>{t("Type")}</span>
          <select id="cfNewType" value={newType} onChange={(e) => setNewType(e.target.value)}>
            {S().customFields.TYPES.map((typeKey) => (
              <option key={typeKey} value={typeKey}>
                {TYPE_LABELS[typeKey]}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          <span>{t("Required?")}</span>
          <select
            value={newRequired ? "1" : ""}
            onChange={(e) => setNewRequired(e.target.value === "1")}
          >
            <option value="">{t("Optional")}</option>
            <option value="1">{t("Required")}</option>
          </select>
        </label>
      </div>

      {showOptionsInput && (
        <div class="form-grid">
          <label class="field full">
            <span>{t("Options (one per line)")}</span>
            <textarea
              rows={3}
              value={newOptions}
              onInput={(e) => setNewOptions(e.target.value)}
              placeholder={"e.g.\nCondo\nSingle Family\nTownhouse"}
            />
          </label>
        </div>
      )}

      <label class="field">
        <span>{t("Help text (optional)")}</span>
        <input
          value={newHelp}
          onInput={(e) => setNewHelp(e.target.value)}
          placeholder={t("Shown under the field on the form")}
        />
      </label>

      <button
        id="cfAddBtn"
        type="button"
        class="btn btn-primary"
        disabled={adding}
        onClick={handleAddField}
        style={{ marginTop: "8px" }}
      >
        + {t("Add Field to")} {t(ENTITY_LABELS[activeEntity])}
      </button>
    </Card>
  );
}

function render(root) {
  if (!root) return;
  mountPage(root, <CustomFieldsSettingsPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.customFieldsSettings = { render };
