import { test, expect } from "@playwright/test";
test("routes recover from missing records and back closes sheets", async ({
  page,
}) => {
  await page.goto("/src/client/platform/shell/#/record?id=missing");
  await page.locator(".content>button").click();
  await page.locator(".tools [aria-label=Notifications]").click();
  await expect(page.locator("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.locator("dialog")).toHaveCount(0);
  await expect(page.locator("h1")).toContainText("Ravi");
});
