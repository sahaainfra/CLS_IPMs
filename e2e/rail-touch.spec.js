import { test, expect } from "@playwright/test";
import { checkTargets } from "./target-size";

test.use({ hasTouch: true });

test("touchscreen sidebar keeps Search separate from Home", async ({ page }, info) => {
  const width = { mobile: 1024, tablet: 1180, desktop: 1280 }[info.project.name];
  await page.setViewportSize({ width, height: 768 });
  await page.goto("/src/client/platform/shell/");
  const search = page.locator(".rail .find");
  const home = page.locator(".rail .links button").first();
  await expect(search).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const comfortable of [false, true]) {
    await page.locator(".frame").evaluate((el, larger) => {
      el.classList.toggle("comfortable", larger);
      document.documentElement.dataset.layout = larger ? "comfortable" : "compact";
    }, comfortable);
    await checkTargets(search.or(home), "Search and Home touch edges");
    const box = await search.boundingBox();
    await page.touchscreen.tap(
      Math.floor(box.x + box.width / 2),
      Math.floor(box.y + box.height / 2 + 21.5),
    );
    await expect(page.locator("dialog[open] input")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog[open]")).toHaveCount(0);
  }
});
