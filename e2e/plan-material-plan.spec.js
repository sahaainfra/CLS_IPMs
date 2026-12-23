import { expect } from "@playwright/test";
import { planning } from "./plan-delivery";
planning(
  "Monthly materials and blocked revision",
  async (page, w, open, capture) => {
    await open("sravani.t", "material-plan", "LVR-A");
    const cards = page.locator(".materialGrid article");
    await expect(cards).toHaveCount(3);
    await expect(cards.filter({ hasText: "TMT" })).toContainText(
      "Over budget: blocked",
    );
    await expect(cards.filter({ hasText: "Concrete" })).toContainText(
      "Within budget",
    );
    await expect(page.getByText("Save and send for approval")).toBeDisabled();
    await capture("material");
    await cards
      .filter({ hasText: "APP waterproofing" })
      .getByText("Start a budget revision")
      .click();
    await expect(
      page.getByText("Revise budget", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.locator("select[name=reasonType]")).toHaveValue(
      "NEW_ITEM",
    );
    await page.goto("/#/plan/material-plan?project=NH44-B");
    await expect(cards.filter({ hasText: "Within budget" })).toHaveCount(2);
    await capture("material-bridge");
  },
);
