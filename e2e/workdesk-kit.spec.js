import { test, expect } from "@playwright/test";
test("workdesk routes, arrow keys and status chips", async ({ page }) => {
  await page.goto("/src/client/platform/shell/#/ui/workdesk-kit");
  await page.locator(".workRow").first().press("ArrowDown");
  await expect(page.locator(".detail:visible h2")).toHaveText(
    "RA bill 14, Lakeview",
  );
  await page
    .getByRole("button", { name: "Late 2", exact: true })
    .last()
    .click();
  await expect(page.locator(".workRow")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".workRow")).toHaveCount(2);
});
