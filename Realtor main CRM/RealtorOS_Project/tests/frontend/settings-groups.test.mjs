import { test } from "node:test";
import assert from "node:assert/strict";
import { page, domTest, setField, settle } from "./crm-helpers.mjs";

const SCRIPTS = ["assets/js/core/utils.js", "assets/js/core/commission.js",
  "assets/js/core/derived.js", "assets/js/core/customization.js",
  "assets/js/app.js", "assets/js/pages/release.js"];
const dom = (name, fn) => domTest(test, SCRIPTS, name, fn);
async function settings({ team = false, manage = false } = {}) {
  const p = await page(SCRIPTS, {});
  p.window.App.customization.isTeamMode = () => team;
  p.window.App.workspace = { can: key => key === "team_manage" && manage };
  await p.window.App.pages.release.renderSettings(p.pane);
  return p;
}

dom("Settings v3 groups essentials in narrow rows and keeps advanced discoverable without writes", async () => {
  const p = await settings();
  // V3: four groups in order, single-column rows, no inner settings nav.
  assert.equal(p.pane.querySelector(".settings-nav"), null);
  assert.ok(p.pane.querySelector(".settings-v3-narrow"), "800px narrow column shell");
  assert.deepEqual(Array.from(p.pane.querySelectorAll(".simple-settings-group .settings-overview-group-title"), e => e.textContent),
    ["My profile", "Email & follow-ups", "Team", "Advanced"]);
  const byGroup = {};
  p.pane.querySelectorAll(".simple-settings-group").forEach(sec => {
    byGroup[sec.dataset.settingsGroup] =
      Array.from(sec.querySelectorAll("[data-overview-cat]"), e => e.dataset.overviewCat);
  });
  assert.deepEqual(byGroup["My profile"], ["business-profile", "appearance", "notifications"]);
  assert.deepEqual(byGroup["Email & follow-ups"], ["email-sending"]);
  assert.deepEqual(byGroup["Team"], ["team-access"]);
  assert.deepEqual(byGroup["Advanced"],
    ["pipeline", "dashboard", "google-sheets", "sheet-imports", "custom-fields", "modules", "data-safety"],
    "solo: no permissions matrix, everything else reachable in Advanced");
  const teamGroup = p.pane.querySelector('.simple-settings-group[data-settings-group="Team"]');
  assert.match(teamGroup.textContent, /Just you/);
  assert.match(teamGroup.textContent, /Working solo\? Nothing to set up/);
  assert.match(teamGroup.textContent, /Admin \/ Agent \/ View-only/);
  assert.deepEqual(p.writes, []);
  p.pane.querySelector('[data-overview-cat="pipeline"]').click();
  p.pane.querySelector('[data-overview-cat="data-safety"]').click();
  assert.deepEqual(p.navigated, ["/settings/pipeline", "/settings/data-safety"]);
  assert.match(p.pane.querySelector('[data-overview-cat="data-safety"]').textContent, /Export your data/);
  // Email & follow-ups leads with Email Templates, then Follow-up
  // Plans, then the Email Sending category.
  const emailGroup = p.pane.querySelector('.simple-settings-group[data-settings-group="Email & follow-ups"]');
  assert.deepEqual(
    Array.from(emailGroup.querySelectorAll("[data-overview-link], [data-overview-cat]"),
      e => e.dataset.overviewLink || e.dataset.overviewCat),
    ["email-templates", "follow-up-plans", "email-sending"]);
  p.pane.querySelector('[data-overview-link="follow-up-plans"]').click();
  p.pane.querySelector('[data-overview-link="email-templates"]').click();
  assert.deepEqual(p.navigated.slice(2), ["/automation", "/email-templates"]);
});

dom("Advanced deep links open their group and preserve existing category renderers", async () => {
  const p = await settings();
  let calls = 0;
  p.window.App.pages.customFieldsSettings = { render: async pane => { calls++; pane.textContent = "Existing custom fields"; } };
  await p.window.App.pages.release.renderSettings(p.pane, "custom-fields");
  assert.equal(calls, 1);
  assert.equal(p.pane.querySelector(".settings-nav"), null);
  assert.match(p.pane.querySelector(".settings-v3-back").textContent, /All settings/);
  assert.match(p.pane.querySelector("#settingsContent").textContent, /Existing custom fields/);
  assert.deepEqual(p.writes, []);
});

dom("Team permission links require team mode and management; membership stays reachable", async () => {
  for (const [team, manage] of [[false, false], [false, true], [true, false], [true, true]]) {
    const p = await settings({ team, manage });
    assert.equal(!!p.pane.querySelector('[data-overview-cat="team-permissions"]'), team && manage);
    if (team && manage) {
      const matrix = p.pane.querySelector('[data-overview-cat="team-permissions"]');
      assert.equal(matrix.closest(".simple-settings-group").dataset.settingsGroup, "Advanced",
        "permissions matrix lives in Advanced, presets wording in Team");
      assert.doesNotMatch(p.pane.querySelector('.simple-settings-group[data-settings-group="Team"]').textContent, /Just you/);
    }
    const membership = p.pane.querySelector('[data-overview-cat="team-access"]');
    assert.ok(membership);
    assert.match(membership.textContent, manage ? /Team & Access/ : /Workspace membership/);
    let member;
    p.window.App.pages.teamPermissions = { render: async (pane, id) => { member = id; } };
    await p.window.App.pages.release.renderSettings(p.pane, "team-permissions?member=wm%252F1");
    assert.equal(member, "wm%2F1", "existing pane owns authorization and receives its unchanged query");
    assert.deepEqual(p.writes, []);
  }
});

dom("Business Profile still saves and reloads through the existing settings API", async () => {
  const p = await settings();
  p.store.settings.updateBusinessProfile = async () => ({ ok: true });
  await p.window.App.pages.release.renderSettings(p.pane, "business-profile");
  const accs = Array.from(p.pane.querySelectorAll("details.bp-acc"));
  assert.equal(accs.length, 3, "workspace/branding/commission collapsed");
  assert.ok(accs.every(d => !d.open), "collapsed by default, identity first");
  assert.match(accs[0].textContent, /Currency USD/);
  setField(p.document, "#setAgent", "Solo Agent");
  setField(p.document, "#setCurrency", "GBP");
  setField(p.document, "#setReminderHours", "24");
  setField(p.document, "#setTimezone", "UTC");
  p.pane.querySelector("#saveAllBP").click();
  await settle(p.window);
  assert.equal(p.state.settings.agentName, "Solo Agent");
  assert.equal(p.state.settings.currency, "GBP");
  assert.equal(p.state.settings.followUpReminderHours, 24);
  await p.window.App.pages.release.renderSettings(p.pane);
  await p.window.App.pages.release.renderSettings(p.pane, "business-profile");
  assert.equal(p.pane.querySelector("#setAgent").value, "Solo Agent");
  assert.equal(p.pane.querySelector("#setCurrency").value, "GBP");
  assert.equal(p.pane.querySelector("#setReminderHours").value, "24");
});

dom("Business Profile fills blank name and email from the signed-in user", async () => {
  const p = await page(SCRIPTS, { settings: { agentName: "", agentEmail: "" } });
  p.window.App.customization.isTeamMode = () => false;
  p.window.App.workspace = { can: () => false };
  p.window.App.cloud = { getUser: () => ({ email: "naveed@example.com", user_metadata: { full_name: "Naveed Aslam" } }) };
  p.store.settings.updateBusinessProfile = async () => ({ ok: true });
  await p.window.App.pages.release.renderSettings(p.pane, "business-profile");
  await settle(p.window);
  assert.equal(p.pane.querySelector("#setAgent").value, "Naveed Aslam");
  const email = Array.from(p.pane.querySelectorAll('input[type="email"]')).find((e) => e.value);
  assert.equal(email && email.value, "naveed@example.com");
  p.pane.querySelector("#saveAllBP").click();
  await settle(p.window);
  assert.equal(p.state.settings.agentName, "Naveed Aslam", "save persists the fallback name");
  assert.equal(p.state.settings.agentEmail, "naveed@example.com", "save persists the fallback email");
});

dom("Modules lists only modules it controls, with navigation wording", async () => {
  const p = await settings();
  await p.window.App.pages.release.renderSettings(p.pane, "modules");
  await settle(p.window);
  const text = p.pane.querySelector("#settingsContent").textContent;
  assert.match(text, /Visible in navigation/);
  assert.doesNotMatch(text, /Shown in sidebar|in your sidebar/);
  const labels = Array.from(p.pane.querySelectorAll(".split-row-label strong"), (e) => e.textContent);
  assert.ok(labels.includes("AI Prompts"), JSON.stringify(labels));
  assert.ok(!labels.includes("Team"),
    "Team visibility is team-mode/permission gated, not a module toggle: " + JSON.stringify(labels));
});

dom("empty AI Prompts library says No AI prompts found", async () => {
  const p = await page(SCRIPTS, { aiPrompts: [] });
  await p.window.App.pages.release.renderPrompts(p.pane);
  await settle(p.window);
  assert.match(p.pane.textContent, /No AI prompts found/);
  assert.doesNotMatch(p.pane.textContent, /No ai prompts found/);
});

dom("Language & Appearance: narrow card, preview option cards, native language names, instant Saved toast", async () => {
  const p = await settings();
  const saved = [];
  const toasts = [];
  p.window.App.preferences = {
    get: () => ({ theme: "light", language: "en" }),
    set: async (patch) => { saved.push(patch); return patch; },
  };
  p.window.App.app.toast = (msg, kind) => toasts.push([msg, kind]);
  await p.window.App.pages.release.renderSettings(p.pane, "appearance");
  await settle(p.window);
  assert.ok(p.pane.querySelector(".settings-v3-narrow"), "800px narrow shell");
  assert.match(p.pane.textContent, /Personal preferences for this device and your account\./);
  const options = Array.from(p.pane.querySelectorAll("[data-theme-option]"));
  assert.deepEqual(options.map((e) => e.dataset.themeOption), ["light", "dark", "system"]);
  assert.equal(options[0].getAttribute("aria-checked"), "true");
  assert.equal(options[1].getAttribute("aria-checked"), "false");
  assert.match(p.pane.textContent, /Bright, like paper/);
  assert.match(p.pane.textContent, /Easy on eyes at night/);
  assert.match(p.pane.textContent, /Follows your device/);
  assert.equal(p.pane.querySelector("#appearanceTheme"), null, "old theme dropdown gone");
  const langOptions = Array.from(p.pane.querySelectorAll("#appearanceLanguage option"), (e) => e.textContent.trim());
  assert.deepEqual(langOptions, [
    "English · English", "العربية · Arabic", "Deutsch · German", "Español · Spanish",
    "Français · French", "Italiano · Italian", "Português · Portuguese",
  ]);
  assert.match(p.pane.textContent, /Changes apply instantly/);
  options[1].click();
  await settle(p.window);
  assert.equal(JSON.stringify(saved), JSON.stringify([{ theme: "dark", language: "en" }]));
  assert.equal(JSON.stringify(toasts), JSON.stringify([["Saved.", "success"]]));
  assert.equal(p.pane.querySelector('[data-theme-option="dark"]').getAttribute("aria-checked"), "true");
});

dom("Notifications: narrow 800px shell with plain subtitle", async () => {
  const p = await settings();
  p.window.App.pages.pushSettings = { render: async pane => { pane.textContent = "Push settings body"; } };
  await p.window.App.pages.release.renderSettings(p.pane, "notifications");
  await settle(p.window);
  assert.ok(p.pane.querySelector(".settings-v3-narrow"), "800px narrow shell");
  assert.match(p.pane.textContent, /Get told when a lead replies, without having RealtorCRM open\./);
  assert.match(p.pane.querySelector("#settingsContent").textContent, /Push settings body/);
});
