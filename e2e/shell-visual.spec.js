import { test, expect } from "@playwright/test";
test("frame visual review and responsive layouts", async ({ page }, info) => {
  test.setTimeout(150000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const phone = info.project.name === "mobile";
  for (const width of phone ? [360, 390] : [page.viewportSize().width]) {
    await page.setViewportSize({
      width,
      height:
        width === 360 ? 740 : width === 390 ? 844 : width === 768 ? 1024 : 800,
    });
    await page.goto("/src/client/platform/shell/");
    async function check(name) {
      await page.evaluate(() => document.fonts.ready);
      const overflow = () =>
        page.evaluate(() => document.documentElement.scrollWidth);
      expect(await overflow(), name).toBe(width);
      if (process.env.CAPTURE)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/step-02-frame/" +
            name +
            "-" +
            width +
            ".png",
        });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.evaluate(
        () => (document.documentElement.style.fontSize = "125%"),
      );
      expect(await overflow(), name + " XL").toBe(width);
      await page.evaluate(() => (document.documentElement.style.fontSize = ""));
      await page.emulateMedia({ colorScheme: "light" });
    }
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator(".bottom button:visible")).toHaveCount(
      phone ? 5 : 0,
    );
    await check("home");
    for (const [name, selector] of [
      ["menu", width < 1024 ? ".drawerToggle" : ".panelHead .nonphone.plain"],
      ["scan", phone ? ".bottom button:nth-child(3)" : ".tools .primary"],
      ["search", phone ? ".tools .phone" : width === 768 ? null : ".find"],
    ]) {
      if (!selector) continue;
      await page.locator(selector).click();
      await expect(page.locator("dialog")).toBeVisible();
      await check(name);
      await page.keyboard.press("Escape");
      await expect(page.locator("dialog")).toHaveCount(0);
    }
    for (const [name, path, selector] of [
      ["workdesk", "ui/workdesk-kit", ".worklist"],
      ["projects", "projects", ".projectCards"],
      ["record", "record?id=P7", ".detail"],
      ["chat", "collab/messages", ".thread"],
    ]) {
      await page.goto("/src/client/platform/shell/#/" + path);
      await expect(page.locator(selector)).toBeVisible();
      await check(name);
    }
  }
  expect(errors).toEqual([]);
});
