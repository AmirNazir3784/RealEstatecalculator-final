import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { mountPage, openPreactModal } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, EmptyState, LoadingState } from "../components/index.js";

const ROLE_LABEL = { owner: "Owner", admin: "Admin", agent: "Agent" };
const ROLE_BADGE = { owner: "badge-success", admin: "badge-info", agent: "badge-neutral" };

const INVITE_STATE = {
  pending:  { get label() { return window.App.i18n.t("Waiting to be accepted"); }, cls: "badge-info" },
  accepted: { get label() { return window.App.i18n.t("Joined"); }, cls: "badge-success" },
  revoked:  { get label() { return window.App.i18n.t("Cancelled"); }, cls: "badge-neutral" },
  expired:  { get label() { return window.App.i18n.t("Expired"); }, cls: "badge-warning" },
};

const MAILBOX_PROVIDERS = [
  { id: "gmail", label: "Gmail", opening: "Opening Google sign-in\u2026" },
  { id: "microsoft", label: "Outlook", opening: "Opening Microsoft sign-in\u2026" },
];

function lookup(map, key) {
  if (typeof key !== "string") return null;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

function roleLabel(role) {
  return lookup(ROLE_LABEL, role) || "Member";
}

function RoleBadge({ role }) {
  return (
    <span class={`badge ${lookup(ROLE_BADGE, role) || "badge-neutral"}`}>
      {roleLabel(role)}
    </span>
  );
}

function InviteBadge({ status }) {
  const meta = lookup(INVITE_STATE, status) || {
    get label() { return window.App.i18n.t("Unknown"); },
    cls: "badge-neutral",
  };
  return <span class={`badge ${meta.cls}`}>{meta.label}</span>;
}

function daysFromNow(iso) {
  if (!iso) return null;
  const then = new Date(iso);
  if (isNaN(then.getTime())) return null;
  return Math.round((then.getTime() - Date.now()) / 86400000);
}

function expiryText(inv) {
  if (inv.status === "accepted") return "Accepted";
  if (inv.status === "revoked") return "Cancelled";
  const d = daysFromNow(inv.expires_at);
  if (d === null) return "";
  if (inv.status === "expired" || d < 0) return "Expired";
  if (d === 0) return "Expires today";
  return `Expires in ${d}${d === 1 ? " day" : " days"}`;
}

function hasOverrides(m) {
  const o = m && m.permission_overrides;
  return Boolean(o && typeof o === "object" && Object.keys(o).length > 0);
}

function memberName(m) {
  return (m.name && String(m.name).trim()) || m.email || "Someone";
}

function teamModeError(err) {
  const msg = err && (err.message || err.code) ? String(err.message || err.code) : "";
  if (/team_mode_has_members/.test(msg)) return "Remove other members before turning Team mode off.";
  return `Could not save: ${msg || "please try again."}`;
}

function joinUrl(token) {
  const loc = typeof window !== "undefined" && window.location ? window.location : { origin: "", pathname: "" };
  const base = (loc.origin || "") + (loc.pathname || "");
  return `${base}#/join?token=${encodeURIComponent(token)}`;
}

function roleChangeMessage(out) {
  if (!out) return "Could not change the role.";
  if (out.outcome === "exceeds_your_permissions") {
    return `You cannot give somebody more than you have yourself${out.reason ? ` (${out.reason}).` : "."}`;
  }
  if (out.outcome === "cannot_change_owner") return "The owner's role is changed by handing over the workspace.";
  if (out.outcome === "not_active" || out.outcome === "not_found") return "That person is no longer in this workspace.";
  if (out.outcome === "unchanged") return "They already have that role.";
  return "Could not change the role.";
}

function serverRefusal(err, fallback) {
  const msg = err && err.message ? String(err.message) : "";
  if (/permission|not authenticated|only the workspace owner/i.test(msg)) return fallback;
  return fallback;
}

function maskEmail(email) {
  if (typeof email !== "string" || !email) return "";
  const at = email.indexOf("@");
  if (at <= 1) return email;
  return `${email.slice(0, 1)}***${email.slice(at)}`;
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

function readSharedMailboxNotice() {
  try {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("mailbox");
    if (outcome !== "connected" && outcome !== "error") return null;
    if (params.get("kind") !== "shared") return null;
    const notice = {
      outcome,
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

async function copyText(text, input) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through
  }
  try {
    if (input) {
      input.focus();
      input.select();
    }
    if (document.execCommand && document.execCommand("copy")) return true;
  } catch {
    // ignore
  }
  if (input) {
    try {
      input.focus();
      input.select();
    } catch {
      // ignore
    }
  }
  return false;
}

/* ─── Delete Team Modal ──────────────────────────────────────────────────────── */
function DeleteTeamModalBody({ handle }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  async function confirmDelete() {
    const val = inputRef.current ? inputRef.current.value : typed;
    setTyped(val);
    if (!val.trim()) {
      setError(t("Type the workspace name to confirm."));
      if (inputRef.current) inputRef.current.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const out = await window.App.store.team.deleteTeam(val);
      if (out && out.outcome === "deleted") {
        handle.close();
        window.App.app.toast(t("The team was deleted. This is your own workspace now."), "success");
        window.App.app.navigate("/dashboard");
        return;
      }
      setBusy(false);
      if (out && out.outcome === "other_members_present") {
        setError(
          `Remove the other ${out.active_members} ${out.active_members === 1 ? "person" : "people"} first.`,
        );
      } else if (out && out.outcome === "name_mismatch") {
        setError(t("That name did not match."));
      } else {
        setError(t("Could not delete the team."));
      }
    } catch {
      setBusy(false);
      setError(t("Only the owner can delete a team."));
    }
  }

  return (
    <>
      <div class="modal-body">
        <p>
          {t(
            "Everything in this workspace is deleted: every contact, deal, property, task, and the record of what the team did. It cannot be brought back.",
          )}
        </p>
        <label class="field">
          <span>{t("Type the workspace name to confirm")}</span>
          <input
            ref={inputRef}
            id="deleteConfirmName"
            type="text"
            value={typed}
            autoComplete="off"
            placeholder={t("Workspace name")}
            onInput={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                confirmDelete();
              }
            }}
          />
        </label>
        <p class="form-help">{t("Type it exactly, including capital letters.")}</p>
        {error && (
          <div id="deleteError" class="field-error-hint visible" role="alert">
            {error}
          </div>
        )}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" onClick={() => handle.close()}>
          {t("Keep this team")}
        </button>
        <button type="button" class="btn btn-danger" data-role="ok" disabled={busy} onClick={confirmDelete}>
          {t("Delete for good")}
        </button>
      </div>
    </>
  );
}

/* ─── Shared Mailbox Section ─────────────────────────────────────────────────── */
function SharedMailboxSection() {
  const { t } = useI18n();
  const S = () => window.App.store;

  const [notice] = useState(() => readSharedMailboxNotice());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [policyMode, setPolicyMode] = useState("members_own");
  const [status, setStatus] = useState({ text: "", kind: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await S().mailbox.status();
      setData(res);
      setPolicyMode(res?.policy?.mode || "members_own");
      setError("");
    } catch (err) {
      setError((err && err.message) || "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function connect(provider) {
    if (busy) return;
    const meta = MAILBOX_PROVIDERS.find((pm) => pm.id === provider) || MAILBOX_PROVIDERS[0];
    setBusy(true);
    setStatus({ text: t(meta.opening), kind: "" });
    try {
      const { authUrl } = await S().mailbox.start("shared", provider);
      window.location.assign(authUrl);
    } catch (err) {
      const msg = friendlyMailboxError(err);
      setStatus({ text: msg, kind: "error" });
      window.App.app.toast(msg, "danger");
      setBusy(false);
    }
  }

  function disconnect(provider) {
    window.App.app.confirmDialog(
      {
        title: t("Disconnect this mailbox?"),
        message: t("Follow-up emails will no longer be sent from this mailbox. You can reconnect at any time."),
        okLabel: t("Disconnect"),
      },
      async () => {
        setBusy(true);
        try {
          await S().mailbox.disconnect("shared", provider);
          window.App.app.toast(t("Mailbox disconnected."), "success");
          await load();
        } catch (err) {
          const msg = friendlyMailboxError(err);
          setStatus({ text: msg, kind: "error" });
          window.App.app.toast(msg, "danger");
        } finally {
          setBusy(false);
        }
      },
    );
  }

  async function savePolicy() {
    if (busy) return;
    setBusy(true);
    setStatus({ text: t("Saving\u2026"), kind: "" });
    try {
      const { mode } = await S().mailbox.setPolicy(policyMode);
      setPolicyMode(mode);
      setStatus({ text: t("Sending policy saved."), kind: "success" });
      window.App.app.toast(t("Sending policy saved."), "success");
    } catch (err) {
      const msg = friendlyMailboxError(err);
      setStatus({ text: msg, kind: "error" });
      window.App.app.toast(msg, "danger");
    } finally {
      setBusy(false);
    }
  }

  const hasShared = Boolean(data && (data.shared.gmail || data.shared.microsoft));
  const showShared = Boolean(data && (hasShared || data.canManageShared));

  return (
    <Card title={t("Shared mailbox")}>
      {loading ? (
        <LoadingState label={t("your mailbox connection")} />
      ) : error ? (
        <div class="empty-state" role="alert">
          <div class="empty-title">{t("Could not load your mailbox connection")}</div>
          <div class="empty-desc">{error}</div>
          <button type="button" class="btn btn-primary" onClick={load}>
            {t("Retry")}
          </button>
        </div>
      ) : data ? (
        <>
          {notice && (
            <div
              class={`release-callout${notice.outcome !== "connected" ? " release-callout-warning" : ""}`}
              style={{ marginBottom: "12px" }}
            >
              <p style={{ margin: 0 }}>
                {notice.outcome === "connected"
                  ? notice.provider === "microsoft"
                    ? t("The shared Outlook mailbox is connected.")
                    : t("The shared Gmail mailbox is connected.")
                  : notice.reason === "expired"
                    ? t("The connection link expired. Please try connecting again.")
                    : t("The mailbox connection did not complete. Please try connecting again.")}
              </p>
            </div>
          )}

          <p class="form-help" style={{ marginTop: 0 }}>
            {t("Optional. Used when a member has not connected their own mailbox.")}
          </p>

          {showShared && (
            <>
              <div class="team-mailbox-primary">
                {(() => {
                  const pm = MAILBOX_PROVIDERS[0];
                  const conn = data.shared[pm.id];
                  return (
                    <>
                      <div class="team-mailbox-main">
                        <strong>{pm.label}</strong>
                        <p class="form-help">
                          {conn
                            ? `${maskEmail(conn.email_address)} \u00b7 ${t("connected securely")}`
                            : t("Not connected yet.")}
                        </p>
                        {conn && conn.status !== "connected" && (
                          <p class="form-help" style={{ margin: 0 }}>
                            {t("This connection needs attention. Reconnect to keep sending from your mailbox.")}
                          </p>
                        )}
                      </div>
                      <div class="team-mailbox-actions">
                        {conn && conn.status === "connected" ? (
                          <span class="settings-v3-pill">{t("Connected")}</span>
                        ) : conn ? (
                          <span class="mailbox-status is-attention"><span class="dot" />{t("Needs attention")}</span>
                        ) : null}
                        {(!conn || conn.status !== "connected") && (
                          <button type="button" class="btn btn-primary" disabled={busy} onClick={() => connect(pm.id)}>
                            {t(conn ? "Reconnect Gmail" : "Connect Gmail")}
                          </button>
                        )}
                        {conn && (
                          <button type="button" class="btn btn-mailbox-disconnect" disabled={busy} onClick={() => disconnect(pm.id)}>
                            {t("Disconnect")}
                          </button>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>

              {(() => {
                const pm = MAILBOX_PROVIDERS[1];
                const conn = data.shared[pm.id];
                return (
                  <p class="form-help team-mailbox-secondary">
                    {conn
                      ? `${t("Outlook")}: ${maskEmail(conn.email_address)} \u00b7 ${conn.status === "connected" ? t("Connected") : t("Needs attention")} `
                      : `${t("Prefer Microsoft?")} `}
                    {(!conn || conn.status !== "connected") && (
                      <button type="button" class="team-text-link" disabled={busy} onClick={() => connect(pm.id)}>
                        {t(conn ? "Reconnect Outlook" : "Connect Outlook instead")}
                      </button>
                    )}
                    {conn && (
                      <>
                        {" "}
                        <button type="button" class="team-text-link" disabled={busy} onClick={() => disconnect(pm.id)}>
                          {t("Disconnect Outlook")}
                        </button>
                      </>
                    )}
                  </p>
                );
              })()}

              {data.canManageShared && (
                <div class="team-policy">
                  <h3 class="team-policy-title">{t("Sending policy")}</h3>
                  <label class="team-policy-option">
                    <input type="radio" name="tmMailboxPolicy" value="members_own" checked={policyMode === "members_own"} onChange={() => setPolicyMode("members_own")} />
                    <span>
                      <strong>{t("Each member's own mailbox")}</strong>
                      <span class="form-help">{t("Recommended \u2014 emails come from the person responsible for the contact.")}</span>
                    </span>
                  </label>
                  <label class="team-policy-option">
                    <input type="radio" name="tmMailboxPolicy" value="shared" checked={policyMode === "shared"} onChange={() => setPolicyMode("shared")} />
                    <span>
                      <strong>{t("Shared mailbox for everyone")}</strong>
                      <span class="form-help">{t("All emails come from the shared mailbox, whoever sends them.")}</span>
                    </span>
                  </label>
                  <div class="team-savebar">
                    <button type="button" class="btn btn-primary" disabled={busy} onClick={savePolicy}>
                      {t("Save changes")}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <p
            class={`profile-edit-message${status.kind ? ` ${status.kind}` : ""}`}
            aria-live="polite"
            role="status"
            style={{ marginTop: "10px" }}
          >
            {status.text}
          </p>
        </>
      ) : null}
    </Card>
  );
}

/* ─── Leave Team Card ────────────────────────────────────────────────────────── */
function LeaveTeamCard({ onChanged }) {
  const { t } = useI18n();
  const W = () => window.App.workspace;
  const [busy, setBusy] = useState(false);

  if (W().isOwner() || !W().id()) return null;

  function handleLeave() {
    window.App.app.confirmDialog(
      {
        title: t("Leave this team?"),
        message: t(
          "Your leads, deals and tasks stay with the team and become unassigned. Anything you made just for yourself — your templates, scripts, prompts and automations — goes to the owner. You get a fresh empty workspace of your own. You cannot undo this yourself.",
        ),
        okLabel: t("Leave this team"),
        danger: true,
      },
      async () => {
        setBusy(true);
        try {
          const out = await window.App.store.team.leave();
          if (out && out.outcome === "left") {
            window.App.app.toast(t("You have left the team. This is your own workspace now."), "success");
            window.App.app.navigate("/dashboard");
            return;
          }
          if (out && out.outcome === "owner_cannot_leave") {
            window.App.app.toast(t("Make somebody else the owner first, or delete the team."), "danger");
          } else if (out && out.outcome === "not_a_member") {
            window.App.app.toast(t("You are not in this team."), "info");
          } else {
            window.App.app.toast(t("Could not leave the team."), "danger");
          }
        } catch {
          window.App.app.toast(t("Could not leave the team."), "danger");
        }
        setBusy(false);
        await onChanged();
      },
    );
  }

  return (
    <Card title={t("Leave this team")}>
      <p class="form-help">
        {t("You keep your sign-in and get a workspace of your own. You lose access to this one.")}
      </p>
      <button type="button" id="leaveTeamBtn" class="btn btn-danger" disabled={busy} onClick={handleLeave}>
        {t("Leave this team")}
      </button>
    </Card>
  );
}

/* ─── TeamManagementPage ─────────────────────────────────────────────────────── */
function TeamManagementPage() {
  const { t } = useI18n();
  const W = () => window.App.workspace;
  const S = () => window.App.store;

  const [status, setStatus] = useState("loading"); // loading | error | denied | team_off | roster_error | ready
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [teamToggleBusy, setTeamToggleBusy] = useState(false);

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("agent");
  const [inviteError, setInviteError] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] = useState(null);
  const [copyState, setCopyState] = useState("");

  const inviteEmailRef = useRef(null);
  const inviteRoleRef = useRef(null);
  const inviteLinkRef = useRef(null);

  const loadAll = useCallback(async () => {
    setStatus("loading");
    try {
      await W().load();
      await S().ensureLoaded(["settings"]);
    } catch {
      setStatus("error");
      return;
    }

    if (!W().can("team_manage")) {
      setStatus("denied");
      return;
    }

    const teamOn = window.App.customization ? window.App.customization.isTeamMode() : false;
    if (!teamOn) {
      setStatus("team_off");
      return;
    }

    try {
      const [mRes, iRes] = await Promise.all([S().team.listMembers(), S().team.listInvitations()]);
      if (!mRes || mRes.outcome !== "ok" || !iRes || iRes.outcome !== "ok") {
        setStatus("roster_error");
        return;
      }
      setMembers(mRes.members || []);
      setInvitations(iRes.invitations || []);
      setStatus("ready");
    } catch {
      setStatus("roster_error");
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function toggleTeamMode(on) {
    setTeamToggleBusy(true);
    try {
      await S().settings.setTeamMode(on);
      window.App.app.refreshNav();
      window.App.app.toast(on ? t("Team features are on.") : t("Team features are off."), "success");
      await loadAll();
    } catch (err) {
      window.App.app.toast(teamModeError(err), "danger");
    } finally {
      setTeamToggleBusy(false);
    }
  }

  async function clearViewingAs() {
    try {
      await S().settings.update({ currentTeamMemberId: null });
      window.App.app.toast(t("Showing everything again."), "success");
      await loadAll();
    } catch (err) {
      window.App.app.toast(
        t("Could not save: ") + (err && err.message ? err.message : "please try again."),
        "danger",
      );
    }
  }

  async function changeRole(member, nextRole, selectEl) {
    try {
      const out = await S().team.changeRole(member.member_id, nextRole);
      if (out && out.outcome === "changed") {
        window.App.app.toast(t("Role changed."), "success");
        await loadAll();
        return;
      }
      if (selectEl) selectEl.value = member.role;
      window.App.app.toast(roleChangeMessage(out), "danger");
    } catch (err) {
      if (selectEl) selectEl.value = member.role;
      window.App.app.toast(serverRefusal(err, "Only an owner or admin can change roles."), "danger");
    }
    await loadAll();
  }

  function removeMember(member) {
    const name = memberName(member);
    window.App.app.confirmDialog(
      {
        title: `Remove ${name}?`,
        message: t(
          "They lose access to this workspace straight away. Their leads, deals and tasks stay here and become unassigned, and their name still shows on everything they worked on. You can invite them again later.",
        ),
        okLabel: t("Remove"),
        danger: true,
      },
      async () => {
        try {
          const out = await S().team.remove(member.member_id);
          if (out && out.outcome === "removed") {
            window.App.app.toast(`${name}${t(" was removed.")}`, "success");
          } else if (out && out.outcome === "cannot_remove_owner") {
            window.App.app.toast(t("Make somebody else the owner first."), "danger");
          } else if (out && out.outcome === "cannot_remove_self") {
            window.App.app.toast(t("Use Leave this team instead."), "danger");
          } else if (out && out.outcome === "already_removed") {
            window.App.app.toast(t("They had already been removed."), "info");
          } else if (out && out.outcome === "not_found") {
            window.App.app.toast(t("That person is no longer in this workspace."), "info");
          } else {
            window.App.app.toast(t("Could not remove them."), "danger");
          }
        } catch (err) {
          window.App.app.toast(serverRefusal(err, "Only an owner or admin can remove people."), "danger");
        }
        await loadAll();
      },
    );
  }

  function transferOwnership(member) {
    const name = memberName(member);
    window.App.app.confirmDialog(
      {
        title: `Make ${name} the owner?`,
        message: t(
          "They become the owner of this workspace and you become an admin. Only they can hand it back. This cannot be undone by you.",
        ),
        okLabel: t("Make owner"),
        danger: true,
      },
      async () => {
        try {
          const out = await S().team.transferOwnership(member.member_id);
          if (out && out.outcome === "transferred") {
            window.App.app.toast(`${name}${t(" is now the owner. You are an admin.")}`, "success");
          } else if (out && out.outcome === "target_not_active") {
            window.App.app.toast(t("That person is no longer in this workspace."), "danger");
          } else if (out && out.outcome === "already_owner") {
            window.App.app.toast(t("They are already the owner."), "info");
          } else if (out && out.outcome === "not_found") {
            window.App.app.toast(t("That person is no longer in this workspace."), "info");
          } else {
            window.App.app.toast(t("Could not hand over the workspace."), "danger");
          }
        } catch (err) {
          window.App.app.toast(serverRefusal(err, "Only the owner can hand over a workspace."), "danger");
        }
        await loadAll();
      },
    );
  }

  async function handleInvite() {
    setInviteError("");
    const email = (inviteEmailRef.current ? inviteEmailRef.current.value : inviteEmail).trim();
    const roleVal = inviteRoleRef.current ? inviteRoleRef.current.value : inviteRole;
    setInviteEmail(email);
    setInviteRole(roleVal);
    if (!email) {
      setInviteError(t("Enter their email address."));
      if (inviteEmailRef.current) inviteEmailRef.current.focus();
      return;
    }
    setInviting(true);
    try {
      const out = await S().team.invite(email, roleVal);
      if (out && out.outcome === "invited") {
        setInviteEmail("");
        setInviteResult(out);
        setCopyState("");
        try {
          const iRes = await S().team.listInvitations();
          if (iRes && iRes.outcome === "ok") setInvitations(iRes.invitations || []);
        } catch {
          // leave existing list
        }
        return;
      }
      if (out && out.outcome === "invalid_email") {
        setInviteError(t("That does not look like an email address."));
        if (inviteEmailRef.current) inviteEmailRef.current.focus();
      } else if (out && out.outcome === "already_a_member") {
        setInviteError(t("They are already in this workspace."));
      } else if (out && out.outcome === "already_invited") {
        setInviteError(t("They already have an invite waiting. Cancel it below if you need a new link."));
      } else {
        setInviteError(t("Could not create the invite."));
      }
    } catch {
      setInviteError(t("Only an owner or admin can invite people."));
    } finally {
      setInviting(false);
    }
  }

  async function revokeInvite(inv) {
    try {
      const out = await S().team.revokeInvitation(inv.id);
      if (out && out.outcome === "revoked") {
        window.App.app.toast(`${t("The invite for ")}${inv.email || ""}${t(" no longer works.")}`, "success");
      } else if (out && out.outcome === "already_accepted") {
        window.App.app.toast(t("They have already joined — remove them from People instead."), "info");
      } else if (out && out.outcome === "not_found") {
        window.App.app.toast(t("That invite is already gone."), "info");
      } else {
        window.App.app.toast(t("Could not cancel the invite."), "danger");
      }
    } catch {
      window.App.app.toast(t("Only an owner or admin can cancel invites."), "danger");
    }
    await loadAll();
  }

  const head = null;

  if (status === "loading") return <LoadingState label={t("your team")} />;

  if (status === "error") {
    return (
      <div class="empty-state" role="alert">
        <div class="empty-title">{t("Your team could not load.")}</div>
        <button type="button" class="btn btn-primary" onClick={loadAll}>
          {t("Retry")}
        </button>
      </div>
    );
  }

  if (status === "denied") {
    return (
      <div>
        {head}
        <Card>
          <EmptyState
            title={t("You cannot manage this team")}
            description={t("Ask an owner or admin to change who is in the workspace, or to change what you can do.")}
          />
        </Card>
        <LeaveTeamCard onChanged={loadAll} />
      </div>
    );
  }

  const storeState = S().getState();
  const viewingAsId = storeState.settings && storeState.settings.currentTeamMemberId;
  const viewingAsMember = viewingAsId ? (storeState.teamMembers || []).find((m) => m.id === viewingAsId) : null;
  const viewingAsCard = viewingAsId ? (
    <Card title={t("Restricted view")} data-card="viewing-as">
      <p class="form-help">
        This browser is showing a narrowed view
        {viewingAsMember ? ` for ${viewingAsMember.name}` : ""}. It is left over from an older version and is not access control.
      </p>
      <button type="button" id="clearViewingAs" class="btn" onClick={clearViewingAs}>
        {t("Show everything again")}
      </button>
    </Card>
  ) : null;

  const teamOn = status !== "team_off";
  const teamModeCard = teamOn ? (
    <Card>
      <div class="split-row">
        <div class="split-row-main">
          <div class="split-row-label">
            <strong>{t("Team features are on")}</strong>
            <div class="form-help">
              {status === "ready"
                ? `${members.filter((m) => m.status === "active").length + invitations.filter((i) => i.status === "pending").length} ${t("people \u00b7 invites and shared work are active.")}`
                : t("On. You can invite people, assign leads, and set what each person can do.")}
            </div>
          </div>
        </div>
        <label class="toggle-switch" title={t("On")}>
          <input id="teamModeToggle" type="checkbox" checked disabled={teamToggleBusy} onChange={(e) => toggleTeamMode(e.target.checked)} aria-label={t("Team features")} />
          <span class="toggle-track" />
        </label>
      </div>
    </Card>
  ) : (
    <Card>
      <div class="split-row">
        <div class="split-row-main">
          <div class="split-row-label">
            <strong>{t("Working solo")}</strong>
            <div class="form-help">{t("Team features are off. This workspace works as a single agent \u2014 nothing to set up.")}</div>
          </div>
        </div>
        <label class="toggle-switch" title={t("Off")}>
          <input id="teamModeToggle" type="checkbox" checked={false} disabled={teamToggleBusy} onChange={(e) => toggleTeamMode(e.target.checked)} aria-label={t("Team features")} />
          <span class="toggle-track" />
        </label>
      </div>
      <ul class="team-tick-list">
        <li>{t("Invite teammates")} <span>{t("\u2014 each person gets their own sign-in")}</span></li>
        <li>{t("Share contacts and deals")} <span>{t("\u2014 see who is responsible for what")}</span></li>
        <li>{t("Simple roles")} <span>{t("\u2014 Admin or Agent, no permission matrix to learn")}</span></li>
      </ul>
      <p class="form-help">{t("Turning this on does not change any of your records.")}</p>
      <button type="button" class="btn btn-primary" disabled={teamToggleBusy} onClick={() => toggleTeamMode(true)}>
        {t("Turn on team features")}
      </button>
    </Card>
  );

  if (status === "team_off") {
    return (
      <div>
        {head}
        {teamModeCard}
        {viewingAsCard}
      </div>
    );
  }

  if (status === "roster_error") {
    return (
      <div>
        {head}
        {teamModeCard}
        <Card>
          <div class="empty-state" role="alert">
            <div class="empty-title">{t("Your team could not load.")}</div>
            <button type="button" class="btn btn-primary" data-role="route-retry" onClick={loadAll}>
              {t("Retry")}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const active = members.filter((m) => m.status === "active");
  const former = members.filter((m) => m.status !== "active");
  const isOwner = W().isOwner();

  return (
    <div>
      {head}
      {teamModeCard}
      {viewingAsCard}

      {/* ── Invitations ─────────────────────────────────────────────────────── */}
      <section aria-label={t("Invitations")}>
        <h2 class="settings-category-title">{t("Invitations")}</h2>
        <Card title={t("Invite a teammate")} data-card="invite">
          <p class="form-help">
            {t("They get their own sign-in. You will get a link to send them yourself \u2014 we do not email it for you.")}
          </p>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "flex-end" }}>
            <label class="field" style={{ flex: "1 1 240px", margin: 0 }}>
              <span>{t("Their email address")}</span>
              <input
                ref={inviteEmailRef}
                id="inviteEmail"
                type="email"
                value={inviteEmail}
                autoComplete="off"
                placeholder="teammate@agency.com"
                onInput={(e) => {
                  setInviteEmail(e.target.value);
                  setInviteError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleInvite();
                  }
                }}
              />
            </label>
            <label class="field" style={{ margin: 0 }}>
              <span>{t("They join as")}</span>
              <select ref={inviteRoleRef} id="inviteRole" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                <option value="agent">{t("Agent — works their own leads")}</option>
                <option value="admin">{t("Admin — can manage the team")}</option>
              </select>
            </label>
            <button type="button" id="inviteBtn" class="btn btn-primary" disabled={inviting} onClick={handleInvite}>
              {t("Create invite link")}
            </button>
          </div>

          <div class="team-presets">
            <div><strong>{t("Admin")}</strong><p class="form-help">{t("Everything, including settings and the team.")}</p></div>
            <div><strong>{t("Agent")}</strong><p class="form-help">{t("Contacts, deals, tasks and follow-ups.")}</p></div>
            <div><strong>{t("Custom")}</strong><p class="form-help">{t("Fine-tune one person later in Settings \u2192 Advanced.")}</p></div>
          </div>

          {inviteError && (
            <div id="inviteError" class="field-error-hint visible" role="alert">
              {inviteError}
            </div>
          )}

          {inviteResult && (() => {
            const link = joinUrl(inviteResult.token);
            const days = daysFromNow(inviteResult.expires_at);
            return (
              <div class="release-callout" data-panel="invite-link" style={{ marginTop: "14px" }}>
                <strong>Send this link to {inviteResult.email}</strong>
                <p class="form-help" style={{ margin: "6px 0 10px" }}>
                  It works only for {inviteResult.email}, and{" "}
                  {days !== null && days >= 0
                    ? `stops working in ${days}${days === 1 ? t(" day") : t(" days")}`
                    : t("is already past its date")}
                  . This is the only time the link is shown — we cannot show it again. If it gets lost, cancel the invite and make a new one.
                </p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                  <input
                    ref={inviteLinkRef}
                    id="inviteLink"
                    type="text"
                    readOnly
                    value={link}
                    defaultValue={link}
                    aria-label={t("Invite link")}
                    style={{ flex: "1 1 280px" }}
                    onFocus={(e) => {
                      try {
                        e.target.select();
                      } catch {
                        // ignore
                      }
                    }}
                  />
                  <button
                    type="button"
                    id="copyInviteLink"
                    class="btn btn-primary"
                    onClick={async () => {
                      const ok = await copyText(link, inviteLinkRef.current);
                      setCopyState(
                        ok
                          ? t("Copied. Paste it into an email or a message.")
                          : t("Could not copy automatically — the link is selected, so copy it by hand."),
                      );
                    }}
                  >
                    {t("Copy link")}
                  </button>
                  <button
                    type="button"
                    id="dismissInviteLink"
                    class="btn"
                    onClick={() => {
                      setInviteResult(null);
                      setCopyState("");
                    }}
                  >
                    {t("I have copied it")}
                  </button>
                </div>
                {copyState && (
                  <div id="copyState" class="form-help" role="status" aria-live="polite">
                    {copyState}
                  </div>
                )}
              </div>
            );
          })()}
        </Card>

        <section class="card" data-card="invitations">
          <div class="card-header">
            <div class="card-title">{t("Invites")}</div>
          </div>
          <div class={`card-body${invitations.length ? " zero" : ""}`}>
            {invitations.length ? (
              <>
                <div class="table-wrap">
                  <table class="tbl tbl-responsive">
                    <thead>
                      <tr>
                        <th>{t("Email")}</th>
                        <th>{t("Joining as")}</th>
                        <th>{t("Status")}</th>
                        <th class="actions">&nbsp;</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invitations.map((inv) => (
                        <tr key={inv.id}>
                          <td data-label={t("Email")} class="primary-cell">
                            <strong>{inv.email || ""}</strong>
                            <div class="form-help">
                              {expiryText(inv)}
                              {inv.invited_by_email ? ` · invited by ${inv.invited_by_email}` : ""}
                            </div>
                          </td>
                          <td data-label={t("Joining as")}>
                            <RoleBadge role={inv.role} />
                          </td>
                          <td data-label={t("Status")}>
                            <InviteBadge status={inv.status} />
                          </td>
                          <td class="actions" data-label="">
                            {inv.status === "pending" && (
                              <button
                                type="button"
                                class="btn btn-sm"
                                data-revoke={inv.id}
                                onClick={() => revokeInvite(inv)}
                              >
                                {t("Cancel")}
                              </button>
                            )}
                            {inv.status === "expired" && (
                              <button
                                type="button"
                                class="btn btn-sm"
                                data-revoke={inv.id}
                                onClick={() => revokeInvite(inv)}
                              >
                                {t("Clear")}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {invitations.some((i) => i.status === "expired") && (
                  <p class="form-help" style={{ padding: "10px 16px 0" }}>
                    {t("An expired link no longer works. Invite the person again to send a new one.")}
                  </p>
                )}
              </>
            ) : (
              <EmptyState
                title={t("No invites yet")}
                description={t("Invite someone above, then send them the link yourself.")}
              />
            )}
          </div>
        </section>
      </section>

      {/* ── Members ─────────────────────────────────────────────────────────── */}
      <section aria-label={t("Members")}>
        <h2 class="settings-category-title">{t("Members")}</h2>
        {!active.length ? (
          <Card title={t("People")}>
            <EmptyState
              title={t("You are the only person here")}
              description={t("Invite someone below to share this workspace with them.")}
            >
              <button
                type="button"
                class="btn btn-primary"
                onClick={() => inviteEmailRef.current?.focus()}
              >
                {t("Invite someone")}
              </button>
            </EmptyState>
          </Card>
        ) : (
          <section class="card" data-card="members">
            <div class="card-header">
              <div class="card-title">
                {t("People")} <span class="badge badge-neutral">{active.length}</span>
              </div>
            </div>
            <div class="card-body zero">
              <div class="table-wrap">
                <table class="tbl tbl-responsive">
                  <thead>
                    <tr>
                      <th>{t("Name")}</th>
                      <th>{t("Role")}</th>
                      <th class="actions">&nbsp;</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((m) => {
                      const self = m.is_self === true;
                      const owner = m.role === "owner";
                      const canAct = !self && !owner;
                      return (
                        <tr key={m.member_id} data-member-row={m.member_id}>
                          <td data-label={t("Name")} class="primary-cell">
                            <span class="team-member-cell">
                              <span class="team-avatar" aria-hidden="true">{memberName(m).split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                              <span>
                            <strong>{memberName(m)}{self ? ` (${t("you")})` : ""}</strong>
                            {self && (
                              <>
                                {" "}
                                <span class="badge badge-neutral">{t("You")}</span>
                              </>
                            )}
                            {hasOverrides(m) && (
                              <>
                                {" "}
                                <span
                                  class="badge badge-info"
                                  title={t("Some permissions were set just for this person")}
                                >
                                  {t("Custom permissions")}
                                </span>
                              </>
                            )}
                            <div class="form-help">{m.email || ""}</div>
                              </span>
                            </span>
                          </td>
                          <td data-label={t("Role")}>
                            <RoleBadge role={m.role} />
                          </td>
                          <td class="actions" data-label="">
                            <span style={{ display: "inline-flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                              {canAct ? (
                                <>
                                  <select
                                    class="member-role"
                                    value={m.role}
                                    aria-label={`Role for ${memberName(m)}`}
                                    onChange={(e) => changeRole(m, e.target.value, e.target)}
                                  >
                                    <option value="admin">{t("Admin")}</option>
                                    <option value="agent">{t("Agent")}</option>
                                  </select>
                                  <button
                                    type="button"
                                    class="btn btn-sm"
                                    onClick={() =>
                                      window.App.app.navigate(
                                        `/settings/team-permissions?member=${encodeURIComponent(m.member_id)}`,
                                      )
                                    }
                                  >
                                    {t("What they can do")}
                                  </button>
                                  {isOwner && (
                                    <button
                                      type="button"
                                      class="btn btn-sm"
                                      data-transfer={m.member_id}
                                      onClick={() => transferOwnership(m)}
                                    >
                                      {t("Make owner")}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    class="btn btn-sm btn-danger"
                                    data-remove={m.member_id}
                                    onClick={() => removeMember(m)}
                                  >
                                    {t("Remove")}
                                  </button>
                                </>
                              ) : (
                                <span class="form-help">
                                  {owner ? t("Owners cannot be changed here") : t("This is you")}
                                </span>
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {former.length > 0 && (
          <section class="card" data-card="former">
            <details>
              <summary class="card-header" style={{ cursor: "pointer" }}>
                <div class="card-title">
                  {t("People who have left")} <span class="badge badge-neutral">{former.length}</span>
                </div>
              </summary>
              <div class="card-body zero">
                <p class="form-help" style={{ padding: "12px 16px 0" }}>
                  {t("Their records stay in the workspace, and their name still shows on anything they worked on.")}
                </p>
                <div class="table-wrap">
                  <table class="tbl tbl-responsive">
                    <thead>
                      <tr>
                        <th>{t("Name")}</th>
                        <th>{t("Role")}</th>
                        <th>{t("Status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {former.map((m) => (
                        <tr key={m.member_id}>
                          <td data-label={t("Name")} class="primary-cell">
                            <strong>{memberName(m)}</strong>
                            <div class="form-help">{m.email || ""}</div>
                          </td>
                          <td data-label={t("Role")}>
                            <RoleBadge role={m.role} />
                          </td>
                          <td data-label={t("Status")}>
                            {m.status === "suspended" ? (
                              <span class="badge badge-warning">{t("Paused")}</span>
                            ) : (
                              <span class="badge badge-neutral">{t("No longer here")}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          </section>
        )}
      </section>

      <SharedMailboxSection />

      {/* ── Assignments & Permissions ───────────────────────────────────────── */}
      <section aria-label={t("Assignments")}>
        <h2 class="settings-category-title">{t("Assignments")}</h2>
        <Card>
          <p class="form-help">
            {t("Review workloads in Team. Assign leads using the existing Contacts controls.")}
          </p>
          <button
            type="button"
            class="btn"
            data-go-workload
            onClick={() => window.App.app.navigate("/team")}
          >
            {t("View team workload")}
          </button>{" "}
          {W().can("contacts_assign") && (
            <button
              type="button"
              class="btn"
              data-go-assignments
              onClick={() => window.App.app.navigate("/contacts")}
            >
              {t("Assign leads in Contacts")}
            </button>
          )}
        </Card>
      </section>

      <section aria-label={t("Permissions")}>
        <h2 class="settings-category-title">{t("Permissions")}</h2>
        <Card>
          <p class="form-help">
            {t("Set role permissions here, or use a member's permission action in Members.")}
          </p>
          <button
            type="button"
            class="btn"
            data-go-permissions
            onClick={() => window.App.app.navigate("/settings/team-permissions")}
          >
            {t("Set what each role can do")}
          </button>
        </Card>
      </section>

      <LeaveTeamCard onChanged={loadAll} />

      {isOwner && (
        <Card title={t("Delete this team")}>
          <p class="form-help">
            {t(
              "Everything in this workspace is deleted — every contact, deal, property, task and record of what the team did. This cannot be undone. Remove everybody else first.",
            )}
          </p>
          <button
            type="button"
            id="deleteTeamBtn"
            class="btn btn-danger"
            onClick={() =>
              openPreactModal({
                title: t("Delete this team"),
                extraClass: "confirm",
                renderContent: (handle) => <DeleteTeamModalBody handle={handle} />,
              })
            }
          >
            {t("Delete this team")}
          </button>
        </Card>
      )}
    </div>
  );
}

function render(pane) {
  if (!pane) return;
  mountPage(pane, <TeamManagementPage />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.teamManagement = { render, joinUrl, expiryText, teamModeError, hasOverrides };
