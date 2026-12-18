import { test, expect } from "@playwright/test";
test("command palette and keyboard navigation", async ({ page }) => {
  await page.goto("/src/client/platform/shell/");
  await expect(page.locator("h1")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.locator("dialog input").fill("PO-1187");
  await page.getByText("Fe 550D steel, 48 t", { exact: true }).last().click();
  await expect(page.locator(".detail")).toContainText("PO-1187");
});
