import {chooseProject} from "./admin-checks";
import { test, expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { review } from "./hr-review";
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

everySize("Staff and HR", async (page, w) => {
  await projectSession(page, "suresh.k");
  await page.goto("/?w=" + w + "#/hr/home?project=all");
  const home = page.locator(".setupHome"),
    tiles = home.locator(".stats strong"),
    chips = home.locator(".worklist>.chips button"),
    rows = home.locator(".worklist .workRow"),
    detail = home.locator(".detail:visible");
  await expect(home.locator("h1")).toHaveText("Staff and HR");
  await expect(tiles).toHaveText(["498", "474", "6", "0"]);
  await expect(tiles.nth(1)).toHaveClass("good");
  await expect(chips).toHaveText(["All 8", "Late 3", "Waiting 1", "Done 3"]);
  await expect(rows).toHaveCount(8);
  await expect(home.locator(".metric>div>div")).toHaveText([
    "34",
    "18",
    "120",
    "60",
    "168",
    "98",
  ]);
  await expect(home.locator(".expiry")).toContainText("Driving licence");
  await review(page, w, "/hr/home", ".adminView button,.adminView select");
  if (process.env.HR_HOME_SHOTS) {
    const path = "audit-reports/fresh-ui/034/hr-" + w;
    await page.screenshot({ path: path + ".png" });
    await page.screenshot({
      path: path + "-full.png",
      fullPage: true,
      style: ".frame{position:relative}.frame .bottom{position:absolute}",
    });
  }
  await rows.nth(1).click();
  await expect(detail).toContainText("Ramesh P");
  await expect(detail.locator("[aria-current=step]")).toContainText("Manager");
  await chips.nth(1).click();
  await expect(rows).toHaveCount(3);
  await rows.last().click();
  await expect(detail).toContainText("Surveyor");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(
    /requisitions\/requisition.*project=NH44-B.*id=HR-6/,
  );
  await expect(page.locator(".detail:visible")).toContainText("Surveyor");
  await page.goBack();
  for (const [i, values] of [
    [1, ["322", "305", "2", "0"]],
    [2, ["176", "169", "4", "0"]],
  ]) {
    await chooseProject(page, i);
    await expect(tiles).toHaveText(values);
    await expect(tiles.nth(1)).toHaveClass("good");
    await expect(rows).toHaveCount(4);
  }
  await chips.nth(2).click();
  await expect(home).toContainText("No matching tasks");
  await home.locator(".stats button").last().click();
  await expect(page.getByText("No matching people")).toBeVisible();
  await page.goBack();
  await home.locator(".stats button").nth(2).click();
  await expect(page.locator(".peopleGrid article")).toHaveCount(4);
  await page.goBack();
  await home.locator(".expiry button").filter({ hasText: "Anil B" }).click();
  await expect(page.locator(".register")).toContainText("Medical certificate");
  await page.goto("/#/hr/home?project=LVR-A");
  await detail.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.locator(".facts")).toContainText("Site engineer");
  await page.goBack();
  await home.getByRole("button", { name: "Add staff" }).click();
  await expect(page).toHaveURL(/hr\/employees\/new.*project=LVR-A/);
  await projectSession(page, "kiran.j");
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/hr/home");
  await page.goto("/?w=" + w + "#/hr/home");
  await expect(page.locator("h1")).toContainText("unavailable");
  await expect(home).toHaveCount(0);
});
