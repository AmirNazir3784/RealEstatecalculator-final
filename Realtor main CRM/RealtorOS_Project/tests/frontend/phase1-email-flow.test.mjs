// Frontend tests for Phase 1 Email Sending UX reorganization:
// - Settings -> Email Sending: card order, 3-step readiness strip, smart defaults, quick links
// - Follow-up Plans: heading, fixed App.app.navigate settings link, inline + New Email Template
// - Follow-up picker: clarified email note + Copy message button
// - Contacts detail: Add to a Follow-up Plan shortcut invoking manualEnroll
import { test } from "node:test";
import assert from "node:assert/strict";
import { page, domTest, setField, writesOf, settle } from "./crm-helpers.mjs";

const BASE_SCRIPTS = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/app.js",
];

test("Email Sending renders Connected Mailbox first, prefills Sender Profile from connected Gmail, and links Templates/Plans", async (t) => {
  const scripts = [...BASE_SCRIPTS, "assets/js/pages/email-sending-settings.js"];
  const p = await page(scripts, {
    settings: { agentName: "Alex Rivera" },
    emailTemplates: [],
  });
  if (!p) { t.skip("DOM runtime unavailable"); return; }
  try {
    const navigated = [];
    p.window.App.app.navigate = (dest) => navigated.push(dest);
    p.store.emailSenderProfile = {
      get: async () => null,
      save: async (data) => ({ ...data, is_enabled: !!data.isEnabled }),
    };
    p.store.mailbox = {
      status: async () => ({
        workspaceId: "ws_1",
        role: "owner",
        canManageShared: false,
        personal: {
          gmail: { provider: "gmail", email_address: "alex.gmail@gmail.com", status: "connected" },
          microsoft: null,
        },
        shared: { gmail: null, microsoft: null },
        policy: { mode: "members_own" },
      }),
    };
    p.store.messageTemplates = { list: async () => [] };
    p.store.testEmail = { listRecent: async () => [] };

    await p.window.App.pages.emailSendingSettings.render(p.pane);
    await settle(p.window);

    // Card ordering: Connected Mailbox (Step 1) -> Sender Profile (Step 2) -> Send a Test Email (Step 3)
    const titles = Array.from(p.pane.querySelectorAll(".card-header .card-title")).map((n) => n.textContent.trim());
    assert.deepEqual(titles.slice(0, 3), ["Connected Mailbox", "Sender Profile", "Send a Test Email"]);

    // 3-step readiness strip reflects Gmail connected, Profile not saved, Templates needed
    const readinessText = p.pane.querySelector("#epReadiness").textContent;
    assert.match(readinessText, /a\*\*\*@gmail\.com/);
    assert.match(readinessText, /Not saved/);
    assert.match(readinessText, /Needed/);

    // Smart prefill for new sender profile
    assert.equal(p.pane.querySelector("#epDisplayName").value, "Alex Rivera");
    assert.equal(p.pane.querySelector("#epReplyTo").value, "alex.gmail@gmail.com");
    assert.match(p.pane.querySelector("#epProfileCard").textContent, /Enable email sending/);

    // Actionable buttons in empty templates state + profile card navigate cleanly
    p.pane.querySelector("#epManageTemplatesBtn").click();
    p.pane.querySelector("#epGoPlansBtn").click();
    assert.deepEqual(navigated, ["/email-templates", "/automation"]);
  } finally {
    p.close();
  }
});

test("Follow-up Plans uses App.app.navigate for Email Sending Settings and creates templates inline during step setup", async (t) => {
  const scripts = [...BASE_SCRIPTS, "assets/js/pages/automation.js"];
  const createdTemplates = [];
  const rule = {
    id: "ar_1",
    name: "New Buyer Plan",
    status: "draft",
    trigger_type: "manual",
    trigger_config: {},
    audience_filter: {},
    timezone: "America/Toronto",
    daily_enrollment_limit: 50,
    stop_on_reply: true,
    stop_on_unsubscribe: true,
  };
  const p = await page(scripts, {});
  if (!p) { t.skip("DOM runtime unavailable"); return; }
  try {
    const navigated = [];
    p.window.App.app.navigate = (dest) => navigated.push(dest);
    p.store.automationRules = { list: async () => [rule] };
    p.store.automationSteps = { list: async () => [], create: async () => ({ id: "as_1" }) };
    p.store.messageTemplates = {
      list: async () => [],
      create: async (model) => {
        const row = { id: "mt_inline_1", name: model.name, subject: model.subject, body_text: model.bodyText, channel: "email", is_active: true };
        createdTemplates.push(row);
        return row;
      },
    };
    p.store.automationRuntime = { stopSummary: async () => ({}), listFailures: async () => [] };
    p.store.team = { members: async () => [] };

    await p.window.App.pages.automation.render(p.pane);
    await settle(p.window);

    assert.equal(p.pane.querySelector(".page-title").textContent.trim(), "Follow-up Plans");
    p.pane.querySelector("#autoEmailSettingsBtn").click();
    assert.deepEqual(navigated, ["/settings/email-sending"]);

    // Expand steps panel and click Add step
    p.pane.querySelector('[data-view-steps="ar_1"]').click();
    await settle(p.window);
    p.pane.querySelector('[data-add-step]').click();
    await settle(p.window);

    const stepModal = p.document.querySelector(".modal");
    const newTplBtn = stepModal.querySelector("#stepNewTemplateBtn");
    assert.ok(newTplBtn, "inline + New Email Template button present");
    newTplBtn.click();
    await settle(p.window);

    const modals = p.document.querySelectorAll(".modal");
    const qtModal = modals[modals.length - 1];
    assert.match(qtModal.textContent, /Create Email Template/);
    setField(qtModal, "#autoQtName", "Day 1 Intro");
    setField(qtModal, "#autoQtSubject", "Checking in, {{first_name}}");
    setField(qtModal, "#autoQtBody", "Hi {{first_name}}, wanted to reach out.");
    qtModal.querySelector('[data-role="save"]').click();
    await settle(p.window);

    assert.equal(createdTemplates.length, 1);
    assert.equal(stepModal.querySelector("#stepTemplate").value, "mt_inline_1");
  } finally {
    p.close();
  }
});

domTest(test, [...BASE_SCRIPTS, "assets/js/core/follow-up.js"], "follow-up email picker clarifies desktop mail app vs Follow-up Plans and copies message", async () => {
  const p = await page([...BASE_SCRIPTS, "assets/js/core/follow-up.js"], {});
  try {
    let copiedText = null;
    p.window.navigator.clipboard = {
      writeText: async (txt) => { copiedText = txt; },
    };
    p.store.messageTemplates = { list: async () => [] };
    p.window.App.followUp.openMessagePicker({ id: "c1", name: "Dana Cruz", email: "dana@example.com" }, "email");
    await settle(p.window);

    const modal = p.modal();
    assert.match(modal.textContent, /default mail app/);
    assert.match(modal.textContent, /Follow-up Plans/);
    setField(modal, "#fuSubject", "Quick tour follow-up");
    setField(modal, "#fuBody", "Hi Dana, let me know what times work tomorrow.");
    modal.querySelector('[data-role="fu-copy"]').click();
    await settle(p.window);
    assert.equal(copiedText, "Quick tour follow-up\n\nHi Dana, let me know what times work tomorrow.");
  } finally {
    p.close();
  }
});

domTest(test, [...BASE_SCRIPTS, "assets/js/pages/contacts.js"], "contact detail offers Add to a Follow-up Plan and enrolls via manualEnroll", async () => {
  const contact = { id: "ct_1", name: "Sam Lee", email: "sam@example.com", phone: "", role: "Buyer", stage: "New Lead", source: "Website", temp: "Warm" };
  const p = await page([...BASE_SCRIPTS, "assets/js/pages/contacts.js"], { contacts: [contact] });
  try {
    const enrolled = [];
    p.store.automationRules = {
      list: async () => [{ id: "rule_m1", name: "Warm Buyer Sequence", status: "active", trigger_type: "manual" }],
    };
    p.store.automationRuntime = {
      contactEmailStatus: async () => ({
        contactId: "ct_1", email: "sam@example.com", hasEmail: true,
        replyDetectedAt: null, unsubscribeDetectedAt: null, unsubscribeSource: null,
        emailBlocked: false, blockReason: null, activeEnrollments: 0,
      }),
      manualEnroll: async (ruleId, contactId) => { enrolled.push({ ruleId, contactId }); return { enrolled: true }; },
    };

    await p.window.App.pages.contacts.renderDetail(p.pane, "ct_1");
    await settle(p.window);

    const btn = p.pane.querySelector('[data-role="add-to-plan"]');
    assert.ok(btn, "Add to a Follow-up Plan button rendered");
    btn.click();
    await settle(p.window);

    const modal = p.modal();
    assert.equal(modal.querySelector("#cManualPlanSelect").value, "rule_m1");
    modal.querySelector('[data-role="confirm"]').click();
    await settle(p.window);

    // Enrolling now asks for explicit confirmation before starting the plan.
    const confirm = p.modal();
    assert.match(confirm.textContent, /Start Plan/);
    confirm.querySelector('[data-role="ok"]').click();
    await settle(p.window);

    assert.deepEqual(enrolled, [{ ruleId: "rule_m1", contactId: "ct_1" }]);
  } finally {
    p.close();
  }
});
