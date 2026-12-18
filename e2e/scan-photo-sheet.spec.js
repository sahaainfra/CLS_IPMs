import { test, expect } from "@playwright/test";
test("photo capture, attach and local save", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 17.43, longitude: 78.39 });
  await page.goto("/src/client/platform/shell/");
  await page
    .locator(".bottom button:visible,.tools button.primary:visible")
    .filter({ hasText: /Scan|Camera/ })
    .click();
  await page
    .locator("dialog input[type=file]")
    .first()
    .setInputFiles("audit-reports/fresh-ui/step-01-login/pin-360.png");
  await expect(page.locator("dialog")).toContainText("17.4300");
  await page.getByText("Material receipt (GRN)").click();
  await expect(page.getByAltText("Attached photo")).toBeVisible();
  await page.getByText("Save photo").click();
  await page.reload();
  await expect(page.locator("img.thumb")).toHaveCount(1);
});
