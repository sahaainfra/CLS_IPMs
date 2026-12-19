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
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { everySize } from "./admin-checks";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("Server navigation", async (page, w) => {
  const auth = await page.request.post("/api/v1/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user: "kiran.j", password },
  });
  expect(auth.ok()).toBeTruthy();
  await page.goto("/?width=" + w + "#/home");
  await expect(page.locator(".summary")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  async function check(name) {
    for (const xl of [false, true]) {
      const problems = await page.evaluate((enlarge) => {
        document.querySelector(".frame").classList.toggle("xl", enlarge);
        return [
          document.documentElement.scrollWidth > innerWidth,
          ...Array.from(
            document.querySelectorAll(
              ".top button,.rail button,.drawer button",
            ),
          )
            .filter(
              (b) =>
                b.offsetWidth &&
                (b.offsetWidth < 44 ||
                  b.offsetHeight < 44 ||
                  b.scrollWidth > b.clientWidth + 1),
            )
            .map((b) => b.title || b.innerText),
        ];
      }, xl);
      expect(problems).toEqual([false]);
      if (!xl && process.env.NAV_SHOTS)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/step-02-frame/nav-" +
            name +
            "-" +
            w +
            ".png",
        });
    }
    await page.evaluate(() =>
      document.querySelector(".frame").classList.remove("xl"),
    );
  }
  await check("home");
  if (w >= 1024) {
    const rail = page.locator(".rail");
    const projects = rail
      .locator(".groupTitle")
      .filter({ hasText: "Projects" });
    await expect(projects).toContainText("1");
    await projects.click();
    await rail.getByTitle("Projects", { exact: true }).click();
    await expect(rail.locator('[aria-current="page"]')).toHaveText("Projects");
    await check("group");
    await page.locator(".find").click();
  } else {
    await page.locator(".drawerToggle").click();
    await expect(page.locator("dialog")).toBeVisible();
    await check("menu");
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawerToggle")).toBeFocused();
    await page.keyboard.press("Control+k");
  }
  await page.locator("dialog input").fill("Drawings");
  await expect(page.getByRole("dialog").getByText("Drawings")).toBeVisible();
  await check("search");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
  await page.locator(".capture").click();
  await expect(
    page.getByRole("dialog", { name: "Scan or take a photo" }),
  ).toBeVisible();
  await check("scan");
  await page.keyboard.press("Escape");
  if (w >= 768) {
    await page.locator(".tools [aria-label=Chat]").click();
    await expect(page).toHaveURL(/collab\/messages/);
  }
});
