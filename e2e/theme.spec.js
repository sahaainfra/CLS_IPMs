import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { noOverflow, bigEnough } from "./cls-page-helpers";
import { themes, themeNames } from "../src/shared/themes.js";

const folder = "audit-reports/fresh-ui/THEME-A/";
const root = (page) => page.locator("html");
const primary = (page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement)
      .getPropertyValue("--brand-primary")
      .trim(),
  );
async function store(request, theme) {
  const { version } = (await (await request.get("/api/v1/core/theme")).json())
    .data;
  const saved = await request.patch("/api/v1/core/theme", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { theme, version },
  });
  expect(saved.ok()).toBe(true);
}
// The theme belongs to the company, so leave blue for the tests that follow.
test.afterEach(async ({ page }) => {
  await projectSession(page, "admin.cls");
  await store(page.request, "blue");
});

test("a saved colour theme reaches everyone and stays after a reload", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  await projectSession(page, "admin.cls");
  const other = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
  });
  try {
    const second = await other.newPage();
    await projectSession(second, "kiran.j");
    await second.goto("/#/home");
    await expect(second.locator(".frame")).toBeVisible();
    await expect(root(second)).toHaveAttribute("data-theme", "blue");

    await page.goto("/#/admin/theme");
    await expect(page.locator("h1")).toHaveText("Colour theme");
    const save = page.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();
    await expect(page.locator("label", { hasText: "In use" })).toContainText(
      "Light blue",
    );
    await noOverflow(page);
    await bigEnough(page);
    await page.getByRole("radio", { name: "Teal" }).check();
    await expect(root(page)).toHaveAttribute("data-theme", "blue");
    await save.click();
    await expect(page.getByText("Theme saved")).toBeVisible();
    await expect(root(page)).toHaveAttribute("data-theme", "teal");
    await expect(page.locator("label", { hasText: "In use" })).toContainText(
      "Teal",
    );
    expect(await primary(page)).toBe("#6CCFCB");

    await second.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(root(second)).toHaveAttribute("data-theme", "teal");
    // Hold the account reply, so only the saved choice can set the theme.
    let release;
    const held = new Promise((resolve) => (release = resolve));
    await second.route("**/api/v1/auth/me", async (route) => {
      await held;
      await route.continue();
    });
    await second.reload();
    await expect(root(second)).toHaveAttribute("data-theme", "teal");
    release();
    await expect(second.locator(".frame")).toBeVisible();
    await expect(root(second)).toHaveAttribute("data-theme", "teal");

    await second.emulateMedia({ contrast: "more" });
    expect(
      await second.evaluate(() => {
        const style = getComputedStyle(document.documentElement);
        return ["--text-link", "--border-focus", "--bg-selected"].map((k) =>
          style.getPropertyValue(k).trim(),
        );
      }),
    ).toEqual(["#FFFF66", "#FFFF66", "#000000"]);
    await second.emulateMedia({ contrast: null, media: "print" });
    expect(await primary(second)).toBe("#8AB6EE");
    await second.emulateMedia({ media: null });

    await second.goto("/#/admin/theme");
    await expect(second.getByRole("alert")).toHaveText("No permission");
    // The sign-in page keeps the last theme seen on the device.
    await other.clearCookies();
    await second.goto("about:blank");
    await second.goto("/");
    await expect(second.locator("main")).toBeVisible();
    await expect(root(second)).toHaveAttribute("data-theme", "teal");
  } finally {
    await other.close();
  }
});

test("a theme changed by another administrator asks for a reload", async ({
  page,
}) => {
  await projectSession(page, "admin.cls");
  await page.goto("/#/admin/theme");
  await page.getByRole("radio", { name: "Violet" }).check();
  await store(page.request, "teal");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toContainText("This record changed");
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.locator("label", { hasText: "In use" })).toContainText(
    "Teal",
  );
});

test("theme captures", async ({ page }) => {
  test.skip(
    !process.env.THEME_SHOTS,
    "Set THEME_SHOTS to refresh the captures",
  );
  test.skip(test.info().project.name === "tablet", "Captures use 360 and 1280");
  test.setTimeout(200000);
  page.setDefaultTimeout(15000);
  const size =
    test.info().project.name === "mobile"
      ? { width: 360, height: 740 }
      : { width: 1280, height: 800 };
  await page.setViewportSize(size);
  const screens = [
    ["home", "/home", ".homeList .workRow"],
    ["list", "/proj/milestones?project=LVR-A", ".worklist .workRow"],
    ["budget", "/bud/budget?project=LVR-A", ".treeTable"],
  ];
  const form = ["form", "/proj/changes?project=LVR-A&q=new", ".projFields"];
  let language = "en";
  await page.route("**/api/v1/auth/me", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.language = language;
    await route.fulfill({ response, json });
  });
  async function capture(theme, scheme, [name, path, ready]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("about:blank");
    await page.goto("/#" + path);
    await page.locator(ready).filter({ visible: true }).first().waitFor();
    await expect(root(page)).toHaveAttribute("data-theme", theme);
    await page.waitForTimeout(700);
    await page.evaluate(() => document.fonts.ready);
    const file = [name, size.width, theme, scheme, language].join("-");
    await page.screenshot({ path: folder + file + ".png" });
  }
  for (const theme of themes) {
    expect(themeNames[theme].te).toBeTruthy();
    language = "en";
    await projectSession(page, "admin.cls");
    await store(page.request, theme);
    for (const scheme of ["light", "dark"])
      await capture(theme, scheme, ["choice", "/admin/theme", ".themeSample"]);
    language = "te";
    await capture(theme, "light", ["choice", "/admin/theme", ".themeSample"]);
    language = "en";
    await projectSession(page, "mahesh.r");
    for (const scheme of ["light", "dark"])
      for (const screen of screens) await capture(theme, scheme, screen);
    language = "te";
    await capture(theme, "light", screens[0]);
    language = "en";
    await projectSession(page, "sravani.t");
    for (const scheme of ["light", "dark"]) await capture(theme, scheme, form);
  }
});
