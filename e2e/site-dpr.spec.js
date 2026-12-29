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
import { seedSiteReports } from "../seeds/demo/siteDay.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    seedSiteReports(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-097/";
async function review(page, w, name, full = true) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    scrollTo(0, 0);
  });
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
  report = (reference) =>
    data.prepare("SELECT * FROM site_dprs WHERE reference=?").get(reference),
  // Every width begins 18 Dec again.
  again = () => {
    for (const t of ["work", "labour", "materials", "equipment", "photos", "notes"])
      data.exec(`DELETE FROM site_dpr_${t} WHERE dpr_id IN (SELECT id FROM site_dprs WHERE day='2026-12-18')`);
    data.exec("DELETE FROM site_dprs WHERE day='2026-12-18'");
  },
  // A section of the phone is closed until it is opened.
  openPart = async (root, name) => {
    const bar = root.locator(`[data-section="${name}"] .deskToggle`);
    if ((await bar.getAttribute("aria-expanded")) === "false") await bar.click();
  },
  parts = ["MATERIAL", "MACHINES", "HINDRANCES", "QUALITY", "PHOTOS", "NEXT_DAY", "GENERAL"],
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
  "Daily progress report, the register and a report",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      part = (k) => root.locator(`[data-section="${k}"]`);
    again();
    await page.clock.setFixedTime(clock);
    await projectSession(page, "ramya.d", () => code);
    await page.goto("/#/site/dprs?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Daily progress report");
    const row = root.locator('.deskRow[data-ref="DPR-0006"]');
    await expect(row).toContainText("2.500 MT (98.43 %)");
    await expect(row).toContainText("96.000 m² (80 %)");
    await expect(row).toContainText("Labour 81 Short 22 (27.50 %)");
    await expect(row).toContainText("HND-0008 · Days 8");
    await expect(root.locator('[data-project="LVR-A"]')).toContainText("On time 3");
    // Today is not in. The Construction Manager sees it and does not write it.
    await expect(root.locator('[data-due="2026-12-18"]')).toContainText("Due today");
    await expect(button(root, "Fill the report")).toHaveCount(0);
    await review(page, w, "register");
    await row.click();
    await expect(page.locator("h1")).toHaveText("DPR-0006");
    await expect(root.locator("[data-paper]")).toContainText("657 / 944");
    await expect(root.locator("[data-paper]")).toContainText("Clear, 29 °C");
    await expect(part("WORK").locator('[data-work="Tower B, slab 14"]')).toContainText("2.500 MT");
    await expect(part("WORK").locator('[data-work="Tower B, slab 14"]')).toContainText("Behind");
    await expect(part("WORK")).toContainText("Raju B · DPR-0005");
    await expect(part("LABOUR").locator('[data-who="Bhavani Constructions"]')).toContainText("58 / 80");
    for (const k of parts.slice(0, -1)) await openPart(root, k);
    await expect(part("HINDRANCES")).toContainText("Days 8");
    await expect(part("PHOTOS").locator("img")).toHaveCount(4);
    await expect(part("NEXT_DAY").locator('[data-next="WI-0102"]')).toContainText("24.000 m²");
    await expect(root).toContainText("Ramya D");
    await review(page, w, "report");
    // The time and the place stand with the photo.
    await part("PHOTOS").getByRole("button", { name: "Photo 1" }).click();
    await expect(dialog).toContainText("17.40000, 78.48000");
    await page.keyboard.press("Escape");
    // Every figure opens its record.
    await part("WORK").getByRole("button", { name: "From DMS-0061" }).click();
    await expect(page.locator("h1")).toHaveText("DMS-0061");
    // The bridge waits with its Construction Manager.
    await projectSession(page, "srikanth.m", () => code);
    await page.goto("/#/site/dprs?project=NH44-B&id=" + report("DPR-0007").id);
    await expect(page.locator("h1")).toHaveText("DPR-0007");
    await expect(part("WORK").locator('[data-pending="DMS-0062"]')).toContainText("Venkat S");
    await expect(button(root, "Approve").first()).toBeVisible();
    for (const k of parts.slice(0, -1)) await openPart(root, k);
    await expect(part("QUALITY").locator('[data-quality="RFI-0215"]')).toContainText("Rejected");
    await expect(part("QUALITY").locator('[data-quality="NCR-0022"]')).toContainText("NCR");
    await expect(part("MACHINES")).toContainText("6.000");
    await review(page, w, "report-waiting");
    for (const [l, words] of [
      ["te", "రోజువారీ పని రిపోర్ట్ (DPR)"],
      ["hi", "रोज़ की काम रिपोर्ट (DPR)"],
    ]) {
      await speak(page, l);
      await expect(page.locator("h1")).toHaveText("DPR-0007");
      for (const k of parts.slice(0, -1)) await openPart(root, k);
      await review(page, w, "report-" + l);
      await page.goto("/#/site/dprs?project=NH44-B");
      await expect(page.locator("h1")).toHaveText(words);
      await expect(root.locator('.deskRow[data-ref="DPR-0007"]')).toBeVisible();
      await review(page, w, "register-" + l);
      await page.goto("/#/site/dprs?project=NH44-B&id=" + report("DPR-0007").id);
    }
    await speak(page, "en");
  },
  300000,
);
everySize(
  "Daily progress report, filling 18 Dec",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      phone = w < 700,
      bar = phone ? page.locator(".phoneAction") : root;
    again();
    await page.clock.setFixedTime(clock);
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/site/dprs?project=LVR-A");
    await button(root.locator('[data-due="2026-12-18"]'), "Fill the report").click();
    await expect(page.locator("h1")).toHaveText(/^DPR-\d{4}$/);
    // Nothing of the day is measured yet, and the page says so.
    await expect(root.locator('[data-section="WORK"] [data-pending]')).toContainText("Daily measurement");
    await expect(root.locator('[data-section="LABOUR"] [data-pending]')).toContainText("Not entered");
    for (const k of parts) await openPart(root, k);
    await root.getByLabel("Weather").selectOption({ label: "Cloudy" });
    await root.getByLabel("Temperature °C").fill("27");
    await root.getByLabel("Remarks · Labour").fill("The gang came at 9, after the rain.");
    // No figure can be typed: the only fields are the weather and the words.
    await expect(root.locator("input[type=number]")).toHaveCount(1);
    await review(page, w, "filling");
    await button(bar, "Save").click();
    await expect(root.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await button(bar, "Send to CM").click();
    await expect(root.locator("[data-paper] .siteState")).toHaveText("Waiting check");
    await expect(root.locator('[data-remark="LABOUR"]')).toContainText("after the rain");
    // The paper.
    if (phone) await button(page.locator(".pageHeader"), "Print A4").click();
    else await button(root, "Print A4").click();
    const print = page.getByRole("dialog", { name: "Print" });
    await expect(print.locator("svg, canvas, img").first()).toBeVisible();
    await expect(print).toContainText("DAILY PROGRESS REPORT");
    await page.keyboard.press("Escape");
    // A Site Engineer of one project is refused the other one.
    expect((await page.request.get("/api/v1/site/dprs?projectId=NH44-B")).status()).toBe(403);
  },
  200000,
);
test("Daily progress report without signal", async ({ page }) => {
  again();
  await page.clock.setFixedTime(clock);
  await projectSession(page, "gopal.k", () => code);
  await page.goto("/#/site/dprs?project=NH44-B");
  const root = page.locator(".sitePage"),
    small = (page.viewportSize()?.width ?? 1280) < 700,
    bar = small ? page.locator(".phoneAction") : root;
  await expect(root.locator('[data-due="2026-12-18"]')).toBeVisible();
  // The page of the words is there before the signal goes.
  await page.goto("/#/site/dprs?project=NH44-B&q=2026-12-18");
  await expect(root.locator("[data-write]")).toBeVisible();
  await page.context().setOffline(true);
  await root.getByLabel("Weather").selectOption({ label: "Heavy rain" });
  await root.getByLabel("Remarks · General").fill("No boring from noon.");
  await button(bar, "Save").click();
  await expect(root.locator("[data-entry]")).toContainText("Waiting to send");
  await page.context().setOffline(false);
  await expect(root.locator("[data-entry]")).toHaveCount(0, { timeout: 20000 });
  await expect(root.locator('.deskRow[data-ref]').first()).toContainText("18 Dec 2026");
  const row = data
    .prepare("SELECT * FROM site_dprs WHERE project_id='NH44-B' AND day='2026-12-18' AND deleted_at IS NULL")
    .all();
  expect(row).toHaveLength(1);
  expect([row[0].weather, row[0].entered_offline]).toEqual(["HEAVY_RAIN", 1]);
});
