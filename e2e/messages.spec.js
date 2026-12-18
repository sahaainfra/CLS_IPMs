import { test, expect } from "@playwright/test";
test("offline chat, scan link and photo", async ({ page, context }) => {
  await page.goto("/src/client/platform/shell/");
  await page
    .locator(".tools [aria-label=Chat]:visible,.bottom button:visible")
    .filter({ hasText: /Chat|3/ })
    .last()
    .click();
  await page.getByLabel("Scan code", { exact: true }).click();
  await page.getByPlaceholder("PO-1187").fill("PO-1187");
  await page.getByText("Use code").click();
  await expect(page.locator(".mine button")).toContainText("steel");
  await context.setOffline(true);
  await page
    .locator(".composer input")
    .setInputFiles("audit-reports/fresh-ui/step-01-login/pin-360.png");
  await expect(page.getByText("Waiting to send")).toBeVisible({
    timeout: 10000,
  });
  await context.setOffline(false);
  await expect(page.getByText("Waiting to send")).toHaveCount(0);
  await expect(page.locator(".mine .stamp")).toBeVisible();
});
