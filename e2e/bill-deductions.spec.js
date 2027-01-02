import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Deductions and advances on every size, on 18 Dec 2026 at 10:40: Harish N reads the
// working of RA-18, Venkat S the withheld money of NH-44, and a compensation for delay is
// entered by Mounika S and decided by Venkat S.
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
const pictures = "audit-reports/fresh-ui/ERP-135/";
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
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  bill = (reference) => data.prepare("SELECT * FROM bill_bills WHERE reference=? AND deleted_at IS NULL ORDER BY revision DESC").get(reference),
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ language: l }),
        }),
      l,
    );
everySize(
  "RA-18 with every deduction, its source and its working",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      line = (kind) => root.locator(`[data-register="deductions"] [data-row="${kind}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/deductions?project=LVR-A");
    await expect(root.getByRole("heading", { name: /Deductions on RA-18/ })).toBeVisible();
    for (const [kind, amount] of [
      ["RETENTION", "− ₹14,61,810.00"],
      ["ADVANCE", "− ₹29,23,620.00"],
      ["SECURED_PAID", "+ ₹42,26,700.00"],
      ["SECURED_RECOVERED", "− ₹38,40,000.00"],
      ["TDS", "− ₹5,84,724.00"],
      ["CESS", "− ₹2,92,362.00"],
    ])
      await expect(line(kind)).toContainText(amount);
    await expect(line("ADVANCE")).toContainText("10 % of ₹2,92,36,200.00; outstanding ₹2,25,00,000.00");
    await expect(root.locator("[data-net]")).toHaveAttribute("data-net", "2962290000");
    const expected = root.locator('[data-register="expected"] [data-row="CLD-0001"]');
    await expect(expected).toContainText("CSP-0001");
    await expect(expected).toContainText("₹10,000.00");
    await expect(expected).toContainText("Expected on LVR-A/RA-18");
    // No amount can be typed anywhere on the page.
    await expect(root.locator("input")).toHaveCount(0);
    await expect(root.locator("[data-advance-card]")).toContainText("₹1,95,76,380.00");
    await expect(root.locator("[data-schedule] [data-row]").first()).toBeVisible();
    await review(page, w, "advances");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(line("RETENTION")).toContainText("₹14,61,810.00");
      await review(page, w, "advances-" + l);
    }
    await language(page, "en");
    await page.reload();
    await button(root, "Retention and SD").click();
    await expect(root.locator('[data-kept="retention"]')).toContainText("₹7,40,00,000.00");
    await expect(root.locator('[data-register="retention"] [data-row="LVR-A/RA-18"]')).toContainText("₹14,61,810.00");
    await review(page, w, "retention");
    // The same lines stand on the bill itself.
    await page.goto("/#/bill/client-bills?project=LVR-A&id=" + bill("LVR-A/RA-18").id);
    await expect(line("RETENTION")).toContainText("limit ₹7,40,00,000.00 not reached");
    await expect(root.locator("[data-expected]")).toContainText("CSP-0001");
    await review(page, w, "bill");
  },
  400000,
);
everySize(
  "the withheld money of NH-44 and what the client deducts",
  async (page, w) => {
    const root = page.locator(".sitePage");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "venkat.s", () => code);
    await page.goto("/#/bill/deductions?project=NH44-B&q=withheld");
    const row = root.locator('[data-withheld-row="WHD-0001"]');
    await expect(row).toContainText("M-04 · Piling complete");
    await expect(row).toContainText("₹86,00,000.00");
    await expect(row).toContainText("Refundable when the work is completed in time");
    await expect(row).toContainText("NH44-B/SPS-14");
    await review(page, w, "withheld");
    await button(root, "Advances").click();
    await expect(root.getByRole("heading", { name: /Deductions on SPS-15/ })).toBeVisible();
    await expect(root.locator('[data-register="deductions"] [data-row="ADVANCE"]')).toContainText("₹41,92,500.00");
    await expect(root.locator("[data-advance-card]")).toContainText("the rate is not entered");
    await review(page, w, "advances-nh44");
  },
  300000,
);
// One run for the whole file: from the client's order to the decision.
test("A compensation for delay from the client's order to the decision", async ({ page }) => {
  test.setTimeout(300000);
  const w = page.viewportSize().width;
  if (w !== 390 && w !== 1280) return;
  const root = page.locator(".sitePage"),
    sheet = page.getByRole("dialog"),
    bar = w < 768 ? page.locator(".phoneAction") : root,
    row = root.locator("[data-client-deduction]").first();
  await page.clock.setFixedTime(clock);
  await projectSession(page, "mounika.s", () => code);
  await page.goto("/#/bill/deductions?project=NH44-B&q=client");
  await expect(root).toContainText("The client has named no deduction");
  await button(bar, "Enter a client deduction").click();
  await sheet.getByLabel("What the client deducts").selectOption("COMPENSATION_FOR_DELAY");
  await sheet.getByLabel("What it is for").fill("Delay of the substructure");
  await sheet.getByLabel("Amount").fill("50000");
  await sheet.getByLabel("Notice of").fill("2026-12-17");
  await sheet.getByLabel("Clause").fill("Clause 2");
  await sheet.getByLabel("Order of the authority").fill("PIU/KNL/221");
  await sheet.getByLabel("Levied by").fill("PIU Kurnool");
  await sheet.getByLabel("Extension of time asked").selectOption({ index: 1 });
  await expect(sheet).toContainText("HND-0006");
  await sheet.locator("input[type=file]:not([capture])").setInputFiles({ name: "order.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n") });
  await review(page, w, "delay-form", "dialog");
  await button(sheet, "Save").click();
  await expect(row).toContainText("₹50,000.00");
  await expect(row).toContainText("52 days (HND-0006)");
  await expect(row).toContainText("NH44-B/SPS-15");
  await projectSession(page, "venkat.s", () => code);
  await page.goto("/#/bill/deductions?project=NH44-B&q=client");
  await row.locator('[data-decide="DISPUTE"]').click();
  await sheet.getByLabel("Reason").fill("The flood is on record, 45 days are asked");
  await button(sheet, "Save the decision").click();
  await expect(row).toHaveAttribute("data-decision", "DISPUTE");
  await expect(row).toContainText("Disputed");
  await expect(row).toContainText("Venkat S");
  await review(page, w, "client-deductions");
  // A dispute posts nothing.
  expect(data.prepare("SELECT count(*) n FROM core_posting_queue WHERE event_name='bill.post.client_deduction'").get().n).toBe(0);
});
