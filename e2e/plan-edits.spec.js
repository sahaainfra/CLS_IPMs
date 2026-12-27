import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { updateView } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
test("Planning draft changes, undo and printed programme", async ({ page }) => {
  test.setTimeout(240000);
  await projectSession(page, "anitha.r");
  const desk = page.locator(".planPages");
  const button = (name) =>
    desk
      .getByRole("button", { name, exact: true })
      .and(desk.locator("button:visible"));
  await page.goto("/#/plan/programme?project=LVR-A");
  await desk.getByLabel("Filter by WBS or activity").fill("TB-S11");
  for (const type of ["Excel", "PDF"]) {
    const exports = desk.locator(".programmeReport");
    await expect(exports).toBeVisible();
    if (!(await exports.evaluate((element) => element.hasAttribute("open"))))
      await exports.locator("summary").click();
    const [file] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      button(type).click(),
    ]);
    expect(await file.failure()).toBeNull();
  }
  await page.goto("/#/plan/schedules?project=LVR-A");
  await desk.locator(".workRow").first().click();
  await button("New version").click();
  await expect(desk.locator("h1")).toHaveText("Gantt Planner", {
    timeout: 20000,
  });
  await button("Move").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("select").selectOption({ label: "Change duration" });
  await dialog.locator("input").fill("3");
  await updateView(page, page.viewportSize().width, "plan", "edit");
  await button("Save change").click();
  await expect(desk).toContainText("3 days");
  await button("Undo").click();
  await expect(button("Undo")).toHaveCount(0);
  // Schedules sits in the page header, under the More menu on a phone.
  if (page.viewportSize().width < 768)
    await desk.locator(".pageHeader .sheetToggle").click();
  await button("Schedules").last().click();
  await desk.locator(".workRow").filter({ hasText: "Draft" }).click();
  await button("Send for approval").click();
  await expect(desk).toContainText("Waiting for approval", { timeout: 12000 });
});
