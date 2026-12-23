import {chooseProject} from "./admin-checks";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { reviewProjects } from "./proj-review";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Budget dashboard",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const url = "/#/bud/home?project=all";
    await page.goto("/#/budgets?project=all");
    await expect(page.locator(".budHome h1")).toHaveText("Budget");
    await page.goto(url);
    const h = page.locator(".budHome"),
      tiles = h.locator(".stats strong"),
      chips = h.locator(".worklist>.chips button"),
      rows = h.locator(".workRow");
    await expect(tiles).toHaveText([
      "₹276.12 Cr",
      "₹208.30 Cr",
      "₹27.95 Cr",
      "2",
    ]);
    await expect(h).toContainText("11.94 %");
    await expect(h).toContainText("Month close");
    await expect(h).toContainText("Dashboard snapshot");
    expect(
      await h
        .locator(".stats")
        .evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
        ),
    ).toBe(w < 375 ? 2 : 4);
    await reviewProjects(page, w, "128-home", "12-bud");
    if (w === 360 || w === 1280)
      await page.screenshot({
        path: "audit-reports/fresh-ui/12-bud/home-" + w + ".png",
        fullPage: true,
      });
    await reviewProjects(page, w, "128-charts", "12-bud");
    await expect(rows).toHaveCount(6);
    await chips.nth(2).click();
    await expect(rows).toHaveCount(2);
    await chips.nth(1).click();
    await expect(rows).toHaveCount(2);
    await rows.first().click();
    await expect(h.locator(".detail:visible")).toContainText("Lakshmi V");
    await reviewProjects(page, w, "128-review", "12-bud");
    await h
      .locator(".detail:visible")
      .getByRole("button", { name: "Compare versions" })
      .click();
    await expect(page.locator(".budPage")).toContainText("BUD-0007");
    await page.goto(url);
    await chooseProject(page, 1);
    await expect(tiles).toHaveText([
      "₹174.64 Cr",
      "₹131.40 Cr",
      "₹18.04 Cr",
      "1",
    ]);
    await chooseProject(page, 2);
    await expect(tiles).toHaveText([
      "₹101.48 Cr",
      "₹76.90 Cr",
      "₹9.91 Cr",
      "1",
    ]);
    await rows.filter({ hasText: "BCR-0006" }).click();
    await expect(h.locator(".detail:visible")).toContainText("Send back");
    await reviewProjects(page, w, "128-change", "12-bud");
    await projectSession(page, "kiran.j");
    await page.goto(url);
    expect(
      (await (await page.request.get("/api/v1/ui/navigation")).json()).data
        .paths,
    ).not.toContain("/bud/home");
    await expect(h).toHaveCount(0);
    await expect(page.getByRole("alert").first()).toBeVisible();
  },
  420000,
);
