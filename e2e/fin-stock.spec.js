import { expect } from "@playwright/test";
import { seedFinStock } from "../seeds/demo/finStock.js";
import { seedPostings } from "../seeds/demo/postings.js";
import { cash } from "../src/shared/rupees.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Stock in the books of the demo on 18 Dec 2026: both projects equal to their stock
// accounts, the transfer on the road, the steel of MCC-03 beyond its limit and the cement
// within, the secured advance beside its steel, and the pipe with its value reduction.
const clock = Date.parse("2026-12-18T06:10:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    seedFinStock(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Stock in the books",
  async (page, w) => {
    const root = page.locator(".stockPage"),
      dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-178/" + name + "-" + w + ".png",
        ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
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
      read = async (path) => (await (await page.request.get("/api/v1/fin/stock/" + path)).json()).data,
      card = (id) => root.locator('[data-project="' + id + '"]'),
      table = (id, name, row) => card(id).locator('[data-table="' + name + '"] [data-row="' + row + '"]'),
      open = async (query = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/stock" + query);
        await expect(root).toBeVisible();
      },
      language = (l) =>
        page.evaluate(
          (l) => fetch("/api/v1/iam/me/language", { method: "PUT", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ language: l }) }),
          l,
        );
    // Every figure comes from the server.
    await as("naveen.k");
    const d = await read("valuation?projectId=all");
    await open();
    for (const p of d.projects) {
      await expect(card(p.id)).toHaveAttribute("data-net", String(p.netPaise));
      await expect(card(p.id).locator("[data-sum]")).toContainText(cash(p.netPaise));
      await expect(card(p.id).locator('[data-check="Stock at cost"]')).toHaveAttribute("data-state", "EQUAL");
      for (const s of p.stores) await expect(table(p.id, "stores", s.name)).toContainText(cash(s.costPaise));
    }
    await expect(table("LVR-A", "road", "STO-0001")).toContainText("₹2,42,000.00");
    await expect(card("NH44-B").locator('[data-check="Taken off for slow stock"]')).toContainText("₹9,840.00");
    await review("valuation");
    await button(table("NH44-B", "stores", "NH-44 main store"), "NH-44 main store").click();
    await expect(dialog.locator('[data-item="ITM-04107"]')).toContainText("₹39,360.00");
    await review("store", false);
    await button(dialog, "Close").first().click();
    // The day before the transfer.
    await root.getByLabel("Stock on").fill("2026-12-16");
    await expect(card("LVR-A").locator('[data-table="road"]')).toHaveCount(0);
    // The steel of the client's check.
    await button(root.locator(".deskTabs"), "Reconciliation").click();
    await expect(root.locator('[data-client="MCC-03"]')).toContainText("RA-18");
    const steel = table("LVR-A", "client", "Steel");
    for (const text of ["6,240.000 t", "6,402.240 t", "+2.60 %", "±2.00 %", "Beyond the limit", "37.440 t", "₹21,86,496.00", "₹58,400.00"]) await expect(steel).toContainText(text);
    await expect(table("LVR-A", "client", "Cement")).toContainText("−1.20 %");
    await expect(table("LVR-A", "client", "Cement")).toContainText("Within the limit");
    await expect(table("LVR-A", "stores", "ITM-00123")).toContainText("No norm is there for this use");
    await review("reconciliation");
    await button(table("LVR-A", "stores", "CEM-00019"), "Cement OPC 53 grade").click();
    await expect(dialog).toContainText("Lakeview · Yard 1");
    await review("works", false);
    await button(dialog, "Close").first().click();
    // The day stayed in the address.
    await button(root.locator(".deskTabs"), "Material at site").click();
    await expect(root.getByLabel("Stock on")).toHaveValue("2026-12-16");
    await open("?q=site");
    await expect(table("LVR-A", "works", "LVR-A.04.002 ITM-00125")).toContainText("04.02 TMT Fe550D in slabs");
    await expect(card("LVR-A").locator("[data-secured]")).toContainText("₹42,26,700.00");
    await expect(card("LVR-A").locator("[data-secured]")).toContainText("The materials in the stores cover less than the advance");
    await review("site");
    await button(root.locator(".deskTabs"), "Slow stock").click();
    await expect(table("NH44-B", "slow", "ITM-04107")).toContainText("₹39,360.00");
    await expect(table("LVR-A", "scrap", "ITM-00128")).toContainText("0.640 MT");
    await review("slow");
    for (const l of ["te", "hi"]) {
      await language(l);
      for (const q of ["", "site", "use", "slow"]) {
        await open(q && "?q=" + q);
        await expect(card("LVR-A")).toBeVisible();
        await review((q || "valuation") + "-" + l);
      }
    }
    await language("en");
    // A store keeper has no such page.
    await as("naresh.p");
    expect((await page.request.get("/api/v1/fin/stock/valuation")).status()).toBe(403);
  },
  400000,
);
