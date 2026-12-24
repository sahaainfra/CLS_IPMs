import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Project milestones",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const desk = page.locator(".planPages");
    await page.goto("/#/plan/milestones?project=LVR-A");
    await expect(desk).toContainText("9 days early");
    await expect(
      desk.getByRole("button", { name: "Mark achieved with photos" }).first(),
    ).toBeVisible();
    await page.goto("/#/plan/milestones?project=NH44-B");
    await expect(desk).toContainText("22 days late · At risk");
    await expect(desk).toContainText("₹1,07,50,000.00");
    await expect(desk).toContainText("₹1,41,90,000.00");
    await expect(desk).toContainText("F-38");
    await desk.getByText("Late only").click();
    await desk.getByText("Contractual only").click();
    await expect(desk.locator(".milestoneRow")).toHaveCount(3);
    await updateView(page, w, "plan", "milestones");
    if ([360, 390, 1280].includes(w))
      await page.screenshot({
        path: "audit-reports/fresh-ui/13-plan/milestones-risk-" + w + ".png",
        fullPage: false,
      });
    await projectSession(page, "kiran.j");
    await page.goto("/#/plan/milestones?project=LVR-A");
    await expect(desk).toContainText("M-14");
    await expect(desk.getByText("Mark achieved with photos")).toHaveCount(0);
  },
  300000,
);
