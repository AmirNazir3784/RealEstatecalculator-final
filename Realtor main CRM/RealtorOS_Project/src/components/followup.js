/* ============================================================
   followup.js — shared plain-language follow-up logic.

   Used by the easy setup page (#/followup-setup) and the Today
   status card. Everything here talks to the existing store
   facades only (starterPacks, automationRules,
   automationRuntime, mailbox, emailSenderProfile) — no new
   tables, no new Edge Function.

   Language rule (DESIGN.md): user-facing words are follow-ups,
   plans, leads, turn on, pause. Sequence / trigger / draft /
   enrollment / sender profile / Resend stay in Advanced.
   ============================================================ */

/**
 * The packs shown as toggles, in display order, with plain
 * outcomes. Defaults: Buyer / Seller / Past clients ON,
 * Cold revival and Open-house OFF. Toggles are selection only —
 * nothing installs until "Turn on follow-ups" is pressed.
 */
export const PACK_UI = [
  {
    id: "buyer",
    label: "New buyer leads",
    outcome: "Welcome email today · we remind you to call on day 2 · gentle check-in on day 5",
    defaultOn: true,
  },
  {
    id: "seller",
    label: "New seller leads",
    outcome: "Welcome email today · we remind you to call on day 2 · gentle check-in on day 5",
    defaultOn: true,
  },
  {
    id: "pastclient",
    label: "Past clients & sphere",
    outcome: "Birthday, home anniversary and a quarterly hello",
    defaultOn: true,
  },
  {
    id: "revival",
    label: "Cold lead revival",
    outcome: "One gentle email after 60 quiet days",
    defaultOn: false,
  },
  {
    id: "openhouse",
    label: "Open-house visitors",
    outcome: "Thank-you email for visitors you tag “Open house” · follow-up reminder on day 2",
    defaultOn: false,
  },
];

export const DEFAULT_PACK_IDS = PACK_UI.filter((p) => p.defaultOn).map((p) => p.id);

export function packLabel(packId) {
  const found = PACK_UI.find((p) => p.id === packId);
  return found ? found.label : packId;
}

/**
 * The connected personal mailbox, if any.
 * Returns { provider: "gmail"|"microsoft", email, status } for a
 * connected mailbox, { provider, email, status } with a
 * non-connected status when one exists but needs attention, or
 * null when nothing is connected / status is unavailable.
 */
export function personalMailbox(mailbox) {
  const personal = mailbox && mailbox.personal;
  if (!personal) return null;
  for (const provider of ["gmail", "microsoft"]) {
    const conn = personal[provider];
    if (conn && conn.status === "connected") {
      return { provider, email: conn.email_address || "", status: "connected" };
    }
  }
  for (const provider of ["gmail", "microsoft"]) {
    const conn = personal[provider];
    if (conn && conn.email_address) {
      return { provider, email: conn.email_address, status: conn.status || "needs_attention" };
    }
  }
  return null;
}

export function mailboxConnected(mailbox) {
  const found = personalMailbox(mailbox);
  return Boolean(found && found.status === "connected");
}

/** Agent name / agency for previews, from settings then profile then auth. */
export function agentIdentity(store, profile) {
  let settings = {};
  try {
    settings = (store && store.getState && store.getState().settings) || {};
  } catch {
    settings = {};
  }
  const user =
    typeof window !== "undefined" && window.App && window.App.cloud && window.App.cloud.getUser
      ? window.App.cloud.getUser()
      : null;
  const metaName =
    user && user.user_metadata ? user.user_metadata.full_name || user.user_metadata.name || "" : "";
  const name =
    settings.agentName || (profile && profile.display_name) || metaName || "Your name";
  const agency = settings.agencyName || "";
  const email =
    (profile && profile.reply_to_email) || settings.agentEmail || (user && user.email) || "";
  return { name: String(name), agency: String(agency), email: String(email) };
}

/** Fill the supported merge tags for a preview. Sample lead by default. */
export function fillPreview(text, { firstName = "Ahmed", fullName = "Ahmed Khan", agentName = "" } = {}) {
  return String(text || "")
    .replace(/\{\{\s*first_name\s*\}\}/g, firstName)
    .replace(/\{\{\s*full_name\s*\}\}/g, fullName)
    .replace(/\{\{\s*agent_name\s*\}\}/g, agentName)
    .replace(/\{\{\s*email\s*\}\}/g, "ahmed@example.com");
}

/** Plain-language version of an activation / pause failure. Never a raw code. */
export function plainFollowupError(err) {
  const code = err && err.code;
  const known = {
    provider_not_configured:
      "Email sending is not ready yet. Connect your Gmail above, then try again.",
    sender_profile_unavailable:
      "Email sending is switched off for your account. Connect your Gmail above, or check Email Sending in Settings, then try again.",
    invalid_transition: "This plan can no longer be switched on from its current state. Open Advanced plans to check it.",
    no_active_steps: "This plan has no emails in it yet. Open Advanced plans to finish it first.",
    invalid_step_template: "One of this plan's emails is missing or switched off. Open Advanced plans to fix it.",
    invalid_step_subject: "One of this plan's email subjects needs fixing. Open Advanced plans to fix it.",
    invalid_step_body: "One of this plan's emails is empty. Open Advanced plans to fix it.",
    unsupported_merge_tag: "One of this plan's emails uses a placeholder we can't fill in. Open Advanced plans to fix it.",
    invalid_timezone: "Your timezone setting needs fixing in Settings before this plan can start.",
    invalid_trigger_config: "This plan's timing settings are incomplete. Open Advanced plans to check them.",
    invalid_audience_filter: "This plan's audience settings need fixing. Open Advanced plans to check them.",
    request_ambiguous:
      "We couldn't confirm whether that worked. Check the plan's status, then try again if it is still off.",
    rate_limited: "Too many tries just now — wait a moment, then try again.",
  };
  if (code && Object.prototype.hasOwnProperty.call(known, code)) return known[code];
  const message = err && err.message ? String(err.message) : "";
  // Raw codes (snake_case, no spaces) never reach the user.
  if (message && !/^[a-z][a-z0-9_]*$/.test(message)) return message;
  return "Something went wrong. Please try again.";
}

/**
 * Which existing rules belong to a pack. Matched by the rule
 * names the pack installs (starter-packs itemsOf) and by the
 * starter_pack metadata install() stamps on new rules.
 */
export function rulesForPack(rules, pack, starterPacks) {
  if (!pack) return [];
  let names = [];
  try {
    const items =
      starterPacks && typeof starterPacks.itemsOf === "function"
        ? starterPacks.itemsOf(pack)
        : pack.rules || [{ rule: pack.rule }];
    names = items.map((item) => item && item.rule && item.rule.name).filter(Boolean);
  } catch {
    names = [];
  }
  return (rules || []).filter(
    (rule) =>
      rule &&
      (names.includes(rule.name) ||
        (rule.metadata && rule.metadata.starter_pack === pack.id)),
  );
}

/** "on" | "paused" | "draft" | "archived" | "none" for a pack's rules. */
export function packState(rulesForOnePack) {
  const statuses = (rulesForOnePack || []).map((r) => r.status);
  if (statuses.includes("active")) return "on";
  if (statuses.includes("paused")) return "paused";
  if (statuses.includes("draft")) return "draft";
  if (statuses.includes("archived")) return "archived";
  return "none";
}

/**
 * Make sure sending is not blocked by a missing/disabled sender
 * profile, without showing a profile form (DESIGN step 1).
 * - Missing profile + we know a name and an email: save it enabled.
 * - Existing disabled profile: the user just pressed "Turn on",
 *   so enable it, keeping their saved name / reply-to.
 * - Missing profile and no name/email: leave it — a connected
 *   mailbox route derives both at send time (gate fix c42edb9).
 * Failures are returned as a warning, never thrown: activation
 * itself will report the real blocker in plain language.
 */
export async function ensureSenderProfile(store, mailbox) {
  const api = store && store.emailSenderProfile;
  if (!api || typeof api.get !== "function" || typeof api.save !== "function") return null;
  let profile = null;
  try {
    profile = await api.get();
  } catch {
    return null;
  }
  if (profile && profile.is_enabled === true) return profile;
  const identity = agentIdentity(store, profile);
  const connected = personalMailbox(mailbox);
  const displayName = String(
    (profile && profile.display_name) || (identity.name !== "Your name" ? identity.name : ""),
  ).trim();
  const replyToEmail = String(
    (profile && profile.reply_to_email) ||
      (connected && connected.status === "connected" ? connected.email : "") ||
      identity.email ||
      "",
  ).trim();
  if (!displayName || !replyToEmail || replyToEmail.indexOf("@") === -1) return profile;
  try {
    return await api.save({ displayName, replyToEmail, isEnabled: true });
  } catch {
    return profile;
  }
}

/**
 * The one button: install the picked packs, then switch each of
 * their plans on. Successes stay on even if another pack fails;
 * every failure is reported with the pack named, so the caller
 * can show it inline with a Retry (never silent).
 *
 * onProgress(text) is called as each stage starts.
 * Returns { activated, resumed, alreadyOn, failures, install }.
 * Throws only when install itself cannot run at all (e.g. the
 * existing-plans read failed) — the caller shows that inline too.
 */
export async function turnOnFollowups({ store, starterPacks, pickedIds, mailbox, onProgress }) {
  const progress = typeof onProgress === "function" ? onProgress : () => {};
  const picked = (pickedIds || []).filter(Boolean);
  const result = { activated: [], resumed: [], alreadyOn: [], failures: [], install: null };
  if (!picked.length) return result;

  progress("Getting your email ready…");
  await ensureSenderProfile(store, mailbox);

  progress("Adding your follow-up plans…");
  const settings = (store.getState && store.getState().settings) || {};
  result.install = await starterPacks.install(picked, {
    timezone: settings.timezone || "UTC",
  });
  for (const failed of result.install.failed || []) {
    result.failures.push({
      packId: null,
      packLabel: failed.name,
      ruleName: failed.name,
      message: plainFollowupError(new Error(failed.error || "")),
    });
  }

  progress("Switching your plans on…");
  const rules = await store.automationRules.list();
  const packs = (starterPacks.all() || []).filter((p) => picked.includes(p.id));
  for (const pack of packs) {
    const packRules = rulesForPack(rules, pack, starterPacks);
    if (!packRules.length) {
      // Install reported it (failed / skipped above) or the pack
      // needs workspace setup it doesn't have. Say so plainly
      // unless install already named this exact failure.
      const alreadyNamed = result.failures.some((f) => f.packLabel === pack.name);
      const skipped = (result.install.skipped || []).filter((s) =>
        (starterPacks.itemsOf(pack) || []).some((i) => i.rule && i.rule.name === s.name),
      );
      if (!alreadyNamed) {
        result.failures.push({
          packId: pack.id,
          packLabel: packLabel(pack.id),
          ruleName: pack.name,
          message: skipped.length
            ? `This one needs something your workspace doesn't have yet (${skipped[0].reason}). The other plans still work.`
            : "This plan could not be added. Please try again.",
        });
      }
      continue;
    }
    for (const rule of packRules) {
      if (rule.status === "active") {
        result.alreadyOn.push(rule.name);
        continue;
      }
      if (rule.status === "archived") {
        result.failures.push({
          packId: pack.id,
          packLabel: packLabel(pack.id),
          ruleName: rule.name,
          message: "This plan was archived, so it can't be switched back on. Open Advanced plans to make a new one.",
        });
        continue;
      }
      try {
        progress(`Switching on ${packLabel(pack.id)}…`);
        if (rule.status === "paused") {
          await store.automationRuntime.resume(rule.id);
          result.resumed.push(rule.name);
        } else {
          await store.automationRuntime.activate(rule.id);
          result.activated.push(rule.name);
        }
      } catch (err) {
        result.failures.push({
          packId: pack.id,
          packLabel: packLabel(pack.id),
          ruleName: rule.name,
          message: plainFollowupError(err),
        });
      }
    }
  }
  return result;
}

/** Pause (or resume) every rule in a list; partial failures are named. */
export async function setRulesPaused(store, rules, paused, onProgress) {
  const progress = typeof onProgress === "function" ? onProgress : () => {};
  const done = [];
  const failures = [];
  for (const rule of rules || []) {
    try {
      progress(paused ? `Pausing ${rule.name}…` : `Switching ${rule.name} back on…`);
      if (paused) await store.automationRuntime.pause(rule.id);
      else await store.automationRuntime.resume(rule.id);
      done.push(rule.name);
    } catch (err) {
      failures.push({ ruleName: rule.name, message: plainFollowupError(err) });
    }
  }
  return { done, failures };
}

/**
 * Today-card counts. Prefers the exact aggregate read
 * (automationRuntime.followupStats — head-counts over the
 * existing enrollment / outbound tables, RLS-scoped); falls
 * back to deriving what it can from per-plan enrollment lists
 * when that facade is unavailable (older bundle / test stub),
 * with sentThisWeek null rather than a made-up number.
 */
export async function loadFollowupStats(store, rules) {
  const runtime = store && store.automationRuntime;
  if (runtime && typeof runtime.followupStats === "function") {
    const stats = await runtime.followupStats();
    return {
      leadsInFollowup: stats.leadsInFollowup ?? null,
      sentThisWeek: stats.sentThisWeek ?? null,
      repliesPaused: stats.repliesPaused ?? null,
      nextEmailAt: stats.nextEmailAt || null,
    };
  }
  if (!runtime || typeof runtime.listEnrollments !== "function") {
    return { leadsInFollowup: null, sentThisWeek: null, repliesPaused: null, nextEmailAt: null };
  }
  const liveRules = (rules || []).filter((r) => r.status === "active" || r.status === "paused");
  const enrollments = [];
  for (const rule of liveRules) {
    try {
      const rows = await runtime.listEnrollments(rule.id, { limit: 50 });
      enrollments.push(...(rows || []));
    } catch {
      /* one plan's list failing must not blank the whole card */
    }
  }
  const activeContacts = new Set(
    enrollments.filter((e) => e.status === "active").map((e) => e.contact_id),
  );
  const nextTimes = enrollments
    .filter((e) => e.status === "active" && e.next_action_at)
    .map((e) => e.next_action_at)
    .sort();
  return {
    leadsInFollowup: activeContacts.size,
    sentThisWeek: null,
    repliesPaused: enrollments.filter(
      (e) => e.status === "stopped" && e.stop_reason === "reply",
    ).length,
    nextEmailAt: nextTimes[0] || null,
  };
}

/** "Today 9:00 AM" / "Tomorrow 9:00 AM" / "Fri, Dec 19, 9:00 AM" / "—". */
export function formatNextEmail(iso, now = new Date()) {
  if (!iso) return "—";
  const when = new Date(iso);
  if (isNaN(when.getTime())) return "—";
  const time = when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(when) - startOfDay(now)) / 86400000);
  if (dayDiff <= 0) return `Today ${time}`;
  if (dayDiff === 1) return `Tomorrow ${time}`;
  const day = when.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return `${day}, ${time}`;
}

/** Open the existing lead-file import (Phase 2 owns its insides). */
export async function openAddLeads() {
  const app = typeof window !== "undefined" ? window.App : null;
  if (!app) return false;
  try {
    if (!app.pages.leadFileImport && typeof app.loadPage === "function") {
      await app.loadPage("leadFileImport");
    }
    if (app.pages.leadFileImport && typeof app.pages.leadFileImport.open === "function") {
      app.pages.leadFileImport.open();
      return true;
    }
  } catch {
    /* fall through to Contacts */
  }
  if (app.app && typeof app.app.navigate === "function") app.app.navigate("/contacts");
  return false;
}
