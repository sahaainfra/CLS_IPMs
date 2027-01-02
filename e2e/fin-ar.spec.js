import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Receivables of Accounts on every size, on 18 Dec 2026 at 10:40: where the money stands, its
// age, SPS-13 that came short, and a receipt entered from the payment advice.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-168/",
  page_ = "/#/finance/client-receivables",
  pdf = { name: "advice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n") };
async function review(page, w, name, root = ".sitePage") {
  await page.evaluate(() => {
    scrollTo(0, 0);
  });
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, root);
  }
  await page.screenshot({ path: pictures + name + "-" + w + ".png", fullPage: true, style: "nav[aria-label=Main]{position:static!important}" });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  one = (sql, ...args) => data.prepare(sql).get(...args),
  language = (page, l) =>
    page.evaluate(
      (l) => fetch("/api/v1/iam/me/language", { method: "PUT", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ language: l }) }),
      l,
    );
everySize(
  "the pipeline, the ageing and the short payment of SPS-13",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      step = (k) => root.locator(`[data-step="${k}"]`),
      row = (name, k) => root.locator(`[data-register="${name}"] [data-row="${k}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.k", () => code);
    await page.goto(page_);
    await expect(step("UNCERTIFIED")).toContainText("₹6,27,76,200.00");
    await expect(step("CERTIFIED")).toContainText("₹5,74,94,000.00");
    await expect(step("SHORT")).toContainText("₹12,40,000.00");
    await expect(row("money", "LVR-A/RA-17")).toContainText("₹4,08,60,000.00");
    await expect(row("money", "NH44-B/SPS-14")).toContainText("25 Dec 2026");
    await expect(root.locator("[data-held]")).toContainText("₹5,75,40,000.00");
    await expect(root.locator("[data-held]")).toContainText("₹73,10,000.00");
    await expect(root.locator("[data-held]")).toContainText("₹86,00,000.00");
    await review(page, w, "pipeline");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(step("SHORT")).toContainText("₹12,40,000.00");
      await review(page, w, "pipeline-" + l);
    }
    await language(page, "en");
    await page.reload();
    await step("UNBILLED").click();
    await expect(root.locator('[data-rows="UNBILLED"]')).toContainText("LVR-A/RA-19");
    await button(root, "Ageing").click();
    await expect(row("ageing", "CL-LDL")).toContainText("₹4,08,60,000.00");
    await expect(row("ageing", "CL-NHAI")).toContainText("₹12,40,000.00");
    await expect(row("ageing", "CL-NHAI")).toContainText("₹1,66,34,000.00");
    await review(page, w, "ageing");
    await button(root, "Short payments").click();
    const short = root.locator('[data-short-bill="NH44-B/SPS-13"]');
    await expect(short).toContainText("₹2,11,40,000.00");
    await expect(short.locator("[data-why]")).toHaveText("No advice");
    await expect(short).toContainText("Overdue 21 days");
    await expect(short).toContainText("Harish N");
    await review(page, w, "short");
    await button(root, "Tax cut by clients").click();
    await expect(row("taxes", "NH44-B/SPS-13-TDS-CERTIFICATE")).toContainText("₹4,80,000.00");
    await review(page, w, "taxes");
  },
  400000,
);
// One run for the whole file: the advice beside the certificate, the approval, the books.
test("a receipt from its payment advice, and the letter of a short payment", async ({ page }) => {
  test.setTimeout(400000);
  const w = page.viewportSize().width;
  if (w !== 390 && w !== 1280) return;
  const root = page.locator(".sitePage"),
    sheet = page.getByRole("dialog"),
    bar = w < 768 ? page.locator(".phoneAction") : root,
    sps14 = one("SELECT * FROM bill_bills WHERE reference='NH44-B/SPS-14' AND deleted_at IS NULL");
  await page.clock.setFixedTime(clock);
  await projectSession(page, "naveen.k", () => code);
  await page.goto(page_ + "?q=short");
  await button(root, "Ask the client").click();
  await expect(sheet.locator("[data-letter]")).toContainText("₹12,40,000.00 is still open and 21 days late");
  await button(sheet, "Close").last().click();
  await button(root, "Pipeline").click();
  await button(bar, "Enter a receipt").click();
  await sheet.getByLabel("The bill that is paid").selectOption(sps14.id);
  await sheet.getByLabel("Money that came for this bill").fill("15000000");
  await sheet.getByLabel("Received on").fill("2026-12-18");
  await sheet.getByLabel("Bank reference (UTR)").fill("DEMO-UTR-168");
  await sheet.locator("input[type=file]:not([capture])").setInputFiles(pdf);
  await sheet.getByLabel("Labour cess (₹)").fill("300000");
  // 1,53,94,000 open, 1,50,00,000 came, the advice names 42,000 more cess than the certificate.
  await expect(sheet.locator("[data-left]")).toHaveAttribute("data-left", "35200000");
  await review(page, w, "receipt", "dialog");
  await button(sheet, "Send for approval").click();
  await expect(sheet).toHaveCount(0);
  const made = one("SELECT * FROM bill_receipts WHERE bank_ref='DEMO-UTR-168'");
  expect([made.state, made.amount_paise, JSON.parse(made.advice_deductions_json)[0].amountPaise]).toEqual(["SUBMITTED", 1500000000, 4200000]);
  await expect(root.locator('[data-step="SHORT"]')).toContainText("₹15,92,000.00");
});
