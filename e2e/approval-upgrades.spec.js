import { expect } from "@playwright/test";
import { everySize, updateView, tileMatchesList } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("approval-upgrades", async (page, w) => {
  await projectSession(page, "ramesh.p");
  await page.goto("/#/work");
  if (w === 1280) {
    const section = page
      .locator("details.updates")
      .filter({ hasText: "Turnaround" })
      .first();
    await section.locator("summary").click();
    for (const name of ["PDF", "Excel"]) {
      const download = page.waitForEvent("download", { timeout: 45000 });
      await section.getByRole("button", { name, exact: true }).click();
      expect((await download).suggestedFilename()).toContain("turnaround");
    }
    await section.locator("summary").click();
  }
  await page.locator(".wfItem").filter({ hasText: "REQ-LVR-A-001" }).click();
  const review = page.locator(".protocol");
  await review.getByText("Ask a question", { exact: true }).first().click();
  await review.locator("input[name=question]").fill("Where is the estimate?");
  await updateView(page, w, "E", "approval-upgrades");
  if (w !== 360) {
    await review
      .locator("form")
      .filter({ has: page.locator("input[name=question]") })
      .getByRole("button")
      .click();
    await expect(review).toContainText("Waiting for an answer");
  }
});
