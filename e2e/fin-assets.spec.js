import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedAssets } from "../seeds/demo/assets.js";
import { seedBooks } from "../seeds/demo/books.js";
import { seedCentres } from "../seeds/demo/centres.js";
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
// Fixed assets: the register beside the books, a machine with its two values and
// its papers, the depreciation of November, what each machine earned, the tax
// block with both books, a sale that Lakshmi V and Suresh B approve, and the tag.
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
    seedCentres(db, config);
    seedBooks(db, config);
    seedAssets(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Fixed assets, depreciation, machine return and tax blocks",
  async (page, w) => {
    const root = page.locator(".assetPage"),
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
          content: ".assetPage .phoneAction,dialog .phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-179/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style: "nav[aria-label=Main],.phoneAction{position:static!important}",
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
    const get = (path) => page.request.get("/api/v1/fin/assets" + path),
      read = async (path) => (await (await get(path)).json()).data,
      open = async (q = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/assets?project=all" + q);
        await expect(root).toBeVisible();
      };

    // ---------- the register: every figure is the figure of the server ----------
    await as("lakshmi.v");
    const d = await read(""),
      named = (name) => d.rows.find((r) => r.name.includes(name));
    await open();
    await expect(root.locator('[data-figure="Cost"] dd')).toHaveText(cash(d.totals.costPaise));
    await expect(root.locator('[data-figure="Value in the books"] dd')).toHaveText(cash(d.totals.bookPaise));
    await expect(root.locator('[data-figure="Tax blocks, opening"] dd')).toHaveText(cash(18400000000));
    for (const r of d.rows) {
      const line = root.locator('[data-asset="' + r.number + '"]');
      await expect(line).toContainText(r.name);
      await expect(line).toContainText(cash(r.costPaise));
      await expect(line).toContainText(cash(r.bookPaise));
      if (r.machine) await expect(line).toContainText(r.machine.code);
      if (wide && r.taxPaise != null) await expect(line).toContainText(cash(r.taxPaise));
    }
    await expect(root.locator("[data-open-rates]")).toContainText("the accountant confirms");
    for (const b of d.books) {
      const line = root.locator('[data-account="' + b.account + '"]');
      await expect(line).toContainText(cash(b.booksPaise));
      await expect(line).toContainText("Equal");
    }
    await review("register");

    // ---------- the excavator ----------
    const ex = named("Excavator");
    await root.locator('[data-asset="' + ex.number + '"]').getByRole("button").click();
    const one = await read("/" + ex.id);
    await expect(root.locator('[data-values] [data-fact="Value in the books"] dd')).toHaveText(cash(618000000));
    await expect(root.locator('[data-values] [data-fact="Value for tax"] dd')).toContainText(cash(one.tax.closingPaise));
    await expect(root.locator("[data-wear]")).toContainText(one.wear[0].journal);
    await expect(root.locator("[data-wear]")).toContainText(cash(one.wear[0].paise));
    await expect(root.locator(".assetTag")).toContainText(ex.number);
    for (const p of one.machinePapers)
      await expect(root.locator('[data-machine-papers] [data-fact="' + p.label + '"]')).toBeVisible();
    await review("excavator");
    // The pump that was sold shows its loss.
    await open("&id=" + named("CP-0002").id);
    await root.locator('[data-paper="OUT"]').getByRole("button").click();
    await expect(dialog.locator('[data-fact="Money before GST"] dd')).toHaveText(cash(65000000));
    await expect(dialog.locator('[data-fact="Result"] dd')).toContainText(cash(-16240000));
    await expect(dialog.locator('[data-fact="Result"] dd')).toContainText("Loss");
    await review("sale", false);
    await page.keyboard.press("Escape");

    // ---------- the month, the return and the two books ----------
    await open("&q=month");
    const month = await read("/depreciation");
    await expect(root.locator('[data-figure="Depreciation"] dd')).toHaveText(cash(month.totalPaise));
    await expect(root).toContainText("Confirmed by Lakshmi V, 18 Dec 2026");
    for (const r of month.rows)
      await expect(root.locator('[data-wear="' + r.reference + '"]')).toContainText(cash(r.paise));
    await review("month");
    await open("&q=return");
    const back = await read("/machine-return");
    for (const r of back.rows) {
      const card = root.locator('[data-return="' + r.machine.code + '"]');
      await expect(card.locator('[data-fact="Hire earned"] dd')).toContainText(cash(r.earnedPaise));
      await expect(card.locator('[data-fact="Depreciation"] dd')).toContainText(cash(r.depreciationPaise));
      await expect(card.locator('[data-fact="Result"] dd')).toContainText(cash(r.resultPaise));
    }
    await expect(root.locator('[data-return="EQ-00022"]')).toContainText("No asset is linked");
    await review("return");
    await open("&q=tax");
    const tax = await read("/tax"),
      [b] = tax.blocks,
      block = root.locator('[data-block="' + b.block + '"]');
    await expect(block.locator('[data-fact="Opening value"] dd')).toHaveText(cash(18400000000));
    await expect(block.locator('[data-fact="Additions of the year"] dd')).toContainText(cash(960000000));
    await expect(block.locator('[data-fact="Additions of the year"] dd')).toContainText("at 7.50 %");
    await expect(block.locator('[data-fact="Money received"] dd')).toHaveText(cash(65000000));
    await expect(block.locator('[data-fact="Depreciation"] dd')).toHaveText(cash(2822250000));
    await expect(root.locator('[data-class="CRANES"]')).toContainText("Demo rate, the accountant confirms");
    await review("tax");
    await root.getByRole("combobox", { name: "Register by" }).selectOption("machine");
    for (const r of b.rows)
      await expect(block.locator('[data-tax="' + r.number + '"]')).toContainText(cash(r.depreciationPaise));
    await expect(block.locator("[data-rest]")).toContainText(cash(b.rest.closingPaise));
    await review("machines");

    if (w < 700) {
      // ---------- at the machine, with the phone ----------
      await as("ramya.k");
      await open("&id=" + named("Tower crane").id);
      await button(page, "Check at the machine").click();
      await dialog.getByLabel("Note").fill("At tower A");
      await review("check", false);
      await button(dialog, "Save").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.locator("[data-checks]")).toContainText("At tower A");
    } else {
      // ---------- a sale, from the paper to the books ----------
      await as("naveen.k");
      await open();
      await button(page, "New asset").click();
      await expect(dialog.getByLabel("Name")).toBeVisible();
      const [cost] = (await read("/choices")).sources;
      await dialog.getByLabel("Find a bill, a receipt or a party").fill(cost.sourceNo);
      const pick = dialog.getByLabel("Add a cost of the books");
      await expect(pick.locator("option").nth(1)).toContainText(cost.sourceNo);
      await pick.selectOption(cost.id);
      await expect(dialog.locator('[data-cost="' + cost.sourceNo + '"]')).toBeVisible();
      await review("form", false);
      await page.keyboard.press("Escape");
      const mixers = d.rows.filter((r) => r.name === "Transit mixer" && r.state === "ACTIVE"),
        mixer = mixers[w < 1024 ? 0 : 1];
      await open("&id=" + mixer.id);
      if ((await read("/" + mixer.id)).can.paper) {
        await button(page, "Sell, scrap or lost").click();
        await dialog.getByLabel("Date").fill("2026-12-10");
        await dialog.getByLabel("Money before GST (₹)").fill("4000000");
        await dialog.getByLabel("Who pays").selectOption("KEH");
        await dialog.getByLabel("GST code").selectOption("GST18");
        await dialog.getByLabel("Reason").fill("The maker took it back after the trial");
        await review("sell", false);
        await button(dialog, "Send for approval").click();
        await expect(dialog).toHaveCount(0);
        await expect(root.locator("[data-waits]")).toContainText(cash(400000000));
        await review("waits");
        for (const who of ["lakshmi.v", "suresh.b"]) {
          await as(who);
          await open("&id=" + mixer.id);
          await root.getByRole("button", { name: "Approve", exact: true }).first().click();
          const sure = page.getByRole("dialog").getByRole("button", { name: /^Approve/ });
          if (await sure.count()) await sure.last().click();
          await expect(root.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
        }
        const sold = await read("/" + mixer.id);
        expect(sold.state).toBe("CLOSED");
        expect(sold.papers[0].resultPaise).toBe(400000000 - sold.papers[0].bookPaise);
        await expect(root.locator(".assetHead")).toContainText("Closed");
        for (const x of (await read("")).books) expect(x.equal).toBe(true);
      }
    }
    // The page of the machine shows its asset.
    await as("lakshmi.v");

    // ---------- the languages ----------
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const [q, name] of [["", "register"], ["&q=month", "month"], ["&q=return", "return"], ["&q=tax", "tax"], ["&id=" + ex.id, "asset"]]) {
        await open(q);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(page.locator("h1")).toHaveText(say(language, "Fixed assets"));
        await expect(root.locator(".accCard").first()).toBeVisible();
        await review(language === "te" && [360, 1280].includes(w) ? "telugu-" + name : null);
      }
    }
    // A Project Manager has no right to the register.
    await as("ramesh.p");
    for (const path of ["", "/machine-return", "/depreciation", "/tax"])
      expect((await get(path)).status()).toBe(403);
  },
  480000,
);
