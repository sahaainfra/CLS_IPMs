import { expect } from "@playwright/test";
// First: it brings the modules of the server in their order.
import { button, people, reviewer, seedMoney } from "./payments-fixture";
import { withFinance } from "../src/server/modules/fin/index.js";
import { postWaiting } from "../src/server/modules/fin/engine.js";
import { markInStatement } from "../src/server/modules/fin/gst/moves.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedGstRules } from "../seeds/demo/gst.js";
import { coast, gstStory, lake, november26, road, south } from "../tests/helpers/gstStory.js";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
// GST of November 2026 with the figures of the prompt: the tiles and the working of
// both registrations, each credit with its word, the reverse charge, the ledgers and
// the rules. Lakshmi V confirms the month and Naveen K makes the challan.
const start = Date.parse("2026-12-18T07:30:00Z");
let passed = 0,
  mail;
const clock = { now: () => start + passed, pass: (ms) => (passed += ms) },
  who = people(() => mail);
usePersonalServer(
  (server) => {
    seedMoney(server);
    const { db, config } = server,
      deps = withFinance({ db, config, clock: () => start }),
      system = { companyId: "CLS", userId: "system" },
      s = store(deps, system);
    atomic(db, () => seedGstRules(deps, s));
    const made = november26(gstStory({ db, deps }));
    postWaiting(deps, system);
    const naveen = s.person("CLS:naveen.k"),
      paper = (id) => ({ type: "FIN_AP_DIRECT", id });
    atomic(db, () => {
      markInStatement(deps, naveen, { gstin: south, projects: [lake] }, "2026-11", [paper(made.good)]);
      markInStatement(deps, naveen, { gstin: coast, projects: [road] }, "2026-11", [paper(made.there)]);
    });
  },
  clock.now,
  (m) => {
    mail = m.code ?? mail;
  },
);
everySize(
  "GST ledgers",
  async (page, w) => {
    const root = page.locator(".gstPage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      wide = w >= 900,
      review = reviewer(page, w, "ERP-173"),
      tile = (name) => root.locator('[data-figure="' + name + '"] dd'),
      read = async (path) => {
        const res = await page.request.get("/api/v1/fin/gst/" + path);
        expect(res.ok()).toBe(true);
        return (await res.json()).data;
      },
      tab = async (name) => {
        await button(root, name).first().click();
        await expect(root.getByRole("status").filter({ hasText: "Loading" })).toHaveCount(0);
      };
    await page.clock.setFixedTime(clock.now());
    await who.as(page, "naveen.k");
    await page.goto("about:blank");
    await page.goto("/#/finance/gst");
    await expect(root).toBeVisible();

    // November of Telangana: the page says what the server says, and the server what the prompt says.
    const d = await read("working?month=2026-11&gstin=" + south);
    await expect(tile("Output")).toHaveText("₹72,95,400.00");
    await expect(tile("ITC eligible")).toHaveText("₹48,62,310.00");
    await expect(tile("Held")).toHaveText("₹6,43,500.00");
    await expect(root.locator('[data-figure="Held"]')).toContainText("GCA/1187");
    await expect(tile("Blocked")).toHaveText("₹26,400.00");
    await expect(root.locator('[data-figure="Blocked"]')).toContainText("Food and refreshments");
    await expect(tile("RCM")).toHaveText("₹64,800.00");
    await expect(tile("Cash to pay")).toHaveText("₹24,97,890.00");
    expect([d.tiles.cashPaise, d.due.on]).toEqual([249789000, "2026-12-20"]);
    await expect(root.locator('[data-figure="Cash to pay"]')).toContainText("20 Dec 2026");
    await expect(root.locator('li[data-gstin="all"]')).toContainText("₹40,21,440.00");
    await expect(root.getByText("Confirm with tax adviser").first()).toBeVisible();
    if (phone) await expect(root.locator("[data-line]")).toHaveCount(0);
    else {
      await expect(root.locator('[data-line="tax"]')).toContainText("₹24,33,090.00");
      await expect(root.locator('[data-line="pay"]')).toContainText("₹24,97,890.00");
    }
    await review("working");

    // The other registration.
    await root.getByLabel("GST registration", { exact: true }).selectOption(coast);
    await expect(tile("Output")).toHaveText("₹46,44,000.00");
    await expect(tile("Cash to pay")).toHaveText("₹15,23,550.00");
    await root.getByLabel("GST registration", { exact: true }).selectOption(south);
    await expect(tile("Output")).toHaveText("₹72,95,400.00");

    // Each credit with its word. Their sums are the tiles.
    await tab("ITC");
    const itc = await read("itc?month=2026-11&gstin=" + south);
    await expect(tile("Eligible")).toHaveText(cash(d.tiles.eligiblePaise));
    await expect(tile("Held")).toHaveText(cash(itc.words.HELD.totalPaise));
    const held = root.locator('[data-invoice="GCA/1187"]');
    await expect(held).toContainText("Held");
    await expect(held).toContainText("Not in GSTR-2B");
    await expect(root.locator('[data-invoice="MESS/11"]')).toContainText("Blocked");
    await expect(root.locator('[data-invoice="SRL/77"]')).toContainText("Input of reverse charge");
    await expect(root.locator('[data-invoice="SKA/88"]')).toContainText("In GSTR-2B");
    await review("itc");
    await button(held, "Claim with a reason").click();
    await expect(dialog.getByLabel("Reason")).toBeVisible();
    await expect(button(dialog, "Send for approval")).toBeVisible();
    await page.keyboard.press("Escape");
    await root.getByLabel("Word", { exact: true }).selectOption("HELD");
    await expect(root.locator("[data-invoice]")).toHaveCount(1);
    await root.getByLabel("Word", { exact: true }).selectOption("ELIGIBLE");
    await button(root.locator('[data-invoice="SKA/88"]'), "It is not in GSTR-2B").click();
    await expect(button(dialog, "It is not in GSTR-2B")).toBeVisible();
    await page.keyboard.press("Escape");

    await tab("Reverse charge");
    await expect(root.locator('[data-invoice="SRL/77"]')).toContainText("₹64,800.00");
    await expect(root.locator('[data-invoice="SRL/77"]')).toContainText("RCI/");
    await review("reverse-charge");

    await tab("Ledgers");
    await expect(root.getByText("Equal to the books")).toBeVisible();
    await expect(root.locator('[data-line="closing"]').first()).toContainText("₹0.00");
    await review("ledgers");

    await tab("Rules");
    await expect(root.locator('[data-rule="DUE_DAY"]')).toContainText("20");
    await expect(root.locator('[data-rule="INTEREST_BP"]')).toContainText("18 %");
    await expect(root.locator('[data-rule="RCM_HEADS"]')).toContainText("Goods transport");
    await expect(root.locator('[data-rule="BLOCKED"]')).toContainText("Food and refreshments");
    await review("rules");
    await button(root.locator('[data-rule="DUE_DAY"]'), "Propose a change").click();
    await expect(dialog.getByLabel("Value")).toHaveValue("20");
    await page.keyboard.press("Escape");

    if (!phone) {
      // Lakshmi V confirms November of Andhra Pradesh, and the challan comes from Naveen K.
      await who.as(page, "lakshmi.v");
      await page.goto("/#/finance/gst?id=" + coast + ".2026-11");
      await expect(tile("Cash to pay")).toHaveText("₹15,23,550.00");
      await button(page, "Confirm the month").first().click();
      await expect(dialog).toContainText("₹15,23,550.00");
      await button(dialog, "Confirm").click();
      await expect(dialog).toHaveCount(0);
      await expect(root.getByText(/^Confirmed by Lakshmi V/)).toBeVisible();
      await who.as(page, "naveen.k");
      await page.goto("/#/finance/gst?id=" + coast + ".2026-11");
      await button(page, "Challan").first().click();
      await dialog.getByLabel("CPIN of the portal (14 digits)").fill("26123700012345");
      await button(dialog, "Save the challan").click();
      await expect(dialog).toHaveCount(0);
      const challan = root.locator("[data-challan]");
      await expect(challan).toContainText("CPIN 26123700012345");
      await expect(challan).toContainText("₹15,23,550.00");
      await expect(button(challan, "Record the payment")).toHaveCount(0);
      await review("challan");
      await who.as(page, "lakshmi.v");
      await page.goto("/#/finance/gst?id=" + coast + ".2026-11");
      await button(challan, "Record the payment").click();
      await dialog.getByLabel("CIN of the bank").fill("HDFC26123700012345");
      await button(dialog, "Record the payment").click();
      await expect(dialog).toHaveCount(0);
      await expect(challan).toContainText("Paid");
      await expect(tile("Cash to pay")).toHaveText("₹0.00");
    }

    // The same pages in each language.
    await who.as(page, "naveen.k");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const q of ["", "itc", "rcm", "ledgers", "rules"]) {
        await page.goto("about:blank");
        await page.goto("/#/finance/gst" + (q && "?q=" + q));
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(page.locator("h1")).toHaveText(say(language, "GST ledgers"));
        await expect(root.locator(".accCard").first()).toBeVisible();
        await review(language === "te" && ["", "itc"].includes(q) ? "telugu" + (q && "-" + q) : null);
      }
    }
  },
  600000,
);
