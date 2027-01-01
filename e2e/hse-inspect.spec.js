import { test, expect } from "@playwright/test";
import { bigEnough, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Anil R inspects the red scaffold on the phone without signal on 18 Dec 2026.
const clock = Date.parse("2026-12-18T05:10:00Z");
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
async function review(page, name) {
  await noOverflow(page);
  await bigEnough(page);
  await noCutText(page);
  await designD(page, ".sitePage");
  await page.screenshot({ path: "audit-reports/fresh-ui/ERP-121/" + name + "-390.png", fullPage: true, style: "nav[aria-label=Main]{position:static!important}" });
}
test("a scaffold is inspected without signal and gets its green tag when the phone sends it", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(clock);
  await page.context().grantPermissions(["geolocation"]);
  await page.context().setGeolocation({ latitude: 17.4, longitude: 78.48, accuracy: 5 });
  await projectSession(page, "anil.r", () => code);
  await page.goto("/#/hse/scaffolds?project=LVR-A");
  const row = page.locator('[data-scaffold="SCF-L-04"]'),
    pick = (name) => page.locator('[data-pick="' + name + '"]');
  await expect(row).toContainText("Red");
  await row.getByRole("button", { name: "Inspect" }).click();
  await expect(page.locator(".checkLine")).toContainText("Base plates and sole boards");
  await page.context().setOffline(true);
  for (let n = 0; n < 4; n++) await pick("YES").click();
  await review(page, "offline-end");
  await page.getByRole("button", { name: "Save the inspection" }).last().click();
  await expect(page.getByText("Kept on this phone. It goes out when there is signal.")).toBeVisible();
  await expect(page.locator("[data-entry]")).toContainText("SCF-L-04");
  await review(page, "offline-waiting");
  expect(data.prepare("SELECT green_until FROM hse_scaffolds WHERE tag='SCF-L-04'").get().green_until).toBe("2026-12-17");
  await page.context().setOffline(false);
  await expect(page.locator("[data-entry]")).toHaveCount(0, { timeout: 30000 });
  await page.goto("/#/hse/scaffolds?project=LVR-A");
  await expect(row).toContainText("Green to 25 Dec");
  const saved = data.prepare("SELECT i.entered_offline,i.passed FROM hse_inspections i JOIN hse_scaffolds s ON s.id=i.scaffold_id WHERE s.tag='SCF-L-04' ORDER BY i.done_at DESC").get();
  expect([saved.entered_offline, saved.passed]).toEqual([1, 1]);
  await review(page, "offline-sent");
});
