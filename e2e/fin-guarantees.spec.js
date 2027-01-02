import { expect } from "@playwright/test";
import { fullDate } from "../src/shared/longDate.js";
import { cash } from "../src/shared/rupees.js";
import { seedGuarantees } from "../seeds/demo/guarantees.js";
import { everySize } from "./cls-page-helpers";
import { button, people, reviewer, seedMoney } from "./payments-fixture";
import { usePersonalServer } from "./personal-fixture";
// Guarantees and EMD on 18 Dec 2026: the chips, the word of the performance guarantee of
// NH-44, the limit of SBI, the earnest money that did not come back with its letter that the
// CFO approves with a code, and margin money that two people approve.
const start = Date.parse("2026-12-18T06:55:00Z");
let passed = 0,
  mail,
  data;
const clock = { now: () => start + passed, pass: (ms) => (passed += ms) },
  who = people(() => mail),
  pdf = { name: "advice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n") };
usePersonalServer(
  (x) => {
    data = x.db;
    seedMoney(x);
    seedGuarantees(x.db, x.config);
  },
  clock.now,
  (m) => {
    mail = m.code ?? mail;
  },
);
// The next size starts from the demo again.
const again = () => {
  data.exec("UPDATE fin_guarantee_letters SET state='WITHDRAWN' WHERE state<>'WITHDRAWN'");
  data.exec("UPDATE fin_guarantee_money SET state='WITHDRAWN' WHERE kind='MARGIN'");
  data.exec("UPDATE fin_guarantees SET claim_on=NULL,claim_ended_on=NULL");
};
everySize(
  "Guarantees and EMD",
  async (page, w) => {
    const root = page.locator(".guaPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 768,
      review = reviewer(page, w, "ERP-171"),
      read = async (path) => (await (await page.request.get("/api/v1/fin/guarantees" + path)).json()).data,
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/guarantees" + (q && "?" + q));
        await expect(root).toBeVisible();
      },
      row = (no) => root.locator('[data-guarantee="' + no + '"]'),
      chip = (view) => root.locator('[data-view="' + view + '"]');
    again();
    page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(clock.now());

    // ---------- the list says what the server says ----------
    await who.as(page, "lakshmi.v");
    await open();
    const given = await read("?view=GIVEN");
    await expect(root.locator("[data-guarantees]")).toHaveAttribute("data-guarantees", "5");
    for (const x of given.rows) {
      await expect(row(x.number)).toContainText(cash(x.amountPaise));
      await expect(row(x.number)).toHaveAttribute("data-word", x.word);
    }
    const nh = given.rows.find((x) => x.amountPaise === 2580000000);
    await expect(row(nh.number)).toContainText("Extension needed");
    await expect(row(nh.number)).toContainText(fullDate("2027-09-30"));
    await expect(row(nh.number)).toContainText("₹2,58,00,000.00");
    for (const [view, n] of Object.entries(given.counts)) await expect(chip(view)).toContainText(String(n));
    // ---------- the limit of the bank ----------
    const sbi = root.locator('[data-bank="SBI"]');
    await expect(sbi.locator('[data-figure="limit"] dd')).toHaveText("₹30,00,00,000.00");
    await expect(sbi.locator('[data-figure="used"] dd')).toHaveText("₹27,58,00,000.00");
    await expect(sbi.locator('[data-figure="free"] dd')).toHaveText("₹2,42,00,000.00");
    await expect(sbi).toContainText("does not fit");
    await expect(root.locator("[data-no-limit]")).toContainText("HDFC Bank, Kurnool: no limit is entered, used ₹88,40,000.00");
    await review("given");
    await chip("RECEIVED").click();
    await expect(root.locator("[data-guarantees]")).toHaveAttribute("data-guarantees", "1");
    await expect(root).toContainText("Bhavani Constructions");
    await expect(root).toContainText("Expires in 103 days");
    await review("received");
    await chip("EXPIRING").click();
    await expect(row("EMD-0027")).toContainText("Expires in 72 days");
    await expect(row("EMD-0027").getByRole("button", { name: "Ask bank for extension EMD-0027" })).toBeVisible();
    await review("expiring");
    await chip("EMD").click();
    await expect(row("EMD-0004")).toContainText("To be returned");
    await expect(row("EMD-0004")).toContainText("₹88,65,700.00");
    await review("emd");
    await chip("ACTION").click();
    await expect(row("EMD-0004")).toBeVisible();
    await expect(row(nh.number)).toBeVisible();

    // ---------- the earnest money and its letter ----------
    await who.as(page, "naveen.k");
    const emd = (await read("?view=EMD")).rows.find((x) => x.number === "EMD-0004");
    await open("id=" + emd.id);
    const record = root.locator('[data-record="EMD-0004"]');
    await expect(record).toContainText("PTC Shivpuri");
    await expect(record.locator("[data-money]")).toContainText("₹88,65,700.00");
    await button(record, "Ask for the refund").click();
    await dialog.getByLabel("A sentence of your own for the letter").fill("The bid of September was not won.");
    await review("letter-form", false);
    await button(dialog, "Save the draft").click();
    await expect(dialog).toHaveCount(0);
    const letter = record.locator("[data-letter]").first();
    await expect(letter).toContainText("Refund of earnest money, paid by DD-004418 for ₹88,65,700.00");
    await button(letter, "Send for approval").click();
    await expect(letter).toHaveAttribute("data-state", "IN_APPROVAL");
    await review("record");
    await who.as(page, "suresh.b");
    await open("id=" + emd.id);
    const code = await who.code(page, "suresh.b", clock);
    await page.clock.setFixedTime(clock.now());
    await button(letter, "Approve").first().click();
    await dialog.getByLabel("Authenticator code").fill(code);
    await button(dialog, "Approve").click();
    await expect(letter).toHaveAttribute("data-state", "APPROVED");
    await who.as(page, "naveen.k");
    await open("id=" + emd.id);
    await button(letter, "Record that it was sent").click();
    await dialog.getByLabel("Number of our letter").fill("CLS/ACC/118");
    await review("sent", false);
    await button(dialog, "Save").click();
    await expect(letter).toHaveAttribute("data-state", "SENT");
    await expect(letter).toContainText("CLS/ACC/118 · 18 Dec 2026");

    // ---------- the performance guarantee of NH-44 ----------
    await who.as(page, "lakshmi.v");
    await open("id=" + nh.id);
    const pg = root.locator('[data-record="' + nh.number + '"]');
    await expect(pg).toContainText("Ends before the completion on 31 Dec 2027");
    await expect(pg).toContainText("Copy is missing");
    await review("performance");
    if (phone) {
      // A phone reads, and drafts the letter to the bank.
      await expect(button(root, "Enter margin money")).toHaveCount(0);
      await expect(button(pg, "Ask bank for extension")).toBeVisible();
      return;
    }
    // ---------- margin money ----------
    await button(pg, "Enter margin money").click();
    await dialog.getByLabel("Amount (₹)").fill("2580000");
    await dialog.getByRole("combobox", { name: "Our bank account" }).selectOption({ index: 1 });
    await dialog.getByLabel("Bank reference (UTR)").fill("SBI/MM/" + w);
    await review("margin-form", false);
    await dialog.locator("input[type=file]:not([capture])").setInputFiles(pdf);
    await expect(dialog).toContainText("advice.pdf");
    await button(dialog, "Send for approval").click();
    await expect(dialog).toHaveCount(0);
    const entry = pg.locator("[data-entry]").last();
    await expect(entry).toContainText("₹25,80,000.00");
    await expect(entry).toHaveAttribute("data-state", "IN_APPROVAL");
    await review("margin");
    // ---------- a new guarantee ----------
    await open();
    await button(page, "Enter a guarantee").click();
    await dialog.getByRole("combobox", { name: "What it is for" }).selectOption("EMD");
    await dialog.getByRole("combobox", { name: "Form", exact: true }).selectOption("ONLINE");
    await expect(dialog.getByRole("combobox", { name: "Our bank account" })).toBeVisible();
    await review("new", false);
    await page.keyboard.press("Escape");
    // ---------- the CFO enters a limit ----------
    await who.as(page, "suresh.b");
    await open();
    await button(root, "Enter a limit").click();
    await expect(dialog).toContainText("SBI/CB/HYD/2026/118");
    await review("limit", false);
  },
  600000,
);
