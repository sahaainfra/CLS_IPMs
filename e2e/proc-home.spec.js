import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { chooseProject } from "./admin-checks";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// The figures of the day of the demo story, 18 Dec 2026.
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00Z"));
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
      "3",
      "1",
      // PO-0398 Rev 1 and HO-0021.
      "2",
      w < 768 ? "₹60.59 L" : "₹60,59,200.00",
      "2",
      // The vendor brought two loads of PO-0398, so only OPN-0002 is late.
      "1",
      "2",
    ]);
    await expect(chips).toHaveText([
      "All 9",
      "Blocked 3",
      "Waiting with me 0",
      "Waiting 5",
      "Sent back 0",
      "Late 1",
    ]);
    await expect(h.locator(".setupChart .metric")).toHaveCount(9);
    await review(page, w, "", root);
    await shot("home");
    await chips.nth(1).click();
    await expect(rows).toHaveCount(3);
    await chips.nth(5).click();
    await expect(rows).toHaveCount(1);
    const late = rows.filter({ hasText: "OPN-0002" });
    await expect(late).toHaveCount(1);
    await late.click();
    await expect(detail).toContainText("OPN-0002");
    await review(page, w, "", root);
    await shot("home-detail");
    await chooseProject(page, 1);
    await expect(tiles.nth(6)).toHaveText("0");
    // The project manager also sees the budget by cost head.
    await projectSession(page, "ramesh.p");
    await page.goto("/#/proc?project=LVR-A");
    await expect(h.locator("[data-budget-compare=proc]")).toContainText(
      "₹14,80,45,710.00",
    );
    await inTelugu(page);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: say("te", "Procurement"), exact: true }).first(),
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
