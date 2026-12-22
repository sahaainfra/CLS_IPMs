import { usePersonalServer } from "./personal-fixture";
import { everySize } from "./admin-checks";
import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
// Keep month-close notifications created by other dashboards out of these seeded counts.
usePersonalServer();
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("Personal home", async (page, w) => {
  const login = await page.request.post("/api/v1/iam/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user: "mahesh.r", password },
  });
  expect(login.ok()).toBeTruthy();
  const requests = [];
  const watch = (req) => {
    if (/ui\/home\/needs-you\?|workflow\/protocol\/mine/.test(req.url()))
      requests.push(req.url());
  };
  page.on("request", watch);
  await page.goto("/#/home");
  const tiles = page.locator(".homeStats");
  await expect(tiles.locator("strong")).toHaveText(["3", "1", "0", "—"]);
  await expect(tiles.locator("button").last()).toHaveAttribute(
    "title",
    /Procurement/,
  );
  expect(requests).toHaveLength(1);
  page.off("request", watch);
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    for (const xl of [true, false]) {
      const errors = await page.evaluate((x) => {
        document.querySelector(".frame").classList.toggle("xl", x);
        const problems =
          document.documentElement.scrollWidth > innerWidth ? ["overflow"] : [];
        for (const el of document.querySelectorAll(
          ".stats button,.workRow,.worklist .chips button",
        )) {
          const { width, height } = el.getBoundingClientRect();
          if (width && (width < 44 || height < 44)) problems.push(el.innerText);
        }
        return problems;
      }, xl);
      expect(errors).toEqual([]);
    }
    if (process.env.HOME_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/008/" + name + "-" + w + ".png",
      });
  }
  await check("home");
  if (w < 768) {
    await page.locator(".homeList .phone").click();
    await page.locator(".stats button").nth(1).click();
  } else await tiles.locator("button").nth(1).click();
  await expect(page.locator(".workRow")).toHaveCount(1);
  await expect(page.locator(".workRow")).toContainText("Cost alert");
  await check("work");
  await page
    .locator(".worklist .chips")
    .first()
    .locator("button")
    .first()
    .click();
  await expect(page.locator(".workRow")).toHaveCount(2);
  await page.goto("/#/home?project=LVR-A");
  await expect(tiles.locator("strong")).toHaveText(["2", "0", "0", "—"]);
  await expect(page.locator(".workRow")).toHaveCount(2);
  await expect(
    page.locator(".workRow").filter({ hasText: "BUD-0011" }),
  ).toContainText("Project Director");
  await page
    .locator(".workRow")
    .filter({ hasText: "Review site progress" })
    .click();
  await expect(page).toHaveURL(/projects.*LVR-A/);
});
