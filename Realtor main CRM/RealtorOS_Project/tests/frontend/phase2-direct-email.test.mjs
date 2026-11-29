// Frontend tests for Phase 2 direct 1-to-1 email sending in follow-up.js:
// - Connected mailbox upgrades openMessagePicker to show primary "Send email" CTA
// - Sending calls store.directEmail.send with contactId/subject/bodyText/idempotencyKey
// - Successful send opens Quick Log prefilled with the email subject
// - provider_ambiguous reuses the SAME idempotencyKey cleanly on retry
import { test } from "node:test";
import assert from "node:assert/strict";
import { page, setField, settle } from "./crm-helpers.mjs";

const SCRIPTS = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/app.js",
  "assets/js/core/follow-up.js",
];

test("direct email sends via connected Gmail and opens prefilled Quick Log", async (t) => {
  const p = await page(SCRIPTS, {});
  if (!p) { t.skip("DOM runtime unavailable"); return; }
  try {
    const sentPayloads = [];
    p.store.messageTemplates = { list: async () => [] };
    p.store.mailbox = {
      status: async () => ({
        personal: { gmail: { status: "connected", email_address: "agent@gmail.com" }, microsoft: null },
        shared: { gmail: null, microsoft: null },
        policy: { mode: "members_own" },
      }),
    };
    p.store.emailSenderProfile = { get: async () => null };
    p.store.directEmail = {
      send: async (payload) => {
        sentPayloads.push(payload);
        return {
          id: "00000000-0000-4000-8000-000000000001",
          status: "sent",
          recipient: "dana@example.com",
          sender_address: "agent@gmail.com",
        };
      },
    };

    p.window.App.followUp.openMessagePicker(
      { id: "ct_1", name: "Dana Cruz", email: "dana@example.com" },
      "email",
    );
    await settle(p.window);

    const modal = p.modal();
    const sendBtn = modal.querySelector('[data-role="fu-send"]');
    assert.ok(sendBtn && sendBtn.style.display !== "none", "Send email button is visible");
    assert.match(modal.querySelector("#fuHelp").textContent, /dana@example\.com/);
    assert.match(modal.querySelector("#fuHelp").textContent, /agent@gmail\.com/);

    setField(modal, "#fuSubject", "Showing confirmation");
    setField(modal, "#fuBody", "Hi Dana, confirming tomorrow at 2pm.");
    sendBtn.click();
    await settle(p.window);

    assert.equal(sentPayloads.length, 1);
    assert.equal(sentPayloads[0].contactId, "ct_1");
    assert.equal(sentPayloads[0].subject, "Showing confirmation");
    assert.equal(sentPayloads[0].bodyText, "Hi Dana, confirming tomorrow at 2pm.");
    assert.ok(sentPayloads[0].idempotencyKey);

    // Quick Log opened automatically with Email note prefilled
    const quickLog = p.modal();
    assert.ok(quickLog, "Quick Log opened after direct send");
    assert.equal(quickLog.querySelector("#fuNote").value, "Email sent: Showing confirmation");
  } finally {
    p.close();
  }
});

test("ambiguous direct-send error keeps the exact same idempotencyKey for retry", async (t) => {
  const p = await page(SCRIPTS, {});
  if (!p) { t.skip("DOM runtime unavailable"); return; }
  try {
    const keys = [];
    let attempt = 0;
    p.store.messageTemplates = { list: async () => [] };
    p.store.mailbox = {
      status: async () => ({
        personal: { gmail: { status: "connected", email_address: "agent@gmail.com" }, microsoft: null },
        shared: { gmail: null, microsoft: null },
        policy: { mode: "members_own" },
      }),
    };
    p.store.emailSenderProfile = { get: async () => null };
    p.store.directEmail = {
      send: async (payload) => {
        keys.push(payload.idempotencyKey);
        attempt++;
        if (attempt === 1) {
          const err = new Error("provider_ambiguous");
          err.code = "provider_ambiguous";
          err.retryable = true;
          throw err;
        }
        return { id: "00000000-0000-4000-8000-000000000002", status: "sent", recipient: "dana@example.com", sender_address: "agent@gmail.com" };
      },
    };

    p.window.App.followUp.openMessagePicker(
      { id: "ct_1", name: "Dana Cruz", email: "dana@example.com" },
      "email",
    );
    await settle(p.window);

    const modal = p.modal();
    setField(modal, "#fuSubject", "Retry check");
    setField(modal, "#fuBody", "Testing ambiguous retry key");
    modal.querySelector('[data-role="fu-send"]').click();
    await settle(p.window);

    assert.match(modal.querySelector("#fuSendStatus").textContent, /Could not confirm delivery/);
    modal.querySelector('[data-role="fu-send"]').click();
    await settle(p.window);

    assert.equal(keys.length, 2);
    assert.equal(keys[0], keys[1], "retry reused exact same idempotencyKey");
  } finally {
    p.close();
  }
});
