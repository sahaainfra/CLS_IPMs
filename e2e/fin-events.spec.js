import { expect } from "@playwright/test";
import { postingModules } from "../src/shared/finPostings.js";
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
// The books of the demo: every module posts by itself, one loss stays in the
// failed list because its rule starts a year late, and it posts after the rule
// is put right through the approval.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => seedPostings(db, config),
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Postings",
  async (page, w) => {
    const root = page.locator(".postPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      figure = (name) => root.locator('[data-figure="' + name + '"] dd'),
      line = (module) => root.locator('[data-module="' + module + '"]'),
      failed = root.locator('[data-failed="SHM-0012"]'),
      tab = (name) =>
        root.locator(".deskTabs").getByRole("button", { name }).click();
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
          path: "audit-reports/fresh-ui/ERP-159/" + name + "-" + w + ".png",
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
    const read = async (path) =>
      (await (await page.request.get("/api/v1/fin/" + path)).json()).data;
    const open = async (q = "") => {
      await page.goto("about:blank");
      await page.goto("/#/finance/postings" + (q && "?q=" + q));
      await expect(page.locator("h1")).toHaveText("Postings");
      await expect(root.locator(".postFigures")).toBeVisible();
    };
    // Each figure of the match is the figure of the server.
    await as("lakshmi.v");
    await open();
    const match = await read(
      "postings/module-match?projectId=all&month=2026-12",
    );
    expect(match.rows.length).toBeGreaterThan(4);
    for (const r of match.rows) {
      await expect(line(r.module)).toContainText(postingModules[r.module]);
      await expect(line(r.module)).toContainText(cash(r.modulePaise));
      await expect(line(r.module)).toContainText(cash(r.booksPaise));
    }
    await expect(line("inv")).toContainText("Equal");
    const late = (await read("postings/failed")).rows.some(
      (r) => r.docNo === "SHM-0012",
    );
    if (late) await expect(line("shut")).toContainText("Not posted ₹7,400.00");
    await review("match");
    await line("shut").getByRole("button").click();
    await expect(dialog.locator('[data-paper="SHM-0012"]')).toContainText(
      late ? "The rule starts on 1 Jan 2027" : "Equal",
    );
    await review("papers", false);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // November: the salaries are equal, the hire bill waits for its party.
    await root.getByLabel("Month").selectOption("2026-11");
    await expect(line("pay")).toContainText("Equal");
    await expect(line("plant")).toContainText("Not posted ₹3,100.00");
    // Every event with its rule, by module.
    await tab("Coverage");
    const cover = await read("postings/coverage?projectId=all&month=2026-11");
    await expect(figure("Event types")).toHaveText(String(cover.counts.events));
    await expect(figure("Covered")).toHaveText(String(cover.counts.covered));
    await expect(root.locator("[data-event]")).toHaveCount(cover.rows.length);
    if (phone) await root.locator('[data-cover="inv"] .deskToggle').click();
    await expect(root.locator('[data-event="inv.grn.posted"]')).toContainText(
      "Covered",
    );
    await review("coverage", !phone);
    await tab("Rules");
    await expect(root.locator('[data-rule="inv.grn.posted"]')).toContainText(
      "Goods received, invoice not come",
    );
    await review("rules", !phone);
    await tab("Failed");
    await expect(root.locator('[data-failed="MHB-0001"]')).toContainText(
      "City Plant Hire is not in the partner master",
    );
    if (late) {
      await expect(failed).toContainText(
        "The rule starts on 1 Jan 2027. The paper is of 16 Dec 2026",
      );
      await expect(failed).toContainText("To put right: Accounts");
      await review("failed");
      // The first day of the rule is put right by a change request.
      await as("naveen.k");
      await page.goto("about:blank");
      await page.goto("/#/finance/posting-rules?id=shut.loss.valued");
      await expect(page.locator(".finMaster")).toContainText("1 Jan 2027");
      await button(page, "Change posting rule").first().click();
      await page.getByLabel("First day").fill("2026-04-01");
      await page.getByLabel("Reason").fill("The first day was one year late");
      await review("rule-form", !phone);
      await button(page, "Send for approval").click();
      await expect(page.locator(".finSent")).toContainText("Sent for approval");
      for (const user of ["lakshmi.v", "suresh.b"]) {
        await as(user);
        await page.goto("about:blank");
        await page.goto("/#/finance/posting-rules?id=shut.loss.valued");
        await button(page, "Approve").click();
        await expect(button(page, "Approve")).toHaveCount(0);
      }
      // The same paper again: one journal, with its number of the year.
      await as("naveen.k");
      await open("failed");
      await failed.getByRole("button").click();
      await expect(dialog.locator("[data-journal]")).toContainText("SHM-0012");
      await expect(dialog).toContainText("JV/26-27/");
      await expect(dialog).toContainText("560011");
      await expect(dialog).toContainText("₹7,400.00");
      await review("journal", false);
      await page.keyboard.press("Escape");
      await expect(root).toContainText("SHM-0012 is in the books as JV/26-27/");
      await expect(failed).toHaveCount(0);
      // The Accountant sees the match without the figures of the salaries.
      await tab("Module match");
      await expect(line("shut")).toContainText("Equal");
      await root.getByLabel("Month").selectOption("2026-11");
      await expect(line("pay")).toContainText("Hidden");
    }
    // A dry run writes nothing and says what would change.
    await as("lakshmi.v");
    await open("replay");
    await root.getByLabel("Event").selectOption("inv.grn.posted");
    await button(root, "Show what changes").click();
    await expect(root).toContainText(
      "Journals looked at: 2. Journals that change: 0",
    );
    await review("replay", !phone);
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const q of ["", "failed", "coverage", "rules"]) {
        await page.goto("about:blank");
        await page.goto("/#/finance/postings" + (q && "?q=" + q));
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(page.locator("h1")).toHaveText(say(language, "Postings"));
        await expect(root.locator(".accCard").first()).toBeVisible();
        await review(
          language === "te" && ["", "coverage"].includes(q)
            ? "telugu" + (q && "-" + q)
            : null,
          !phone || !q,
        );
      }
    }
    // A Project Manager has neither the page nor its figures.
    await as("ramesh.p");
    for (const path of ["postings/module-match", "postings/failed", "journals"])
      expect((await page.request.get("/api/v1/fin/" + path)).status()).toBe(
        403,
      );
  },
  420000,
);
