import { expect, test } from "@playwright/test";
import { layoutGroups } from "./layout-pages";
import { checkTargets } from "./target-size";

const states = layoutGroups.flat().filter((screen) => screen.module === "auth");

test("Design D authentication layouts and keyboard access", async ({
  page,
}, info) => {
  test.setTimeout(360000);
  expect(new Set(states.map((s) => s.path)).size).toBe(8);
  const sizes =
    info.project.name === "mobile"
      ? [
          { width: 360, height: 740 },
          { width: 390, height: 844 },
        ]
      : [page.viewportSize()];
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const language of ["en", "te", "hi"]) {
      await page.goto("/");
      await page.locator(`main nav button[lang="${language}"]`).click();
      for (const { path } of states) {
        await page.goto("/#" + path);
        const article = page.locator("main article");
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(article.getByRole("heading", { level: 1 })).toHaveCount(1);
        await expect(article.locator("form")).toBeVisible();
        for (const mode of ["compact", "comfortable"]) {
          const id = [path, language, size.width, mode].join("-");
          await test.step(id, async () => {
            await page.evaluate(async (layout) => {
              document.documentElement.dataset.layout = layout;
              window.scrollTo(0, 0);
              await document.fonts.ready;
            }, mode);
            await expect(
              article.getByRole("heading", { level: 1 }),
            ).toHaveAccessibleName(/\S/);
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(size.width);
            await checkTargets(
              page.locator("main button, main input, main select, main a"),
              id,
            );
            const first = article
              .locator("button:enabled:visible, input:enabled:visible")
              .first();
            await first.focus();
            await expect(first).toBeFocused();
            await page.keyboard.press("Tab");
            await expect(first).not.toBeFocused();
            await page.screenshot({
              path: info.outputPath(id + ".png"),
              animations: "disabled",
            });
          });
        }
      }
    }
  }
});
