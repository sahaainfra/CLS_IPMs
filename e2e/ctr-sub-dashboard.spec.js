import { expect } from "@playwright/test";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code;
usePersonalServer(
  undefined,
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => (code = m.code),
);
everySize(
  "Subcontractor dashboard",
  async (page, w) => {
    if (w !== 390) await projectSession(page, "lakshmi.v", () => code);
    const phone = w < 600,
      project = phone ? "NH44-B" : "LVR-A";
    await page.goto("/#/ctr/subcontractors?project=" + project);
    await page
      .locator(".scrRow")
      .filter({ hasText: phone ? "Krishna Piling" : "Bhavani Constructions" })
      .click();
    await page.getByRole("button", { name: "Open dashboard" }).click();
    const main = page.locator(".subOverview");
    await expect(main).toContainText("On track");
    await expect(main).toContainText(phone ? "91 · A" : "83.05 · B");
    if (phone) await expect(main).toContainText("Payment on hold");
    else await expect(main).toContainText("Budget comparison");
    if (!phone) await expect(main).toContainText("Shortfall");
    for (const density of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, d) => el.classList.toggle("comfortable", d), density);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (w === 360 || w === 1280)
      await page.screenshot({
        path: "/tmp/sub-dashboard-" + w + ".png",
        fullPage: true,
      });
  },
  420000,
);
