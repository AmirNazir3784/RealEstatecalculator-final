// Phase 2B: the Today screen and the one-tap follow-up bar.
//
// The things worth pinning: the sections an agent sees and the order they
// are worked through, the links the buttons build (a wrong tel: or wa.me
// number means a call to a stranger), and that the quick log saves through
// ONE atomic completeFollowUp call and writes nothing at all on cancel.
//
// Nothing here sends a message. Every button is a link handed to the
// agent's own phone, and the tests assert the URL rather than any delivery.
import { test } from "node:test";
import assert from "node:assert/strict";
import { browser, settle, SKIP_DOM } from "../helpers/browser.mjs";
import { readFileSync } from "node:fs";

const SCRIPTS = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/follow-up.js",
  "assets/js/app.js",
  "assets/js/pages/release.js",
  "assets/js/pages/tasks.js",
];

const TODAY = "2026-10-15";
const d = (iso) => iso;

/** Contacts are given explicit dates relative to TODAY. */
function world(overrides = {}) {
  const contacts = overrides.contacts || [];
  const tasks = overrides.tasks || [];
  const activities = overrides.activities || [];
  const settings = Object.assign({ currency: "USD", agentName: "Dana Reed" }, overrides.settings || {});
  const deals = overrides.deals || [];
  const milestones = overrides.milestones || [];
  const showings = overrides.showings || [];
  const writes = [];
  const templates = overrides.templates || [];
  return {
    writes,
    store: {
      ensureLoaded: async () => {},
      getState: () => ({
        contacts, tasks, activities, properties: [], deals, showings,
        milestones, referrals: [], settings,
      }),
      messageTemplates: { list: async () => templates },
      contacts: {
        get: async (id) => contacts.find((c) => c.id === id) || null,
        update: async (id, patch) => {
          writes.push(["contacts.update", id, patch]);
          const c = contacts.find((x) => x.id === id);
          if (c) Object.assign(c, patch);
          return c;
        },
      },
      activities: {
        create: async (model) => { writes.push(["activities.create", model]); return { id: "ac_1", ...model }; },
      },
      // The atomic follow-up completion (realtoros_complete_followup via
      // the data service): one call that records the activity AND resolves
      // the contact's dates. Applies its effects to the world like the
      // real RPC's return would.
      completeFollowUp: async (model, contactId, lastContact, nextFollowUp) => {
        writes.push(["completeFollowUp", model, contactId, lastContact, nextFollowUp]);
        const activity = { id: model.id || "ac_1", ...model };
        activities.push(activity);
        const c = contacts.find((x) => x.id === contactId);
        if (c) { c.lastContact = lastContact; c.nextFollowUp = nextFollowUp; }
        return { activity, contact: c };
      },
      tasks: {
        get: async (id) => tasks.find((t) => t.id === id) || null,
        update: async (id, patch) => {
          writes.push(["tasks.update", id, patch]);
          const task = tasks.find((t) => t.id === id);
          if (task) Object.assign(task, patch);
          return task;
        },
      },
    },
  };
}

const open = [];

async function today(overrides) {
  const w = world(overrides);
  const b = await browser(SCRIPTS, { store: w.store });
  if (!b) return null;
  open.push(b);
  // Freeze "today" so the sections are deterministic.
  b.window.App.util.todayISO = () => TODAY;
  const pane = b.document.createElement("div");
  b.document.body.appendChild(pane);
  await b.window.App.pages.release.renderDaily(pane);
  await settle(b.window);
  return Object.assign({}, b, { pane, writes: w.writes, store: w.store });
}

function closeAll() {
  while (open.length) {
    const b = open.pop();
    try { b.close(); } catch (e) { /* already gone */ }
  }
}

function domTest(name, fn) {
  test(name, async (t) => {
    const probe = await today({});
    if (!probe) return t.skip(SKIP_DOM);
    closeAll();
    try { await fn(); } finally { closeAll(); }
  });
}

const sectionTitles = (p) =>
  Array.from(p.pane.querySelectorAll(".today-section .card-title")).map((el) => el.textContent.replace(/\s+/g, " ").trim());
const rowNames = (p, sectionId) =>
  Array.from(p.pane.querySelectorAll(`[data-today-section="${sectionId}"] .today-row-name`)).map((el) => el.textContent.trim());
const modal = (p) => p.document.querySelector(".modal");

const contact = (over = {}) => Object.assign({
  id: "c" + Math.random().toString(36).slice(2, 8),
  name: "Pat Lee", stage: "New Lead", temperature: "Warm",
  email: "", phone: "", lastContact: null, nextFollowUp: null,
  replyDetectedAt: null, createdAt: "2026-01-01T00:00:00Z",
}, over);

// ---------------------------------------------------------------- sections

domTest("the working sections appear in order, each with its count", async () => {
  const p = await today({
    contacts: [
      contact({ id: "o1", name: "Overdue One", nextFollowUp: d("2026-10-12") }),
      contact({ id: "t1", name: "Due Today", nextFollowUp: TODAY }),
      contact({ id: "n1", name: "Brand New", createdAt: "2026-10-14T09:00:00Z" }),
      contact({ id: "r1", name: "Replied Recently", replyDetectedAt: "2026-10-13T09:00:00Z", lastContact: "2026-10-01" }),
    ],
    tasks: [{ id: "tk1", title: "Ring the lender", status: "Open", dueDate: "2026-10-14", priority: "High" }],
  });
  // Tasks moved into the Today's tasks & calls card; the contact
  // working lists keep their order and counts below the summary.
  assert.deepEqual(sectionTitles(p), [
    "Overdue follow-ups 1",
    "Follow-ups due today 1",
    "New, not yet contacted 1",
    "Replied recently 1",
  ]);
  assert.match(p.pane.querySelector("[data-today-tasks]").textContent, /Ring the lender/);
});

domTest("an empty section is hidden, and a completely clear day says so", async () => {
  const p = await today({
    contacts: [contact({ id: "t1", name: "Only One Due", nextFollowUp: TODAY })],
  });
  assert.deepEqual(sectionTitles(p), ["Follow-ups due today 1"]);

  const clear = await today({ contacts: [contact({ id: "x", name: "Nothing Due" })], tasks: [] });
  assert.deepEqual(sectionTitles(clear), []);
  assert.match(clear.pane.textContent, /All clear for today/);
  assert.ok(clear.pane.querySelector("[data-today-allclear]"), "honest all-clear card");
  assert.match(clear.pane.querySelector("[data-today-pipeline]").textContent, /No deals yet/);
  assert.match(clear.pane.querySelector("[data-today-tasks]").textContent, /No tasks today/);
});

domTest("rows run Hot, then Warm, then Cold, and oldest due first inside a temperature", async () => {
  const p = await today({
    contacts: [
      contact({ id: "a", name: "Cold Old", temperature: "Cold", nextFollowUp: "2026-10-01" }),
      contact({ id: "b", name: "Warm New", temperature: "Warm", nextFollowUp: "2026-10-13" }),
      contact({ id: "c", name: "Hot New", temperature: "Hot", nextFollowUp: "2026-10-13" }),
      contact({ id: "e", name: "Hot Old", temperature: "Hot", nextFollowUp: "2026-10-02" }),
      contact({ id: "f", name: "Warm Old", temperature: "Warm", nextFollowUp: "2026-10-05" }),
    ],
  });
  assert.deepEqual(rowNames(p, "overdue"),
    ["Hot Old", "Hot New", "Warm Old", "Warm New", "Cold Old"]);
});

domTest("a row says how overdue it is, and when it was last contacted", async () => {
  const p = await today({
    contacts: [
      contact({ id: "a", name: "Three Days", nextFollowUp: "2026-10-12", lastContact: "2026-09-30" }),
      contact({ id: "b", name: "Never Reached", nextFollowUp: TODAY }),
    ],
  });
  const overdueRow = p.pane.querySelector('[data-contact-row="a"]').textContent;
  assert.match(overdueRow, /3 days overdue/);
  assert.match(overdueRow, /Last contact/);
  const todayRow = p.pane.querySelector('[data-contact-row="b"]').textContent;
  assert.match(todayRow, /Due today/);
  assert.match(todayRow, /Never contacted/);
});

domTest("a contact with a logged activity is not 'not yet contacted'", async () => {
  const p = await today({
    contacts: [
      contact({ id: "fresh", name: "Untouched", createdAt: "2026-10-14T09:00:00Z" }),
      contact({ id: "called", name: "Already Called", createdAt: "2026-10-14T09:00:00Z" }),
      contact({ id: "old", name: "Too Old", createdAt: "2026-08-01T09:00:00Z" }),
    ],
    activities: [{ id: "ac1", contactId: "called", type: "Call" }],
  });
  assert.deepEqual(rowNames(p, "new"), ["Untouched"],
    "a logged activity, or being older than 14 days, takes a contact out of this section");
});

domTest("a section caps at 50 rows and offers the rest", async () => {
  const many = [];
  for (let i = 0; i < 57; i++) {
    many.push(contact({ id: "m" + i, name: "Lead " + String(i).padStart(2, "0"), nextFollowUp: TODAY }));
  }
  const p = await today({ contacts: many });
  assert.equal(rowNames(p, "today").length, 50);
  const more = p.pane.querySelector('[data-today-more="today"]');
  assert.ok(more, "there must be a way to see the rest");
  assert.match(more.textContent, /Show 7 more/);

  more.click();
  await settle(p.window);
  assert.equal(rowNames(p, "today").length, 57);
  assert.equal(p.pane.querySelector('[data-today-more="today"]'), null, "and then no more button");
});

// ---------------------------------------------------------------- the bar

domTest("a button is only offered when the contact can actually be reached that way", async () => {
  const p = await today({
    contacts: [
      contact({ id: "both", name: "Both", nextFollowUp: TODAY, phone: "555 123 4567", email: "both@example.com" }),
      contact({ id: "phone", name: "Phone Only", nextFollowUp: TODAY, phone: "555 123 4567" }),
      contact({ id: "mail", name: "Email Only", nextFollowUp: TODAY, email: "mail@example.com" }),
      contact({ id: "none", name: "Neither", nextFollowUp: TODAY }),
    ],
  });
  const actions = (id) => Array.from(
    p.pane.querySelectorAll(`[data-contact-row="${id}"] [data-fu-action]`)).map((b) => b.getAttribute("data-fu-action"));
  assert.deepEqual(actions("both"), ["call", "sms", "whatsapp", "email", "log"]);
  assert.deepEqual(actions("phone"), ["call", "sms", "whatsapp", "log"]);
  assert.deepEqual(actions("mail"), ["email", "log"]);
  assert.deepEqual(actions("none"), ["log"],
    "with no phone and no email there is still something to record");
});

domTest("tel, sms, wa.me and mailto links are built correctly and URL-encoded", async () => {
  const p = await today({ contacts: [contact({ id: "a", name: "Pat Lee" })] });
  const fu = p.window.App.followUp;
  const c = { id: "a", name: "Pat Lee", phone: "+971 50 123 4567", email: "pat+crm@example.com" };

  assert.equal(fu.telUrl(c, ""), "tel:+971501234567");
  assert.equal(fu.whatsappUrl(c, "", ""), "https://wa.me/971501234567",
    "wa.me takes digits only, with no plus");

  // A message with characters that would otherwise break the URL.
  const msg = "Hi Pat & co — 50% off?\nCall me";
  // Phase 2C: "?&body=" rather than "?body=", which is what makes one link
  // work on both iOS and Android.
  const sms = fu.smsUrl(c, msg, "");
  assert.ok(sms.startsWith("sms:+971501234567?&body="), sms);
  assert.ok(!sms.slice("sms:+971501234567?&body=".length).includes("&"),
    "the ampersand in the message itself is still encoded: " + sms);
  assert.equal(decodeURIComponent(sms.split("?&body=")[1]), msg);

  const wa = fu.whatsappUrl(c, msg, "");
  assert.equal(decodeURIComponent(wa.split("?text=")[1]), msg);

  const mail = fu.mailtoUrl(c, "Your search & shortlist", "Line one\nLine two");
  assert.ok(mail.startsWith("mailto:pat+crm@example.com?"), "the address stays readable: " + mail);
  assert.match(mail, /subject=Your%20search%20%26%20shortlist/);
  assert.equal(decodeURIComponent(mail.split("body=")[1]), "Line one\nLine two");
});

domTest("a number with no country code gets the workspace default, and none without one", async () => {
  const p = await today({ contacts: [contact({ id: "a" })], settings: { defaultCountryCode: "+971" } });
  const fu = p.window.App.followUp;
  const local = { phone: "050 123 4567" };

  // The trunk 0 is not part of the international form.
  assert.equal(fu.parsePhone(local.phone, "+971").digits, "971501234567");
  assert.equal(fu.telUrl(local, "+971"), "tel:+971501234567");
  assert.equal(fu.whatsappUrl(local, "", "+971"), "https://wa.me/971501234567");

  // 00 is the other way of writing +, and must not be prefixed again.
  assert.equal(fu.parsePhone("00971501234567", "+44").digits, "971501234567");
  // An explicit + wins over the default.
  assert.equal(fu.parsePhone("+15551234567", "+971").digits, "15551234567");
  // With no default set, the number is used exactly as stored.
  const bare = fu.parsePhone("5551234567", "");
  assert.equal(bare.digits, "5551234567");
  assert.equal(bare.known, false);
  assert.equal(fu.telUrl({ phone: "5551234567" }, ""), "tel:5551234567");
  // The workspace setting is picked up without being passed in.
  assert.equal(fu.telUrl({ phone: "050 123 4567" }), "tel:+971501234567");
});

domTest("a template fills the merge fields before the agent edits it", async () => {
  const p = await today({
    contacts: [contact({ id: "a", name: "Pat Lee", nextFollowUp: TODAY, phone: "5551234567" })],
    templates: [{
      id: "t1", name: "Check in", is_active: true,
      subject: "Hello {{first_name}}", body_text: "Hi {{first_name}}, it is {{agent_name}}. Reply to {{email}}. {{unknown_tag}}",
    }],
    settings: { agentName: "Dana Reed" },
  });

  p.pane.querySelector('[data-contact-row="a"] [data-fu-action="sms"]').click();
  await settle(p.window);
  const m = modal(p);
  assert.ok(m, "the message picker opens");

  const sel = m.querySelector("#fuTemplate");
  sel.value = "t1";
  sel.dispatchEvent(new p.window.Event("change", { bubbles: true }));
  await settle(p.window);

  assert.equal(m.querySelector("#fuBody").value,
    "Hi Pat, it is Dana Reed. Reply to . {{unknown_tag}}",
    "known tags are filled, a blank value is blank, and an unknown tag is left visible");
});

// ---------------------------------------------------------------- quick log

domTest("saving the quick log writes one activity and moves the contact on", async () => {
  const p = await today({
    contacts: [contact({ id: "a", name: "Pat Lee", nextFollowUp: "2026-10-12", phone: "5551234567" })],
  });
  p.pane.querySelector('[data-contact-row="a"] [data-fu-action="log"]').click();
  await settle(p.window);
  const m = modal(p);

  m.querySelector('[data-fu-outcome="voicemail"]').click();
  m.querySelector("#fuNote").value = "Left a message about the viewing";
  m.querySelector('[data-fu-next="d3"]').click();
  await settle(p.window);
  m.querySelector('[data-role="save"]').click();
  await settle(p.window);

  // ONE atomic write: the activity and the date change travel together
  // through completeFollowUp — never an activities.create followed by a
  // contacts.update that could strand one without the other.
  assert.equal(p.writes.length, 1, "exactly one write: " + JSON.stringify(p.writes.map((w) => w[0])));
  const done = p.writes[0];
  assert.equal(done[0], "completeFollowUp");
  assert.equal(done[1].type, "Call", "a voicemail is a call in the timeline");
  assert.equal(done[1].outcome, "Left voicemail");
  assert.equal(done[1].contactId, "a");
  assert.equal(done[1].notes, "Left a message about the viewing");
  assert.equal(done[2], "a");
  assert.equal(done[3], TODAY, "last-contact is today");
  assert.equal(done[4], "2026-10-18", "next follow-up is 3 days from today");

  // The list redrew, and the row left the overdue section because it is no
  // longer overdue — the agent sees the effect of what they just logged.
  assert.ok(!rowNames(p, "overdue").includes("Pat Lee"),
    "the logged contact must leave the overdue section");
  assert.ok(!sectionTitles(p).some((t) => t.startsWith("Overdue")),
    "and with nothing else overdue the section is gone: " + JSON.stringify(sectionTitles(p)));
});

domTest("'None' clears the follow-up date instead of leaving it behind", async () => {
  const p = await today({
    contacts: [contact({ id: "a", name: "Pat Lee", nextFollowUp: "2026-10-12", phone: "5551234567" })],
  });
  p.pane.querySelector('[data-contact-row="a"] [data-fu-action="log"]').click();
  await settle(p.window);
  const m = modal(p);
  m.querySelector('[data-role="save"]').click();   // None is the default
  await settle(p.window);

  assert.equal(p.writes.length, 1, "exactly one write");
  const done = p.writes[0];
  assert.equal(done[0], "completeFollowUp");
  assert.strictEqual(done[4], null,
    "None is passed as an explicit null: the stored follow-up date is cleared, not kept");
  assert.equal(done[3], TODAY, "last-contact still advances");
  assert.strictEqual(p.store.getState().contacts[0].nextFollowUp, null);
  assert.ok(!rowNames(p, "overdue").includes("Pat Lee"),
    "with the date cleared the contact leaves the overdue section");
});

domTest("cancelling the quick log writes nothing at all", async () => {
  const p = await today({
    contacts: [contact({ id: "a", name: "Pat Lee", nextFollowUp: "2026-10-12" })],
  });
  p.pane.querySelector('[data-contact-row="a"] [data-fu-action="log"]').click();
  await settle(p.window);
  const m = modal(p);
  m.querySelector('[data-fu-outcome="reached"]').click();
  m.querySelector("#fuNote").value = "typed but abandoned";
  m.querySelector('[data-role="cancel"]').click();
  await settle(p.window);

  assert.deepEqual(p.writes, [], "cancel means cancel");
});

// ---------------------------------------------------------------- escaping

domTest("a contact's own text is shown, never executed", async () => {
  const p = await today({
    contacts: [contact({
      id: "x",
      name: '<img src=x onerror="window.__pwned=1">',
      nextFollowUp: TODAY,
      stage: '"><script>window.__pwned=1</script>',
      phone: "5551234567",
    })],
  });
  assert.equal(p.window.__pwned, undefined, "nothing ran");
  assert.equal(p.pane.querySelector("img"), null, "the markup was not parsed as markup");
  assert.equal(p.pane.querySelector("script"), null);
  assert.ok(p.pane.textContent.includes("onerror"), "and the text is still displayed literally");
});

domTest("deadlines, closings and showings needs-attention counts show on Today", async () => {
  const p = await today({
    settings: { pipelineStages: [{ name: "Under Contract" }, { name: "Closed", terminal: "won" }] },
    deals: [
      { id: "dl_late", name: "Late Closing Deal", stage: "Under Contract", closeDate: "2026-10-10" },
      { id: "dl_soon", name: "Soon Closing Deal", stage: "Under Contract", closeDate: "2026-10-20" },
      { id: "dl_done", name: "Closed Deal", stage: "Closed", closeDate: "2026-10-10" },
      { id: "dl_far", name: "Far Closing Deal", stage: "Under Contract", closeDate: "2026-12-25" },
    ],
    milestones: [
      { id: "ms_1", dealId: "dl_soon", title: "Inspection deadline", dueDate: "2026-10-17", status: "Pending" },
      { id: "ms_2", dealId: "dl_soon", title: "Finished deadline", dueDate: "2026-10-16", status: "Complete" },
    ],
    showings: [
      { id: "sh_1", notes: "Elm Street showing", date: "2026-10-16", time: "10:00", status: "Scheduled" },
    ],
  });
  const deadlineNames = (kind) =>
    Array.from(p.pane.querySelectorAll(`[data-deadline-kind="${kind}"] .today-row-name`)).map((el) => el.textContent.trim());
  assert.deepEqual(deadlineNames("pastDueClosings"), ["Late Closing Deal"]);
  assert.deepEqual(deadlineNames("dealDeadlines"), ["Inspection deadline"]);
  assert.deepEqual(deadlineNames("upcomingClosings"), ["Soon Closing Deal"]);
  assert.deepEqual(deadlineNames("upcomingShowings"), ["Elm Street showing"]);
  // One truthful deadlines section: the soon closing is not listed a
  // second time under an "Upcoming closings" working list, overdue
  // rows sit under their own heading, and the header count is the
  // 4 deadline rows shown (the far closing is not counted).
  assert.equal(p.pane.querySelector('[data-today-section="upcomingClosings"]'), null);
  assert.doesNotMatch(p.pane.textContent, /Upcoming closings \(next 30 days\)/);
  assert.match(p.pane.querySelector('[data-deadline-group="overdue"]').textContent, /Overdue 1/);
  assert.match(p.pane.querySelector("[data-today-deadlines]").textContent, /Overdue first, then the next 7 days\./);
  assert.match(p.pane.querySelector(".today-sub").textContent, /Oct 15, 2026 · 4 items need you/);
});

// ---------------------------------------------------------------- easy layout

domTest("greeting, max 3 priorities, pipeline bars from real deals", async () => {
  const p = await today({
    settings: { pipelineStages: [{ name: "New", order: 1 }, { name: "Under Contract", order: 2 }, { name: "Closed", order: 3, terminal: "won" }] },
    contacts: [
      contact({ id: "o1", name: "Overdue One", nextFollowUp: "2026-10-12", phone: "5551234567" }),
      contact({ id: "r1", name: "Replied One", replyDetectedAt: "2026-10-14T09:00:00Z", lastContact: "2026-10-01" }),
      contact({ id: "n1", name: "New One", createdAt: "2026-10-14T09:00:00Z" }),
      contact({ id: "n2", name: "New Two", createdAt: "2026-10-14T10:00:00Z" }),
    ],
    deals: [
      { id: "d1", name: "Deal A", stage: "New" },
      { id: "d2", name: "Deal B", stage: "New" },
      { id: "d3", name: "Deal C", stage: "Under Contract" },
      { id: "d4", name: "Deal D", stage: "Closed" },
    ],
  });
  assert.match(p.pane.querySelector(".today-greeting").textContent, /Good (morning|afternoon|evening), Dana/);
  assert.match(p.pane.querySelector(".today-sub").textContent, /\d+ items need you/, "plural subtitle");
  assert.doesNotMatch(p.pane.querySelector(".today-sub").textContent, /item\(s\)/);
  const prios = Array.from(p.pane.querySelectorAll("[data-today-priority]"));
  assert.equal(prios.length, 3, "never more than 3 priority cards");
  assert.match(prios[0].textContent, /Past due/);
  assert.match(prios[0].textContent, /Overdue One/);
  assert.match(prios[1].textContent, /Reply waiting/);
  assert.match(prios[2].textContent, /2 new leads not yet contacted/);
  const pipe = p.pane.querySelector("[data-today-pipeline]").textContent.replace(/\s+/g, " ");
  assert.match(pipe, /New\s*2 deals/);
  assert.match(pipe, /Under Contract\s*1 deal/);
  assert.doesNotMatch(pipe, /Closed/, "terminal stages are not pipeline");
});

domTest("subtitle uses singular for exactly one item", async () => {
  const p = await today({
    contacts: [contact({ id: "o1", name: "Overdue One", nextFollowUp: "2026-10-12" })],
  });
  assert.match(p.pane.querySelector(".today-sub").textContent, /1 item needs you/);
});

domTest("task checkbox completes through the store and shows Done", async () => {
  const p = await today({
    tasks: [{ id: "tk1", title: "Ring the lender", status: "Open", dueDate: TODAY, priority: "High" }],
  });
  const box = p.pane.querySelector('[data-today-task-toggle="tk1"]');
  assert.ok(box, "checkbox present");
  box.click();
  await settle(p.window);
  assert.equal(JSON.stringify(p.writes), JSON.stringify([["tasks.update", "tk1", { status: "Completed" }]]));
});

test("greeting is larger and Today top spacing is tightened", () => {
  const css = readFileSync(new URL("../../app/assets/css/realtoros.css", import.meta.url), "utf8");
  assert.match(css, /#page:has\(\.today-easy\) \{ padding-top: 14px; \}/);
  assert.match(css, /\.today-greeting \{[^}]*font-size: 40px;/);
  assert.match(css, /\.today-greeting \{ font-size: 30px; \}/);
  assert.match(css, /\.today-head \{[^}]*margin: 0 0 16px;/);
});
