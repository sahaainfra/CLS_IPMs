import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
everySize(
  "Budget pages",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    for (const path of [
      "budgets",
      "budget",
      "generate",
      "changes",
      "change",
      "compare",
      "ledger",
      "check-settings",
      "dept-budgets",
      "dept-budget",
      "dept-report",
      "alloc",
    ]) {
      await page.goto("/#/bud/" + path + "?project=all");
      const desk = page.locator(".budDesk");
      await expect(desk).toBeVisible({ timeout: 20000 });
      const word = {
        budgets: "BUD-0009",
        budget: "LVR-A.03.004",
        generate: "Open BUD-0007",
        changes: "BCR-0006",
        change: "Amount",
        compare: "BUD-0007",
        ledger: "Availability",
        "check-settings": "Warn",
        "dept-budgets": "Administration",
        "dept-budget": "Administration",
        "dept-report": "Administration",
        alloc: "63.25 %",
      };
      await expect(desk).toContainText(word[path]);
      if (path === "budgets")
        for (const text of [
          "BUD-0011",
          "BUD-0007",
          "Waiting for approval",
          "Approved (locked)",
        ])
          await expect(desk).toContainText(text);
      await updateView(page, w, "-budget", path);
      if (w === 360 || w === 1280)
        await page.screenshot({
          path: "audit-reports/fresh-ui/129-135/" + path + "-" + w + ".png",
          fullPage: true,
        });
    }
  },
  420000,
);
