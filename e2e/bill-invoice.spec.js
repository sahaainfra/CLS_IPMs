import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The tax invoices on every size, on 18 Dec 2026 at 10:40: RA-17 with its certificate and the
// split of the GST, and SPS-15 from the acceptance of the client to the number.
const clock = Date.parse("2026-12-18T05:10:00Z");
// The Accounts Manager signs in with a code: a new one is given a minute later.
let code,
  data,
  now = clock;
const signIn = (page, who) => {
  now += 61000;
  return projectSession(page, who, () => code);
};
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-139/",
  pdf = { name: "paper.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n") };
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
  "the tax invoice of RA-17 shows its certificate and the split",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (no) => root.locator(`[data-register="invoices"] [data-row="${no}"]`);
    await page.clock.setFixedTime(clock);
    await signIn(page, "lakshmi.v");
    await page.goto("/#/bill/tax-invoices");
    await expect(row("TI/26-27/0041")).toContainText("₹4,05,30,000.00");
    await expect(row("TI/26-27/0041")).toContainText("LVR-A/RA-17");
    await expect(row("TI/26-27/0042")).toContainText("₹2,58,00,000.00");
    await expect(row("TI/26-27/0042")).toContainText("E-invoice off");
    await review(page, w, "invoices");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("TI/26-27/0042")).toContainText("₹2,58,00,000.00");
      await review(page, w, "invoices-" + l);
    }
    await language(page, "en");
    await page.reload();
    await button(row("TI/26-27/0041"), "TI/26-27/0041").click();
    await expect(root.locator(".cbTiles")).toContainText("CGST 9 %");
    await expect(root.locator(".cbTiles")).toContainText("SGST 9 %");
    await expect(root.locator(".cbTiles")).toContainText("₹36,47,700.00");
    await expect(root.locator("[data-from]")).toContainText("29 Nov 2026");
    await expect(root.locator("[data-from]")).toContainText("₹4,05,30,000.00");
    await expect(root.locator("[data-invoice]")).toContainText("Telangana (36)");
    await review(page, w, "invoice");
    // The paper as it is printed, with its two copies.
    await button(w < 768 ? page.locator(".phoneAction") : root, "Print").click();
    await expect(page.getByRole("dialog")).toContainText("Duplicate for supplier");
    await page.waitForTimeout(400);
    await page.screenshot({ path: pictures + "paper-" + w + ".png" });
  },
  400000,
);
// One run for the whole file: the certificate of the PIU, its invoice, and the number.
test("SPS-15 is certified, its invoice is drafted, and the Accounts Manager gives it its number", async ({ page }) => {
  test.setTimeout(400000);
  const w = page.viewportSize().width;
  if (w !== 390 && w !== 1280) return;
  const root = page.locator(".sitePage"),
    bar = w < 768 ? page.locator(".phoneAction") : root,
    bill = one("SELECT * FROM bill_bills WHERE reference='NH44-B/SPS-15' AND deleted_at IS NULL");
  await page.clock.setFixedTime(clock);
  await signIn(page, "mounika.s");
  await page.goto("/#/bill/certification-new?project=NH44-B&id=" + bill.id);
  await root.locator("input[type=file]:not([capture])").setInputFiles(pdf);
  await root.getByLabel("Signed by").fill("Deepak R, PIU Kurnool");
  await root.getByLabel("Date of the paper").fill("2026-12-18");
  await bar.locator("[data-save]").click();
  await expect(root.locator("[data-certification]")).toHaveAttribute("data-state", "SUBMITTED");
  const c = one("SELECT id FROM bill_certifications WHERE bill_id=? AND stage='CERTIFIED'", bill.id),
    here = "/#/bill/certifications?project=NH44-B&id=" + c.id;
  await signIn(page, "harish.n");
  await page.goto(here);
  await button(bar, "Pass it on").click();
  await page.getByRole("dialog").getByLabel("Note for the Project Manager").fill("P6 waits for the cores of NCR-0020");
  await button(page.getByRole("dialog"), "Pass it on").click();
  await expect(button(bar, "Pass it on")).toHaveCount(0);
  await signIn(page, "venkat.s");
  await page.goto(here);
  await button(bar, "Accept").click();
  await expect(root.locator("[data-certification]")).toHaveAttribute("data-state", "ACCEPTED");
  // The draft is there: nobody typed a figure. Accounts sends it.
  const invoice = one("SELECT * FROM bill_tax_invoices WHERE bill_id=?", bill.id);
  expect([invoice.state, invoice.reference, invoice.taxable_paise]).toEqual(["DRAFT", null, 2064000000]);
  await signIn(page, "naveen.k");
  await page.goto("/#/bill/tax-invoices?project=NH44-B&id=" + invoice.id);
  await expect(root.locator("[data-invoice]")).toContainText("No number before the approval");
  await review(page, w, "draft");
  await button(bar, "Send for approval").click();
  await expect(root.locator("[data-invoice]")).toHaveAttribute("data-state", "SUBMITTED");
  await signIn(page, "lakshmi.v");
  await page.goto("/#/bill/tax-invoices?project=NH44-B&id=" + invoice.id);
  await review(page, w, "approval");
  await button(root, "Approve").click();
  await expect(root.locator("[data-invoice]")).toHaveAttribute("data-state", "APPROVED");
  await expect(root.locator("[data-invoice]")).toHaveAttribute("data-invoice", "TI/26-27/0043");
  await review(page, w, "issued");
  expect(one("SELECT count(*) n FROM core_posting_queue WHERE event_name='bill.invoice.issued' AND doc_id=?", invoice.id).n).toBe(1);
});
