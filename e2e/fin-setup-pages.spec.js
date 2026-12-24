import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
const root = ".finMaster";
const pages = [
  [
    "chart-of-accounts",
    "Chart of Accounts",
    ["560007", "Waiting for approval"],
  ],
  ["cost-codes", "Cost Heads and Cost Codes", ["MAT-RMC"]],
  ["category-mapping", "Item Category Mapping", ["MAT-RMC"]],
  ["bank-accounts", "Company Bank Accounts", ["ending 0417", "ending 2290"]],
  ["gst-settings", "GST Settings", ["Telangana", "Andhra Pradesh"]],
  ["posting-rules", "Posting Rules", ["Client bill certified"]],
];
everySize(
  "Finance set-up pages",
  async (page, w) => {
    // Naveen K sees every page and proposes. The numbers stay closed to him.
    await projectSession(page, "naveen.k");
    const m = page.locator(root);
    const open = async (path) => {
      await page.goto("/#/finance/" + path);
      await expect(m).toBeVisible();
    };
    for (const [path, title, words] of pages) {
      await open(path);
      await expect(m.locator("h1")).toHaveText(title);
      for (const word of words)
        await expect(m.locator(".treeTable")).toContainText(word);
      // A narrow status column once stood its letters on top of each other.
      const row = await m.locator(".treeRow").first().boundingBox();
      expect(row.height, path).toBeLessThan(80);
      await review(page, w, path, root);
      // Lists begin near the top of the page.
      const top = await m
        .locator(".treeTable")
        .evaluate((el) => el.getBoundingClientRect().top + scrollY);
      expect(top, path).toBeLessThan(w < 768 ? 230 : 260);
    }
    await open("chart-of-accounts");
    await m.getByRole("searchbox").fill("510001");
    await m.getByRole("button", { name: /510001/ }).click();
    await expect(m.locator("h1")).toContainText("Materials consumed");
    await expect(m.locator("[data-rule=MANDATORY]")).toHaveCount(2);
    await expect(m.locator(".finHistory")).toContainText("FMC-1");
    await review(page, w, "account", root);
    // The account that waits shows its approval and no button to change it.
    await open("accounts/account?id=560007");
    await expect(m.locator(".wfSteps li")).toHaveCount(2);
    await expect(m.getByRole("button", { name: "Change account" })).toHaveCount(
      0,
    );
    await review(page, w, "account-waiting", root);
    await open("bank-accounts?id=HDFC-MAIN");
    await expect(m.locator(".facts")).toContainText("ending 0417");
    await expect(m).not.toContainText("0000000417");
    await review(page, w, "bank", root);
    // A proposal: nothing is saved before Finance and the CFO approve.
    await open("cost-codes?q=new");
    await review(page, w, "form", root);
    await m.locator("[name=code]").fill("SUB-W" + w);
    await m.locator("[name=name]").fill("Waterproofing subcontract");
    await m.locator("[name=head]").selectOption("4.1");
    await m.locator("[name=account]").selectOption("560001");
    await m.locator("[name=reason]").fill("Seen separately by the client");
    await m.getByRole("button", { name: "Send for approval" }).click();
    await expect(m.locator(".finSent")).toContainText(
      "Sent for approval · FMC-",
    );
    await expect(m.locator(".protocol")).toContainText("Lakshmi V");
    await inTelugu(page);
    await open("chart-of-accounts");
    await page.reload();
    await expect(m.locator("h1")).toHaveText("ఖాతాల పట్టిక");
    await review(page, w, "telugu", root);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "kiran.j");
    await page.goto("/#/finance/bank-accounts");
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(m).toHaveCount(0);
  },
  420000,
);
