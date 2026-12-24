import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { capture, clock, button } from "./proj-commercial";
import { chooseProject } from "./admin-checks";
usePersonalServer(undefined, clock);
everySize(
  "Money in and out",
  async (page, w) => {
    page.setDefaultTimeout(25000);
    await projectSession(page, "sravani.t");
    await page.goto("/#/proj/money?project=all");
    const board = page.locator(".moneyBoard");
    await expect(board).toHaveCount(2);
    await expect(board.first()).toContainText("₹77,52,00,000.00");
    await expect(board.last()).toContainText("₹2,15,00,000.00");
    await capture(page, w, "122-money", board.first());
    await chooseProject(page, 1);
    await expect(board).toHaveCount(1);
    await expect(board).toContainText("Lakeview Residency");
    await button(page.locator(".projPage"), "This month").click();
    await expect(board.first()).toContainText("₹70,12,00,000.00");
    await button(board.first(), "Payments →").click();
    await expect(page.locator(".projPage")).toContainText("Opening site costs");
    await capture(page, w, "122-ledger", page.locator(".projPage"));
    await page.goto("/#/proj/project?project=LVR-A");
    await button(page.locator(".projTabs"), "Money").click();
    await expect(board).toContainText("₹9,22,00,000.00");
    await projectSession(page, "anil.m");
    await page.goto("/#/proj/money?project=NH44-B");
    await expect(board).toContainText("No access");
    await expect(board).toContainText("Ends 92 days before completion");
    await projectSession(page, "swathi.g");
    const nav = await page.request.get("/api/v1/ui/navigation");
    expect((await nav.json()).data.paths).not.toContain("/proj/money");
    await page.goto("/#/proj/money?project=all");
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(board).toHaveCount(0);
  },
  420000,
);
