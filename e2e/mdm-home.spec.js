import {chooseProject} from "./admin-checks";
import { reviewMaster } from "./mdm-review";
import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("Item Master home", async (page, w) => {
  await projectSession(page, "gopal.r");
  await page.goto("/#/mdm/home?project=all");
  const h = page.locator(".mdmHome"),
    tiles = h.locator(".stats strong"),
    chips = h.locator(".worklist>.chips button"),
    rows = h.locator(".workRow");
  await expect(tiles).toHaveText(["6,420", "8", "14", "23"]);
  await expect(chips).toHaveText(["All 6", "Late 1", "Waiting 1", "Done 2"]);
  await expect(h.locator(".metric>div>div")).toHaveText([
    "1,840",
    "1,210",
    "920",
    "240",
    "610",
    "180",
    "610",
    "810",
  ]);
  await expect(h.getByText("Dashboard snapshot")).toBeVisible();
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, b) => el.classList.toggle("comfortable", b), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  await reviewMaster(page, "home", w);
  if (process.env.MDM_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/064/home-" + w + ".png",
    });
  if (w === 1280) {
    await h.getByText("Dashboard snapshot").click();
    for (const [label, ext] of [
      ["Excel", "xlsx"],
      ["PDF", "pdf"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 15000 }),
        h.getByRole("button", { name: label, exact: true }).click(),
      ]);
      expect(file.suggestedFilename()).toMatch(
        new RegExp("^mdm-dashboard-.*-all[.]" + ext + "$"),
      );
      expect(await file.failure()).toBeNull();
    }
  }
  await chips.nth(2).click();
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await expect(h.locator(".detail:visible")).toContainText("Padma L");
  await h
    .locator(".detail:visible")
    .getByRole("button", { name: "Open", exact: true })
    .click();
  await expect(page.locator(".mdmDetail")).toContainText("Krishna Piling");
  await page.goto("/#/mdm/home?project=all");
  for (const [n, values] of [
    [1, ["3,980", "5", "9", "15"]],
    [2, ["2,440", "3", "5", "8"]],
  ]) {
    await chooseProject(page, n);
    await expect(tiles).toHaveText(values);
  }
  await tiles.last().click();
  await expect(page.locator(".mdmList .workRow")).toHaveCount(8);
  await page.goto("/#/mdm/home?project=all");
  await h.getByRole("button", { name: "New item", exact: true }).click();
  await expect(page.locator(".mdmWizard")).toContainText("What is it");
  await noOverflow(page);
  await bigEnough(page);
  await projectSession(page, "kiran.j");
  await page.goto("/#/mdm/home?project=LVR-A");
  expect(
    (await (await page.request.get("/api/v1/ui/navigation")).json()).data.paths,
  ).not.toContain("/mdm/home");
  await expect(page.locator("[role=alert]").first()).toBeVisible();
  await expect(h).toHaveCount(0);
});
