import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, EmptyState, LoadingState } from "../components/index.js";

const AREAS = [
  { key: "contacts",   get label() { return window.App.i18n.t("Contacts and leads"); } },
  { key: "deals",      get label() { return window.App.i18n.t("Deals"); } },
  { key: "work",       get label() { return window.App.i18n.t("Tasks and activities"); } },
  { key: "properties", get label() { return window.App.i18n.t("Properties"); } },
  { key: "finance",    get label() { return window.App.i18n.t("Income and expenses"); } },
  { key: "goals",      get label() { return window.App.i18n.t("Goals"); } },
];

const SCOPES = [
  { value: "none", get label() { return window.App.i18n.t("Nothing"); } },
  { value: "own",  get label() { return window.App.i18n.t("Only their own"); } },
  { value: "all",  get label() { return window.App.i18n.t("Everything in the team"); } },
];
const SCOPE_RANK = { none: 0, own: 1, all: 2 };

const ACTIONS = [
  { key: "view",   get label() { return window.App.i18n.t("Can see"); } },
  { key: "edit",   get label() { return window.App.i18n.t("Can change"); } },
  { key: "delete", get label() { return window.App.i18n.t("Can delete"); } },
];

const FLAGS = [
  { key: "contacts_assign",            get label() { return window.App.i18n.t("Give leads to other people"); } },
  { key: "unassigned_view",            get label() { return window.App.i18n.t("See leads nobody owns yet"); } },
  { key: "unassigned_claim",           get label() { return window.App.i18n.t("Claim a lead nobody owns"); } },
  { key: "templates_manage_shared",    get label() { return window.App.i18n.t("Change the team's shared email templates"); } },
  { key: "templates_create_personal",  get label() { return window.App.i18n.t("Make their own email templates"); } },
  { key: "automation_manage_shared",   get label() { return window.App.i18n.t("Change the team's shared automations"); } },
  { key: "automation_create_personal", get label() { return window.App.i18n.t("Make their own automations"); } },
  { key: "imports_file",               get label() { return window.App.i18n.t("Import leads from a file"); } },
  { key: "integrations_manage",        get label() { return window.App.i18n.t("Connect Google Sheets and other services"); } },
  { key: "team_manage",                get label() { return window.App.i18n.t("Manage the team (invite, remove, change roles)"); } },
];

const SETTINGS_LEVELS = [
  { value: "none", get label() { return window.App.i18n.t("Not at all"); } },
  { value: "view", get label() { return window.App.i18n.t("Can look"); } },
  { value: "edit", get label() { return window.App.i18n.t("Can change"); } },
];
const SETTINGS_RANK = { none: 0, view: 1, edit: 2 };

function preset(role) {
  const all = (del) => ({ view: "all", edit: "all", delete: del, create: true });
  if (role === "admin") {
    return {
      contacts: all("all"), deals: all("all"), work: all("all"),
      properties: all("all"), finance: all("all"), goals: all("all"),
      contacts_assign: true, unassigned_view: true, unassigned_claim: true,
      templates_manage_shared: true, templates_create_personal: true,
      automation_manage_shared: true, automation_create_personal: true,
      imports_file: true, integrations_manage: true, team_manage: true,
      settings: "edit",
    };
  }
  return {
    contacts:   { view: "own",  edit: "own",  delete: "none", create: true },
    deals:      { view: "own",  edit: "own",  delete: "none", create: true },
    work:       { view: "own",  edit: "own",  delete: "own",  create: true },
    properties: { view: "all",  edit: "own",  delete: "own",  create: true },
    finance:    { view: "none", edit: "none", delete: "none", create: false },
    goals:      { view: "own",  edit: "own",  delete: "own",  create: true },
    contacts_assign: false, unassigned_view: false, unassigned_claim: false,
    templates_manage_shared: false, templates_create_personal: true,
    automation_manage_shared: false, automation_create_personal: true,
    imports_file: true, integrations_manage: false, team_manage: false,
    settings: "none",
  };
}

function has(obj, key) {
  return Boolean(obj && Object.prototype.hasOwnProperty.call(obj, key));
}

function mergeOverrides(template, overrides) {
  const out = Object.assign({}, template || {});
  const o = overrides && typeof overrides === "object" ? overrides : {};
  Object.keys(o).forEach((key) => {
    const incoming = o[key];
    const current = out[key];
    if (
      incoming && typeof incoming === "object" && !Array.isArray(incoming) &&
      current && typeof current === "object" && !Array.isArray(current)
    ) {
      out[key] = Object.assign({}, current, incoming);
    } else {
      out[key] = incoming;
    }
  });
  return out;
}

function areaOf(perms, key) {
  const a = has(perms, key) ? perms[key] : null;
  return a && typeof a === "object" ? a : { view: "none", edit: "none", delete: "none", create: false };
}

function scopeOf(perms, areaKey, action) {
  const v = areaOf(perms, areaKey)[action];
  return v === "own" || v === "all" ? v : "none";
}

function refusalText(err) {
  const msg = err && err.message ? String(err.message) : "";
  const m = /cannot raise your own permissions:\s*(.+)$/i.exec(msg);
  if (m) return `You cannot give away more than you have: ${m[1]}`;
  if (/permission|not authenticated/i.test(msg)) return "Only an owner or admin can change this.";
  return "Could not save. Please try again.";
}

function myScope(areaKey, action) {
  const W = window.App.workspace;
  return W.isOwner() ? "all" : scopeOf(W.permissions() || {}, areaKey, action);
}
function myFlag(key) {
  const W = window.App.workspace;
  return W.isOwner() ? true : W.can(key);
}
function mySettings() {
  const W = window.App.workspace;
  return W.isOwner() ? "edit" : W.settingsLevel();
}

function readPermissionsFromDom(root, basePerms) {
  const out = Object.assign({}, basePerms);
  if (!root) return out;
  AREAS.forEach((area) => {
    const areaObj = Object.assign({}, areaOf(basePerms, area.key));
    ACTIONS.forEach((action) => {
      const sel = root.querySelector(`select[data-area="${area.key}"][data-action="${action.key}"]`);
      if (sel) areaObj[action.key] = sel.value;
    });
    const cr = root.querySelector(`input[data-perm-create][data-area="${area.key}"]`);
    if (cr) areaObj.create = cr.checked;
    out[area.key] = areaObj;
  });
  FLAGS.forEach((f) => {
    const cb = root.querySelector(`input[data-perm-flag][data-flag="${f.key}"]`);
    if (cb) out[f.key] = cb.checked;
  });
  const setSel = root.querySelector("select[data-perm-settings]");
  if (setSel) out.settings = setSel.value;
  return out;
}

function PermissionsEditor({ perms, onChange, scopeTag }) {
  const { t } = useI18n();
  const W = window.App.workspace;

  function setAreaAction(areaKey, actionKey, val) {
    const next = Object.assign({}, perms);
    next[areaKey] = Object.assign({}, areaOf(perms, areaKey), { [actionKey]: val });
    onChange(next);
  }

  function setAreaCreate(areaKey, checked) {
    const next = Object.assign({}, perms);
    next[areaKey] = Object.assign({}, areaOf(perms, areaKey), { create: checked });
    onChange(next);
  }

  function setFlag(flagKey, checked) {
    onChange(Object.assign({}, perms, { [flagKey]: checked }));
  }

  const settingsNow = perms.settings === "view" || perms.settings === "edit" ? perms.settings : "none";
  const settingsCeiling = SETTINGS_RANK[mySettings()];

  return (
    <>
      <div class="table-wrap">
        <table class="tbl tbl-responsive">
          <thead>
            <tr>
              <th>{t("Area")}</th>
              {ACTIONS.map((a) => <th key={a.key}>{a.label}</th>)}
              <th>{t("Can add new")}</th>
            </tr>
          </thead>
          <tbody>
            {AREAS.map((area) => {
              const canCreate = areaOf(perms, area.key).create === true;
              const createCeiling = myScope(area.key, "edit") !== "none" || W.isOwner();
              return (
                <tr key={area.key}>
                  <td data-label={t("Area")} class="primary-cell">
                    <strong>{area.label}</strong>
                  </td>
                  {ACTIONS.map((action) => {
                    const current = scopeOf(perms, area.key, action.key);
                    const ceiling = SCOPE_RANK[myScope(area.key, action.key)];
                    return (
                      <td key={action.key} data-label={action.label}>
                        <select
                          data-perm-scope={scopeTag}
                          data-area={area.key}
                          data-action={action.key}
                          value={current}
                          onChange={(e) => setAreaAction(area.key, action.key, e.target.value)}
                          aria-label={`${action.label} — ${area.label}`}
                        >
                          {SCOPES.map((sc) => {
                            const over = SCOPE_RANK[sc.value] > ceiling;
                            return (
                              <option key={sc.value} value={sc.value} disabled={over}>
                                {sc.label}
                                {over ? t(" (above your level)") : ""}
                              </option>
                            );
                          })}
                        </select>
                      </td>
                    );
                  })}
                  <td data-label={t("Can add new")}>
                    <label class="toggle-switch" title={canCreate ? t("Yes") : t("No")}>
                      <input
                        type="checkbox"
                        data-perm-create={scopeTag}
                        data-area={area.key}
                        checked={canCreate}
                        disabled={!createCeiling}
                        onChange={(e) => setAreaCreate(area.key, e.target.checked)}
                        aria-label={`${t("Can add new")} ${area.label}`}
                      />
                      <span class="toggle-track" />
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ padding: "14px 16px 0" }}>
        {FLAGS.map((f) => {
          const on = perms[f.key] === true;
          const allowed = myFlag(f.key);
          return (
            <div key={f.key} class="split-row">
              <div class="split-row-main">
                <div class="split-row-label">
                  <strong>{f.label}</strong>
                  {!allowed && (
                    <div class="form-help">{t("You do not have this yourself, so you cannot give it.")}</div>
                  )}
                </div>
              </div>
              <label class="toggle-switch" title={on ? t("Yes") : t("No")}>
                <input
                  type="checkbox"
                  data-perm-flag={scopeTag}
                  data-flag={f.key}
                  checked={on}
                  disabled={!allowed}
                  onChange={(e) => setFlag(f.key, e.target.checked)}
                  aria-label={f.label}
                />
                <span class="toggle-track" />
              </label>
            </div>
          );
        })}
      </div>

      <div style={{ padding: "14px 16px 0" }}>
        <label class="field" style={{ maxWidth: "320px" }}>
          <span>{t("Workspace settings")}</span>
          <select
            data-perm-settings={scopeTag}
            value={settingsNow}
            onChange={(e) => onChange(Object.assign({}, perms, { settings: e.target.value }))}
            aria-label={t("Workspace settings")}
          >
            {SETTINGS_LEVELS.map((lvl) => {
              const over = SETTINGS_RANK[lvl.value] > settingsCeiling;
              return (
                <option key={lvl.value} value={lvl.value} disabled={over}>
                  {lvl.label}
                  {over ? t(" (above your level)") : ""}
                </option>
              );
            })}
          </select>
        </label>
      </div>
    </>
  );
}

function RoleCard({ role, stored, onSaved }) {
  const { t } = useI18n();
  const label = role === "admin" ? "Admins" : "Agents";
  const initialPerms = has(stored, role) && stored[role] ? stored[role] : preset(role);
  const custom = has(stored, role) && Boolean(stored[role]);

  const [perms, setPerms] = useState(initialPerms);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cardRef = useRef(null);

  useEffect(() => {
    setPerms(has(stored, role) && stored[role] ? stored[role] : preset(role));
    setError("");
  }, [stored, role]);

  async function handleSave() {
    const latest = readPermissionsFromDom(cardRef.current, perms);
    setError("");
    setSaving(true);
    try {
      await window.App.store.team.setRolePermissions(role, latest);
      window.App.app.toast(`${t("Saved. ")}${label}${t(" updated.")}`, "success");
      await onSaved();
    } catch (e) {
      setError(refusalText(e));
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    window.App.app.confirmDialog(
      {
        title: `Put ${role === "admin" ? "admins" : "agents"} back to default?`,
        message: t("Everybody on this role goes back to what the app ships with. Exceptions set for one person are not touched."),
        okLabel: t("Put back to default"),
      },
      async () => {
        setError("");
        try {
          await window.App.store.team.setRolePermissions(role, preset(role));
          window.App.app.toast(t("Put back to default."), "success");
          await onSaved();
        } catch (e) {
          setError(refusalText(e));
        }
      },
    );
  }

  return (
    <section class="card" data-card={`role-${role}`} ref={cardRef}>
      <div class="card-header">
        <div class="card-title">
          {t(label)}{" "}
          {custom ? (
            <span class="badge badge-info">{t("Changed")}</span>
          ) : (
            <span class="badge badge-neutral">{t("Default")}</span>
          )}
        </div>
      </div>
      <div class="card-body zero">
        <p class="form-help" style={{ padding: "12px 16px 0" }}>
          {role === "admin"
            ? t("Admins help run the team. This applies to every admin without an exception of their own.")
            : t("Agents work their own leads. This applies to every agent without an exception of their own.")}
        </p>
        <PermissionsEditor perms={perms} onChange={setPerms} scopeTag={`role-${role}`} />
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", padding: "16px" }}>
          <button type="button" class="btn btn-primary" data-save-role={role} disabled={saving} onClick={handleSave}>
            Save {label.toLowerCase()}
          </button>
          <button type="button" class="btn" data-default-role={role} disabled={saving} onClick={handleReset}>
            {t("Put back to default")}
          </button>
        </div>
        <div class="field-error-hint" role="alert" data-role-error={role} hidden={!error} style={{ padding: "0 16px 16px" }}>
          {error}
        </div>
      </div>
    </section>
  );
}

function PersonCard({ member, stored }) {
  const { t } = useI18n();
  const name = (member.name && String(member.name).trim()) || member.email || "This person";
  const template = has(stored, member.role) && stored[member.role] ? stored[member.role] : preset(member.role);
  const overrides =
    member.permission_overrides && typeof member.permission_overrides === "object"
      ? member.permission_overrides
      : {};
  const hasAny = Object.keys(overrides).length > 0;
  const roleWord = member.role === "admin" ? t("admin") : t("agent");

  const [perms, setPerms] = useState(() => mergeOverrides(template, overrides));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const cardRef = useRef(null);

  async function handleSave() {
    const latest = readPermissionsFromDom(cardRef.current, perms);
    setError("");
    setSaving(true);
    try {
      await window.App.store.team.setMemberPermissions(member.member_id, latest);
      window.App.app.toast(t("Saved for this person."), "success");
      window.App.app.navigate("/settings/team-access");
    } catch (e) {
      setError(refusalText(e));
      setSaving(false);
    }
  }

  function handleReset() {
    window.App.app.confirmDialog(
      {
        title: t("Put them back on their role?"),
        message: t("Their exceptions are cleared. From then on they get whatever their role gets."),
        okLabel: t("Put back on the role"),
      },
      async () => {
        setError("");
        try {
          await window.App.store.team.resetMemberPermissions(member.member_id);
          window.App.app.toast(t("They are back on their role."), "success");
          window.App.app.navigate("/settings/team-access");
        } catch (e) {
          setError(refusalText(e));
        }
      },
    );
  }

  return (
    <section class="card" data-card="person" ref={cardRef}>
      <div class="card-header">
        <div class="card-title">Just for {name}</div>
        <button
          type="button"
          class="btn btn-sm"
          onClick={() => window.App.app.navigate("/settings/team-access")}
        >
          {t("Back to the team")}
        </button>
      </div>
      <div class="card-body zero">
        <p class="form-help" style={{ padding: "12px 16px 0" }}>
          {name} is {member.role === "admin" ? t("an admin") : t("an agent")}.{" "}
          {hasAny
            ? `This is what they can do today: their ${roleWord} role, with the exceptions already set for them. Saving replaces those exceptions with whatever is below.`
            : `This starts from what that role can do. Change anything below and save to make it an exception for ${name} alone.`}
        </p>
        {hasAny && (
          <p class="form-help" style={{ padding: "6px 16px 0" }}>
            <span class="badge badge-info">{t("Custom permissions")}</span> They are not on the plain {roleWord} role.
          </p>
        )}
        <PermissionsEditor perms={perms} onChange={setPerms} scopeTag="member" />
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", padding: "16px" }}>
          <button type="button" id="savePerson" class="btn btn-primary" disabled={saving} onClick={handleSave}>
            Save for {name}
          </button>
          <button type="button" id="resetPerson" class="btn" disabled={saving} onClick={handleReset}>
            Put back on the {roleWord} role
          </button>
        </div>
        {error && (
          <div class="field-error-hint" role="alert" style={{ padding: "0 16px 16px" }}>
            {error}
          </div>
        )}
      </div>
    </section>
  );
}

function PeopleCard({ members }) {
  const { t } = useI18n();
  const others = members.filter((m) => m.is_self !== true && m.role !== "owner");
  const [picked, setPicked] = useState(others[0]?.member_id || "");

  if (!others.length) return null;

  return (
    <Card title={t("An exception for one person")}>
      <p class="form-help">
        {t("Most teams never need this. It is here for the one person who needs a little more, or a little less, than their role.")}
      </p>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "flex-end" }}>
        <label class="field" style={{ margin: 0, minWidth: "240px" }}>
          <span>{t("Person")}</span>
          <select id="personPick" value={picked} onChange={(e) => setPicked(e.target.value)}>
            {others.map((m) => {
              const displayName = (m.name && String(m.name).trim()) || m.email || t("Member");
              const roleLabel = m.role === "admin" ? t("Admin") : t("Agent");
              return (
                <option key={m.member_id} value={m.member_id}>
                  {displayName} — {roleLabel}
                </option>
              );
            })}
          </select>
        </label>
        <button
          type="button"
          id="personPickBtn"
          class="btn"
          onClick={() => {
            if (!picked) return;
            window.App.app.navigate(`/settings/team-permissions?member=${encodeURIComponent(picked)}`);
          }}
        >
          {t("Set an exception")}
        </button>
      </div>
    </Card>
  );
}

function TeamPermissionsPage({ memberId }) {
  const { t } = useI18n();
  const W = () => window.App.workspace;
  const S = () => window.App.store;

  const [status, setStatus] = useState("loading"); // loading | ready | error | denied | team_off
  const [stored, setStored] = useState({});
  const [members, setMembers] = useState([]);

  const loadData = useCallback(async () => {
    setStatus("loading");
    try {
      await W().load();
    } catch {
      setStatus("error");
      return;
    }
    if (!W().can("team_manage")) {
      setStatus("denied");
      return;
    }
    if (window.App.customization && !window.App.customization.isTeamMode()) {
      setStatus("team_off");
      return;
    }
    try {
      const [tpl, mRes] = await Promise.all([S().team.rolePermissions(), S().team.listMembers()]);
      setStored(tpl || {});
      setMembers(mRes && mRes.outcome === "ok" ? (mRes.members || []).filter((m) => m.status === "active") : []);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, memberId]);

  const head = (
    <div class="settings-category-head">
      <div class="settings-category-title">{t("What people can do")}</div>
      <p class="form-help">
        {t("Set it once for a role, or make an exception for one person. Changes apply the next time they load a page.")}
      </p>
    </div>
  );

  if (status === "loading") return <LoadingState label={t("permissions")} />;

  if (status === "denied") {
    return (
      <div>
        {head}
        <Card>
          <EmptyState
            title={t("You cannot change what people can do")}
            description={t("Ask an owner or admin.")}
          />
        </Card>
      </div>
    );
  }

  if (status === "team_off") {
    return (
      <div>
        {head}
        <Card>
          <EmptyState
            title={t("Team features are off")}
            description={t("Turn them on in Team & Access first, then come back to set what each role can do.")}
          >
            <button
              type="button"
              id="goTeamAccess"
              class="btn btn-primary"
              onClick={() => window.App.app.navigate("/settings/team-access")}
            >
              {t("Open Team & Access")}
            </button>
          </EmptyState>
        </Card>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div>
        {head}
        <Card>
          <div class="empty-state" role="alert">
            <div class="empty-title">{t("Permissions could not load.")}</div>
            <button type="button" class="btn btn-primary" onClick={loadData}>
              {t("Retry")}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const target = memberId ? members.find((m) => m.member_id === memberId) : null;

  return (
    <div>
      {head}
      {!W().isOwner() && (
        <div class="release-callout">
          <strong>{t("You can only give away what you have.")}</strong>{" "}
          {t("Anything above your own level is greyed out here, because the server would refuse it.")}
        </div>
      )}
      {target && <PersonCard member={target} stored={stored} />}
      <RoleCard role="admin" stored={stored} onSaved={loadData} />
      <RoleCard role="agent" stored={stored} onSaved={loadData} />
      {!target && <PeopleCard members={members} />}
    </div>
  );
}

function render(pane, memberId) {
  if (!pane) return;
  mountPage(pane, <TeamPermissionsPage memberId={memberId || null} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.teamPermissions = {
  render,
  preset,
  refusalText,
  mergeOverrides,
};
