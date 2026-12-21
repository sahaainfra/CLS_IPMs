import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
everySize("Machine glyphs", async (page) => {
  await projectSession(page, "srinu.m");
  await page.goto("/#/plant/equipment?project=NH44-B");
  for (const icon of [
    "excavator",
    "backhoe",
    "crane",
    "tipper",
    "transit-mixer",
    "roller",
    "grader",
    "batching-plant",
    "dg-set",
    "water-tanker",
    "concrete-pump",
    "machine",
  ]) {
    const badge = page.locator(".typeStrip").getByTestId("icon-erp.cx." + icon);
    await expect(badge).toHaveAttribute("aria-hidden", "true");
    await expect(badge.locator("svg path")).toHaveCount(1);
  }
});
