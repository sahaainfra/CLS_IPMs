import { expect, test } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedParties } from "../seeds/demo/parties.js";
import { seedPostings } from "../seeds/demo/postings.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The control accounts with their words, everything of Bhavani Constructions on
// one page, and the letter to Deccan TMT Traders with both figures.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    seedParties(db, config);
    seedMaterial({ db, config });
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const sided = (n) => cash(Math.abs(n)) + (n > 0 ? " Dr" : n < 0 ? " Cr" : "");
everySize(
  "Party ledgers",
  async (page, w) => {
    const root = page.locator(".partyPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      figure = (name) => root.locator('[data-figure="' + name + '"] dd'),
      check = (type) => root.locator('[data-check="' + type + '"]'),
      tab = (name) =>
        root
          .locator(".deskTabs")
          .getByRole("button", { name, exact: true })
          .click();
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
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-162/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style: "nav[aria-label=Main]{position:static!important}",
          }),
        });
    }
    const read = async (path) =>
      (await (await page.request.get("/api/v1/fin/" + path)).json()).data;
    const open = async (path, title) => {
      await page.goto("about:blank");
      await page.goto("/#/finance/" + path);
      await expect(page.locator("h1")).toContainText(title);
    };
    // One code a minute for a person: the second width keeps the session.
    if (sessions.has("naveen.k"))
      await page.context().addCookies(sessions.get("naveen.k"));
    else {
      await projectSession(page, "naveen.k", () => code);
      sessions.set("naveen.k", await page.context().cookies());
    }
    await open("parties?q=subcontractors", "Party ledgers");
    // The words of the control accounts are those of the server.
    const books = await read("subledgers/check");
    for (const l of books.ledgers)
      await expect(check(l.type)).toContainText(
        l.state === "EQUAL"
          ? "Equal"
          : l.state === "EMPTY"
            ? "Nothing posted yet"
            : l.differencePaise === null
              ? "Difference"
              : "Difference " + cash(l.differencePaise),
      );
    await expect(check("employees")).toContainText("Difference ₹2,400.00");
    await expect(check("subcontractors")).toContainText("Equal");
    const list = await read("parties?type=subcontractors"),
      row = (code) => root.locator('[data-party="' + code + '"]');
    await expect(root.locator("[data-party]")).toHaveCount(list.rows.length);
    for (const r of list.rows) {
      await expect(row(r.code)).toContainText(sided(r.balancePaise));
      await expect(row(r.code)).toContainText(cash(r.heldPaise));
    }
    await expect(row("BHC")).toContainText("MSME Small");
    await review("ledgers");
    // The line without its employee, and the account it stands on.
    await check("employees").getByRole("button").click();
    await expect(dialog.locator('[data-account="160003"]')).toContainText(
      "Difference ₹2,400.00 Dr",
    );
    await expect(dialog.locator("[data-stray]")).toContainText(
      "Posted without a party",
    );
    await review("control", false);
    // It goes to its party by a voucher with the approval of Accounts.
    await dialog.getByRole("button", { name: "Give it its party" }).click();
    await expect(
      dialog.getByLabel("Party").locator('option[value="E1003"]'),
    ).toHaveCount(1);
    await expect(dialog.getByLabel("Narration")).toBeVisible();
    await review("place", false);
    await page.keyboard.press("Escape");
    await root.getByRole("searchbox").fill("bhav");
    await expect(root.locator("[data-party]")).toHaveCount(1);
    // Everything of Bhavani.
    await row("BHC").getByRole("button").click();
    await expect(page.locator("h1")).toContainText("Bhavani Constructions");
    const bhc = await read("parties/subcontractors/BHC"),
      hold = (role) => bhc.holds.find((h) => h.role === role).paise;
    await expect(figure("Money held")).toContainText(cash(hold("RETENTION")));
    await expect(figure("Money held")).toContainText("₹7,90,975.00");
    await expect(figure("Advance left")).toContainText("₹5,27,730.00");
    await expect(figure("Guarantee")).toContainText("valid to 31 Mar 2027");
    await expect(root.locator(".partyTop")).toContainText("GSTIN Active");
    const [bill] = bhc.bills.waiting;
    await expect(
      root.locator('[data-waiting="' + bill.no + '"]'),
    ).toContainText(cash(bill.amountPaise));
    await review("party");
    await tab("Advances and holds");
    await expect(root.locator('[data-order="WOP-0001"]')).toContainText(
      "₹2,10,96,800.00",
    );
    for (const n of bhc.notes)
      await expect(root.locator('[data-note="' + n.no + '"]')).toContainText(
        cash(n.amountPaise),
      );
    await review("holds");
    await tab("Tax");
    await expect(root).toContainText("36DEMOA0007A1Z1");
    await review(null);
    // The statement of a supplier: its lines, its end, its two files.
    await open("parties/suppliers/SKA?q=statement", "Sai Krishna Aggregates");
    const account = await read("parties/suppliers/SKA/statement");
    await expect(root.locator("[data-line]")).toHaveCount(account.rows.length);
    await expect(root.locator("[data-end]").last()).toContainText(
      sided(account.closingPaise),
    );
    await review("statement");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      root.getByRole("button", { name: "Excel" }).click(),
    ]);
    expect(file.suggestedFilename()).toBe("statement-SKA.xlsx");
    await root.getByRole("button", { name: "PDF" }).click();
    await expect(dialog.getByText("Statement of account").first()).toBeVisible({
      timeout: 30000,
    });
    await page.keyboard.press("Escape");
    // Deccan answered another figure. Both stand there with the reason.
    await open("balance-confirmations", "Balance confirmations");
    const letters = await read("balance-confirmations"),
      steel = letters.rows.find((x) => x.party.id === "DTT");
    await expect(
      root.locator('[data-letter="' + steel.reference + '"]'),
    ).toContainText("Differs");
    await review("letters");
    await root
      .locator('[data-letter="' + steel.reference + '"]')
      .getByRole("button")
      .click();
    await expect(page.locator("h1")).toContainText(steel.reference);
    await expect(figure("Our figure")).toHaveText("₹1,86,40,000.00 Cr");
    await expect(figure("Their figure")).toHaveText("₹1,92,40,000.00 Cr");
    await expect(figure("Difference")).toHaveText("₹6,00,000.00");
    await expect(root.locator("[data-difference]")).toContainText("DTT/880");
    await review("letter");
    // A new letter: made from the books, sent by a person, answered.
    const party = w === 390 ? "GCA" : "SKA";
    const made = await page.request.post("/api/v1/fin/balance-confirmations", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { type: "suppliers", id: party },
    });
    expect(made.status()).toBe(201);
    const { data: fresh } = await made.json();
    await open("balance-confirmations?id=" + fresh.id, fresh.reference);
    await root.getByRole("button", { name: "I have sent it" }).click();
    await review(null, false);
    await dialog.getByRole("button", { name: "Save" }).click();
    await root.getByRole("button", { name: "Enter the answer" }).click();
    await dialog
      .getByRole("combobox", { name: "Answer", exact: true })
      .selectOption("DIFFERS");
    await dialog.getByLabel("Their figure in rupees").fill("100.50");
    await dialog.getByLabel("Who answered").fill("Accounts of the party");
    await dialog.getByRole("button", { name: "Add a line" }).click();
    await dialog.getByLabel("Reason").fill("One invoice more");
    await dialog.getByLabel("Amount in rupees").fill("40");
    await review("answer", false);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(figure("Their figure")).toHaveText("₹100.50 Cr");
    await expect(root.locator("[data-unexplained]")).toContainText("₹60.50");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await open("parties?q=suppliers", say(language, "Party ledgers"));
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(row("SKA")).toBeVisible();
      await review(language === "te" ? "telugu" : null);
      await open("parties/subcontractors/BHC", "Bhavani Constructions");
      await expect(root.locator(".partyFigures")).toBeVisible();
      await review(null, !phone);
    }
  },
  600000,
);
// A refused call is a line in the console, so it has a test of its own.
test("a person without the right sees no party", async ({ page }) => {
  test.setTimeout(120000);
  await page.clock.setFixedTime(clock);
  await projectSession(page, "ramesh.p", () => code);
  for (const path of [
    "subledgers/check",
    "parties",
    "parties/subcontractors/BHC",
    "parties/subcontractors/BHC/statement",
    "balance-confirmations",
  ])
    expect((await page.request.get("/api/v1/fin/" + path)).status()).toBe(403);
  await page.goto("/#/finance/parties");
  await expect(page.locator(".partyPage")).toHaveCount(0);
});
