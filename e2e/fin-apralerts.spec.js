import { expect } from "@playwright/test";
import { reviewAlerts, seedAlerts } from "./alerts-fixture";
import { everySize } from "./cls-page-helpers";
import { button, people } from "./payments-fixture";
import { usePersonalServer } from "./personal-fixture";
// The settings of the alerts: what no group is told of, the groups of a paper with a
// reason, groups with a list of their own, and the log of what was posted.
const now = Date.parse("2026-12-18T13:30:00Z");
let mail,
  made = 0;
const who = people(() => mail);
usePersonalServer(
  seedAlerts,
  () => now,
  (m) => {
    mail = m.code ?? mail;
  },
);
everySize(
  "Settings of the approval alerts",
  async (page, w) => {
    const root = page.locator(".alPage"),
      dialog = page.getByRole("dialog"),
      review = reviewAlerts(page, w),
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/settings/approval-alerts" + (q && "?q=" + q));
        await expect(root).toBeVisible();
      },
      section = (code) => root.locator('[data-section="' + code + '"]');
    await page.clock.setFixedTime(now);
    await who.as(page, "ravi.s");
    await open();
    const row = (type) => root.locator('li[data-type="' + type + '"]');
    await expect(row("FIN_PAYMENT")).toContainText("At the release");
    await expect(row("FIN_PAYMENT")).toContainText("Group of the project (No amount)");
    await expect(row("PROC_RELEASE")).toContainText("Stores");
    await expect(root).toContainText("No sender is connected");
    await review("settings");
    await section("unrouted").getByRole("button", { name: /Not routed/ }).first().click();
    await expect(row("PLAN_WEEKLY")).toBeVisible();

    // The groups of one paper, with a reason.
    await row("FIN_AP_BILL").getByRole("button").click();
    const management = dialog.locator('[data-group="MANAGEMENT"]'),
      tick = management.getByLabel("Management");
    await tick.setChecked(true);
    await management.getByLabel("When").selectOption("EVENING");
    await review("settings-groups", false);
    await dialog.getByLabel("Reason").fill("The owners read the bills of the day");
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await expect(row("FIN_AP_BILL")).toContainText("Management");
    await expect(row("FIN_AP_BILL")).toContainText("In the evening");

    // A paper on one person has no open group to choose.
    await section("HR_PAYROLL").getByRole("button", { name: /HR and Payroll/ }).first().click();
    await row("HR_PAYROLL").getByRole("button").click();
    await expect(dialog.locator(".alGroup")).toHaveCount(3);
    await button(dialog, "Close").click();

    // A group with a list of its own.
    await button(root, "Groups").click();
    await expect(root.locator('[data-group="NH-44 · steel suppliers follow-up"]')).toContainText("Rajesh B");
    await button(root, "New group").click();
    await dialog.getByLabel("Name of the group").fill("Cement " + w + " " + ++made);
    await dialog.getByLabel(/^Rajesh B/).check();
    await review("group-new", false);
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await review("groups");

    // The log of the day.
    await button(root, "Posted alerts").click();
    await root.getByLabel("From").fill("2026-12-17");
    await root.getByLabel("To", { exact: true }).fill("2026-12-18");
    await expect(root.locator("[data-sums]")).toContainText("0 failed");
    await expect(root.locator('[data-post="PO-0412"]')).toHaveCount(3);
    await review("log");
    for (const format of ["Excel", "PDF"]) {
      const href = await root.getByRole("link", { name: format, exact: true }).getAttribute("href"),
        file = await page.request.get(href);
      expect(file.ok()).toBe(true);
      expect((await file.body()).length).toBeGreaterThan(1000);
    }

    // The buyer changes the papers of Purchase, and only reads the others.
    await who.as(page, "rajesh.b");
    await open();
    await expect(row("PROC_RELEASE").getByRole("button")).toHaveCount(1);
    await expect(row("FIN_PAYMENT").getByRole("button")).toHaveCount(0);
    await expect(button(root, "Change")).toHaveCount(0);

    // A site engineer has no such page.
    await who.as(page, "kiran.j");
    expect((await page.request.get("/api/v1/ntf/approval-events")).status()).toBe(403);
  },
  300000,
);
