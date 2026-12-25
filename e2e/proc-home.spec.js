import { expect } from "@playwright/test";
import { chooseProject } from "./admin-checks";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
const root = ".procHome";
everySize(
  "Procurement home",
  async (page, w) => {
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    await projectSession(page, "rajesh.b");
    // The old menu address opens the same page.
    await page.goto("/#/procurement?project=all");
    const h = page.locator(root),
      tiles = h.locator(".stats strong"),
      chips = h.locator(".worklist>.chips button"),
      rows = h.locator(".workRow"),
      detail = h.locator(".detail:visible");
    await expect(tiles).toHaveText([
      "3",
      "2",
      "0",
      "0",
      "₹0.00",
      "0",
      "1",
      // How many lines are due to be ordered depends on the day of the run.
      /^\d+$/,
    ]);
    await expect(chips).toHaveText([
      "All 5",
      "Blocked 2",
      "Waiting with me 0",
      "Waiting 2",
      "Sent back 0",
      "Late 1",
    ]);
    await expect(h.locator(".setupChart .metric")).toHaveCount(9);
    await review(page, w, "", root);
    await shot("home");
    await chips.nth(1).click();
    await expect(rows).toHaveCount(2);
    await chips.nth(5).click();
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("OPN-0002");
    await rows.click();
    await expect(detail).toContainText("OPN-0002");
    await review(page, w, "", root);
    await shot("home-detail");
    await chooseProject(page, 1);
    await expect(tiles.nth(6)).toHaveText("0");
    // The project manager also sees the budget by cost head.
    await projectSession(page, "ramesh.p");
    await page.goto("/#/proc?project=LVR-A");
    await expect(h.locator("[data-budget-compare=proc]")).toContainText(
      "₹14,77,53,000.00",
    );
    await inTelugu(page);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "కొనుగోలు", exact: true }).first(),
    ).toBeVisible();
    await review(page, w, "", root);
    await shot("home-te");
    await page.unrouteAll();
    // A site engineer has only the tiles of their own indents.
    await projectSession(page, "kiran.j");
    await page.goto("/#/proc?project=LVR-A");
    await page.reload();
    await expect(tiles).toHaveText(["1", "1"]);
    await projectSession(page, "raju.k");
    await page.goto("/#/proc?project=LVR-A");
    await page.reload();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(h).toHaveCount(0);
  },
  420000,
);
