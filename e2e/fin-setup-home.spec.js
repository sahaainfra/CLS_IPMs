import { expect } from "@playwright/test";
import { chooseProject } from "./admin-checks";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { review } from "./fin-review";
usePersonalServer();
everySize(
  "Finance set-up home",
  async (page, w) => {
    await projectSession(page, "naveen.k");
    // The old menu address opens the same page.
    await page.goto("/#/finance?project=all");
    const h = page.locator(".finSetup"),
      tiles = h.locator(".stats strong"),
      chips = h.locator(".worklist>.chips button"),
      rows = h.locator(".workRow"),
      detail = h.locator(".detail:visible");
    await expect(tiles).toHaveText(["88", "19", "2", "FY 2026-27"]);
    await expect(chips).toHaveText([
      "All 7",
      "Waiting 2",
      "Sent back 0",
      "Withdrawn 1",
    ]);
    const ready = h.locator(".finReady li");
    await expect(ready).toHaveCount(13);
    await expect(ready.filter({ hasText: "Lakeview" })).toContainText(
      "Waits for Rev 1",
    );
    await expect(ready.filter({ hasText: "TDS" })).toContainText(
      "Confirm with the tax adviser",
    );
    await review(page, w, "home");
    await chips.nth(3).click();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("SUB-FORM");
    await chips.nth(1).click();
    await expect(rows).toHaveCount(2);
    await rows.filter({ hasText: "560007" }).click();
    await expect(detail).toContainText("Lakshmi V");
    await expect(detail).toContainText("Mandatory");
    await expect(detail.locator(".wfSteps li")).toHaveCount(2);
    await review(page, w, "detail");
    await chooseProject(page, 1);
    await expect(tiles).toHaveText(["88", "19", "1", "FY 2026-27"]);
    // Project controls see the money of the budget by cost head.
    await projectSession(page, "sravani.t");
    await page.goto("/#/finance/setup?project=NH44-B");
    await expect(h.locator(".setupChart .metric")).toHaveCount(6);
    await expect(h.locator(".setupChart")).toContainText("₹37.45 Cr");
    await expect(h.locator("[data-budget-compare=fin]")).toBeVisible();
    await review(page, w, "chart");
    await projectSession(page, "kiran.j");
    await page.goto("/#/finance/setup");
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(h).toHaveCount(0);
  },
  420000,
);
