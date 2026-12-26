import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
let code;
test.use({ actionTimeout: 15000 });
usePersonalServer(undefined, undefined, (m) => (code = m.code));
const root = ".finMaster";
everySize(
  "Revisions of the finance masters",
  async (page, w) => {
    const m = page.locator(root),
      card = m.locator(".finHistory"),
      open = async (path) => {
        await page.goto("/#/finance/" + path);
        await page.reload();
        await expect(m.locator("h1").first()).toBeVisible();
      };
    await projectSession(page, "naveen.k", () => code);
    await open("accounts/account?id=510001");
    const rows = card.locator(".finRevisions li");
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText("Rev 1 · FMC-1");
    await expect(rows.first()).toContainText("In force");
    await expect(rows.first()).toContainText("Lakshmi V, Suresh B");
    await expect(rows.last()).toContainText("Copied from the template");
    const compare = card.locator(".finCompare");
    await expect(compare.locator("tbody tr")).toHaveText([
      /Project.*Optional.*Mandatory/s,
      /WBS.*Optional.*Mandatory/s,
    ]);
    await compare.getByLabel("Older").selectOption("1");
    await expect(compare).toContainText("No field differs");
    await compare.getByLabel("Older").selectOption("0");
    await review(page, w, "revisions", root);
    // A posting of 1 Dec follows Rev 0, one of 18 Dec follows Rev 1.
    const test = m.locator(".finTest");
    await test.locator("[name=amount]").fill("100");
    await test.locator("[name=date]").fill("2026-12-01");
    await test.getByRole("button", { name: "Check" }).click();
    await expect(m.locator(".finAnswer")).toHaveText("Passes");
    await expect(m.locator(".finRev")).toContainText("Rev 0");
    await test.locator("[name=date]").fill("2026-12-18");
    await test.getByRole("button", { name: "Check" }).click();
    await expect(m.locator(".finAnswer")).toContainText("Blocked");
    await open("cost-codes?id=MAT-RMC");
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Rev 0 · FMC-3");
    await expect(card).toContainText(
      "Budget lines moved to this code by Rev 1",
    );
    await review(page, w, "revisions-code", root);
    // A change that starts later leaves Rev 0 in force until its day.
    await open("accounts/account?id=560006");
    await m
      .getByRole("button", { name: /dimension|rules/i })
      .filter({ visible: true })
      .first()
      .click();
    await expect(m.locator("[name=effectiveFrom]")).toBeVisible();
    await review(page, w, "revisions-date", root);
    await inTelugu(page);
    await open("accounts/account?id=510001");
    await expect(card).toContainText(say("te", "Copied from the template"));
    await review(page, w, "revisions-telugu", root);
    await page.unroute("**/api/v1/auth/me");
  },
  300000,
);
