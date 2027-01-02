import { checkTargets } from "./target-size";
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
  await expect(tiles.locator("strong")).toHaveText([
    // With SDN-0005 of ERP-122, which waits for more than two days with the Project Manager.
    "6",
    "3",
    "0",
    // The orders and receipts of the running month.
    /^₹\d/,
  ]);
  expect(requests).toHaveLength(1);
  page.off("request", watch);
  async function check(name) {
    await page.evaluate(() => document.fonts.ready);
    for (const comfortable of [true, false]) {
      const errors = await page.evaluate((x) => {
        document.querySelector(".frame").classList.toggle("comfortable", x);
        const problems =
          document.documentElement.scrollWidth > innerWidth ? ["overflow"] : [];
        return problems;
      }, comfortable);
      await checkTargets(page.locator(".stats button,.workRow,.worklist .chips button"));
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
  await expect(page.locator(".workRow")).toHaveCount(2);
  await expect(page.locator(".workRow").first()).toContainText("Cost alert");
  await expect(page.locator(".workRow").last()).toContainText("SDN-0005");
  await expect(page.getByRole("button", { name: /WO-0005 · NH44-B/ })).toBeVisible();
  await check("work");
  await page
    .locator(".worklist .chips")
    .first()
    .locator("button")
    .first()
    .click();
  await expect(page.locator(".workRow")).toHaveCount(4);
  await page.goto("/#/home?project=LVR-A");
  await expect(tiles.locator("strong")).toHaveText(["3", "0", "0", /^₹\d/]);
  await expect(page.locator(".workRow")).toHaveCount(3);
  await expect(
    page.locator(".workRow").filter({ hasText: "BUD-0011" }),
  ).toContainText("Project Director");
  await page
    .locator(".workRow")
    .filter({ hasText: "Review site progress" })
    .click();
  await expect(page).toHaveURL(/projects.*LVR-A/);
});
