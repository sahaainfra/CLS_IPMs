import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Retention and deposits on every size, on 18 Dec 2026 at 10:40: Lakshmi V reads what the
// clients hold, what we hold, and what is blocked; on a desk Harish N asks for the
// retention of NH-44 after its completion, with the bank guarantee in exchange.
// A second sign-in of one person waits half a minute for its code, so the clock goes on.
let passed = 0,
  code,
  data;
const clock = () => Date.parse("2026-12-18T05:10:00Z") + passed;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-169/";
async function review(page, w, name, root = ".heldPage") {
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
  "the money held on both sides and what is blocked",
  async (page, w) => {
    const root = page.locator(".heldPage"),
      row = (id) => root.locator(`[data-row="${id}"]`),
      figure = (name) => root.locator(`[data-figure="${name}"]`);
    await page.clock.setFixedTime(clock());
    await projectSession(page, "lakshmi.v", () => code);
    passed += 60000;
    await page.goto("/#/finance/retention?project=all");
    await expect(figure("Held by clients")).toContainText("₹7,34,50,000.00");
    await expect(figure("Of this withheld")).toContainText("₹86,00,000.00");
    await expect(figure("Held by us")).toContainText("₹14,50,460.00");
    await expect(row("client:LVR-A:RETENTION")).toContainText("₹4,29,20,000.00");
    await expect(row("client:LVR-A:RETENTION")).toContainText("50 % · on completion · 30 Sep");
    await expect(row("client:NH44-B:RETENTION")).toContainText("₹1,46,20,000.00");
    await expect(row("client:NH44-B:SECURITY")).toContainText("₹73,10,000.00");
    await expect(row("client:NH44-B:SECURITY")).toContainText("Not due");
    const withheld = root.locator('[data-row^="client:NH44-B:WITHHELD"]');
    await expect(withheld).toContainText("WHD-0001 M-04");
    await expect(withheld).toContainText("Refundable");
    await expect(root.locator("[data-match]")).toContainText("Difference");
    await review(page, w, "clients");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("client:LVR-A:RETENTION")).toContainText("₹4,29,20,000.00");
      await review(page, w, "clients-" + l);
    }
    await language(page, "en");
    await page.reload();
    await button(root, "Held by us").click();
    const ours = root.locator('[data-side="ours"]');
    await expect(ours).toContainText("Bhavani Constructions");
    await expect(ours).toContainText("₹7,90,975.00");
    await expect(ours).toContainText("Krishna Piling");
    await expect(ours).toContainText("Due in 13 days");
    await review(page, w, "ours");
    await button(root, "Blocked by project").click();
    await expect(root.locator('[data-project="NH44-B"]')).toContainText("₹3,05,30,000.00");
    await expect(root.locator("[data-by-guarantee]")).toContainText("₹88,40,000.00");
    await expect(root.locator('[data-month="2027-12"]')).toContainText("₹2,32,20,000.00");
    await review(page, w, "blocked");
  },
  400000,
);
test("a release against a guarantee makes the letter and the guarantee", async ({ page }) => {
  test.setTimeout(200000);
  const w = page.viewportSize().width;
  if (w !== 1280) return;
  const root = page.locator(".heldPage"),
    sheet = page.getByRole("dialog"),
    row = root.locator('[data-row="client:NH44-B:RETENTION"]'),
    file = (name) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n") });
  data.prepare("UPDATE proj_milestones SET actual='2026-12-17' WHERE project_id='NH44-B' AND contractual=1 AND actual IS NULL").run();
  await page.clock.setFixedTime(clock());
  await projectSession(page, "harish.n", () => code);
  await page.goto("/#/finance/retention?project=NH44-B");
  await expect(row).toContainText("Against guarantee");
  await button(row, "Ask for the release").click();
  const picks = sheet.locator("input[type=file]:not([capture])");
  await picks.nth(0).setInputFiles(file("completion.pdf"));
  await picks.nth(1).setInputFiles(file("guarantee.pdf"));
  await sheet.getByLabel("Number of the guarantee").fill("SBI/BG/31");
  await sheet.getByLabel("Bank", { exact: true }).fill("SBI");
  await sheet.getByLabel("Valid to").fill("2031-12-31");
  await review(page, w, "release-form", "dialog");
  await button(sheet, "Send for approval").click();
  // What stands in the window when it does not close says why.
  await expect.poll(async () => ((await sheet.count()) ? sheet.locator("[role=alert]").allInnerTexts() : "closed"), { timeout: 15000 }).toBe("closed");
  await expect(row).toContainText("GRQ-0001");
  expect(data.prepare("SELECT r.state,x.number FROM bill_security_requests r JOIN proj_guarantees x ON x.id=r.guarantee_id").all().map((r) => [r.state, r.number])).toEqual([["IN_APPROVAL", "SBI/BG/31"]]);
  await button(row, "GRQ-0001").click();
  await expect(page.locator('[data-letter="GRQ-0001"]')).toContainText("₹1,46,20,000.00");
});
