import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Planning registers",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const desk = page.locator(".planHome");
    for (const name of [
      "weekly",
      "milestones",
      "lookahead",
      "material",
      "schedule",
    ]) {
      await page.goto("/#/plan/" + name + "?project=LVR-A");
      if (name === "material")
        await expect(desk.locator(".planLine").first()).toBeVisible();
      else await expect(desk.locator("summary").first()).toBeVisible();
      if (name === "schedule") {
        await desk.locator("summary").filter({ hasText: "Baselines" }).click();
        await expect(desk).toContainText("BL/00003");
      }
      await updateView(page, w, "plan", name);
      if (w === 360 || w === 1280)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/13-plan/" +
            name +
            "-register-" +
            w +
            ".png",
        });
    }
  },
  300000,
);
