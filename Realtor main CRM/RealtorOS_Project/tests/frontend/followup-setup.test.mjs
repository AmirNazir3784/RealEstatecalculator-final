// Easy follow-up Phase 1+3: setup page (#/followup-setup) and the
// Today status card. Pins the things that must not regress:
// pack toggle defaults, Gmail connected state, preview with the
// agent's name, one-button install+activate with partial-failure
// inline errors + retry, Today counts / Pause all / Advanced
// link, and the Follow-up Plans empty-state entry point.
// Nothing here sends email: store facades are fakes that record
// calls, and starter-packs.js is the real registry/installer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browser, settle, SKIP_DOM } from "../helpers/browser.mjs";

const BASE = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/core/starter-packs.js",
  "assets/js/app.js",
];

const SETUP_SCRIPTS = [...BASE, "assets/js/pages/followup-setup.js"];
const TODAY_SCRIPTS = [...BASE, "assets/js/pages/release.js"];
const PLANS_SCRIPTS = [...BASE, "assets/js/pages/automation.js"];

let seq = 0;
const uid = (p) => `${p}_${++seq}`;

function makeWorld(overrides = {}) {
  const rules = (overrides.rules || []).slice();
  const templates = [];
  const calls = [];
  const settings = Object.assign(
    {
      currency: "USD",
      agentName: "Dana Reed",
      agencyName: "Reed & Co",
      timezone: "America/Toronto",
      pipelineStages: [{ id: "closed", name: "Closed", terminal: "won" }],
      customization: { teamMode: false, enabledModules: {}, dashboardWidgets: {} },
    },
    overrides.settings || {},
  );
  const mailboxStatus =
    overrides.mailbox === undefined
      ? {
          personal: {
            gmail: { provider: "gmail", email_address: "dana@gmail.com", status: "connected" },
            microsoft: null,
          },
          shared: { gmail: null, microsoft: null },
          policy: { mode: "members_own" },
        }
      : overrides.mailbox;
  let profile = overrides.profile === undefined ? null : overrides.profile;

  const store = {
    ensureLoaded: async () => {},
    getState: () => ({
      contacts: [], tasks: [], activities: [], deals: [], milestones: [],
      showings: [], properties: [], settings, metadata: {},
    }),
    _defaultCustomization: () => settings.customization,
    messageTemplates: {
      list: async () => templates.slice(),
      create: async (model) => {
        calls.push(["templates.create", model.name]);
        const row = { id: uid("tpl"), ...model };
        templates.push(row);
        return row;
      },
    },
    automationRules: {
      list: async () => rules.slice(),
      create: async (model) => {
        calls.push(["rules.create", model.name]);
        const row = {
          id: uid("rule"),
          name: model.name,
          status: "draft",
          trigger_type: model.triggerType,
          trigger_config: model.triggerConfig || {},
          audience_filter: model.audienceFilter || {},
          timezone: model.timezone,
          metadata: model.metadata || {},
          daily_enrollment_limit: 100,
          stop_on_reply: true,
          stop_on_unsubscribe: true,
          created_at: "2026-12-15T00:00:00Z",
          updated_at: "2026-12-15T00:00:00Z",
        };
        rules.push(row);
        return row;
      },
      update: async (id, patch) => {
        const row = rules.find((r) => r.id === id);
        if (row) Object.assign(row, patch);
        return row;
      },
      delete: async (id) => {
        const at = rules.findIndex((r) => r.id === id);
        if (at >= 0) rules.splice(at, 1);
        return true;
      },
    },
    automationSteps: {
      list: async () => [],
      create: async (ruleId, model) => ({ id: uid("step"), rule_id: ruleId, ...model }),
    },
    automationRuntime: {
      activate: async (ruleId) => {
        const rule = rules.find((r) => r.id === ruleId);
        calls.push(["activate", rule && rule.name]);
        if (overrides.activateError && overrides.activateError(rule)) {
          throw overrides.activateError(rule);
        }
        if (rule) rule.status = "active";
        return rule;
      },
      pause: async (ruleId) => {
        const rule = rules.find((r) => r.id === ruleId);
        calls.push(["pause", rule && rule.name]);
        if (overrides.pauseError && overrides.pauseError(rule)) {
          throw overrides.pauseError(rule);
        }
        if (rule) rule.status = "paused";
        return rule;
      },
      resume: async (ruleId) => {
        const rule = rules.find((r) => r.id === ruleId);
        calls.push(["resume", rule && rule.name]);
        if (rule) rule.status = "active";
        return rule;
      },
      followupStats: async () =>
        overrides.stats || {
          leadsInFollowup: 12,
          sentThisWeek: 9,
          repliesPaused: 3,
          nextEmailAt: new Date(Date.now() + 86400000).toISOString(),
        },
      listEnrollments: async () => [],
      listFailures: async () => [],
      stopSummary: async () => ({ stoppedCounts: {}, stoppedEnrollments: [] }),
    },
    mailbox: {
      status: async () => {
        if (overrides.mailboxError) throw overrides.mailboxError;
        return mailboxStatus;
      },
      start: async (kind, provider) => {
        calls.push(["mailbox.start", kind, provider]);
        if (overrides.mailboxStartError) throw overrides.mailboxStartError;
        return { authUrl: "https://accounts.example.test/oauth" };
      },
    },
    emailSenderProfile: {
      get: async () => profile,
      save: async (model) => {
        calls.push(["profile.save", model]);
        profile = {
          display_name: model.displayName,
          reply_to_email: model.replyToEmail,
          is_enabled: model.isEnabled,
        };
        return profile;
      },
    },
  };
  return { store, rules, templates, calls, getProfile: () => profile };
}

const open = [];
async function page(scripts, overrides, render) {
  const world = makeWorld(overrides);
  const b = await browser(scripts, { store: world.store });
  if (!b) return null;
  open.push(b);
  b.window.App.cloud = { getUser: () => ({ id: "u-1", email: "dana@gmail.com", user_metadata: {} }) };
  const navigated = [];
  b.window.App.app.navigate = (dest) => navigated.push(dest);
  const pane = b.document.createElement("div");
  b.document.body.appendChild(pane);
  await render(b, pane);
  await settle(b.window);
  return { ...b, pane, navigated, ...world };
}

function closeAll() {
  while (open.length) {
    const b = open.pop();
    try { b.close(); } catch { /* already gone */ }
  }
}

function domTest(name, fn) {
  test(name, async (t) => {
    const probe = await page(SETUP_SCRIPTS, {}, async (b, pane) => {
      await b.window.App.pages.followupSetup.render(pane);
    });
    if (!probe) return t.skip(SKIP_DOM);
    closeAll();
    try { await fn(); } finally { closeAll(); }
  });
}

const setupPage = (overrides = {}) =>
  page(SETUP_SCRIPTS, overrides, async (b, pane) => {
    await b.window.App.pages.followupSetup.render(pane);
  });
const todayPage = (overrides = {}) =>
  page(TODAY_SCRIPTS, overrides, async (b, pane) => {
    await b.window.App.pages.release.renderDaily(pane);
  });

const toggle = (p, id) => p.pane.querySelector(`[data-pack-toggle="${id}"]`);
const rule = (over = {}) => Object.assign({
  id: uid("rule"), name: "New buyer lead", status: "active",
  trigger_type: "contact_created", trigger_config: {}, audience_filter: {},
  timezone: "America/Toronto", metadata: { starter_pack: "buyer" },
  daily_enrollment_limit: 100, stop_on_reply: true, stop_on_unsubscribe: true,
}, over);

// ---------------------------------------------------------------- setup page

domTest("setup page: step bar, Gmail connected, toggle defaults, preview with agent name", async () => {
  const p = await setupPage();
  const text = p.pane.textContent;
  assert.match(text, /1 · Connect Gmail/);
  assert.match(text, /Connected — dana@gmail\.com/);
  assert.match(text, /2 · Turn on follow-ups/);
  assert.match(text, /3 · Add your leads/);
  // Defaults: Buyer / Seller / Past clients ON, Cold + Open-house OFF.
  assert.equal(toggle(p, "buyer").getAttribute("aria-checked"), "true");
  assert.equal(toggle(p, "seller").getAttribute("aria-checked"), "true");
  assert.equal(toggle(p, "pastclient").getAttribute("aria-checked"), "true");
  assert.equal(toggle(p, "revival").getAttribute("aria-checked"), "false");
  assert.equal(toggle(p, "openhouse").getAttribute("aria-checked"), "false");
  // Preview is the real buyer welcome email with names filled in.
  const preview = p.pane.querySelector("[data-fu-preview]").textContent;
  assert.match(preview, /Dana Reed/);
  assert.match(preview, /dana@gmail\.com/);
  assert.match(preview, /Good to meet you, Ahmed/);
  assert.match(preview, /Reed & Co/);
  assert.doesNotMatch(preview, /\{\{/);
  // Plain language: no technical words on this page.
  assert.doesNotMatch(text, /sequence|trigger|enrollment|sender profile|Resend/i);
});

domTest("setup page: not connected shows Connect Gmail and starts personal Google OAuth", async () => {
  const p = await setupPage({
    mailbox: { personal: { gmail: null, microsoft: null }, shared: {}, policy: {} },
    // Keep the page on-screen: jsdom cannot navigate to the OAuth URL,
    // so the fake start() rejects after recording the call.
    mailboxStartError: Object.assign(new Error("mailbox_request_failed"), { code: "mailbox_request_failed" }),
  });
  assert.match(p.pane.textContent, /Connect your Gmail so follow-up emails come from your address/);
  assert.doesNotMatch(p.pane.textContent, /Outlook/, "Outlook connect option stays hidden (Gmail only)");
  p.pane.querySelector("[data-connect-gmail]").click();
  await settle(p.window);
  assert.deepEqual(p.calls.filter((c) => c[0] === "mailbox.start"), [["mailbox.start", "personal", "gmail"]]);
  // Failure is inline, not silent.
  assert.match(p.pane.textContent, /Something went wrong|try again/i);
});

domTest("turn on installs picked packs then activates each plan, saving the sender profile silently", async () => {
  const p = await setupPage();
  p.pane.querySelector("[data-turn-on]").click();
  await settle(p.window, 5);

  const activated = p.calls.filter((c) => c[0] === "activate").map((c) => c[1]);
  assert.ok(activated.includes("New buyer lead"), activated.join(","));
  assert.ok(activated.includes("New seller lead"));
  assert.ok(activated.includes("Birthday greeting"));
  assert.ok(!activated.includes("Cold lead revival"), "cold revival stays off by default");
  assert.ok(!activated.includes("Open-house visitor"), "open-house stays off by default");
  assert.ok(p.rules.every((r) => r.status === "active"));
  // Sender profile auto-saved enabled from agent name + Gmail.
  const saves = p.calls.filter((c) => c[0] === "profile.save");
  assert.equal(saves.length, 1);
  assert.equal(saves[0][1].displayName, "Dana Reed");
  assert.equal(saves[0][1].replyToEmail, "dana@gmail.com");
  assert.equal(saves[0][1].isEnabled, true);
  assert.match(p.pane.textContent, /Follow-ups are ON/);
  assert.equal(p.pane.querySelector("[data-fu-failures]"), null);
});

domTest("partial failure keeps successes on, names the failed pack inline, and Retry fixes it", async () => {
  let failSeller = true;
  const p = await setupPage({
    activateError: (r) => {
      if (failSeller && r && r.name === "New seller lead") {
        return Object.assign(new Error("provider_not_configured"), { code: "provider_not_configured" });
      }
      return null;
    },
  });
  p.pane.querySelector("[data-turn-on]").click();
  await settle(p.window, 5);

  const buyer = p.rules.find((r) => r.name === "New buyer lead");
  const seller = p.rules.find((r) => r.name === "New seller lead");
  assert.equal(buyer.status, "active", "successes stay on");
  assert.equal(seller.status, "draft");
  const failures = p.pane.querySelector("[data-fu-failures]");
  assert.ok(failures, "failure shown inline, page stays open");
  assert.match(failures.textContent, /New seller leads/);
  assert.match(failures.textContent, /Connect your Gmail/);
  assert.doesNotMatch(failures.textContent, /provider_not_configured/);

  failSeller = false;
  const retry = Array.from(failures.querySelectorAll("button")).find((b) => /Retry/.test(b.textContent));
  retry.click();
  await settle(p.window, 5);
  assert.equal(seller.status, "active");
  assert.equal(p.pane.querySelector("[data-fu-failures]"), null);
  assert.match(p.pane.textContent, /Follow-ups are ON/);
});

domTest("read the emails first shows picked pack emails read-only", async () => {
  const p = await setupPage();
  const btn = Array.from(p.pane.querySelectorAll("button")).find((b) => /Read the emails first/.test(b.textContent));
  btn.click();
  await settle(p.window);
  const emails = p.pane.querySelector("[data-fu-emails]");
  assert.ok(emails);
  assert.match(emails.textContent, /Good to meet you, Ahmed/);
  assert.match(emails.textContent, /About selling, Ahmed/);
  assert.doesNotMatch(emails.textContent, /Still looking/, "unpicked cold pack not shown");
});

// ---------------------------------------------------------------- Today card

domTest("today: no plans on shows the setup entry card", async () => {
  const p = await todayPage({ rules: [] });
  const card = p.pane.querySelector('[data-followup-card="setup"]');
  assert.ok(card);
  assert.match(card.textContent, /Follow-ups that send themselves/);
  card.querySelector("[data-followup-setup]").click();
  assert.deepEqual(p.navigated, ["/followup-setup"]);
});

domTest("today: plans on shows counts, Pause all pauses each active plan, Advanced link", async () => {
  const p = await todayPage({
    rules: [rule(), rule({ name: "New seller lead", metadata: { starter_pack: "seller" } })],
  });
  const card = p.pane.querySelector('[data-followup-card="on"]');
  assert.ok(card);
  assert.match(card.textContent, /Follow-ups are ON/);
  assert.match(card.textContent, /Sending/);
  assert.match(card.textContent, /12/);
  assert.match(card.textContent, /leads in follow-up/);
  assert.match(card.textContent, /9/);
  assert.match(card.textContent, /emails sent this week/);
  assert.match(card.textContent, /3/);
  assert.match(card.textContent, /replies — plan paused/);
  assert.match(card.textContent, /Tomorrow/);
  assert.match(card.textContent, /next email due/);

  const advanced = Array.from(card.querySelectorAll("button")).find((b) => /Advanced plans/.test(b.textContent));
  advanced.click();
  assert.deepEqual(p.navigated, ["/automation"]);

  const pause = Array.from(card.querySelectorAll("button")).find((b) => /Pause all follow-ups/.test(b.textContent));
  pause.click();
  await settle(p.window);
  const ok = p.document.querySelector('.modal [data-role="ok"]');
  assert.ok(ok, "pause asks first");
  ok.click();
  await settle(p.window, 5);
  assert.deepEqual(
    p.calls.filter((c) => c[0] === "pause").map((c) => c[1]).sort(),
    ["New buyer lead", "New seller lead"],
  );
  assert.ok(p.pane.querySelector('[data-followup-card="paused"]'), "card flips to paused state");
});

domTest("today: Gmail disconnected with no sending route warns with a Reconnect fix", async () => {
  const p = await todayPage({
    rules: [rule()],
    mailbox: { personal: { gmail: null, microsoft: null }, shared: {}, policy: {} },
    profile: null,
  });
  const card = p.pane.querySelector('[data-followup-card="on"]');
  assert.ok(card);
  assert.match(card.textContent, /Needs attention/);
  const fix = Array.from(card.querySelectorAll("button")).find((b) => /Reconnect Gmail/.test(b.textContent));
  assert.ok(fix);
  fix.click();
  assert.deepEqual(p.navigated, ["/followup-setup"]);
});

// ---------------------------------------------------------------- entry + route

domTest("follow-up plans empty state leads with Set up follow-ups", async () => {
  const p = await page(PLANS_SCRIPTS, { rules: [] }, async (b, pane) => {
    await b.window.App.pages.automation.render(pane);
  });
  const btn = p.pane.querySelector("[data-followup-setup]");
  assert.ok(btn, "empty state has the easy entry point");
  assert.match(btn.textContent, /Set up follow-ups/);
  btn.click();
  assert.deepEqual(p.navigated, ["/followup-setup"]);
});

domTest("route /followup-setup resolves to the lazy followupSetup page in the plans hub", async () => {
  const p = await setupPage();
  const { entry } = p.window.App.app.resolveRoute("/followup-setup");
  assert.equal(entry.handler, "followupSetup.render");
  assert.equal(entry.moduleId, "automation");
  assert.equal(entry.hub, "plans");
});
