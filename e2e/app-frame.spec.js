import { checkTargets } from "./target-size";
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
      await page.getByText("Settings and layout").click();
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
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("Server navigation", async (page, w) => {
  const auth = await page.request.post("/api/v1/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user: "kiran.j", password, language: "en" },
  });
  expect(auth.ok()).toBeTruthy();
  await page.goto("/?width=" + w + "#/home");
  await expect(page.locator(".summary")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  async function check(name) {
    for (const comfortable of [false, true]) {
      const problems = await page.evaluate((enlarge) => {
        document.querySelector(".frame").classList.toggle("comfortable", enlarge);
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
                (b.scrollWidth > b.clientWidth + 1),
            )
            .map((b) => b.title || b.innerText),
        ];
      }, comfortable);
      await checkTargets(page.locator(".top button,.rail button,.drawer button"));
      expect(problems).toEqual([false]);
      if (!comfortable && process.env.NAV_SHOTS === "1")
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
      document.querySelector(".frame").classList.remove("comfortable"),
    );
  }
  await check("home");
  if (w >= 1024) {
    const rail = page.locator(".rail");
    const projects = rail
      .locator(".groupTitle")
      .filter({ hasText: "Projects" });
    const response = await page.request.get("/api/v1/ui/navigation");
    expect(response.ok()).toBeTruthy();
    const { groups } = (await response.json()).data;
    const group = groups.find((g) => g.title === "Projects");
    expect(group.pages.map((p) => p.path)).toEqual(
      expect.arrayContaining(["/proj/home", "/proj/milestones", "/proj/portfolio"]),
    );
    await expect(projects.locator("span")).toHaveText(String(group.pages.length));
    await projects.click();
    await expect(projects.locator("..").locator("button[title]")).toHaveCount(
      group.pages.length,
    );
    await rail.getByTitle("Projects home", { exact: true }).click();
    await expect(rail.locator('[aria-current="page"]')).toHaveText("Projects home");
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

everySize("Phone navigation", async (page, w) => {
  const bar = page.locator(".bottom button"),
    dialog = page.getByRole("dialog");
  if (w < 768) {
    await page.goto("/src/client/platform/shell/");
    await expect(page.locator(".bottom i")).toHaveText("3");
  }
  const auth = await page.request.post("/api/v1/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: {
      user: w === 390 ? "naveen.k" : "harish.m",
      password,
      language: "en",
    },
  });
  expect(auth.ok()).toBeTruthy();
  await page.goto("/?phone=" + w + "#/home");
  await expect(page.locator(".summary")).toBeVisible();
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    for (const comfortable of [true, false]) {
      expect(
        await page.evaluate((x) => {
          document.querySelector(".frame").classList.toggle("comfortable", x);
          return [
            document.documentElement.scrollWidth > innerWidth,
            ...Array.from(
              document.querySelectorAll(
                ".bottom button,dialog button,.top button",
              ),
            )
              .filter(
                (b) =>
                  b.offsetWidth &&
                  (b.scrollWidth > b.clientWidth + 1),
              )
              .map((b) => b.innerText || b.title),
          ];
        }, comfortable),
        name,
      ).toEqual([false]);
      await checkTargets(page.locator(".bottom button,dialog button,.top button"));
    }
    if (process.env.NAV_SHOTS === "016")
      await page.screenshot({
        path:
          "audit-reports/fresh-ui/step-02-frame/phone-" +
          name +
          "-" +
          w +
          ".png",
      });
  }
  if (w >= 768) {
    await expect(page.locator(".bottom")).toBeHidden();
    await page.locator(".capture").click();
    await expect(dialog).toBeVisible();
    await check("sheet");
    return;
  }
  await expect(bar).toHaveCount(5);
  await expect(bar.nth(2)).toContainText("Chat");
  await bar.last().click();
  await expect(dialog.getByText("Sign out")).toBeVisible();
  await expect(
    dialog.locator(".heading + .chips button").first(),
  ).toBeVisible();
  await check("menu");
  await dialog.locator("input").fill("Chat");
  await expect(dialog.getByText("Chat", { exact: true }).first()).toBeVisible();
  await check("search");
  await page.keyboard.press("Escape");
  await expect(bar.last()).toBeFocused();
  const header = page.locator(".drawerToggle");
  await header.click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(header).toBeFocused();
  await header.click();
  await dialog.getByText("Edit", { exact: true }).click();
  const work = dialog.getByRole("button", { name: /^My work$/i });
  await expect(work).toBeEnabled();
  if ((await work.getAttribute("aria-pressed")) === "false") await work.click();
  await expect(work).toHaveAttribute("aria-pressed", "true");
  await check("stars");
  await page.reload();
  await expect(page.locator(".summary")).toBeVisible();
  await bar.last().click();
  await expect(
    dialog.locator(".heading + .chips").getByRole("button", { name: /^My work$/i }),
  ).toBeVisible();
  await dialog.getByText("Settings and layout").click();
  await dialog.getByText("Center Scan on phone").click();
  await check("settings");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(bar).toHaveText([
    "Home",
    "My Work",
    "Scan · Photo",
    /Chat/,
    "Menu",
  ]);
  await expect(page.locator(".scanShortcut span")).toHaveCSS("width", "56px");
  await expect(page.locator(".bottom")).toHaveCSS("height", "76px");
  await check("home");
  await bar.last().click();
  await expect(dialog.getByText("Sign out")).toBeVisible();
  await page.keyboard.press("Escape");
  await bar.nth(2).click();
  await expect(
    page.getByRole("dialog", { name: "Scan or take a photo" }),
  ).toBeVisible();
  await check("sheet");
  await dialog.getByText("Open scanner page").click();
  await expect(page).toHaveURL(/field\/scan/);
  await bar.nth(3).click();
  await expect(page.locator(".composer textarea")).toBeVisible();
  await check("chat");
  expect(
    await page
      .locator(".composer textarea")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <=
          document.querySelector(".scanShortcut span").getBoundingClientRect()
            .top,
      ),
  ).toBeTruthy();
});

import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
test.describe("Personal workspace", () => {
  usePersonalServer();
  everySize("My day", async (page, w) => {
    await projectSession(page, "mahesh.r");
    await page.goto("/#/home?project=LVR-A");
    if (w < 768) await page.locator(".bottom").getByText("My Day").click();
    else await page.goto("/#/my-day?project=LVR-A");
    await expect(page).toHaveURL(/#\/my-day/);
    await expect(page.locator(".personal")).toContainText(
      "Review site progress",
    );
    await expect(page.locator(".punch")).toHaveCount(0);
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((e, x) => e.classList.toggle("comfortable", x), comfortable);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (process.env.CATCH_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/051B/my-day-" + w + ".png",
      });
    await projectSession(page, "suresh.k");
    await page.context().grantPermissions(["geolocation"]);
    await page
      .context()
      .setGeolocation({ latitude: 17.4, longitude: 78.48, accuracy: 10 });
    await page.goto("/#/my-day?project=LVR-A");
    await expect(page.locator(".punch")).toContainText("Inside site");
    if (process.env.CATCH_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/051B/attendance-" + w + ".png",
      });
  });
});
