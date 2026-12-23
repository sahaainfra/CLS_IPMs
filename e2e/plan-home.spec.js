import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Planning",
  async (page, w) => {
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await projectSession(page, "sravani.t");
    await page.goto("/#/plan/home?project=all");
    const desk = page.locator(".planHome"),
      tiles = desk.locator(".planTiles button");
    await expect(tiles).toHaveCount(4, { timeout: 15000 });
    await expect(tiles.nth(1)).toContainText("5 of 9");
    await expect(tiles.nth(2)).toContainText("87 of 102");
    await expect(desk.locator('[data-budget-compare="plan"]')).toContainText(
      "BUD-0007",
    );
    await expect(desk).toContainText("2 plan lines stopped");
    async function shot(name) {
      await updateView(page, w, "plan", name);
      if ([360, 390, 1280].includes(w))
        await page.screenshot({
          path: "audit-reports/fresh-ui/13-plan/" + name + "-" + w + ".png",
          fullPage: name !== "schedule",
        });
    }
    await shot("home");
    await desk.locator(".planFilters button").nth(1).click();
    await expect(desk.locator(".planLine")).toHaveCount(1);
    await desk.locator(".planLine>button").click();
    await expect(desk.locator(".planDetail .protocol")).toContainText(
      "Lakshmi V",
    );
    await shot("finance");
    await desk.getByRole("button", { name: "Lakeview", exact: true }).click();
    await expect(tiles.nth(2)).toContainText("55 of 64");
    await desk.getByRole("button", { name: "NH-44", exact: true }).click();
    await expect(tiles.nth(2)).toContainText("32 of 38");
    await tiles.first().click();
    await expect(desk).toContainText("SCH/00002");
    await shot("schedule");
    await projectSession(page, "swathi.g");
    await page.goto("/#/plan/home?project=all");
    await expect(page.locator(".frame")).toBeVisible();
    await expect(desk).toHaveCount(0);
    expect(errors).toEqual([]);
  },
  300000,
);
