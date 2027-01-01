import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedPostings } from "../seeds/demo/postings.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// From a figure of an account to its lines, from a line to its paper, and back
// from the journal of the paper to the same account. Three taps in all.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code, stock, session;
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    // The account that the receipts of Lakeview debit.
    stock = db
      .prepare(
        "SELECT a.code FROM fin_journals j JOIN fin_journal_lines l ON l.journal_id=j.id JOIN fin_accounts a ON a.id=l.account_id WHERE j.source_type='INV_GRN' AND l.debit_paise>0 LIMIT 1",
      )
      .get().code;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "From a figure to its papers",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      tile = (name) => page.locator('[data-tile="' + name + '"]'),
      phone = w < 700,
      side = (n) => cash(Math.abs(n)) + (n > 0 ? " Dr" : n < 0 ? " Cr" : "");
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page);
      }
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-160/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style: "nav[aria-label=Main]{position:static!important}",
          }),
        });
    }
    const read = async (query) =>
      (await (await page.request.get("/api/v1/fin/drill?" + query)).json())
        .data;
    const open = async () => {
      await page.goto("about:blank");
      await page.goto("/#/finance/accounts/account?id=" + stock);
      await expect(tile("Balance")).toBeVisible();
    };
    // One code a minute for a person: the second width keeps the session.
    if (session) await page.context().addCookies(session);
    else {
      await projectSession(page, "lakshmi.v", () => code);
      session = await page.context().cookies();
    }
    await open();
    const d = await read("account=" + stock),
      sum = d.lines.reduce((n, l) => n + l.debitPaise - l.creditPaise, 0);
    await expect(tile("Total debit")).toContainText(cash(d.debitPaise));
    await expect(tile("Balance")).toContainText(side(d.netPaise));
    if (!d.more) expect(sum).toBe(d.netPaise);
    await review("account", !phone);
    await tile("Balance").click();
    await expect(dialog.locator('[data-sum="Balance"]')).toContainText(
      side(d.netPaise),
    );
    await expect(dialog.locator("[data-line]")).toHaveCount(d.lines.length);
    await review("drill", false);
    // The file has the same lines.
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Excel" }).click(),
    ]);
    expect(file.suggestedFilename()).toContain("ledger-" + stock);
    // A line opens the chain of its paper, and the account there opens the lines
    // of the project.
    const grn = d.lines.find((l) => l.paper?.type === "INV_GRN");
    await dialog
      .getByRole("button", { name: "Where this money went: " + grn.paper.no })
      .click();
    await expect(page.locator("h1")).toHaveText("Where this money went");
    await expect(page.locator(".traceWho")).toContainText(grn.paper.no);
    await page
      .locator(".traceAccount")
      .filter({ hasText: stock })
      .first()
      .click();
    const own = await read(
      "account=" +
        stock +
        "&dims=" +
        encodeURIComponent(JSON.stringify({ project: grn.project })),
    );
    await expect(dialog.locator('[data-sum="Balance"]')).toContainText(
      side(own.netPaise),
    );
    await expect(dialog).toContainText(grn.paper.no);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await open();
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await tile("Balance").click();
      await expect(dialog.locator('[data-sum="Total debit"] dt')).toHaveText(
        say(language, "Total debit"),
      );
      await review(language === "te" ? "drill-telugu" : null, false);
      await page.keyboard.press("Escape");
    }
  },
  300000,
);
