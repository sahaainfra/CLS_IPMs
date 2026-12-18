import { test, expect } from "@playwright/test";
import { base } from "./admin-checks";
test("HR home metrics, selection, expiry and role gates", async ({ page }) => {
  await page.goto(base + "/hr/home");
  await expect(page.locator(".stats strong")).toHaveText([
    "498",
    "474",
    "6",
    "3",
  ]);
  await expect(page.locator(".expiry")).toContainText("Driving licence");
  await page.locator(".worklist>.chips button").nth(1).click();
  await expect(page.locator(".worklist .workRow")).toHaveCount(3);
  await page.locator(".worklist .workRow").last().click();
  await expect(page.locator(".detail:visible h2")).toHaveText("Surveyor");
  await page.locator(".detail:visible button").click();
  await expect(page.locator(".detail:visible h2")).toHaveText("Surveyor");
  await page.goto(base + "/hr/home?project=NH44-B");
  await expect(page.locator(".stats strong")).toHaveText([
    "176",
    "169",
    "4",
    "2",
  ]);
  await page.locator(".stats button").last().click();
  await expect(page.locator(".peopleGrid article")).toHaveCount(2);
  await page.evaluate(() => localStorage.setItem("cls:role", "1"));
  await page.reload();
  await expect(page.locator("h1")).toContainText("unavailable");
});
test("staff task and expiry links open matching records", async ({ page }) => {
  await page.goto(base + "/hr/home");
  await page.locator(".detail:visible button").click();
  await expect(page.locator(".facts")).toContainText("Site engineer");
  await expect(page.locator(".register")).toContainText("Driving licence");
  await page.goBack();
  await page.locator(".expiry button").filter({ hasText: "Anil B" }).click();
  await expect(page.locator(".register")).toContainText("Medical certificate");
});
