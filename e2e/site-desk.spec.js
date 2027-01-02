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
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-092/";
async function review(page, w, name, full = true) {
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
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  item = (reference) =>
    data
      .prepare("SELECT * FROM site_work_items WHERE reference=?")
      .get(reference),
  png = readFileSync("seeds/demo/service-after.png");
everySize(
  "My work desk",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      row = (reference) =>
        root.locator('.deskRow[data-ref="' + reference + '"]'),
      detail = root.locator("[data-item]"),
      tab = (key) => root.locator('[data-tab="' + key + '"]');
    // A filter stands in the bar, or in the sheet of a phone.
    const filter = async (key) => {
      if (phone) await button(root, "Filters").click();
      await page.locator('[data-filter="' + key + '"]').click();
      if (phone) await page.keyboard.press("Escape");
    };
    // An action stands on the page, or behind More on a phone.
    const press = async (name) => {
      const bar = phone ? page.locator(".phoneAction") : detail,
        there = bar.locator(":scope > button, .siteButtons button", {
          hasText: new RegExp("^" + name + "$"),
        });
      if (phone && !(await there.count())) {
        await button(bar, "More").click();
        await button(page.getByRole("dialog"), name).click();
      } else await there.first().click();
    };
    await page.clock.setFixedTime(clock);
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/site/desk?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("My work desk");
    // The first width finds the seven of the demo; later ones also what it gave out.
    const open = data
      .prepare(
        "SELECT count(*) n FROM site_work_items WHERE project_id='LVR-A' AND kind<>'REQUEST' AND state NOT IN ('CLOSED','REJECTED')",
      )
      .get().n;
    if (w !== 390) expect(open).toBe(7);
    await expect(tab("monitoring")).toHaveText("Monitoring " + open);
    await expect(tab("requests")).toHaveText("Requests 0");
    await expect(root.locator(".deskRow")).toHaveCount(open);
    await expect(row("WI-0099")).toContainText("Overdue");
    await expect(row("WI-0101")).toContainText("Kiran J → Raju B");
    await review(page, w, "desk");
    await filter("overdue");
    await expect(root.locator(".deskRow")).toHaveCount(1);
    await filter("open");
    await row("WI-0101").click();
    await expect(detail).toHaveAttribute("data-item", "WI-0101");
    await expect(detail).toContainText("26 / 34 · Short");
    await expect(detail).toContainText("2.500 MT / 2.540 MT");
    await expect(detail).toContainText("LVR-STR-TB-112 Rev C");
    await expect(detail.locator("[data-step]")).toHaveCount(3);
    await expect(detail.locator(".sitePhotos img")).toHaveCount(3);
    await review(page, w, "item");
    // Kiran gives out work, and Ramya checks it.
    await page.goto("/#/site/desk?project=LVR-A");
    await button(root, "Assign work").click();
    const title = "Bar cutting for slab 15, " + w;
    await dialog.getByLabel("What is to be done").fill(title);
    await dialog.getByLabel("Checked by").selectOption({ label: "Ramya D" });
    await dialog.getByLabel("WBS code").selectOption("LVR-A.04.002");
    await expect(dialog.locator("[data-drawing]").first()).toContainText(
      "LVR-STR-TB-112 Rev C",
    );
    await review(page, w, "assign", false);
    await button(dialog, "Assign work").click();
    await expect(dialog).toHaveCount(0);
    await expect(detail).toContainText(title);
    await press("Start");
    await expect(detail).toContainText("Working");
    await press("Submit proof");
    await button(dialog, "Submit proof").click();
    await expect(detail).toContainText("To check");
    await expect(detail).toContainText("Ramya D");
    // The reviewer finds it under Approvals. Sent back without a reason: no.
    await projectSession(page, "ramya.d", () => code);
    await page.goto("/#/site/desk?project=LVR-A");
    await tab("approvals").click();
    await root.locator(".deskRow", { hasText: title }).click();
    await review(page, w, "check");
    await press("Send back");
    await button(dialog, "Send back").click();
    await expect(dialog.getByLabel("Remark")).toBeFocused();
    await dialog.getByLabel("Remark").fill("Cover blocks are missing");
    await button(dialog, "Send back").click();
    await expect(dialog).toHaveCount(0);
    await expect(detail).toContainText("Cover blocks are missing");
    // All of it was made with signal.
    await expect(detail).not.toContainText("Without signal");
    await expect(detail).toContainText("Sent back");
    // The blocked work of the bridge names its query.
    await projectSession(page, "gopal.k", () => code);
    await page.goto("/#/site/desk?project=NH44-B&id=" + item("WI-0206").id);
    await expect(detail).toContainText("TQ-0015");
    await expect(detail).toContainText("Technical query");
    await review(page, w, "blocked");
  },
  300000,
);
everySize(
  "Daily planning and the elements",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      element = (name) => root.locator('[data-element="' + name + '"]'),
      total = (n) => root.locator("tfoot [data-total]").nth(n),
      view = (key) => root.locator('[data-view="' + key + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    await page.goto("/#/site/planning?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Daily planning");
    const unit = (u) => root.locator('[data-unit="' + u + '"]');
    await expect(unit("MT")).toContainText("7.500");
    await expect(unit("MT")).toContainText("7.620");
    await expect(unit("MT")).toContainText("98.43");
    await expect(unit("m²")).toContainText("96.000");
    await expect(unit("m²")).toContainText("120.000");
    await review(page, w, "planning");
    await button(root, "Tomorrow").click();
    // The two that go on, and the slab edge of 19 Dec (ERP-117).
    await expect(root.locator(".deskRow")).toHaveCount(3);
    await expect(root.locator(".deskRow").first()).toContainText("Open since");
    await root.locator('.deskRow[data-ref="WI-0102"]').click();
    // The drawing stands first, before anything is picked.
    await expect(root.locator('[data-drawing="LVR-STR-TB-208"]')).toContainText(
      "LVR-STR-TB-208 Rev B",
    );
    await expect(root.locator("[data-element]")).toHaveCount(6);
    const clear = button(root, "Clear");
    if (await clear.isEnabled()) await clear.click();
    const saved = () =>
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/site/selection") && r.request().method() === "PUT",
      );
    await element("C1").click();
    await expect(total(0)).toHaveText("0.120");
    // Two taps, one after the other: the last picks count and are saved once.
    const put = saved();
    await element("C2").click();
    await expect(total(0)).toHaveText("0.255");
    await expect(total(1)).toHaveText("2.550");
    expect((await (await put).json()).data.elements).toHaveLength(2);
    await element("C3").press("Enter");
    await expect(total(0)).toHaveText("0.400");
    await expect(total(1)).toHaveText("4.000");
    await expect(total(2)).toHaveText("8.000");
    await expect(root.locator("[data-picked]")).toHaveText("Picked 3");
    await review(page, w, "elements");
    // One off again: only the others stay in the totals.
    const less = saved();
    await element("C1").click();
    await expect(total(0)).toHaveText("0.280");
    await less;
    const more = saved();
    await element("C1").click();
    await more;
    await view("materials").click();
    await expect(root).toContainText("BBS-208");
    await expect(root).toContainText("The material has no item code");
    await review(page, w, "materials");
    await view("requests").click();
    const bars = root.locator("[data-request]").first();
    await expect(bars.locator("[data-rest]")).toHaveText("0.400 MT");
    await expect(root).toContainText("Lines left out 3");
    await review(page, w, "requests");
    await view("concrete").click();
    const mix = root.locator('[data-concrete="M30"]');
    await expect(mix).toContainText("4.000 m³");
    await expect(mix.locator("[data-clear]")).toHaveCount(3);
    await expect(mix.locator("[data-clear]").first()).toContainText(
      "Not cleared",
    );
    await review(page, w, "concrete");
    // The picks are there after a new start, for this day.
    await page.reload();
    await expect(root.locator("[data-picked]")).toHaveText("Picked 3");
    await element("C4").click();
    const bare = root.locator('[data-bare="C4"]');
    await expect(bare).toBeVisible();
    if (await button(bare, "Ask the Quantity Surveyor").count())
      await button(bare, "Ask the Quantity Surveyor").click();
    await expect(bare).toContainText("Asked");
    for (const [language, words] of [
      ["te", "రోజు ప్లానింగ్"],
      ["hi", "रोज़ की प्लानिंग"],
    ]) {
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
      await page.goto("/#/site/planning?project=LVR-A");
      await page.reload();
      await expect(page.locator("h1")).toHaveText(words);
      await review(page, w, "planning-" + language);
    }
    await page.evaluate(() =>
      fetch("/api/v1/iam/me/language", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ language: "en" }),
      }),
    );
  },
  300000,
);
everySize(
  "Element quantities",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/site/quantities?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Element quantities");
    const sheet = root.locator('.deskRow[data-ref="EQS-0001"]');
    await expect(sheet).toContainText("Approved");
    await review(page, w, "quantities");
    await sheet.click();
    await expect(page.locator("h1")).toHaveText("EQS-0001");
    await expect(root.locator("[data-element]")).toHaveCount(3);
    await expect(root).toContainText("Ramesh P");
    await review(page, w, "sheet");
    // A new sheet for the footings of the clubhouse.
    await page.goto("/#/site/quantities?project=LVR-A");
    const open = root.locator('[data-open="LVR-STR-CH-101"]');
    if (await open.count()) {
      await button(open, "Make sheet").click();
      await root
        .getByLabel("Paper that the figures come from")
        .fill("Bar bending schedule BBS-CH-101");
      await button(page, "Add line").click();
      await dialog.getByLabel("Material").fill("TMT");
      await dialog.locator(".siteFound button").first().click();
      await dialog.getByLabel("Quantity").fill("0.085");
      await dialog.getByLabel("Grade").fill("Fe550D");
      await review(page, w, "line", false);
      await button(dialog, "Take over").click();
      await expect(root.locator("[data-element]")).toHaveCount(1);
      await review(page, w, "sheet-form");
      await button(page, "Save").click();
      await expect(page.locator("h1")).toHaveText(/^EQS-/);
      await button(page, "Send for approval").click();
      await expect(root).toContainText("Sent");
      await expect(root).toContainText("Project Manager");
      await review(page, w, "sheet-sent");
    }
  },
  300000,
);
// The phone at the site: progress with a photo and no signal, then the signal is
// back. One step in the history and one row of the daily measurement.
test("Progress without signal", async ({ page }) => {
  test.setTimeout(240000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    dialog = page.getByRole("dialog"),
    { id } = item("WI-0101"),
    count = () => [
      data
        .prepare(
          "SELECT count(*) n FROM site_work_item_events WHERE item_id=? AND action='progress'",
        )
        .get(id).n,
      data
        .prepare(
          "SELECT count(*) n FROM site_daily_measures WHERE work_item_id=? AND day='2026-12-18' AND deleted_at IS NULL",
        )
        .get(id).n,
    ];
  await page.clock.setFixedTime(clock);
  await projectSession(page, "raju.b", () => code);
  await page.goto("/#/site/desk?project=LVR-A&id=" + id);
  await expect(root.locator("[data-item]")).toContainText("Slab 14 Tower B");
  expect(count()).toEqual([1, 0]);
  await page.context().setOffline(true);
  await button(page.locator(".phoneAction"), "Post progress").click();
  await dialog.getByLabel("Done today").fill("2.54");
  await dialog.getByLabel("Remark").fill("Grid D to F tied");
  await dialog.locator("input[capture]").setInputFiles({
    name: "slab.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(dialog.locator(".sitePhotoPick")).toContainText("Photos 1");
  await review(page, 390, "progress", false);
  await button(dialog, "Post progress").click();
  await expect(dialog).toHaveCount(0);
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  await review(page, 390, "progress-waiting");
  expect(count()).toEqual([1, 0]);
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await expect(root.locator("[data-item]")).toContainText(
    "2.540 MT / 2.540 MT",
  );
  expect(count()).toEqual([2, 1]);
  await expect(root.locator("[data-item]")).toContainText("Without signal");
  await review(page, 390, "progress-sent");
});
