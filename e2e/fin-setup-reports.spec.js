import { say } from "../src/shared/words/say.js";
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
let code, session;
test.use({ actionTimeout: 15000 });
usePersonalServer(undefined, undefined, (m) => (code = m.code));
const root = ".finMaster",
  path = "/#/finance/setup-reports";
everySize(
  "Finance set-up reports",
  async (page, w) => {
    const m = page.locator(root),
      open = async (id = "") => {
        await page.goto(path + (id && "?id=" + id));
        await page.reload();
        await expect(m.locator("h1").first()).toBeVisible();
      };
    const download = async (scope, format) => {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        scope.getByRole("button", { name: format, exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      if (process.env.FIN_FILES && w === 1280)
        await file.saveAs(
          process.env.FIN_FILES + "/" + file.suggestedFilename(),
        );
      return { name: file.suggestedFilename(), path: await file.path() };
    };
    if (session) await page.context().addCookies(session);
    else {
      await projectSession(page, "suresh.b", () => code);
      session = await page.context().cookies();
    }
    await open();
    const row = (title) =>
      m.locator(".finReports li").filter({ hasText: title });
    await expect(row("Cost heads and cost codes")).toBeVisible();
    const pdf = await download(row("Cost heads and cost codes"), "PDF");
    expect(pdf.name).toMatch(/^fin-cost-codes-.+-all\.pdf$/);
    expect((await readFile(pdf.path)).subarray(0, 4).toString()).toBe("%PDF");
    const register = await download(row("change register"), "Excel");
    const sheet = (await readFile(register.path)).toString();
    for (const n of [1, 2, 3, 4, 5, 6]) expect(sheet).toContain("FMC-" + n);
    expect(sheet).toContain("WAITING: FMC-6");
    const banks = await download(row("Company bank accounts"), "Excel");
    const numbers = (await readFile(banks.path)).toString();
    expect(numbers).toContain("ending 0417");
    await download(row("Payment terms"), "PDF");
    await review(page, w, "reports", root);
    await row("Cost heads and cost codes").locator(".finOpen").click();
    await expect(m.locator(".finTotals")).toContainText("6 heads · 19 codes");
    await review(page, w, "reports-codes", root);
    await open("changes");
    await expect(m.locator(".status")).toContainText("WAITING: FMC-6");
    await review(page, w, "reports-changes", root);
    await open("bank-accounts");
    await expect(m).toContainText("ending 0417");
    await inTelugu(page);
    await open("cost-codes");
    await expect(m.locator("h1").first()).toContainText(say("te", "Cost heads and cost codes"));
    await review(page, w, "reports-telugu", root);
    await page.unroute("**/api/v1/auth/me");
  },
  300000,
);
test("People without the right see no reports page", async ({ page }) => {
  await projectSession(page, "raju.k", () => code);
  await page.goto(path);
  await expect(page.locator(".finReports")).toHaveCount(0);
  const answer = await page.request.get("/api/v1/fin/setup-reports/cost-codes");
  expect(answer.status()).toBe(403);
});
