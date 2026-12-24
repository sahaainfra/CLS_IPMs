import { review } from "./budget-review";
import { expect } from "@playwright/test";
review(
  "reports",
  "reports?project=LVR-A",
  "sravani.t",
  async (d, capture, page) => {
    await expect(d).toContainText("Ramesh P, Lakshmi V");
    await capture();
    for (const [key, button] of [
      ["summary", "PDF"],
      ["wbs", "Excel"],
      ["compare", "Excel"],
      ["cash", "PDF"],
    ]) {
      await d.getByLabel("Report").selectOption(key);
      await expect(
        d.locator("h2").filter({ visible: true }).first(),
      ).toHaveText(
        {
          wbs: "Budget by WBS",
          summary: "Budget summary",
          compare: "Revision compare",
          cash: "Cash flow plan",
        }[key],
      );
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        d.getByRole("button", { name: button, exact: true }).click(),
      ]);
      expect(file.suggestedFilename()).toContain("bud-" + key);
      expect(await file.failure()).toBeNull();
    }
  },
);
