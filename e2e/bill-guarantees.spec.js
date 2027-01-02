import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Guarantees and retention on every size, on 18 Dec 2026 at 10:40: Harish N reads both
// projects, drafts the extension of the performance guarantee of NH-44, and Venkat S
// approves the letter and records that it was sent.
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
const pictures = "audit-reports/fresh-ui/ERP-140/";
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
  language = (page, l) =>
    page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
          body: JSON.stringify({ language: l }),
        }),
      l,
    ),
  requests = () => data.prepare("SELECT * FROM bill_security_requests ORDER BY created_at").all();
everySize(
  "the money with the client and every guarantee with its word",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      money = root.locator("[data-with-client]"),
      guarantee = (name) => root.locator(`[data-register="guarantees"] [data-row="${name}"]`);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/guarantees?project=all");
    await expect(money).toHaveAttribute("data-with-client", "7345000000");
    await expect(money.locator('[data-total="money"]')).toContainText("₹7,34,50,000.00");
    await expect(money.locator('[data-row="LVR-A"]')).toContainText("₹4,29,20,000.00");
    for (const amount of ["₹1,46,20,000.00", "₹73,10,000.00", "₹86,00,000.00", "31 Dec 2027"])
      await expect(money.locator('[data-row="NH44-B"]')).toContainText(amount);
    const road = guarantee("NH44-B/Performance guarantee");
    await expect(road).toContainText("Extension needed");
    await expect(road).toContainText("30 Sep");
    await expect(road).toContainText("Ends before the completion on 31 Dec 2027");
    const advance = guarantee("LVR-A/Mobilisation advance guarantee");
    await expect(advance).toContainText("Can be reduced");
    await expect(advance).toContainText("₹8,14,00,000.00");
    await expect(advance).toContainText("Hint only: to ₹2,47,50,000.00 (the option is off)");
    await expect(guarantee("LVR-A/Performance guarantee")).toContainText("Valid");
    // The one that needs something comes first.
    await expect(root.locator('[data-register="guarantees"] [data-row]').first()).toContainText("Extension needed");
    await review(page, w, "guarantees");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await page.reload();
      await expect(money.locator('[data-total="money"]')).toContainText("₹7,34,50,000.00");
      await review(page, w, "guarantees-" + l);
    }
    await language(page, "en");
    await page.reload();
    await expect(road).toContainText("Extension needed");
    if (w < 768) {
      // A phone reads only.
      await expect(button(root, "Enter a guarantee")).toHaveCount(0);
      await expect(road.getByRole("button")).toHaveCount(0);
      return;
    }
    await road.getByRole("button", { name: /^Details/ }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toContainText("3 % of contract value");
    await expect(sheet).toContainText("31 Dec 2031");
    await review(page, w, "one-guarantee", "dialog");
    await button(sheet, "Ask for an extension").click();
    await sheet.getByLabel("Extend it to").fill("2032-06-30");
    await sheet.getByLabel("A sentence of your own for the letter").fill("Please send the amendment in two weeks.");
    await button(sheet, "Save the draft").click();
    await expect(sheet).toHaveCount(0);
    const letter = root.locator('[data-letter="GRQ-0001"]');
    await expect(letter).toContainText("Please extend it to 30 Jun 2032");
    await expect(letter).toContainText("The Branch Manager, SBI");
    await expect(road).toContainText("GRQ-0001 is on its way");
    await button(letter, "Send for approval").click();
    await expect(letter).toHaveAttribute("data-state", "IN_APPROVAL");
    await review(page, w, "letter");
    await projectSession(page, "venkat.s", () => code);
    await page.goto("/#/bill/guarantees?project=NH44-B");
    await button(letter, "Approve").first().click();
    await expect(letter).toHaveAttribute("data-state", "APPROVED");
    await button(letter, "Record that it was sent").click();
    await sheet.getByLabel("Date of our letter").fill("2026-12-18");
    await sheet.getByLabel("Number of our letter").fill("CLS/NH44/112");
    await button(sheet, "Save").click();
    await expect(letter).toHaveAttribute("data-state", "SENT");
    await expect(letter).toContainText("CLS/NH44/112");
    expect(requests().map((r) => [r.kind, r.state, r.until_on])).toEqual([["RENEW", "SENT", "2032-06-30"]]);
  },
  400000,
);
test("a person without the right sees neither the page nor its figures", async ({ page }) => {
  await page.clock.setFixedTime(clock);
  await projectSession(page, "suresh.k", () => code);
  for (const path of ["guarantees", "money-with-client", "releases"]) expect((await page.request.get("/api/v1/bill/" + path)).status()).toBe(403);
});
