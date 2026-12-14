// Properties: unset beds/baths/sqft read as unset (— / blank), never as a
// fake 0. A stored 0 means "not recorded" (the data layer defaults to 0),
// so the list, detail and form must not present it as a real measurement.
import { test } from "node:test";
import assert from "node:assert/strict";
import { page, domTest, settle } from "./crm-helpers.mjs";

const SCRIPTS = [
  "assets/js/core/utils.js",
  "assets/js/core/commission.js",
  "assets/js/core/derived.js",
  "assets/js/core/customization.js",
  "assets/js/app.js",
  "assets/js/pages/properties.js",
];
const dom = (name, fn) => domTest(test, SCRIPTS, name, fn);

const property = (over = {}) => Object.assign({
  id: "pr_1", address: "12 Elm Road", mls: "", status: "Active",
  listPrice: 0, offerPrice: 0, beds: 0, baths: 0, sqft: 0,
  listingDate: null, targetClose: null, contactId: null, url: "", notes: "",
}, over);

async function propertiesPage(seed) {
  const p = await page(SCRIPTS, seed);
  if (!p) return null;
  await p.window.App.pages.properties.renderList(p.pane);
  await settle(p.window);
  return p;
}

dom("unset beds/baths/sqft show — in the list, set values show as recorded", async () => {
  const p = await propertiesPage({
    properties: [
      property({ id: "pr_unset", address: "1 Unset Lane" }),
      property({ id: "pr_set", address: "2 Set Street", beds: 3, baths: 2, sqft: 1450 }),
      property({ id: "pr_beds", address: "3 Beds Only Road", beds: 4 }),
    ],
  });
  const text = p.text();
  assert.doesNotMatch(text, /0 \/ 0/, "no fake 0 / 0: " + text.slice(0, 400));
  assert.match(text, /3 \/ 2/);
  assert.match(text, /4 \/ —/, "beds recorded, baths unset");
  assert.match(text, /1,450/);
});

dom("the add-property form starts beds/baths/sqft blank, not 0", async () => {
  const p = await propertiesPage({ properties: [property()] });
  p.pane.querySelector("#addPropertyBtn").click();
  await settle(p.window);
  const m = p.modal();
  assert.ok(m, "modal opens");
  for (const id of ["#pfBeds", "#pfBaths", "#pfSqft"]) {
    assert.equal(m.querySelector(id).value, "", id + " is blank when unset");
  }
});
