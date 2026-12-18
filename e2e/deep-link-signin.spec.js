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
test("reset rules and signed-out notices", async ({ page }) => {
  await page.goto("/?expired");
  await expect(page.getByRole("status")).toBeVisible();
  await page.goto("/#reset?token=invalid");
  await page.fill("#newPass", "12345678");
  await page.fill("#confirm", "12345678");
  await expect(page.locator(".good")).toHaveCount(3);
  await page.locator(".primary").click();
  await expect(page.locator("#newPass")).toHaveAccessibleDescription(/.+/);
  await page.fill("#newPass", "ChooseIt2");
  await page.fill("#confirm", "ChooseIt2");
  await expect(page.locator(".good")).toHaveCount(4);
  await page.locator(".primary").click();
  await expect(page.getByRole("alert")).toContainText("invalid or expired");
});
