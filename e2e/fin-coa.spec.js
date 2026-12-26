import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
test.use({ actionTimeout: 15000 });
const root = ".finMaster";
everySize(
  "Chart of accounts",
  async (page, w) => {
    await projectSession(page, "naveen.k");
    const m = page.locator(root);
    const open = async (path) => {
      await page.goto("/#/finance/" + path);
      await expect(m.locator("h1")).toBeVisible();
    };
    await open("chart-of-accounts");
    await expect(m.locator(".treeTop")).toHaveCount(5);
    // 88 accounts and 560007. A second width also sees the account imported below.
    expect(await m.locator(".treeRow").count()).toBeGreaterThanOrEqual(89);
    await m.getByRole("searchbox").fill("materials consumed");
    await expect(m.locator(".treeRow")).toHaveCount(1);
    await expect(m.locator(".treeRow [data-rule=MANDATORY]")).toHaveText([
      "Project",
      "WBS",
    ]);
    await review(page, w, "coa-search", root);
    await m.getByRole("button", { name: /510001/ }).click();
    // A posting without WBS is blocked, and passes with one.
    const form = m.locator(".finTest"),
      answer = m.locator(".finAnswer");
    await form.locator("[name=PROJECT]").selectOption("NH44-B");
    await form.locator("[name=amount]").fill("1000");
    await form.getByRole("button", { name: "Check" }).click();
    await expect(answer).toHaveText("Blocked: WBS is required on 510001");
    await expect(m.locator("section", { hasText: "Used by" })).toContainText(
      "Cement",
    );
    await review(page, w, "coa-account", root);
    await form.locator("[name=WBS]").selectOption("NH44-B.04.001");
    await form.getByRole("button", { name: "Check" }).click();
    await expect(answer).toHaveText("Passes");
    await open("accounts/account?id=560005");
    await form.locator("[name=PROJECT]").selectOption("NH44-B");
    await form.locator("[name=DEPARTMENT]").fill("Accounts");
    await form.locator("[name=amount]").fill("1000");
    await form.getByRole("button", { name: "Check" }).click();
    await expect(answer).toHaveText(
      "Blocked: Project is not allowed on 560005",
    );
    await open("accounts/account?id=560007");
    await expect(m.locator(".finHistory")).toContainText("FMC-6");
    await expect(m.locator(".protocol")).toContainText("Lakshmi V");
    // Import: file, map, check, then a change request.
    await open("chart-of-accounts?q=import");
    const file = (lines) =>
      m.locator("input[type=file]").setInputFiles({
        name: "accounts.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(["Code,Name,Group,Project", ...lines].join("\n")),
      });
    await review(page, w, "import-file", root);
    await file(["12,Short code,5600,"]);
    await review(page, w, "import-map", root);
    await m.getByRole("button", { name: "Check" }).click();
    await expect(m).toContainText("0 new, 0 changed, 1 error");
    await expect(
      m.getByRole("button", { name: "Send for approval" }),
    ).toHaveCount(0);
    await open("chart-of-accounts");
    await open("chart-of-accounts?q=import");
    const code = "5600" + String(w).slice(0, 2);
    await file([
      code + ",Site welfare,5600,Mandatory",
      "510001,Materials consumed,5100,Mandatory",
    ]);
    await m.getByRole("button", { name: "Check" }).click();
    await expect(m).toContainText("1 new, 0 changed, 0 errors");
    await review(page, w, "import-check", root);
    await m.locator("[name=reason]").fill("Accounts of the new package");
    await m.getByRole("button", { name: "Send for approval" }).click();
    await expect(page).toHaveURL(/finance\/setup\?id=/);
    await expect(page.locator(".detail, .detailPanel").first()).toContainText(
      "Site welfare",
    );
    await inTelugu(page);
    await open("accounts/account?id=510001");
    await page.reload();
    await form.locator("[name=PROJECT]").selectOption("NH44-B");
    await form.locator("[name=amount]").fill("1000");
    await form.locator("button").click();
    await expect(answer).toHaveText(say("te","Blocked: {reason}",{reason:say("te","{name} is required on {code}",{name:say("te","WBS"),code:"510001"})}));
    await review(page, w, "coa-telugu", root);
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
