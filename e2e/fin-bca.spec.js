import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedAccruals } from "../seeds/demo/accruals.js";
import { seedBooks } from "../seeds/demo/books.js";
import { seedCentres } from "../seeds/demo/centres.js";
import { seedPayables } from "../seeds/demo/payables.js";
import { seedPayments } from "../seeds/demo/payments.js";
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
// Budget against committed against actual of Lakeview, from a head down to its
// papers, the accruals of November that Lakshmi V confirmed, a cost that is
// spread over months, and the alert of the steel line that is at 100 %: Ramesh P
// gives the reason and Mahesh R approves it.
const clock = Date.parse("2026-12-18T07:10:00Z");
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
    seedPayments(db, config);
    seedCentres(db, config);
    seedBooks(db, config);
    seedAccruals(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Budget and actual, accruals and budget alerts",
  async (page, w) => {
    const root = page.locator(".bcaPage"),
      dialog = page.getByRole("dialog"),
      wide = w >= 1024;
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
          content:
            ".bcaPage .phoneAction,dialog .phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-182/" + name + "-" + w + ".png",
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
    };
    const get = (path) => page.request.get("/api/v1/fin/" + path),
      read = async (path) => (await (await get(path)).json()).data,
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/budget-actual?project=LVR-A" + q);
        await expect(root).toBeVisible();
      };

    // ---------- the page: every figure is the figure of the server ----------
    await as("lakshmi.v");
    const d = await read("bca?project=LVR-A");
    await open();
    await expect(root.locator('[data-figure="Budget"] dd')).toHaveText(cash(d.total.budgetPaise));
    await expect(root.locator('[data-figure="Actual"] dd')).toHaveText(cash(d.total.actualPaise));
    for (const g of d.groups)
      for (const r of g.rows) {
        const line = root.locator('[data-group="' + g.name + '"] [data-row="' + r.name + '"]');
        if (!wide && !r.budgetPaise && !r.committedPaise && !r.actualPaise) {
          await expect(line).toContainText("No budget and no cost");
          continue;
        }
        await expect(line).toContainText(cash(r.budgetPaise));
        await expect(line).toContainText(cash(r.balancePaise));
        if (wide) await expect(line).toContainText(cash(r.actualPaise));
      }
    expect(d.groups.map((g) => g.name)).toEqual(["Direct cost", "Site overheads", "Head office share", "Contingency", "Reserve"]);
    for (const x of d.accruals)
      await expect(root.locator('[data-accrual="' + x.sourceNo + '"]').first()).toContainText(cash(x.amountPaise));
    await review("budget");
    // Materials open to the steel line, which the demo has filled to the paisa.
    const materials = root.locator('[data-row="Materials"]'),
      steel = cash(14327300000);
    if (wide) {
      await materials.getByRole("button", { name: "Materials", exact: true }).click();
      await root.locator('tr[data-level="1"]').first().getByRole("button").first().click();
      const line = root.locator('tr[data-level="2"]').filter({ hasText: "LVR-A.04.002 · TMT Fe550D" });
      await expect(line.locator("td").first()).toHaveText(steel);
      await expect(line).toContainText("Over · 100 %");
      await review("tree");
      await line.getByRole("button", { name: "Committed open: " + steel, exact: true }).click();
    } else {
      await materials.getByRole("button").click();
      await expect(dialog.locator("[data-works]")).toContainText("LVR-A.04.002 · TMT Fe550D");
      await expect(dialog.locator("[data-works]")).toContainText("Over · 100 %");
      await review("head", false);
      await dialog.locator('[data-line="Committed open"]').getByRole("button").click();
    }
    await expect(dialog.locator('[data-paper="OPN-0001"]')).toContainText(cash(14180010000));
    await review("papers", false);
    await page.keyboard.press("Escape");
    if (!wide) await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // A day before shows that day.
    await root.getByLabel("As on").fill("2026-11-30");
    const then = await read("bca?project=LVR-A&asOf=2026-11-30");
    await expect(root.locator('[data-figure="Actual"] dd')).toHaveText(cash(then.total.actualPaise));
    await expect(root).toContainText("The value of the work done is known for today only");

    // ---------- the accruals of November ----------
    await open("&q=accruals");
    const list = await read("accruals?project=LVR-A&month=2026-11");
    expect(list.run.state).toBe("CONFIRMED");
    expect(list.rows.length).toBeGreaterThan(0);
    await expect(root.locator('[data-figure="Accrued"] dd')).toHaveText(cash(list.totalPaise));
    for (const r of list.rows) {
      const line = root.locator('[data-accrual="' + r.number + '"]');
      await expect(line).toContainText(cash(r.amountPaise));
      await expect(line).toContainText("In the books: " + r.journal.number + ", 30 Nov 2026");
      await expect(line).toContainText("Taken back: " + r.back.number + ", 1 Dec 2026");
    }
    await expect(root).toContainText("Confirmed by Lakshmi V, 18 Dec 2026");
    await review("accruals");
    // October is not run yet: the accountant runs it and leaves a line out.
    await as("naveen.k");
    await open("&q=accruals");
    await root.getByRole("combobox", { name: "Month", exact: true }).selectOption("2026-10");
    await expect(root.locator(".bcaBar")).toContainText(/Not run yet|To confirm/);
    const run = page.getByRole("button", { name: /^(Run the accruals|Read the papers again)$/ });
    await run.click();
    await expect(root.locator(".bcaBar")).toContainText("To confirm");
    await expect(button(page, "Confirm the accruals")).toHaveCount(0);
    await review("run");
    // A bill of the demo goes to its months, and Lakshmi V confirms it.
    await root.getByRole("combobox", { name: "Month", exact: true }).selectOption("2026-11");
    await button(root, "Spread a bill over months").click();
    await dialog.getByLabel("What the cost is").selectOption("INSURANCE");
    await dialog.getByLabel("Months", { exact: true }).fill("12");
    await review("spread-form", false);
    await button(dialog, "Send to confirm").click();
    await expect(dialog).toHaveCount(0);
    const spread = (await read("accruals?project=LVR-A")).spreads[0];
    await as("lakshmi.v");
    await open("&q=accruals");
    const mine = root.locator('[data-spread="' + spread.number + '"]');
    await expect(mine).toContainText("To confirm");
    await mine.getByRole("button", { name: "Decide " + spread.number }).click();
    await button(dialog, "Confirm").click();
    await expect(mine).toContainText("Confirmed");
    await expect(mine).toContainText("Still to come: " + cash(spread.amountPaise));
    await review("spread");

    // ---------- the alert of the steel line ----------
    await as("ramesh.p");
    await open("&q=alerts");
    const alerts = await read("budget-alerts?project=LVR-A"),
      alert = alerts.rows.find((r) => r.levelBp === 10000);
    expect(alert.usedPaise).toBe(14327300000);
    const row = root.locator('[data-alert="LVR-A.04.002@10000"]');
    await expect(row).toContainText("TMT Fe550D · Reinforcement at 100 %");
    await review("alerts");
    await row.getByRole("button").click();
    await expect(root.locator(".bcaStop")).toContainText(
      "LVR-A.04.002: committed and actual " + steel + " of the Rev 0 budget " + steel,
    );
    await expect(root).toContainText("waiting with");
    // The next size of the same run finds the approval of the one before.
    const given = alert.releases.some((r) => r.state === "APPROVED");
    if (given)
      await expect(root.locator("[data-next]")).toContainText("The line is open for " + cash(20085000) + " more");
    if (alert.can.ask && !given) {
      await expect(root.locator("[data-next]")).toContainText(
        "needs the reason of Ramesh P and the approval of Mahesh R",
      );
      await review("alert");
      await button(page, "Ask Mahesh R").click();
      await dialog.getByLabel("Amount above the budget (₹)").fill("200850");
      await dialog.getByLabel("Quantity above the budget").fill("3");
      await dialog.getByLabel("Reason").fill("Steel for slab 13 before the price rise");
      await review("ask", false);
      await button(dialog, "Send for approval").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator("[data-next]")).toContainText("waits with Mahesh R");
      // The Project Director approves it on the same page.
      await as("mahesh.r");
      await open("&q=alerts&id=" + alert.id);
      await expect(root.locator("[data-release]")).toContainText(cash(20085000));
      await review("approval");
      await root.getByRole("button", { name: "Approve", exact: true }).first().click();
      const confirmIt = page.getByRole("dialog").getByRole("button", { name: /^Approve/ });
      if (await confirmIt.count()) await confirmIt.last().click();
      await expect(root.locator("[data-next]")).toContainText("The line is open for " + cash(20085000) + " more");
    }
    await button(page, "Open budget line").click();
    await expect(dialog.locator('[data-line="Budget"]')).toContainText(steel);
    await review(w === 360 ? "line" : null, false);
    await page.keyboard.press("Escape");

    // ---------- the languages ----------
    await as("lakshmi.v");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const [q, name] of [["", "budget"], ["&q=accruals", "accruals"], ["&q=alerts", "alerts"], ["&q=alerts&id=" + alert.id, null]]) {
        await open(q);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(page.locator("h1")).toHaveText(say(language, "Budget and actual"));
        await expect(root.locator(".accCard").first()).toBeVisible();
        await review(language === "te" && name ? "telugu-" + name : null);
      }
    }
    // A Project Manager has one project, and a storekeeper none of it.
    await as("ramesh.p");
    expect((await get("bca?project=NH44-B")).status()).toBe(403);
    await as("naresh.p");
    for (const path of ["bca", "accruals", "budget-alerts"])
      expect((await get(path)).status()).toBe(403);
  },
  480000,
);
