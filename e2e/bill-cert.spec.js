import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The client's side on every size, on 18 Dec 2026 at 10:40: the tracker, the paper of the PIU
// for SPS-15, the money that came short on SPS-13, and the letter that nobody sends by machine.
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
const pictures = "audit-reports/fresh-ui/ERP-138/",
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
  bill = (reference) => data.prepare("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC").get(reference),
  language = (page, l) =>
    page.evaluate(
      (l) => fetch("/api/v1/iam/me/language", { method: "PUT", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ language: l }) }),
      l,
    );
everySize(
  "the tracker and the steps of a bill",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (no) => root.locator(`[data-track="${no}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/tracker");
    await expect(row("LVR-A/RA-18")).toContainText("23 Dec");
    await expect(row("LVR-A/RA-18")).toContainText("Due in 5 days");
    await expect(row("NH44-B/SPS-14")).toContainText("25 Dec");
    await expect(row("NH44-B/SPS-14")).toContainText("₹1,53,94,000.00");
    await expect(row("NH44-B/SPS-13")).toContainText("Overdue 21 days");
    await expect(row("NH44-B/SPS-13")).toContainText("Reason not given");
    await review(page, w, "tracker");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("NH44-B/SPS-13")).toContainText("₹12,40,000.00");
      await review(page, w, "tracker-" + l);
    }
    await language(page, "en");
    await page.reload();
    await root.locator('[data-chip="WEEK"]').click();
    await expect(root.locator("[data-track]")).toHaveCount(3);
    await root.locator('[data-chip="OVERDUE"]').click();
    await expect(root.locator("[data-track]")).toHaveCount(1);
    await page.goto("/#/bill/client-bills?project=NH44-B&id=" + bill("NH44-B/SPS-15").id);
    const step = (k) => root.locator(`[data-timeline] [data-step="${k}"]`);
    await expect(step("RECOMMENDED")).toContainText("Sanjay M");
    await expect(step("CERTIFIED")).toContainText("Due in 2 days");
    await review(page, w, "bill");
    await page.goto("/#/bill/certifications");
    await expect(root.locator('[data-register="certifications"]')).toContainText("NH44-B/SPS-15");
    await review(page, w, "certificates");
  },
  400000,
);
everySize(
  "the money received, and what is short",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      sheet = page.getByRole("dialog"),
      short = root.locator('[data-open-bill="NH44-B/SPS-13"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.k", () => code);
    await page.goto("/#/bill/receipts?project=NH44-B");
    await expect(short).toContainText("₹12,40,000.00 · Reason not given");
    await expect(short).toContainText("Overdue 21 days");
    await expect(root.locator('[data-receipt="DEMO-UTR-1302"]')).toContainText("₹2,11,40,000.00");
    await review(page, w, "receipts");
    await button(w < 768 ? page.locator(".phoneAction") : root, "Enter a receipt").click();
    await sheet.getByLabel("The advice names the bills").check();
    await sheet.getByLabel("Income tax TDS").check();
    await review(page, w, "receipt-form", "dialog");
    await button(sheet, "Close").last().click();
    // The draft that the ERP wrote at 15 days: nothing is sent.
    await button(short, "Ask the client").click();
    await expect(sheet.locator("[data-letter]")).toContainText("₹12,40,000.00 is still open and 21 days late");
    await expect(sheet.locator("[data-letter]")).toHaveAttribute("data-state", "DRAFT");
    await review(page, w, "letter", "dialog");
  },
  300000,
);
// One run for the whole file: from the paper of the PIU to the acceptance.
test("SPS-15 from the paper of the PIU to the acceptance", async ({ page }) => {
  test.setTimeout(400000);
  const w = page.viewportSize().width;
  if (w !== 390 && w !== 1280) return;
  const root = page.locator(".sitePage"),
    sheet = page.getByRole("dialog"),
    bar = w < 768 ? page.locator(".phoneAction") : root;
  await page.clock.setFixedTime(clock);
  await projectSession(page, "mounika.s", () => code);
  await page.goto("/#/bill/certification-new?project=NH44-B&id=" + bill("NH44-B/SPS-15").id);
  // The recommendation of the engineer left pier P6 out: the form starts with it.
  const p6 = root.locator('[data-register="lines"] [data-row="02-P-P6"]');
  await expect(p6).toContainText("₹1,29,00,000.00");
  await expect(root.locator(".cbTiles")).toContainText("₹2,06,40,000.00");
  await expect(bar.locator("[data-save]")).toBeDisabled();
  await p6.locator("[data-cut-line]").click();
  await sheet.getByLabel("It waits for this NCR").selectOption("NCR-0020");
  await review(page, w, "line-form", "dialog");
  await button(sheet, "Take it over").click();
  await root.locator("input[type=file]:not([capture])").setInputFiles(pdf);
  await root.getByLabel("Signed by").fill("Deepak R, PIU Kurnool");
  await root.getByLabel("Date of the paper").fill("2026-12-18");
  await expect(bar.locator("[data-save]")).toBeEnabled();
  await review(page, w, "record");
  await bar.locator("[data-save]").click();
  await expect(root.locator("[data-certification]")).toHaveAttribute("data-state", "SUBMITTED");
  await expect(root.locator('[data-register="lines"] [data-row="02-P-P6"]')).toContainText("NCR-0020");
  const saved = data.prepare("SELECT * FROM bill_certifications WHERE bill_id=? AND stage='CERTIFIED'").get(bill("NH44-B/SPS-15").id);
  expect(saved.certified_paise).toBe(2064000000);
  // The Billing Manager writes the note that a big difference needs.
  const here = "/#/bill/certifications?project=NH44-B&id=" + saved.id;
  await projectSession(page, "harish.n", () => code);
  await page.goto(here);
  await button(bar, "Pass it on").click();
  await sheet.getByLabel("Note for the Project Manager").fill("P6 waits for the cores of NCR-0020");
  await review(page, w, "note-form", "dialog");
  await button(sheet, "Pass it on").click();
  await expect(button(bar, "Pass it on")).toHaveCount(0);
  await projectSession(page, "venkat.s", () => code);
  await page.goto(here);
  await button(bar, "Dispute").click();
  await expect(sheet.getByLabel("02-P-P6")).toBeVisible();
  await review(page, w, "dispute-form", "dialog");
  await button(sheet, "Close").last().click();
  await button(bar, "Accept").click();
  await expect(root.locator("[data-certification]")).toHaveAttribute("data-state", "ACCEPTED");
  await expect(root.locator('[data-carried-line="02-P-P6"]')).toContainText("NCR-0020");
  await expect(button(root, "Approve")).toHaveCount(0);
  await review(page, w, "accepted");
  expect(data.prepare("SELECT count(*) n FROM core_posting_queue WHERE event_name='bill.post.client_bill_certified' AND doc_id=?").get(saved.bill_id).n).toBe(1);
});
