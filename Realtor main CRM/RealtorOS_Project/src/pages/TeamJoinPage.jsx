import { useState } from "preact/hooks";
import { mountPage } from "../ui/mount.js";
import { useI18n } from "../hooks/useI18n.js";
import { Card, LoadingState, PageHeader } from "../components/index.js";

const ROLE_WORD = { owner: "an owner", admin: "an admin", agent: "an agent" };

export function tokenFromPath(rawPath) {
  if (typeof rawPath !== "string") return null;
  const q = rawPath.indexOf("?");
  if (q === -1) return null;
  const parts = rawPath.slice(q + 1).split("&");
  for (let i = 0; i < parts.length; i++) {
    const eq = parts[i].indexOf("=");
    if (eq === -1) continue;
    if (parts[i].slice(0, eq) !== "token") continue;
    let raw = parts[i].slice(eq + 1);
    try { raw = decodeURIComponent(raw); } catch (_) { /* keep raw */ }
    raw = raw.trim();
    return raw || null;
  }
  return null;
}

export function tokenFromLocation() {
  const hash = (typeof window !== "undefined" && window.location && window.location.hash) || "";
  return tokenFromPath(hash.replace(/^#/, ""));
}

function OutcomeMessage({ title, description, actions }) {
  return (
    <div class="empty-state" role="status">
      <div class="empty-title">{title}</div>
      <div class="empty-desc">{description}</div>
      {actions}
    </div>
  );
}

export function TeamJoinView({ token }) {
  const { t } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);

  const user = window.App.cloud && window.App.cloud.getUser ? window.App.cloud.getUser() : null;
  const goDashboard = () => window.App.app.navigate("/dashboard");

  async function onAccept() {
    setSubmitting(true);
    setFailed(false);
    setResult(null);
    let res = null;
    try {
      res = await window.App.store.team.acceptInvitation(token);
    } catch (_) {
      setSubmitting(false);
      setFailed(true);
      return;
    }

    const outcome = res && res.outcome;
    const joinedNow = outcome === "accepted" && Boolean(res.member_id || res.workspace_id);
    if (joinedNow) {
      const role = Object.prototype.hasOwnProperty.call(ROLE_WORD, res.role) ? ROLE_WORD[res.role] : "a member";
      window.App.app.toast(`${t("You have joined the team as ")}${role.replace(/^an? /, "")}.`, "success");
      goDashboard();
      return;
    }

    setSubmitting(false);
    setResult(res || { outcome: "unknown" });
  }

  async function onSignOut() {
    try { await window.App.cloud.signOutUser(); } catch (_) { /* reload fallback */ }
    if (typeof window !== "undefined" && window.location && window.location.reload) {
      window.location.reload();
    }
  }

  const COPY = {
    invalid_token: [
      t("This invitation link is not valid"),
      t("Ask whoever invited you to send a new link."),
    ],
    expired: [
      t("This invitation has expired"),
      t("Invitations last a week. Ask whoever invited you for a new link."),
    ],
    revoked: [
      t("This invitation was cancelled"),
      t("Ask whoever invited you for a new link."),
    ],
    accepted_already: [
      t("This invitation has already been used"),
      t("If that was you, you are already in the team."),
    ],
    already_a_member: [
      t("You are already in this team"),
      t("Nothing to do — carry on where you left off."),
    ],
    no_workspace: [
      t("This invitation no longer points anywhere"),
      t("The workspace it was for is gone. Ask whoever invited you."),
    ],
  };

  function renderOutcome() {
    if (submitting) return <LoadingState />;
    if (failed) {
      return (
        <OutcomeMessage
          title={t("Could not accept this invitation")}
          description={t("Something went wrong on the way. Check your connection and try again.")}
        />
      );
    }
    if (!result) return null;

    const outcome = result.outcome;
    if (outcome === "email_mismatch") {
      return (
        <OutcomeMessage
          title={t("This invitation is for a different address")}
          description={(
            <>
              {t("It was sent to")} <strong>{result.invited_email || t("another address")}</strong>,{" "}
              {t("but you are signed in as")} <strong>{(user && user.email) || t("this account")}</strong>.{" "}
              {t("Sign in with the invited address, then open the link again.")}
            </>
          )}
          actions={(
            <button type="button" class="btn" id="joinSignOut" onClick={onSignOut}>
              {t("Sign out")}
            </button>
          )}
        />
      );
    }

    if (outcome === "own_workspace_not_empty") {
      return (
        <OutcomeMessage
          title={t("This account already has records of its own")}
          description={t("Joining a team means working in the team's workspace instead of your own, and this account has contacts, deals or other records here already — so they would be left behind. Join with a different sign-in, or clear this workspace first.")}
        />
      );
    }

    const key = outcome === "accepted" ? "accepted_already" : outcome;
    const copy = Object.prototype.hasOwnProperty.call(COPY, key) ? COPY[key] : null;
    if (copy) {
      return (
        <OutcomeMessage
          title={copy[0]}
          description={copy[1]}
          actions={key === "already_a_member" ? (
            <button type="button" class="btn btn-primary" data-role="join-home" onClick={goDashboard}>
              {t("Go to my workspace")}
            </button>
          ) : null}
        />
      );
    }

    return (
      <OutcomeMessage
        title={t("Could not accept this invitation")}
        description={t("Ask whoever invited you to send a new link.")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={t("Join a team")}
        description={t("An invitation to work in somebody else's workspace.")}
      />
      <section class="card" data-card="join">
        <div class="card-body">
          {!token ? (
            <OutcomeMessage
              title={t("This link is missing its invitation code")}
              description={t("Ask whoever invited you to send the link again — the whole link has to be copied, right to the end.")}
              actions={(
                <button type="button" class="btn" data-role="join-home" onClick={goDashboard}>
                  {t("Go to my workspace")}
                </button>
              )}
            />
          ) : !user ? (
            <OutcomeMessage
              title={t("Sign in to accept this invitation")}
              description={t("The invitation was sent to one email address and only works for that address, so sign in (or create your sign-in) with the address it was sent to. This link stays open while you do.")}
            />
          ) : (
            <>
              <p>{t("You have been invited to join a workspace. Accepting moves you into it, and you work on the team's records from then on.")}</p>
              <p class="form-help" id="joinSignedInAs">
                {t("You are signed in as {0}.", user.email || t("this account"))}
              </p>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "12px" }}>
                <button type="button" class="btn btn-primary" id="joinAcceptBtn" disabled={submitting} onClick={onAccept}>
                  {t("Accept invitation")}
                </button>
                <button type="button" class="btn" data-role="join-home" onClick={goDashboard}>
                  {t("Not now")}
                </button>
              </div>
              <div id="joinOutcome" style={{ marginTop: "14px" }}>
                {renderOutcome()}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export async function render(container, token) {
  if (!container) return;
  window.App.app.setBreadcrumbs([{ get label() { return window.App.i18n.t("Join a team"); } }]);
  window.App.app.setTopActions("");
  const resolved = token || tokenFromLocation();
  mountPage(container, <TeamJoinView token={resolved} />);
}

window.App = window.App || {};
window.App.pages = window.App.pages || {};
window.App.pages.teamJoin = { render, tokenFromPath, tokenFromLocation };
