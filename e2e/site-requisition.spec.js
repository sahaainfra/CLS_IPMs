import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { siteDesk } from "../seeds/demo/site.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { createIssue } from "../src/server/modules/inv/issues.js";
import { cancelRequisition } from "../src/server/modules/inv/requisitions.js";
import { withProc } from "../src/server/modules/proc/index.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, data, desk;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    seedSiteRequestRows(db, config);
    desk = siteDesk(db, config, (x) => withBudget(withProc(withInv(x))));
    desk.at("2026-12-18 11:55");
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-093/";
// `part` is what the picture is about: on a phone the item scrolls inside its page.
async function review(page, w, name, full = true, part = null) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  if (part && w < 700)
    await part.evaluate((e) => e.scrollIntoView({ block: "start" }));
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && !(part && w < 700) && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  one = (sql, ...args) => data.prepare(sql).get(...args),
  item = (reference) =>
    one("SELECT * FROM site_work_items WHERE reference=?", reference),
  png = readFileSync("seeds/demo/service-after.png"),
  picture = { name: "blocks.png", mimeType: "image/png", buffer: png },
  speak = async (page, language) => {
    await page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ language: l }),
        }),
      language,
    );
    await page.reload();
  };
// The Storekeeper hands out a part of the cover blocks of SRQ-0021.
const handOut = () => {
  const line = one(
    "SELECT l.id FROM inv_requisition_lines l JOIN inv_requisitions r ON r.id=l.requisition_id WHERE r.reference='SRQ-0021' ORDER BY l.position LIMIT 1",
  );
  return createIssue(
    desk.deps,
    desk.who("naresh.p"),
    {
      kind: "WBS",
      storeId: one("SELECT id FROM inv_stores WHERE code='LVR-YD'").id,
      lines: [{ requisitionLineId: line.id, quantityMilli: 500000 }],
    },
    crypto.randomUUID(),
  ).reference;
};
// An action stands on the page, or behind More on a phone.
async function press(page, w, reference, name) {
  await expect(page.locator("[data-item]")).toContainText(reference);
  const bar =
      w < 700 ? page.locator(".phoneAction") : page.locator("[data-item]"),
    there = bar.locator(":scope > button, .siteButtons button", {
      hasText: new RegExp("^" + name + "$"),
    });
  if (w < 700 && !(await there.count())) {
    await button(bar, "More").click();
    await button(page.getByRole("dialog"), name).click();
  } else await there.first().click();
}
everySize(
  "Requests of the work desk",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      detail = root.locator("[data-item]"),
      card = (reference) => root.locator('[data-request="' + reference + '"]'),
      step = (reference, key) =>
        card(reference).locator('[data-step="' + key + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    await page.goto("/#/site/requisitions?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Requisitions from site");
    await expect(card("SRQ-0021").first()).toContainText("WI-0103");
    await expect(step("SRQ-0021", "RAISED").first()).toContainText("Raju B");
    await expect(step("SRQ-0021", "APPROVED").first()).toContainText(
      "Approval not needed",
    );
    await expect(step("SRQ-0021", "ALLOCATED").first()).toContainText(
      "Naresh P",
    );
    await expect(card("SRQ-0021").first()).toContainText("₹38,500.00");
    await review(page, w, "requests");
    await root.locator('[data-state="all"]').click();
    await expect(card("SRQ-0013").first()).toContainText("Received");
    // The steel of slab 14 against its norm.
    await page.goto("/#/site/desk?project=LVR-A&id=" + item("WI-0101").id);
    const use = detail.locator("[data-use]");
    await expect(use).toContainText("Used 7.700 MT");
    await expect(use).toContainText("Allowed 7.725 MT");
    await expect(use.locator(".siteState")).toHaveText("Within");
    await review(page, w, "item-material", true, use);
    // The line comes from the norm, the person changes it.
    await press(page, w, "WI-0101", "Ask for material");
    const steel = dialog.locator('[data-ask="TMT Fe550D · Reinforcement"]');
    await expect(steel.getByRole("spinbutton")).toHaveValue("0.04");
    await expect(steel).toContainText("Within budget");
    await expect(steel).toContainText("0.040 MT");
    await steel.getByRole("spinbutton").fill("0.05");
    await expect(steel).toContainText("More than the December plan");
    await dialog.getByRole("button", { name: "Add material" }).click();
    await dialog.getByLabel("Find the material").fill("wire");
    await dialog.locator(".siteFound button").first().click();
    const wire = dialog.locator('[data-ask="Binding wire 18 SWG"]');
    await wire.getByRole("spinbutton").fill("20");
    await expect(wire).toContainText("In the December plan");
    await review(page, w, "ask", false);
    await dialog.getByLabel("Purpose").fill("WI-0101 slab 14, " + w);
    await button(dialog, "Send request").click();
    await expect(dialog).toHaveCount(0);
    const made = one(
      "SELECT * FROM inv_requisitions WHERE purpose=?",
      "WI-0101 slab 14, " + w,
    );
    expect(made.source_work_item_id).toBe(item("WI-0101").id);
    await expect(card(made.reference)).toContainText("Waiting with");
    await expect(card(made.reference)).toContainText("Naresh P");
    await review(page, w, "item-asked", true, card(made.reference));
    // The next width starts from the same rest of the norm.
    cancelRequisition(desk.deps, desk.who("raju.b"), made.id, crypto.randomUUID());
    // Material that stands at the work front: photo, then one press.
    const slip = handOut();
    await page.goto("/#/site/desk?project=LVR-A");
    await page.goto("/#/site/desk?project=LVR-A&id=" + item("WI-0103").id);
    await press(page, w, "WI-0103", "Receive " + slip);
    await expect(dialog).toContainText("500.000 no.");
    await expect(button(dialog, "Acknowledge")).toBeDisabled();
    await dialog.locator("input[capture]").setInputFiles(picture);
    await expect(dialog.locator(".sitePhotoPick")).toContainText("Photos 1");
    await review(page, w, "receive", false);
    await button(dialog, "Acknowledge").click();
    await expect(dialog).toHaveCount(0);
    const taken = detail.locator('[data-slip="' + slip + '"]');
    await expect(taken).toContainText("Raju B");
    await expect(taken.locator(".askPhoto")).toHaveCount(1);
    await expect(detail.locator('[data-step="material_received"]').first()).toContainText(slip);
    await review(page, w, "received", true, taken);
    // The bridge waits for its Project Manager.
    await projectSession(page, "mahender.g", () => code);
    await page.goto("/#/site/desk?project=NH44-B&id=" + item("WI-0203").id);
    await expect(card("SRQ-0022")).toContainText("Waiting with Venkat S");
    await expect(card("SRQ-0022")).toContainText("₹27,400.00");
    await review(page, w, "waiting", true, card("SRQ-0022"));
  },
  400000,
);
everySize(
  "A request from the picked elements",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      { id } = item("WI-0102"),
      element = (name) => root.locator('[data-element="' + name + '"]'),
      view = (name) => root.locator('[data-view="' + name + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    await page.goto("/#/site/planning?project=LVR-A&id=" + id);
    await expect(element("C1")).toBeVisible();
    for (const name of ["C1", "C2", "C3"])
      if ((await element(name).getAttribute("aria-pressed")) === "false")
        await element(name).click();
    await expect(root.locator("[data-picked]")).toHaveText("Picked 3");
    await view("requests").click();
    await expect(root).toContainText("Nothing is asked for from here until");
    await review(page, w, "elements-need");
    await button(root, "Look at the request").click();
    const lines = dialog.locator('[data-part="elements"]');
    await expect(lines).toContainText("C1, C2, C3");
    await expect(lines).toContainText("0.400 MT");
    await expect(lines).toContainText("C1 0.120 MT · C2 0.135 MT · C3 0.145 MT");
    await expect(lines).toContainText("Not in the approved budget");
    await expect(dialog.locator('[data-part="concrete"]')).toContainText(
      "4.000 m³",
    );
    await dialog.locator(".askLeft summary").click();
    await expect(dialog.locator('[data-left="C1"]')).toContainText(
      "The material has no item code",
    );
    await review(page, w, "elements-ask", false);
    await button(dialog, "Close").first().click();
    for (const [language, words] of [
      ["te", "మెటీరియల్ అడగండి"],
      ["hi", "मटेरियल मांगें"],
    ]) {
      await speak(page, language);
      await page.goto("/#/site/desk?project=LVR-A&id=" + item("WI-0101").id);
      await expect(root.locator("[data-material]")).toBeVisible();
      await review(page, w, "item-" + language, true, root.locator("[data-material]"));
      if (w < 700) await page.locator(".phoneAction button").last().click();
      await page.getByRole("button", { name: words }).last().click();
      await expect(dialog.locator(".askForm")).toBeVisible();
      await review(page, w, "ask-" + language, false);
      await page.keyboard.press("Escape");
    }
    await speak(page, "en");
  },
  400000,
);
// The phone at the site: the request is written without signal, waits on the phone
// and goes once when the signal is back.
test("Ask for material without signal", async ({ page }) => {
  test.setTimeout(240000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    dialog = page.getByRole("dialog"),
    { id } = item("WI-0102"),
    count = () =>
      one(
        "SELECT count(*) n FROM inv_requisitions WHERE source_work_item_id=?",
        id,
      ).n;
  await page.clock.setFixedTime(clock);
  await projectSession(page, "raju.b", () => code);
  const form = page.waitForResponse((r) => r.url().endsWith("/requisition"));
  await page.goto("/#/site/desk?project=LVR-A&id=" + id);
  await form;
  await expect(root.locator("[data-item]")).toContainText("shuttering");
  const before = count();
  await page.context().setOffline(true);
  await press(page, 390, "WI-0102", "Ask for material");
  await dialog.getByRole("button", { name: "Add material" }).click();
  await dialog
    .locator(".siteFound button", { hasText: "Shuttering plywood" })
    .click();
  await dialog.getByRole("spinbutton").fill("12");
  await review(page, 390, "ask-offline", false);
  await button(dialog, "Send request").click();
  await expect(dialog).toHaveCount(0);
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  expect(count()).toBe(before);
  await review(page, 390, "ask-waiting");
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await expect(
    root.locator('[data-material] [data-step="RAISED"]').first(),
  ).toContainText("Raised");
  expect(count()).toBe(before + 1);
  await review(page, 390, "ask-sent");
});
