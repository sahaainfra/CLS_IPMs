import { expect } from "@playwright/test";
import { planning } from "./plan-delivery";
planning(
  "Planning reports with verified downloads",
  async (page, w, open, capture) => {
    await open("sravani.t", "reports");
    const desk = page.locator(".delivery");
    await expect(desk.locator("table")).toBeVisible();
    for (const [key, format] of [
      ["programme", "PDF"],
      ["milestones", "Excel"],
      ["milestones", "PDF"],
      ["compare", "Excel"],
      ["material-plan", "PDF"],
      ["revisions", "Excel"],
    ]) {
      if (key === "revisions") await open("sravani.t", "reports", "LVR-A");
      await desk.locator("select").first().selectOption(key);
      await expect(desk.locator("table")).toBeVisible();
      if (key === "milestones" && format === "Excel") {
        await expect(desk).toContainText("WAITING");
        await capture("reports");
      }
      if (w === 360) continue;
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        desk.getByRole("button", { name: format, exact: true }).click(),
      ]);
      expect(await download.failure()).toBeNull();
    }
  },
);
