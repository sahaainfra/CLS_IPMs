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
      ["compare", "Excel"],
      ["material-plan", "PDF"],
    ]) {
      await desk.locator("select").first().selectOption(key);
      await expect(desk.locator("table")).toBeVisible();
      if (key === "milestones") {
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
