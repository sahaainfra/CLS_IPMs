import { test, expect } from "@playwright/test";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
import { seedSiteProductivityRows } from "../seeds/demo/siteProductivity.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    seedSiteLabourRows(db, config);
    seedSiteProductivityRows(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-394/",
  path = "/#/site/productivity?project=LVR-A",
  shuttering = "Shuttering, first floor · Block C",
  bending = "Bar bending, first floor · Block C";
async function review(page, w, name) {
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
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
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
everySize(
  "Productivity against the norms",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (name) => root.locator('[data-row="' + name + '"]'),
      part = (name) => root.locator('[data-part="' + name + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "ramesh.p", () => code);
    await page.goto(path);
    await expect(page.locator("h1")).toHaveText("Productivity");
    // The lowest work of the week first, with its norm and the cost of the gap.
    await expect(row(shuttering)).toContainText("78.00 %");
    await expect(row(shuttering)).toContainText("9.360");
    await expect(row(shuttering)).toContainText("12.000");
    await expect(row(shuttering)).toContainText("₹5,115.00");
    await expect(row(bending)).toContainText("104.00 %");
    await expect(root.locator("[data-output] [data-row]").first()).toHaveAttribute("data-row", shuttering);
    await expect(row("TMT in slab 14 · Tower B")).toContainText("Waiting for RFI: 3");
    await expect(row(shuttering).getByRole("img")).toHaveAttribute("aria-label", /15 Dec 79\.00 %/);
    await expect(root.locator("[data-low]")).toContainText(shuttering);
    await expect(root.locator("[data-gangs]")).toContainText("Srisailam V");
    await review(page, w, "output");
    // One work day by day, and back to all of them.
    await row(shuttering).getByRole("button").click();
    await expect(root.locator(".outputFocus")).toContainText(shuttering);
    await expect(row("15 Dec 2026")).toContainText("79.00 %");
    await expect(row("15 Dec 2026").locator("[data-sources]")).toHaveText("DMS-0057");
    await expect(row(shuttering)).toHaveCount(0);
    await button(root, "Show all").click();
    await expect(row(bending)).toBeVisible();
    await root.locator('[data-by="gang"]').click();
    await expect(row("Mallesh T · Our gang")).toContainText("78.00 %");
    await root.locator('[data-by="month"]').click();
    await root.locator('[data-period="month"]').click();
    await expect(row("2026-12")).toContainText("89.56 %");
    // A period without work leads to the last work.
    await root.getByLabel("From", { exact: true }).fill("2026-12-18");
    await expect(root).toContainText("No approved measurement in this time");
    await button(root, "Last work 17 Dec 2026").click();
    await expect(row("2026-12")).toContainText("89.56 %");
    // ---------- the norms ----------
    await part("norms").click();
    const norm = root.locator('[data-norm="LVR-A.03.004 m²"]');
    await expect(norm).toContainText("Carpenter 0.500 · Helper 0.500");
    await review(page, w, "norms");
    await norm.getByLabel("Rate analysis").selectOption("");
    await button(norm, "Save").click();
    await expect(norm).toContainText("No norm");
    await part("output").click();
    await expect(row(shuttering)).toContainText("No norm: 3");
    await expect(row(shuttering)).not.toContainText("78.00 %");
    await part("norms").click();
    await norm.getByLabel("Rate analysis").selectOption({ index: 1 });
    await button(norm, "Save").click();
    await expect(norm).toContainText("Chosen for this work");
    // ---------- the concrete ----------
    await part("concrete").click();
    const raft = root.locator('[data-request="CRQ-0002"]');
    await expect(raft).toContainText("172.000");
    await expect(root.locator('[data-total="Approved"]')).toContainText("186.000 m³");
    await review(page, w, "concrete");
    await root.getByLabel("Place", { exact: true }).selectOption("Raft · Block A");
    await expect(root.locator("[data-request]")).toHaveCount(1);
    // Other days: the place that was chosen before does not hide them.
    await root.getByLabel("From", { exact: true }).fill("2026-12-19");
    await expect(raft).toHaveCount(0);
    await expect(root.locator('[data-request="RMC-0001"]')).toContainText("Not approved 186.000");
    await expect(root.getByLabel("Place", { exact: true })).toHaveValue("");
    // ---------- the machine hours, by the supervisor ----------
    await projectSession(page, "raju.b", () => code);
    await page.goto(path + "&q=machines");
    const log = root.locator('[data-log="LOG-0005"]');
    await expect(log).toContainText("6.000 / 6.000");
    await log.getByLabel("Hours", { exact: true }).fill("7");
    await expect(log).toContainText("More hours than the machine worked");
    await expect(button(log, "Save")).toBeDisabled();
    await log.getByLabel("Hours", { exact: true }).fill("4");
    await button(log, "Add work").click();
    await log.getByLabel("Work", { exact: true }).nth(1).selectOption({ label: shuttering });
    await expect(log).toContainText("6.000 / 6.000");
    await review(page, w, "machines");
    await button(log, "Save").click();
    await expect(button(log, "Save")).toHaveCount(0);
    expect(
      data
        .prepare("SELECT hours_milli h FROM site_productivity_machines WHERE deleted_at IS NULL ORDER BY h")
        .all()
        .map((x) => x.h),
    ).toEqual([2000, 4000]);
    // No money for the supervisor.
    await part("output").click();
    await expect(row(bending)).toBeVisible();
    await expect(root).not.toContainText("₹");
    // ---------- the tile on the work desk and My day ----------
    await projectSession(page, "ramya.d", () => code);
    await page.goto("/#/site/desk?project=LVR-A");
    const tile = root.locator("[data-productivity-tile]");
    await expect(tile.locator("li").first()).toContainText("78.00 %");
    await page.goto("/#/my-day?project=LVR-A");
    await expect(page.getByText("Productivity below the norm").first()).toBeVisible();
    // ---------- Telugu and Hindi ----------
    for (const language of ["te", "hi"]) {
      await page.goto(path);
      await speak(page, language);
      await expect(row(shuttering)).toContainText("78.00 %");
      await review(page, w, "output-" + language);
    }
    await speak(page, "en");
    // The next width begins with the hours of the demo.
    data.prepare("UPDATE site_productivity_machines SET deleted_at=updated_at WHERE hours_milli=2000").run();
    data.prepare("UPDATE site_productivity_machines SET hours_milli=6000 WHERE deleted_at IS NULL").run();
  },
  400000,
);
