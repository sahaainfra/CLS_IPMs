import { expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { everySize, noOverflow } from "./cls-page-helpers";
usePersonalServer();
everySize(
  "Budget comparison",
  async (page, w) => {
    if (w === 360) return;
    await projectSession(page, "mahesh.r");
    for (const mod of ["pay", "mdm", "plant", "rmc", "est", "proj"]) {
      await page.goto("/#/" + mod + "/home?project=LVR-A");
      const block = page.locator('[data-budget-compare="' + mod + '"]');
      await expect(block).toContainText("BUD-0007", { timeout: 15000 });
      await noOverflow(page);
      if (w === 390 || w === 1280)
        await block.screenshot({
          path: "audit-reports/fresh-ui/136-140/" + mod + "-" + w + ".png",
        });
    }
    await page.getByRole("button", { name: "Open budget · LVR-A" }).click();
    await expect(page.locator(".budHome")).toContainText("₹131.40 Cr");
  },
  360000,
);
