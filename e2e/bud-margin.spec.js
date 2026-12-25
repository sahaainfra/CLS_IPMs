import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
everySize(
  "Budget margin",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    await page.goto("/#/bud/budget?project=all");
    const desk = page.locator(".budDesk");
    // BUD-0007 Rev 0 has ₹18.04 crore margin on ₹148 crore contract value.
    await expect(desk).toContainText("12.19 %", { timeout: 20000 });
    await expect(desk).toContainText("BUD-0007");
    for (const tab of ["Margin"]) {
      await desk.getByRole("button", { name: tab, exact: true }).click();
      if (tab === "Margin") {
        await expect(desk).toContainText("₹174,64,00,000.00");
        await desk.getByLabel("Steel %").fill("5");
        await expect(desk).toContainText("₹1,43,44,037.50");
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
