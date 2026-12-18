import { test, expect } from "@playwright/test";
test("project switch and record", async ({ page }) => {
  await page.goto("/src/client/platform/shell/");
  await expect(page.locator("h1")).toContainText("Ravi");
  if (page.viewportSize().width < 768)
    await page.locator(".projectPill").click();
  await page.locator(".segments:visible button").last().click();
  await expect(page.locator(".homeList .workRow")).toHaveCount(1);
  await page.locator(".workRow").click();
  await expect(page.locator(".detail")).toContainText("Pier P7");
});
