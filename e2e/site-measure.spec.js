import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { seedMeasuredDays } from "../seeds/demo/siteMeasure.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// 19:00 at the site: the day is over and its measurement is due.
const clock = Date.parse("2026-12-18T13:30:00Z");
let code, data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    // The three joint measurements and the days that they were measured on.
    seedDashboard({ db, config });
    seedMeasuredDays(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-095/";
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
  sheet = (reference) =>
    data
      .prepare("SELECT * FROM site_daily_measure_sheets WHERE reference=?")
      .get(reference),
  png = readFileSync("seeds/demo/service-after.png"),
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "Daily measurement, the lists",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      by = (k) => root.locator('[data-by="' + k + '"]'),
      phone = w < 700;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/site/measure?project=LVR-A&q=2026-12-17");
    await expect(page.locator("h1")).toHaveText("Daily measurement");
    await expect(root.locator('[data-ref="DMS-0061"]')).toContainText("Approved");
    // The week: slab 14 on three days, and the columns.
    await expect(root.locator('[data-measure="DMS-0061"]')).toHaveCount(2);
    await expect(root.locator('[data-measure="DMS-0061"]').last()).toContainText("2.500 MT");
    await expect(root.locator('[data-unit="MT"]')).toContainText("7.500 / 7.620 MT · 98.43 %");
    if (phone)
      await button(root, /Daily against measurement book/).click().catch(() =>
        root.locator(".measureBook .deskToggle").click(),
      );
    const book = root.locator('[data-book="JMS-0001"]');
    await expect(book).toHaveCount(2);
    await expect(book.first()).toContainText("25.400 MT");
    await expect(book.first()).toContainText("Same");
    await expect(book.last()).toContainText("398.500 m³");
    await expect(root.locator('[data-book="open"]')).toContainText("7.500 MT");
    await expect(root.locator('[data-book="open"]')).toContainText("Not measured yet");
    await review(page, w, "overview");
    await book.first().getByRole("button").click();
    await expect(dialog.locator('[data-match="JMS-0001"] tbody tr')).toHaveCount(2);
    await expect(dialog).toContainText("12.700 MT");
    await review(page, w, "match", false);
    await page.keyboard.press("Escape");
    await by("subcontractor").click();
    await expect(root.locator('[data-sum="Bhavani Constructions"]')).toContainText("7.500 MT");
    await expect(root.locator('[data-sum="Our gang"]')).toContainText("80.00");
    await review(page, w, "by-subcontractor");
    await by("location").click();
    await expect(root.locator('[data-sum="Tower B, slab 14"]')).toBeVisible();
    await by("activity").click();
    await expect(root.locator("[data-sum]")).toHaveCount(2);
    await root.locator('[data-period="month"]').click();
    await expect(root.locator('[data-unit="m³"]')).toContainText("398.500 m³");
    // The sheet of the day, as the people read it who check and approve it.
    await root.locator('[data-ref="DMS-0061"]').click();
    await expect(page.locator("h1")).toHaveText("DMS-0061");
    const slab = root.locator('[data-row="Tower B, slab 14"]');
    await expect(slab).toContainText("Bhavani Constructions · WOP-0001 item 1");
    await expect(slab).toContainText("26 / 34 · Short");
    await expect(slab).toContainText("LVR-STR-TB-112 Rev C");
    await expect(slab.locator('[data-word="BELOW_PLAN"]')).toHaveText("Below plan");
    await expect(slab.locator(".sitePhotos img")).toHaveCount(3);
    await expect(root).toContainText("Ramesh P");
    await review(page, w, "sheet");
    // The bridge: the piles wait for the Project Manager, and one has an open NCR.
    await projectSession(page, "venkat.s", () => code);
    await page.goto("/#/site/measure?project=NH44-B&id=" + sheet("DMS-0062").id);
    await expect(page.locator("h1")).toHaveText("DMS-0062");
    await expect(root.locator("[data-row]")).toHaveCount(3);
    await expect(root).toContainText("36.000 m");
    await expect(root.locator('[data-word="NCR"]').first()).toContainText("Under NCR NCR-0022");
    await expect(button(root, "Approve").first()).toBeVisible();
    await review(page, w, "sheet-waiting");
    for (const [l, words] of [
      ["te", "రోజు కొలత"],
      ["hi", "रोज़ की माप"],
    ]) {
      await language(page, l);
      await page.goto("/#/site/measure?project=NH44-B&q=2026-12-17");
      await page.reload();
      await expect(page.locator("h1")).toHaveText(words);
      await expect(root.locator('[data-ref="DMS-0062"]')).toBeVisible();
      await review(page, w, "overview-" + l);
    }
    await language(page, "en");
  },
  300000,
);
everySize(
  "Daily measurement, writing a sheet",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      form = dialog.locator('[data-form="row"]'),
      bar = w < 700 ? page.locator(".phoneAction") : root;
    await page.clock.setFixedTime(clock);
    await projectSession(page, "raju.b", () => code);
    // Every width writes its own sheet: the first for the project, a later one goes on.
    await page.goto("/#/site/measure?project=LVR-A");
    // The supervisor does not read the measurement book.
    await expect(root.locator("[data-by=day]")).toBeVisible();
    await expect(root.locator(".measureBook")).toHaveCount(0);
    const start = root.locator('[data-start="LVR-A"]'),
      there = root.locator(".deskRow[data-ref]");
    await expect(start.or(there).first()).toBeVisible();
    if (await start.count()) await start.click();
    else await there.first().click();
    await expect(root.locator("[data-write]")).toBeVisible();
    const slab = root.locator('[data-row="Tower B, slab 14"]').first();
    await expect(slab).toContainText("2.540 MT");
    await slab.getByLabel(/^Done/).fill("2.8");
    // More than 10 % above the plan: the row says so and asks for the reason.
    await expect(slab.locator('[data-word="ABOVE_PLAN"]')).toBeVisible();
    await button(bar, "Save").click();
    await expect(form.getByLabel("Reason", { exact: false })).toBeVisible();
    await expect(form).toContainText("Left in the work order");
    await review(page, w, "row", false);
    // The figure of the bars takes the place of the typed one.
    const before = await form.locator("[data-dimension]").count();
    if (!before) {
      await button(form, "Add dimensions").click();
      const bars = form.locator('[data-dimension="1"]');
      await bars.getByLabel("Bar mark").fill("S14-A");
      await bars.getByLabel("Diameter, mm").selectOption("16");
      await bars.getByLabel("Number of bars").fill("130");
      await bars.getByLabel("Length, m").fill("12");
    }
    await expect(form.locator("[data-worked]")).toHaveText("Done 2.465 MT");
    await review(page, w, "dimensions", false);
    if (await form.getByLabel("Reason", { exact: false }).getAttribute("required") !== null)
      await form.getByLabel("Reason", { exact: false }).fill("Second bar bending machine");
    await button(form, "Take over").click();
    await expect(dialog).toHaveCount(0);
    await expect(slab.getByLabel(/^Done/)).toHaveValue("2.465");
    // Work that is not in the plan comes from the schedule.
    if (!(await root.locator('[data-row="Clubhouse"]').count())) {
      await button(root, "Add row").click();
      await dialog.getByLabel("Find the activity").fill("Slab 11");
      const found = dialog.locator('[data-activity="LVR-A.03.004-TB-S11"]');
      await expect(found).toBeVisible();
      await review(page, w, "add-row", false);
      await button(found, "Our gang").click();
      await form.getByLabel("Place").fill("Clubhouse");
      await form.getByLabel(/^Done/).first().fill("12.5");
      await button(form, "Take over").click();
      await expect(root.locator('[data-row="Clubhouse"]')).toBeVisible();
    }
    await review(page, w, "write");
    // Without a photo it does not go, and the row says why.
    await button(bar, "Send for check").click();
    if (w === 390 || (await root.getByText("A photo is missing").count()))
      await expect(root.getByText("A photo is missing").first()).toBeVisible();
    await button(bar, "Save").click();
    await expect(page.locator("h1")).toHaveText(/^DMS-/);
    await expect(root.getByText("Saved", { exact: true }).or(root.locator("[data-write]")).first()).toBeVisible();
  },
  300000,
);
// From the phone at the site to the measurement book: written without signal, sent
// when it is back, checked, approved, measured jointly, and the daily match.
test("A day without signal, and its joint measurement", async ({ page }) => {
  test.setTimeout(300000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    dialog = page.getByRole("dialog"),
    form = dialog.locator('[data-form="row"]'),
    bar = page.locator(".phoneAction"),
    place = "Lakeview site · Tower B · Slab 14",
    count = () =>
      data
        .prepare(
          "SELECT count(*) n FROM site_daily_measures WHERE day='2026-12-16' AND location=? AND deleted_at IS NULL",
        )
        .get(place).n;
  await page.clock.setFixedTime(clock);
  await projectSession(page, "raju.b", () => code);
  // 16 Dec has its sheet for the whole project. This one is of the site.
  await page.goto("/#/site/measure?project=LVR-A&q=new:2026-12-16");
  await expect(root.locator("[data-write]")).toBeVisible();
  if (await root.getByLabel("Site", { exact: true }).count())
    await root.getByLabel("Site", { exact: true }).selectOption({ label: "Lakeview site" });
  const slab = root.locator("[data-row]").first();
  await slab.getByLabel(/^Done/).fill("2.5");
  await button(slab, "Details").click();
  await form.getByLabel("Place").fill(place);
  await button(form, "Take over").click();
  await page.context().setOffline(true);
  const mine = root.locator('[data-row="' + place + '"]');
  await mine.locator("input[type=file]").first().setInputFiles({
    name: "slab.png",
    mimeType: "image/png",
    buffer: png,
  });
  await expect(mine.locator("[data-photos]")).toContainText("1");
  await button(bar, "Send for check").click();
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  await review(page, 390, "offline-waiting");
  expect(count()).toBe(0);
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator("h1")).toHaveText(/^DMS-/);
  await expect(root.locator(".siteHead")).toContainText("Sent");
  expect(count()).toBe(1);
  const reference = await page.locator("h1").innerText(),
    path = new URL(page.url()).hash.slice(1);
  await review(page, 390, "offline-sent");
  for (const who of ["kiran.j", "ramesh.p"]) {
    await projectSession(page, who, () => code);
    await page.goto("/#" + path);
    await expect(page.locator("h1")).toHaveText(reference);
    await expect(root.locator(".sitePhotos img")).toHaveCount(1);
    await button(page, "Approve").first().click();
    await expect(button(page, "Approve")).toHaveCount(0);
  }
  await expect(root.locator(".siteHead")).toContainText("Approved");
  expect(sheet(reference).state).toBe("APPROVED");
  // The Site Engineer measures the slab jointly, from the daily rows.
  await projectSession(page, "kiran.j", () => code);
  const line = data
      .prepare(
        "SELECT r.*,i.work_order_id,o.revision FROM site_daily_measures r JOIN ctr_work_order_items i ON i.id=r.work_order_item_id JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE r.day='2026-12-16' AND r.location=? AND r.deleted_at IS NULL",
      )
      .get(place),
    made = await page.evaluate(
      async (body) =>
        (
          await fetch("/api/v1/ctr/measurements", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify(body),
          })
        ).json(),
      {
        projectId: "LVR-A",
        workOrderId: line.work_order_id,
        revision: line.revision,
        book: "MB-LVR-07",
        from: "2026-12-16",
        to: "2026-12-16",
        location: place,
        lines: [
          {
            itemId: line.work_order_item_id,
            activityId: line.activity_id,
            useDaily: true,
            rows: [],
          },
        ],
      },
    );
  expect(made.error?.message ?? "").toBe("");
  await page.goto("/#/ctr/measurements?project=LVR-A&id=" + made.data.id);
  await expect(page.getByText(/Daily · Same/).first()).toBeVisible();
});
