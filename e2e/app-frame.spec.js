import { test, expect } from "@playwright/test";
test("menu, search, navigation and roles", async ({ page }) => {
  await page.goto("/src/client/platform/shell/");
  const desktop = page.viewportSize().width >= 1024;
  if (desktop) {
    await page
      .locator(".rail .groupTitle")
      .filter({ hasText: "Money" })
      .click();
    await expect(page.locator('.rail [title="Finance"]')).toBeVisible();
    await page.locator(".find").click();
  } else {
    await page.locator(".drawerToggle").click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawerToggle")).toBeFocused();
    await page.locator(".drawerToggle").click();
  }
  await page.locator("dialog input").fill("Drawings");
  await page
    .locator("dialog button")
    .filter({ hasText: "Drawings" })
    .first()
    .click();
  await expect(page.locator("h1")).toHaveText("Drawings");
  for (const [role, total] of [
    [0, 6],
    [1, 3],
    [2, 2],
  ]) {
    if (desktop) await page.locator("[title=Account]").click();
    else {
      await page.locator(".drawerToggle").click();
      await page.getByText("Settings and text size").click();
    }
    await page.locator("dialog select").selectOption(String(role));
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).toHaveCount(0);
    await page
      .locator(".bottom button:visible,.tools button.primary:visible")
      .filter({ hasText: /Scan|Camera/ })
      .click();
    await expect(page.locator(".target")).toHaveCount(total);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).toHaveCount(0);
  }
});
