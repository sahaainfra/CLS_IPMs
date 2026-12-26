import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// A second rate of the dollar for the chart. The euro keeps one old rate.
usePersonalServer(({ db }) => {
  const add = (code, day, paise, id) =>
    db
      .prepare(
        `INSERT INTO mdm_exchange_rates(id,company_id,created_at,created_by,updated_at,updated_by,currency_id,rate_on,rate_paise,source)
 SELECT ?,company_id,?,'CLS:lakshmi.v',?,'CLS:lakshmi.v',id,?,?,'Test rate' FROM mdm_currencies WHERE code=?`,
      )
      .run(id, day, day, day, paise, code);
  add("USD", "2026-12-10", 8430, "test-usd-1");
  db.exec(
    "UPDATE mdm_exchange_rates SET rate_on='2026-12-01' WHERE currency_id=(SELECT id FROM mdm_currencies WHERE code='EUR')",
  );
});
test.use({ actionTimeout: 15000 });
const root = ".finMaster";
everySize(
  "Tax, bank, currency and term masters",
  async (page, w) => {
    const m = page.locator(root);
    const open = async (path) => {
      await page.goto("/#/" + path);
      await expect(m.locator("h1").first()).toBeVisible();
    };
    await projectSession(page, "naveen.k");
    await open("finance/gst-settings");
    await expect(m.locator(".finCards > article")).toHaveCount(2);
    await review(page, w, "masters-gst", root);
    await open("finance/bank-accounts");
    await expect(m.locator(".finCards > article")).toHaveCount(2);
    for (const word of ["ending 0417", "ending 2290", "Last change"])
      await expect(m.locator(".finCards")).toContainText(word);
    // No account number stands on the page, only the last four digits.
    expect(await m.innerText()).not.toMatch(/\d{9,18}/);
    await review(page, w, "masters-bank", root);
    await projectSession(page, "padma.l");
    const common = "admin/master-data/common/";
    await open(common + "tds-sections");
    await expect(m.locator(".treeRow")).toHaveCount(8);
    await expect(m).toContainText("tax adviser");
    await expect(m.locator(".treeTable")).toContainText("393");
    await review(page, w, "masters-tds", root);
    await open(common + "tds-sections?id=194C");
    await expect(m).toContainText("PILING · Krishna Piling");
    await open(common + "currencies");
    await expect(m.locator(".treeRow")).toHaveCount(3);
    await expect(m).toContainText("Rate older than 7 days");
    await review(page, w, "masters-currencies", root);
    await open(common + "currencies?id=USD");
    await expect(m.locator(".finRateLine circle")).toHaveCount(2);
    await review(page, w, "masters-rate", root);
    await open(common + "payment-terms");
    await expect(m.locator(".treeRow")).toHaveCount(5);
    await review(page, w, "masters-terms", root);
    await open(common + "payment-terms?id=CLIENT-RA30");
    await expect(m).toContainText("Lakeview Residency, NH-44 Bridge Package");
    await open(common + "banks");
    await expect(m.locator(".treeRow").first()).toBeVisible();
    await inTelugu(page);
    await open(common + "tds-sections");
    await page.reload();
    await expect(m).toContainText(say("te", "Check these sections and rates with the company's tax adviser; the Income-tax Act, 2025 applies from 1 Apr 2026 and may number them differently."));
    await review(page, w, "masters-telugu", root);
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
