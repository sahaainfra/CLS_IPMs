import {chooseProject} from "./admin-checks";
import { test, expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { review } from "./frame-review";
import { projectSession, projectServer } from "./two-projects-fixture";

import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

// Apply the existing everySize budget before the fixture builds and seeds the app.
test.describe.configure({ timeout: 150000 });
test.use({
  baseURL: async ({}, use) => {
    const fixture = await projectServer(
      parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
    );
    try {
      await use(fixture.base);
    } finally {
      fixture.close();
    }
  },
});

everySize("Users and access", async (page, w) => {
  await projectSession(page, "admin.cls");
  await page.goto("/?w=" + w + "#/iam/home?project=all");
  const home = page.locator(".setupHome"),
    tiles = home.locator(".stats strong"),
    rows = home.locator(".workRow"),
    chips = home.locator(".worklist>.chips button"),
    detail = home.locator(".detail:visible");
  const capture = async (name) => {
    await review(
      page,
      w,
      name,
      ".adminView button,.adminView input,.adminView select",
    );
    if (process.env.IAM_PAGES === "27-iam" && name === "home") {
      const folder = "audit-reports/fresh-ui/27-iam/";
      await page.screenshot({ path: folder + "home-" + w + ".png" });
      await page.screenshot({
        path: folder + "home-full-" + w + ".png",
        fullPage: true,
        style: ".frame{position:relative}.frame .bottom{position:absolute}",
      });
    }
    if (process.env.IAM_SHOTS) {
      await page.screenshot({
        path: "audit-reports/fresh-ui/029/" + name + "-viewport-" + w + ".png",
      });
      await page.screenshot({
        path: "audit-reports/fresh-ui/029/" + name + "-" + w + ".png",
        fullPage: true,
        style: ".frame{position:relative}.frame .bottom{position:absolute}",
      });
    }
  };
  await expect(home.locator("h1")).toHaveText("Users and access");
  await expect(tiles).toHaveText(["86", "5", "7", "92%"]);
  await expect(rows).toHaveCount(6);
  await expect(chips).toHaveText(["All 6", "Late 1", "Waiting 1", "Done 2"]);
  await expect(home.locator(".metric>div>div")).toHaveText([
    "28",
    "23",
    "16",
    "8",
    "8",
    "3",
  ]);
  await capture("home");
  await rows.first().press("ArrowDown");
  await expect(rows.nth(1)).toHaveAttribute("aria-current", "true");
  await rows.nth(2).click();
  await expect(detail).toContainText("Lakeview client");
  await expect(detail.locator("[aria-current=step]")).toContainText("Admin");
  await chips.nth(3).click();
  await expect(rows).toHaveCount(2);
  await chips.nth(2).click();
  await expect(rows).toHaveCount(1);
  await chips.nth(1).click();
  await page.reload();
  await expect(detail).toContainText("Review needed");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/admin\/assignments.*project=NH44-B.*id=IAM-5/);
  await expect(page.locator(".workRow[aria-expanded=true]")).toContainText(
    "Review needed",
  );
  await capture("record");
  await page.goBack();
  for (const [i, values] of [
    [1, ["52", "2", "4", "94%"]],
    [2, ["34", "3", "3", "88%"]],
  ]) {
    await chooseProject(page, i);
    await expect(tiles).toHaveText(values);
    await expect(rows).toHaveCount(3);
  }
  await chips.nth(2).click();
  await expect(home).toContainText("No matching tasks");
  for (const [i, count] of [34, 3, 3, 30].entries()) {
    await home.locator(".stats button").nth(i).click();
    await expect(page).toHaveURL(/admin\/(users|assignments).*project=NH44-B/);
    await expect(page.locator(".register .workRow")).toHaveCount(count);
    if (i === 2) await capture("unused");
    await page.goBack();
  }
  await projectSession(page, "kiran.j");
  const menu = await page.request.get("/api/v1/ui/navigation");
  expect((await menu.json()).data.paths).not.toContain("/iam/home");
  await page.goto("/?w=" + w + "#/iam/home");
  await expect(page.locator("h1")).toContainText("unavailable");
  await expect(home).toHaveCount(0);
});
