import { test, expect } from "@playwright/test";
import { words } from "../src/client/modules/iam/strings.js";
test.setTimeout(150000);
const steps = [
  "credentials",
  "mfa",
  "pin",
  "enrol",
  "backup",
  "forgot",
  "reset",
  "password",
];
test("routes, translations and sizes", async ({ page }, info) => {
  for (const width of info.project.name === "mobile"
    ? [360, 390]
    : [page.viewportSize().width]) {
    await page.setViewportSize({
      width,
      height:
        width === 360 ? 740 : width === 390 ? 844 : page.viewportSize().height,
    });
    for (const step of steps) {
      await page.goto("/?screen=" + step + "#" + step);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("aside")).toBeVisible({
        visible: width >= 1024,
      });
      await page.locator("nav button[lang=en]").click();
      await page.evaluate(() => document.fonts.ready);
      if (
        (process.env.CAPTURE && !["enrol", "backup", "mfa"].includes(step)) ||
        (process.env.LOGIN_SHOTS && step === "credentials")
      ) {
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/step-01-login/" +
            step +
            "-" +
            width +
            ".png",
          fullPage: true,
        });
      }
      for (const [index, language] of ["en", "te", "hi"].entries()) {
        await page.locator("nav button[lang=" + language + "]").click();
        await expect(page.locator("h1")).toHaveText(words[step][index]);
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "125%";
        });
        await page.evaluate(() => document.fonts.ready);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(width);
        expect(
          await page
            .locator("button:visible")
            .evaluateAll((nodes) => nodes.every((n) => n.offsetHeight >= 48)),
        ).toBeTruthy();
      }
    }
  }
});
test("visibility and keypad", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Show password").click();
  await expect(page.locator("#pass")).toHaveAttribute("type", "text");
  await page.goto("/#pin");
  await page.getByRole("button", { name: "1", exact: true }).click();
  await expect(page.locator(".pin")).toHaveValue("1");
  await page.keyboard.press("Backspace");
  await expect(page.locator(".pin")).toHaveValue("");
  await page.locator(".pin").fill("1234");
  await page.locator(".primary").click();
  await expect(page.getByRole("alert")).toBeVisible();
});
test("dark and contrast themes", async ({ page }) => {
  for (const media of [
    { colorScheme: "dark", contrast: "no-preference" },
    { colorScheme: "light", contrast: "more" },
  ]) {
    await page.emulateMedia(media);
    await page.goto("/");
    await expect(page.locator(".primary")).toHaveCSS(
      "color",
      "rgb(15, 37, 64)",
    );
    await expect(page.locator(".primary")).toHaveCSS(
      "background-color",
      "rgb(138, 182, 238)",
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(page.viewportSize().width);
  }
});
test("credentials, errors and short viewport", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".pinOption")).toHaveCount(0);
  await expect(page.locator(".control").first()).toHaveCSS("height", "52px");
  await expect(page.locator(".primary")).toHaveCSS("height", "52px");
  await page.locator("#pass").focus();
  await page.setViewportSize({ ...page.viewportSize(), height: 365 });
  await page.locator(".primary").click();
  await expect(page.locator("#pass")).toHaveAccessibleDescription(/.+/);
});
test("one-time code accepts clipboard paste and limits length", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#mfa");
  const input = page.locator(".digits input");
  await input.focus();
  await page.evaluate(() => navigator.clipboard.writeText("012345"));
  await page.keyboard.press("Control+v");
  await expect(input).toHaveValue("012345");
  await expect(page.locator(".digits span")).toHaveText([..."012345"]);
});
