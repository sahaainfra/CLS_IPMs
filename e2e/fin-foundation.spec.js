import { expect } from "@playwright/test";
import {
  accountOptions,
  accountWords,
  optionGroups,
} from "../src/shared/finOptions.js";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
// One sign-in for each person: a code by phone has a limit.
const sessions = new Map();
usePersonalServer(
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Accounts settings",
  async (page, w) => {
    const root = page.locator(".accPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      detail = page.locator("[data-detail]"),
      row = (key) => root.locator('[data-option="' + key + '"]'),
      level = (id) => detail.locator('[data-level="' + id + '"]'),
      rule = (key) => root.locator('[data-rule="' + key + '"]'),
      tab = (name) => button(root.locator(".deskTabs"), name).click(),
      match = "fin.opt.three_way_match",
      // Two phones share one server, so each width asks for its own value.
      share = (w / 1000).toFixed(2);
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
          path: "audit-reports/fresh-ui/ERP-157/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style: "nav[aria-label=Main]{position:static!important}",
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
    };
    const open = async () => {
      await page.goto("/#/finance/settings/accounts");
      await expect(page.locator("h1")).toHaveText("Accounts settings");
      await expect(root.locator("[data-option]")).toHaveCount(
        accountOptions.length,
      );
    };
    const pick = async (key) => {
      await row(key).click();
      await expect(detail).toHaveAttribute("data-detail", key);
    };
    const leave = async () => {
      if (phone) await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    };
    // The Accounts Manager sees the 61 options and the health of the rules.
    expect(accountOptions).toHaveLength(61);
    await as("lakshmi.v");
    await open();
    for (const { key, label } of accountOptions)
      await expect(row(key)).toContainText(label);
    await expect(root.locator(".accRules > li")).toHaveCount(5);
    await expect(rule("SUBLEDGERS")).toContainText("Not checked");
    await expect(rule("SUBLEDGERS")).toContainText("There is no general ledger yet");
    await expect(rule("EDIT_LOG")).toContainText("Passing");
    await expect(rule("CLOSED_PERIOD")).toContainText("Passing");
    await expect(rule("TAX_MASTERS")).toContainText("Cash payment limit");
    // The word of the first rule is the count of the server.
    const health = (
      await (await page.request.get("/api/v1/fin/rules/health")).json()
    ).data.rules[0];
    expect(health.count).toBeGreaterThan(0);
    await expect(rule("POSTED_ONCE")).toContainText("To look at: " + health.count);
    if (phone)
      // The health card is the first card of a phone.
      expect(
        await root
          .locator(".accCard")
          .first()
          .evaluate((e) => e.classList.contains("accHealth")),
      ).toBe(true);
    // The picture of a row stands before its name, inside the row.
    const box = (part) => row(match).locator(part).first().boundingBox();
    expect((await box(".accTile")).x + 32).toBeLessThan((await box("b")).x);
    await review("options");
    await pick("fin.opt.cash_payment_limit");
    await expect(detail).toContainText("Confirm with the tax adviser.");
    // The payment run reads this limit (ERP-166). An option without its page says so.
    await expect(detail).not.toContainText("It works when its page is built.");
    await expect(level("company")).toContainText("First value");
    await review("option", false);
    await leave();
    await pick("fin.opt.advance_tax");
    await expect(detail).toContainText("It works when its page is built.");
    await leave();
    await pick(match);
    await expect(level("LVR-A")).toContainText("Same as company");
    // A phone only reads. The request of this width goes in by the same route.
    if (phone) {
      await expect(detail.getByRole("button", { name: /^Change/ })).toHaveCount(0);
      const res = await page.request.put(
        "/api/v1/fin/settings/accounts/" + match,
        {
          headers: { "Idempotency-Key": crypto.randomUUID() },
          data: {
            values: { quantityBp: w / 10 },
            reason: "Weighbridge slips differ",
          },
        },
      );
      expect(res.status()).toBe(202);
      await leave();
      await page.goto("about:blank");
      await open();
    } else {
      await level("company").getByRole("button").click();
      await dialog.getByLabel("Quantity tolerance (%)").fill(share);
      // Without a reason nothing goes out.
      await button(dialog, "Send for approval").click();
      await expect(dialog.getByLabel("Reason")).toBeFocused();
      await dialog.getByLabel("Reason").fill("Weighbridge slips differ");
      await review("change", false);
      await button(dialog, "Send for approval").click();
      await expect(dialog).toHaveCount(0);
      // The value stays until the approval, and the open request is named.
      await expect(level("company")).toContainText("0.50 %");
      await expect(
        level("company").getByRole("button", { name: /^Waiting for approval: FMC/ }),
      ).toBeVisible();
    }
    await expect(row(match)).toContainText("Waiting for approval");
    // Where each value counts, and the words of the books.
    await tab("Where it counts");
    await expect(root.locator("[data-scope]")).toHaveCount(accountOptions.length);
    await review("scope", !phone);
    await tab("Words");
    await expect(root.locator(".accWords > div")).toHaveCount(accountWords.length);
    await review("words", !phone);
    // The CFO reads the request in the list of changes and approves it.
    await as("suresh.b");
    await open();
    await tab("Changes");
    const change = root
      .locator("[data-change]")
      .filter({ hasText: "Quantity tolerance: " + share + " %" });
    await expect(change).toContainText("Weighbridge slips differ");
    await change.click();
    await expect(dialog).toContainText("What the change touches");
    await expect(dialog).toContainText("Lakeview");
    await review("request", false);
    await button(dialog, "Approve").click();
    await expect(dialog).toContainText("Approved");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(change).toContainText("Approved");
    await review("changes", !phone);
    await tab("Options");
    await pick(match);
    await expect(level("company")).toContainText(share + " %");
    await expect(level("company")).toContainText(
      "Lakshmi V · 18 Dec 2026 · Weighbridge slips differ",
    );
    await expect(detail.getByRole("button", { name: /^Change/ })).toHaveCount(0);
    await leave();
    // The menu has the group Accounts, and Finance keeps its own pages.
    const nav = (await (await page.request.get("/api/v1/ui/navigation")).json())
        .data,
      paths = (title) =>
        nav.groups.find((g) => g.title === title)?.pages.map((p) => p.path);
    expect(paths("Accounts")).toEqual([
      "/finance/books",
      "/finance/ledger",
      "/finance/journals",
      "/finance/payables",
      "/finance/payment-runs",
      "/finance/client-receivables",
      "/finance/guarantees",
      "/finance/postings",
      "/finance/cost-centres",
      "/finance/profit-centres",
      "/finance/overheads",
      "/finance/payroll-plant",
      "/finance/budget-actual",
      "/finance/stock",
      "/finance/assets",
      "/finance/gst",
      "/finance/parties",
      "/finance/balance-confirmations",
      "/finance/retention",
      "/finance/settings/accounts",
      "/finance/settings/protocol",
    ]);
    expect(paths("Finance")).toContain("/finance/setup");
    expect(paths("Finance")).not.toContain("/finance/settings/accounts");
    // The same page in each language.
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      await page.goto("about:blank");
      await page.goto("/#/finance/settings/accounts");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Accounts settings"));
      for (const title of Object.values(optionGroups))
        await expect(root).toContainText(say(language, title));
      await review(language === "te" ? "telugu" : null, !phone);
    }
    // A Project Manager has neither the page nor its figures.
    await as("ramesh.p");
    for (const path of ["fin/settings/accounts", "fin/rules/health"])
      expect((await page.request.get("/api/v1/" + path)).status()).toBe(403);
  },
  300000,
);
