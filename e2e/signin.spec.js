import { test, expect } from "@playwright/test";
test("sign in, enrol and save backup codes", async ({ page }) => {
  await page.goto("/");
  await page.locator("#user").fill("example");
  await page.locator("#pass").fill("test");
  await page.locator(".primary").click();
  await page.locator(".digits input").focus();
  await page.keyboard.insertText("482719");
  await page.locator(".primary").click();
  await page.getByText("Set up a new authenticator").click();
  await page.locator(".digits input").fill("482719");
  await page.locator(".primary").click();
  await expect(page.locator(".primary")).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.locator(".primary").click();
  await page.getByText("Sign out", { exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("You signed out.");
});
