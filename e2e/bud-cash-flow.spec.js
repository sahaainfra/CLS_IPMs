import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
everySize(
  "Budget cash-flow",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    await page.goto("/#/bud/budget?project=all");
    const desk = page.locator(".budDesk");
    // BUD-0007 Rev 0 has ₹18.04 crore margin on ₹148 crore contract value.
    await expect(desk).toContainText("12.19 %", { timeout: 20000 });
    await expect(desk).toContainText("BUD-0007");
    for (const tab of ["Phasing", "Cash flow"]) {
      await desk.getByRole("button", { name: tab, exact: true }).click();
      if (tab === "Phasing")
        await expect(desk).toContainText("Phasing adds up");
      if (tab === "Cash flow") {
        await desk.getByRole("button", { name: "With GST" }).click();
        await desk.getByRole("button", { name: "Next", exact: true }).click();
        await expect(desk).toContainText("GST paid");
        const exports = desk.locator(".deskSection + .downloads");
        await expect(exports.getByRole("button", { name: "Excel" })).toBeVisible();
        await expect(exports.getByRole("button", { name: "PDF" })).toBeVisible();
        await expect
          .poll(() => exports.evaluate((el) => el.scrollWidth - el.clientWidth))
          .toBe(0);
      }
      await updateView(page, w, "-budget", tab);
      if (w === 360 || w === 1280)
        await page.screenshot({
          path: "audit-reports/fresh-ui/129-135/" + tab + "-" + w + ".png",
          fullPage: true,
        });
    }
  },
  420000,
);
