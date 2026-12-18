import { test, expect } from "@playwright/test";
test("forgot and reset", async ({ page }) => {
  await page.goto("/#forgot");
  await page.locator("#user").fill("example");
  await page.locator(".primary").click();
  await expect(page.getByRole("status")).toContainText("If the account exists");
  await page.goto("/#reset?token=invalid");
  await page.locator("#newPass").fill("example1");
  await page.locator("#confirm").fill("example1");
  await page.locator(".primary").click();
  await expect(page.getByRole("alert")).toBeVisible();
});
