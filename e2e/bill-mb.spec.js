import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { seedElectricalDays } from "../seeds/demo/clientBook.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The client's measurement book on every size, on 18 Dec 2026 at 10:40: Pavan R makes
// entries from the site, Mounika S sees what holds two stages, and a check of the client
// is written without signal.
const clock = Date.parse("2026-12-18T05:10:00Z"),
  place = (w) => "Tower A, bay " + w;
let code, data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    seedElectricalDays(db, config, [360, 390, 768, 1280].map(place));
    // Arvind S has the sheet of the wires in his hand: it is recorded in the test.
    db.prepare(
      "UPDATE bill_mb_checks SET deleted_at='2026-12-18' WHERE entry_id=(SELECT id FROM bill_mb_entries WHERE item_code='E-2.01' AND source='EARLIER')",
    ).run();
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-133/";
async function review(page, w, name) {
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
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
  bar = (page, w) => (w < 768 ? page.locator(".phoneAction") : page.locator(".sitePage")),
  entry = (code, at) => data.prepare("SELECT * FROM bill_mb_entries WHERE item_code=? AND place=? AND deleted_at IS NULL").get(code, at),
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "Entries from the site",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      mine = root.locator('[data-place="' + place(w) + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/mb-entries?project=LVR-A&q=2026-12");
    await root.locator('[data-tab="site"]').click();
    await expect(mine).toHaveCount(2);
    await expect(mine.first()).toContainText("3,200.000 m");
    await expect(mine.first()).toContainText("₹5,92,000.00");
    await expect(mine.last()).toContainText("LVR-MEP-TB-610");
    // Slab 14 waits for its RFI, and work in another unit makes no entry.
    await expect(root.locator('[data-place="Tower B, slab 14"]')).toContainText("Waiting for RFI");
    for (const box of await root.locator("[data-site]:not([data-place='" + place(w) + "']) input[type=checkbox]").all()) await box.uncheck();
    await expect(root.locator("[data-total]")).toHaveAttribute("data-total", "80000000");
    await button(mine.last(), "Site rows 4").click();
    await expect(mine.last().locator("[data-day]")).toHaveCount(4);
    await review(page, w, "from-site");
    await button(bar(page, w), "Make MB entries").click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.locator("[data-proposal]")).toHaveAttribute("data-proposal", "2");
    await expect(sheet.locator("[data-sum]")).toContainText("₹8,00,000.00");
    await review(page, w, "proposal");
    await button(sheet, "Make drafts").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const wire = entry("E-2.01", place(w));
    expect([wire.quantity_milli, wire.state, wire.source_type]).toEqual([6400000, "DRAFT", "SITE_MEASUREMENT"]);
    await expect(root.locator('[data-entry="' + wire.reference + '"]')).toContainText("Eligible");
    await review(page, w, "entries");
    await root.locator((w < 768 ? "button" : "tr") + '[data-entry="' + wire.reference + '"]' + (w < 768 ? "" : " button")).click();
    await expect(root.locator("[data-mb]")).toHaveAttribute("data-mb", wire.reference);
    await expect(root.locator("[data-sources]")).toHaveAttribute("data-sources", "4");
    await expect(root.locator("[data-gate]")).toHaveCount(7);
    await review(page, w, "entry");
    await button(bar(page, w), "Send for approval").click();
    await expect(root.locator(".siteState[data-state]").first()).toHaveAttribute("data-state", "SUBMITTED");
    expect(entry("E-2.01", place(w)).state).toBe("SUBMITTED");
  },
  400000,
);
everySize(
  "Held stages",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (code) => root.locator("[data-entry]").filter({ hasText: code });
    await page.clock.setFixedTime(clock);
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/bill/mb-entries?project=NH44-B&q=2026-12");
    await expect(row("01-P-P8")).toContainText("NCR-0022");
    await expect(row("01-P-P8").locator('[data-word="HELD"]')).toBeVisible();
    await expect(row("01-P-P8").getByText("100 %").first()).toBeVisible();
    await expect(row("02-P-P6")).toContainText("NCR-0020");
    await review(page, w, "held");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("01-P-P8")).toContainText("NCR-0022");
      await review(page, w, "held-" + l);
    }
    await language(page, "en");
    await page.reload();
    await root.locator('[data-tab="site"]').click();
    await expect(root.locator('[data-stage="01-C-P7"]')).toContainText("Not achieved");
    await root.locator('[data-tab="check"]').click();
    await expect(root.locator("[data-check-entry]")).toHaveCount(2);
    await button(root, "Previous").click();
    await expect(root.locator("[data-check-entry]")).toHaveCount(3);
    await expect(root.locator('[data-check="AE_ENGINEER"]').first()).toContainText("Sanjay M");
    await expect(root.locator('[data-share="JE"]')).toContainText("Not in the contract");
    await review(page, w, "client-check");
  },
  400000,
);
test("A check of the client without signal", async ({ page }) => {
  test.setTimeout(240000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    checks = () =>
      data
        .prepare("SELECT c.* FROM bill_mb_checks c JOIN bill_mb_entries e ON e.id=c.entry_id WHERE e.item_code='E-2.01' AND e.source='EARLIER' AND c.deleted_at IS NULL")
        .all(),
    wire = root.locator('[data-check-entry="E-2.01"]');
  await page.clock.setFixedTime(clock);
  await projectSession(page, "pavan.r", () => code);
  await page.goto("/#/bill/client-check?project=LVR-A&q=2026-11");
  await expect(wire).toContainText("18,000.000 m");
  await page.context().setOffline(true);
  await button(wire, "Record client check").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Who checked").selectOption("PMC_QS");
  await sheet.getByLabel("Name").fill("Arvind S");
  await sheet.getByLabel("Firm").fill("Spectrum Consultants (PMC)");
  await sheet.getByLabel("Checked on").fill("2026-12-12");
  await sheet.getByLabel(/^Checked quantity/).fill("17640");
  await expect(sheet.locator("[data-difference]")).toContainText("360.000 m");
  await sheet.getByLabel("Reason for the difference").fill("Two risers not wired yet");
  await expect(button(sheet, "Save")).toBeDisabled();
  await sheet.locator("input[capture]").setInputFiles({
    name: "sheet.png",
    mimeType: "image/png",
    buffer: readFileSync("seeds/demo/service-after.png"),
  });
  await expect(button(sheet, "Save")).toBeEnabled();
  await review(page, 390, "check-form");
  await button(sheet, "Save").click();
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  expect(checks().length).toBe(0);
  await review(page, 390, "check-offline");
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await expect(wire.locator('[data-check="PMC_QS"]')).toContainText("17,640.000 m");
  expect(checks().map((c) => [c.level, c.checked_milli, c.difference_milli, c.reason, c.entered_offline])).toEqual([
    ["PMC_QS", 17640000, 360000, "Two risers not wired yet", 1],
  ]);
  await review(page, 390, "check-synced");
});
