import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Price variation and the check of the material on every size, on 18 Dec 2026 at 10:40:
// Pavan R sees what ESC-04 waits for and the steel of MCC-03, Mounika S the complete
// statement PA-15, and an index goes from its entry to its check by another person.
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
const pictures = "audit-reports/fresh-ui/ERP-136/";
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
  "ESC-04 waits for the index of December",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (name, of) => root.locator(`[data-register="${name}"] [data-row="${of}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/price-variation?project=LVR-A");
    await expect(row("statements", "ESC-04")).toContainText("Waiting for the index of Dec 2026");
    await expect(row("statements", "ESC-03")).toContainText("₹17,96,300.00");
    await expect(row("statements", "ESC-03")).toContainText("Received");
    const open = root.locator('[data-statement="ESC-04"]');
    await expect(open.locator("[data-waits]")).toContainText("LVR-A/RA-18 is not certified yet");
    // Nothing is estimated into the statement.
    await expect(open.locator("[data-amount]")).toHaveCount(0);
    await expect(row("working", "Steel")).toContainText("147.1");
    await expect(root.locator("[data-formula]")).toHaveAttribute("data-formula", "3000");
    await expect(row("indices", "Cement, demo index 2026-11")).toContainText("Checked");
    await review(page, w, "price");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("working", "Steel")).toContainText("147.1");
      await review(page, w, "price-" + l);
    }
    await language(page, "en");
    await page.reload();
    // The statement before, with the day of its money.
    await button(root, "ESC-03").click();
    await expect(root.locator('[data-statement="ESC-03"]')).toContainText("16 Dec 2026");
    // The bill of the statement: its checklist names what is missing.
    await page.goto("/#/bill/client-bills?project=LVR-A&id=" + bill("LVR-A/ESC-04").id);
    await expect(root).toContainText("The statement waits for an index or a bill");
    await expect(button(w < 768 ? page.locator(".phoneAction") : root, "Open the statement")).toBeVisible();
    await review(page, w, "esc-04-bill");
  },
  400000,
);
everySize(
  "steel is above the limit by 37.440 t and cement is within",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      card = root.locator('[data-check="MCC-03"]'),
      row = (m) => card.locator(`[data-register="MCC-03"] [data-row="${m}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/consumption?project=LVR-A");
    await expect(row("Steel")).toContainText("Above the limit by 37.440 t");
    await expect(row("Steel")).toContainText("6,240.000 t");
    await expect(row("Steel")).toContainText("6,402.240 t");
    await expect(row("Steel")).toContainText("+2.60 %");
    await expect(row("Cement")).toContainText("Within the limit");
    await expect(row("Cement")).toContainText("−1.20 %");
    await expect(card.locator('[data-beyond="Steel"]')).toContainText("₹21,86,496.00");
    await expect(card.locator('[data-beyond="Steel"]')).toContainText("WOP-0001");
    // The E&M lot of RA-19 has no norm: it is named, and nothing is guessed.
    await expect(root.locator("[data-now]")).toContainText("Not known yet");
    await expect(root.locator("[data-now]")).toContainText("An item has no norm for this material");
    await review(page, w, "consumption");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(row("Steel")).toContainText("37.440 t");
      await review(page, w, "consumption-" + l);
    }
    await language(page, "en");
  },
  400000,
);
everySize(
  "PA-15 of NH-44 is complete, by component",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (name, of) => root.locator(`[data-register="${name}"] [data-row="${of}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/bill/price-variation?project=NH44-B");
    await expect(row("statements", "PA-15")).toContainText("₹6,84,200.00");
    await expect(row("statements", "PA-15")).toContainText("Draft");
    await expect(row("working", "Steel")).toContainText("₹4,83,200.00");
    await expect(row("working", "Labour")).toContainText("₹2,01,000.00");
    await expect(root.locator("[data-amount]")).toHaveAttribute("data-amount", "68420000");
    await expect(root.locator('[data-statement="PA-15"]')).toContainText("Mounika S");
    await review(page, w, "price-nh44");
    await button(root, "Consumption check").click();
    await expect(root).toContainText("The contract has no limit for the consumption of a material");
  },
  300000,
);
// One run for the whole file: the index of December from its paper to its check.
test("The index of December is entered by one person and checked by another", async ({ page }) => {
  test.setTimeout(300000);
  const w = page.viewportSize().width;
  if (w !== 390 && w !== 1280) return;
  const root = page.locator(".sitePage"),
    sheet = page.getByRole("dialog"),
    bar = w < 768 ? page.locator(".phoneAction") : root,
    index = root.locator('[data-register="indices"] [data-row="Steel, demo index 2026-12"]');
  await page.clock.setFixedTime(clock);
  await projectSession(page, "pavan.r", () => code);
  await page.goto("/#/bill/price-variation?project=LVR-A");
  await button(bar, "Enter an index").click();
  await sheet.getByLabel("Month", { exact: true }).fill("2026-12");
  await sheet.getByLabel("Value of the index").fill("148.6");
  await sheet.getByLabel("Source document").fill("Demo bulletin of December");
  await sheet.locator("input[type=file]:not([capture])").setInputFiles({ name: "index.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n") });
  await review(page, w, "index-form", "dialog");
  await button(sheet, "Save").click();
  await expect(index).toContainText("148.6");
  await expect(index).toContainText("Waits for its check");
  await projectSession(page, "harish.n", () => code);
  await page.goto("/#/bill/price-variation?project=LVR-A");
  await button(index, "Mark as checked").click();
  await expect(index).toContainText("Checked");
  await expect(index.getByRole("link")).toBeVisible();
  // The person of the bills works the statement out again. Cement is still missing, so it
  // still waits for December.
  await projectSession(page, "pavan.r", () => code);
  await page.goto("/#/bill/price-variation?project=LVR-A");
  await button(root, "Work out again").click();
  await expect(root.locator('[data-statement="ESC-04"] [data-waits]')).toContainText("Cement, demo index");
  await expect(root.locator('[data-statement="ESC-04"] [data-waits]')).not.toContainText("Steel, demo index");
  await review(page, w, "index-checked");
});
