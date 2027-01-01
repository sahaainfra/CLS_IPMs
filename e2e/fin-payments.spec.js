import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { everySize } from "./cls-page-helpers";
import { button, people, reviewer, seedMoney } from "./payments-fixture";
import { usePersonalServer } from "./personal-fixture";
// What is to pay with the word that holds it, a new run from it, the limits by
// date, and the cash of a site: blocked above the limit, a split named, and the
// way through the head office.
const start = Date.parse("2026-12-18T06:40:00Z");
let passed = 0,
  mail;
const clock = { now: () => start + passed, pass: (ms) => (passed += ms) },
  who = people(() => mail);
usePersonalServer(seedMoney, clock.now, (m) => {
  mail = m.code ?? mail;
});
everySize(
  "Payments and cash",
  async (page, w) => {
    const root = page.locator(".prunPage"),
      dialog = page.getByRole("dialog"),
      review = reviewer(page, w),
      read = async (path) =>
        (await (await page.request.get("/api/v1/fin/payments/" + path)).json()).data,
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/payment-runs" + (q && "?" + q));
        await expect(root).toBeVisible();
      },
      paper = (no) => root.locator('[data-paper="' + no + '"]').first();
    await page.clock.setFixedTime(clock.now());

    // The queue of Accounts: what is left, and the word of what is held.
    await who.as(page, "naveen.k");
    await open("q=open");
    const queue = await read("to-pay?projectId=all");
    await expect(root.locator('[data-figure="To pay"] dd')).toHaveText(cash(queue.totals.leftPaise));
    expect(queue.totals.leftPaise).toBe(queue.rows.reduce((n, r) => n + r.leftPaise, 0));
    await expect(paper("KP/MOB/1")).toContainText("Held: bank change");
    await expect(paper("KEH/0412")).toContainText("Held: match");
    await expect(paper("SKA/INV/118")).toContainText("GST kept back: not in GSTR-2B");
    await review("to-pay");

    // A new run of its own: proposed, then given back.
    await open();
    await button(page, "Propose a run").click();
    await dialog.getByLabel("Cash limit of the day (₹)").fill("100000");
    await review("propose", false);
    await button(dialog, "Propose").click();
    await expect(dialog).toHaveCount(0);
    await expect(root.locator(".payTitle")).toContainText("Draft");
    await expect(root.locator("[data-line]")).toHaveCount(1);
    await review("draft");
    if (w >= 700) await button(page, "Discard the draft").click();
    else {
      await button(page, "More actions").click();
      await page.getByRole("button", { name: "Discard the draft" }).click();
    }
    await expect(button(page, "Propose a run")).toBeVisible();

    // The limits stand by date. They change by a request only.
    await open("q=limits");
    await expect(root.locator('[data-limit="CASH_PAYMENT"]')).toContainText("₹10,000.00");
    await review("limits");

    // Ramya K of the site sees the cash and no payment run.
    await who.as(page, "ramya.k");
    await open();
    await expect(button(root, "Payment runs")).toHaveCount(0);
    expect((await page.request.get("/api/v1/fin/payments/runs")).status()).toBe(403);
    await expect(root.locator('[data-cash="CSH/26-27/0004"]')).toContainText("Split");
    await review("cash");
    await button(page, "Enter cash").click();
    await dialog.getByLabel("Payee", { exact: true }).fill("Gang " + w);
    await dialog.getByLabel("Amount (₹)").fill("14500");
    await dialog.getByLabel("What it is for").fill("Shifting of material");
    await review("cash-form", false);
    await button(dialog, "Check and save").click();
    await expect(dialog).toHaveCount(0);
    await expect(root).toContainText("Cash payment blocked");
    await expect(root).toContainText(
      "Cash above the limit to one person in a day: the expense may not be allowed",
    );
    await expect(root).toContainText("₹14,500.00");
    await review("cash-blocked");
    await button(page, "Pay from head office").click();
    await expect(root).toContainText("To be paid by bank");
    // The report for the tax audit has it.
    const file = await page.request.get("/api/v1/fin/payments/cash-payments-over-limit?projectId=all");
    expect(await file.text()).toContain("Gang " + w);

    await who.as(page, "naveen.k");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const q of ["q=open", "q=cash", "q=limits"]) {
        await open(q);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(root.locator(".accCard").first()).toBeVisible();
        await review(language === "te" ? "telugu-" + q.slice(2) : null, false);
      }
    }
  },
  600000,
);
