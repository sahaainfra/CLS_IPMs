import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedBooks } from "../seeds/demo/books.js";
import { seedPayables } from "../seeds/demo/payables.js";
import { seedPostings } from "../seeds/demo/postings.js";
import { seedAccountsPeople } from "../seeds/demo/users.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The day book of 16 Dec 2026 with the electricity bill that Ramya K entered,
// an account from the trial balance down to its voucher, the cash and the bank
// book, and a manual voucher: refused on a control account, entered, approved.
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedAccountsPeople(db, {
      ...config,
      password: parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
    });
    seedPostings(db, config);
    seedPayables(db, config);
    seedBooks(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  sided = (n) => cash(Math.abs(n)) + (n > 0 ? " Dr" : n < 0 ? " Cr" : "");
everySize(
  "Books and manual vouchers",
  async (page, w) => {
    const root = page.locator(".bookPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700;
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        // The bar of a phone stands over the page. Its own words are checked, and
        // those behind it, each at their place.
        const still = await page.addStyleTag({
          content: ".bookPage .phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-161/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style:
              "nav[aria-label=Main],.phoneAction{position:static!important}",
          }),
        });
    }
    const as = async (user) => {
        if (sessions.has(user)) {
          await page.goto("about:blank");
          await page.context().clearCookies();
          await page.context().addCookies(sessions.get(user));
          return;
        }
        await projectSession(page, user, () => code);
        sessions.set(user, await page.context().cookies());
      },
      get = (path) => page.request.get("/api/v1/fin/" + path),
      read = async (path) => (await (await get(path)).json()).data,
      open = async (path) => {
        await page.goto("about:blank");
        await page.goto("/#/finance/" + path);
        await expect(root).toBeVisible();
      },
      days = async (from, to) => {
        await root.getByLabel("Last day").fill(to);
        await root.getByLabel("First day").fill(from);
        await expect(root.getByLabel("First day")).toHaveValue(from);
      };

    // The day book: every voucher of the day, and the sum of the server.
    await as("lakshmi.v");
    await open("books");
    await days("2026-12-16", "2026-12-16");
    const day = await read("books/day?from=2026-12-16&to=2026-12-16");
    await expect(root.locator("[data-voucher]")).toHaveCount(day.rows.length);
    for (const r of day.rows)
      await expect(
        root.locator('[data-voucher="' + r.number + '"]'),
      ).toContainText(cash(r.amountPaise));
    await expect(root.locator("[data-total]")).toHaveText(cash(day.totalPaise));
    const bill = root.locator("[data-voucher]", {
      hasText: "Accrual of the November electricity bill",
    });
    await expect(bill).toContainText("₹1,86,420.00");
    await expect(bill).toContainText("Ramya K");
    await expect(bill).toContainText("Accrual");
    await review("day-book");
    // The voucher of a line, and its paper.
    await bill.locator(".bookLink").first().click();
    await expect(dialog).toContainText("560004");
    await expect(dialog).toContainText("₹1,86,420.00");
    await review("voucher-lines", false);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button(root, "Excel").click(),
    ]);
    expect(file.suggestedFilename()).toBe("book-day-2026-12-16.xlsx");

    // The other books are ledgers and registers of the same lines.
    const month = "from=2026-12-01&to=2026-12-18";
    for (const book of ["bank", "cash"]) {
      await open("books?q=" + book);
      const d = await read("books/" + book + "?" + month);
      for (const x of d.accounts) {
        const card = root.locator('[data-account="' + x.key + '"]');
        await expect(
          card.locator('[data-end="Opening balance"]'),
        ).toContainText(sided(x.openingPaise));
        if (!x.more)
          await expect(
            card.locator('[data-end="Closing balance"]'),
          ).toContainText(sided(x.closingPaise));
      }
      await review(book + "-book");
    }
    await expect(root).toContainText("Cash in hand");
    await open("books?q=journal");
    await button(root, "Only manual vouchers").click();
    await expect(root.locator("[data-voucher]")).not.toHaveCount(0);
    await expect(root.locator("[data-voucher]").first()).toContainText(
      "Manual",
    );
    await review(null);
    await open("books?q=purchase");
    const bought = await read("books/purchase?" + month);
    for (const r of bought.rows)
      await expect(
        root.locator('[data-bill="' + r.number + '"]'),
      ).toContainText(cash(r.totalPaise));
    await review("purchase");
    await open("books?q=sales");
    await expect(root).toContainText("No tax invoice yet");
    await review(null);

    // From the trial balance to the ledger, and from there to the voucher.
    await open("ledger?q=trial");
    const trial = await read("trial-balance");
    expect(trial.balanced).toBe(true);
    await expect(root.locator("[data-balance]")).toContainText("Balanced");
    await expect(root.locator('[data-total="Total debit"]')).toContainText(
      cash(trial.totals.closingDebitPaise),
    );
    await expect(root.locator('[data-total="Total credit"]')).toContainText(
      cash(trial.totals.closingCreditPaise),
    );
    const owed = trial.rows.find((r) => r.account === "240013");
    await expect(root.locator('[data-account="240013"]')).toContainText(
      sided(owed.closingPaise),
    );
    await review("trial-balance");
    await root
      .locator('[data-account="240013"]')
      .getByRole("button")
      .first()
      .click();
    await expect(root.locator('[data-sum="Closing balance"] dd')).toHaveText(
      sided(owed.closingPaise),
    );
    await expect(root.locator("[data-line]").last()).toContainText(
      "electricity",
    );
    await review("ledger");

    // The Site Accountant enters a voucher. A control account is not offered,
    // and the server refuses it too.
    await as("ramya.k");
    expect((await get("books/day")).status()).toBe(403);
    const lines = (account) => ({
      projectId: "LVR-A",
      day: "2026-12-17",
      reason: "ACCRUAL",
      narration: "Accrual of the water bill of the labour camp for November",
      lines: [
        { account, debitPaise: 100000, wbs: "LVR-A.01", costCode: "SOH-UTIL" },
        { account: "240013", creditPaise: 100000 },
      ],
    });
    const refused = await page.request.post("/api/v1/fin/journals", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: lines("230001"),
    });
    expect(refused.status()).toBe(422);
    expect((await refused.json()).error.message).toContain(
      "230001 is a control account",
    );
    await open("journals");
    await expect(root).toContainText(
      "Accrual of the November electricity bill",
    );
    await review("vouchers");
    let made;
    if (phone) {
      // A phone reads, sends and approves. The voucher is entered at a desk.
      await expect(button(root, "Enter a voucher")).toHaveCount(0);
      const res = await page.request.post("/api/v1/fin/journals", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: lines("560004"),
      });
      expect(res.status()).toBe(201);
      made = (await res.json()).data.id;
      await open("journals?id=" + made);
      await review("draft");
      await button(page.locator(".phoneAction"), "Send for approval").click();
    } else {
      await button(root, "Enter a voucher").click();
      const pick = (scope, name) =>
          scope.getByRole("combobox", { name, exact: true }),
        row = (n) => root.locator('[data-row="' + n + '"]');
      await pick(root, "Reason").selectOption("ACCRUAL");
      await expect(
        pick(row(1), "Account").locator('option[value="230001"]'),
      ).toHaveCount(0);
      await root.getByLabel("Date", { exact: true }).fill("2026-12-17");
      await root
        .getByLabel("Narration")
        .fill("Accrual of the water bill of the labour camp for November");
      await pick(row(1), "Account").selectOption("560004");
      await pick(row(1), "Work").selectOption("LVR-A.01");
      await pick(row(1), "Cost code").selectOption("SOH-UTIL");
      await row(1).getByLabel("Amount (₹)").fill("1000");
      await pick(row(2), "Account").selectOption("240013");
      await row(2).getByLabel("Amount (₹)").fill("900");
      await expect(root.locator(".bookBalance")).toHaveText(
        "Difference ₹100.00",
      );
      await expect(button(root, "Send for approval")).toBeDisabled();
      await row(2).getByLabel("Amount (₹)").fill("1000");
      await expect(root.locator(".bookBalance")).toHaveText("Balanced");
      await review("form");
      await button(root, "Send for approval").click();
    }
    await expect(root).toContainText("Waiting for approval");
    made ??= new URL(page.url().replace("#", "")).searchParams.get("id");
    await as("lakshmi.v");
    await open("journals?id=" + made);
    await expect(root.locator(".bookBalance")).toHaveText("Balanced");
    await expect(
      page.getByRole("button", { name: "Approve", exact: true }),
    ).toBeVisible();
    await review("approval");
    // The voucher of the demo, approved and in the books.
    const done = (await read("vouchers?month=2026-12")).rows.find((v) =>
      v.narration.includes("electricity"),
    );
    await open("journals?id=" + done.id);
    await expect(page.locator("h1")).toHaveText(done.journal.number);
    await expect(root).toContainText("₹1,86,420.00");
    await review("voucher");
    await open("journals?q=reasons");
    await expect(root.locator('[data-reason="ACCRUAL"]')).toContainText(
      "Ramya K",
    );
    await review(null);

    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const [path, title] of [
        ["books", "Books of account"],
        ["books?q=bank", "Books of account"],
        ["ledger?q=trial", "Trial balance"],
        ["ledger?id=240013", "Ledger"],
        ["journals", "Manual vouchers"],
        ["journals?id=" + done.id, null],
        ...(phone ? [] : [["journals?id=new", "Manual voucher"]]),
      ]) {
        await open(path);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(root.locator(".accCard").nth(1)).toBeVisible();
        if (title)
          await expect(page.locator("h1")).toHaveText(say(language, title));
        await review(
          language === "te" && ["books", "journals"].includes(path)
            ? "telugu-" + path
            : null,
        );
      }
    }
    // A Site Engineer has neither the pages nor their figures.
    await as("kiran.j");
    await page.goto("/#/finance/books");
    await expect(page.locator(".bookPage")).toHaveCount(0);
  },
  600000,
);
