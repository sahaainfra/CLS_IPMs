import { review } from "./budget-review";
import { expect } from "@playwright/test";
review(
  "ledger",
  "ledger?project=all",
  "sravani.t",
  async (d, capture, page) => {
    for (const ref of ["BUD-0007", "BUD-0009"])
      await expect(d).toContainText(ref);
    await capture();
    await d.getByRole("button", { name: "Cost code", exact: true }).click();
    await expect(d).toContainText("MAT-OTH");
    await page.goto("/#/bud/budget?project=LVR-A");
    await d.getByRole("button", { name: "Cost control", exact: true }).click();
    await expect(d).toContainText("switched off");
    await capture("control");
  },
);
