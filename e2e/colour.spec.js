import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
test("T-01 sign-in and authenticated Home routes", async ({ page }) => {
  test.setTimeout(150000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push([new URL(r.url()).pathname, r.status()]);
  });
  const size = page.viewportSize().width;
  for (const width of size === 390 ? [360, 390] : [size]) {
    await page.setViewportSize({
      width,
      height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[width],
    });

    await page.goto("about:blank");
    await page.context().clearCookies();
    await page.goto("/");
    const button = page.locator("form .primary");
    const check = async (locator) => {
      await expect(locator).toHaveCSS("color", "rgb(15, 37, 64)");
      await expect(locator).toHaveCSS("background-color", "rgb(138, 182, 238)");
    };
    async function capture(name) {
      await page.evaluate(() => document.fonts.ready);
      if (process.env.COLOUR_SHOTS)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/step-00-colour/" +
            name +
            "-" +
            width +
            ".png",
        });
    }
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme });
      await check(button);
      await capture("sign-in-" + colorScheme);
    }
    await page.locator("#user").fill("ramesh.p");
    await page.locator("#pass").fill(password);
    const response = page.waitForResponse((r) =>
      r.url().includes("/api/v1/ui/home/needs-you?"),
    );
    await button.click();
    expect((await response).ok()).toBeTruthy();
    await expect(page.locator(".summary")).toContainText("Lakeview");
    await expect(page.locator(".wfInbox")).toBeVisible();
    await page.mouse.move(0, 0);
    for (const colorScheme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme });
      if (width < 768)
        await check(page.locator(".bottom .chatShortcut > span"));
      await capture("home-" + colorScheme);
    }
    // With no session the identity endpoint must reject the initial check.
    expect(errors.splice(0)).toEqual([["/api/v1/auth/me", 401]]);
  }
});
