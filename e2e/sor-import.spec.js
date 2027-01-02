import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-20T04:30:00Z"),
  path = "/#/admin/schedule-of-rates",
  // 360 and 390 share one server: each width makes its own book.
  book = (w) => "TEST-" + w;
let code,
  now = clock;
test.use({ actionTimeout: 25000, screenshot: "only-on-failure", timezoneId: "Asia/Kolkata" });
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "A schedule of rates comes in from Excel",
  async (page, w) => {
    const root = page.locator(".sorPage"),
      button = (name) => root.getByRole("button", { name, exact: true }).first(),
      row = (item) => root.locator('.sorTable tr[data-code="' + item + '"]'),
      tile = (name) => root.locator('.sorTiles [data-tile="' + name + '"] dd'),
      kind = (name) => root.locator(".sorKinds").getByRole("button", { name }),
      phone = w < 768,
      faults = [];
    const open = async (who, to = path) => {
      now += 300000;
      await projectSession(page, who, () => code);
      await page.goto(to);
      await page.reload();
    };
    async function review(name) {
      for (const large of [true, false]) {
        await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        // Every fault of every view is told at the end, not only the first.
        for (const measure of [noOverflow, bigEnough, noCutText, designD]) await measure(page).catch((e) => faults.push(name + " " + e.message.replaceAll(/\s+/g, " ")));
      }
      await page.screenshot({ path: "audit-reports/fresh-ui/ERP-362/" + name + "-" + w + ".png", fullPage: true, style: "nav[aria-label=Main]{position:static!important}" });
    }
    // ---------- the roads book of the demo: 2025-26 against 2024-25 ----------
    await page.clock.setFixedTime(clock);
    await open("lakshmi.k");
    // On a phone it stands behind the three dots of the heading.
    if (phone) await root.locator(".pageHeader").getByRole("button", { name: "More", exact: true }).click();
    await button("Import from Excel").click();
    await expect(page.locator("h1")).toHaveText("Import a schedule");
    const demo = root.locator('[data-import="APRB-SSR-RB 2025-26"]');
    await expect(demo).toContainText("AP_SSR_2025-26_RB_demo.xlsx");
    await review("upload");
    await demo.getByRole("button").click();
    for (const [name, n] of [["Chapters", "6"], ["Items", "56"], ["Errors", "0"], ["Warnings", "2"]]) await expect(tile(name)).toHaveText(n);
    await expect(root.locator(".sorNote")).toContainText("Rows joined to the words above them: 14 · Cu.m → cum (21) · Sq.m → sqm (8)");
    await expect(row("5.02")).toContainText("₹11,703.90 per cum");
    await expect(row("8.08.1")).toContainText("as per actual");
    await review("preview");
    await root.locator(".deskTabs").getByRole("button", { name: "Compare", exact: true }).click();
    for (const name of ["New · 4", "Changed · 31", "Deleted · 1", "Unchanged · 20"]) await expect(kind(name)).toBeVisible();
    await expect(root.locator("[data-compare]")).toContainText("More than 10 %: 6");
    await expect(root.locator(".sorTable tbody tr").first()).toContainText("Up 14.20 %");
    await review("compare");
    await kind("Deleted · 1").click();
    await expect(row("2.07")).toContainText("₹164.55");
    await button("Sheets and columns").click();
    await expect(root.locator(".noteState").filter({ hasText: "Columns as in 2024-25" })).toBeVisible();
    if (phone) await expect(root).toContainText("Choose the sheets and their columns on a computer.");
    else {
      const sheet = root.locator('[data-sheet="Clearance and earth work"]');
      await expect(sheet.getByLabel("What Region 2 is")).toHaveValue("REGION");
      await expect(sheet.getByLabel("What Rate (Rs.) is")).toHaveValue("RATE");
    }
    await review("sheets");
    // ---------- a new book with faults in its file ----------
    const choose = async (file) => {
      await open("lakshmi.k", path + "/import");
      await root.getByLabel("Authority").selectOption("STATE-PWD-TS");
      await root.getByLabel("Discipline").selectOption("CIVIL");
      await root.getByLabel("Kind").selectOption("SSR");
      await root.getByLabel("Book code").fill(book(w));
      await root.getByLabel("Name of the book").fill("Book of the test " + w);
      await root.getByLabel("Year").fill("2026-27");
      await root.getByLabel("Effective from").fill("2026-06-01");
      await root.getByLabel("Region").fill("Telangana");
      await root.getByLabel("Excel file of the book").setInputFiles("tests/fixtures/sor/" + file);
      await button("Read the file").click();
    };
    await choose("faults.xlsx");
    await button("Preview").click();
    await expect(tile("Errors")).toHaveText("5");
    await expect(root.locator('[data-faults="Errors"]')).toContainText("The code stands twice");
    await review("errors");
    await root.getByLabel("P.Mt").selectOption("MT");
    await expect(tile("Errors")).toHaveText("4");
    await root.locator(".deskTabs").getByRole("button", { name: "Compare", exact: true }).click();
    await expect(button("Save draft edition")).toBeDisabled();
    // ---------- the corrected file goes to the draft and to its release ----------
    await choose("c-depth.xlsx");
    await button("Preview").click();
    await expect(tile("Errors")).toHaveText("0");
    await expect(row("5.1.3")).toContainText("Up to plinth, M25");
    await button("Compare").click();
    await expect(root).toContainText("This book has no released edition yet");
    await button("Save draft edition").click();
    await expect(button("Send for release")).toBeVisible();
    await button("Send for release").click();
    await expect(button("Send for release")).toBeHidden();
    await button("Open the book").click();
    await expect(page.locator("h1")).toHaveText("Book of the test " + w);
    await expect(root.locator(".sorHead")).toContainText("In approval");
    await button("About").click();
    await expect(root.locator(".sorAbout")).toContainText("c-depth.xlsx");
    await review("about");
    // ---------- who may not import has no way to it ----------
    await open("anil.m");
    await expect(root.locator('.sorBook[data-book="CPWD-DSR-CIV"]')).toBeVisible();
    await expect(root.getByRole("button", { name: "Import from Excel" })).toHaveCount(0);
    // ---------- the page in Telugu ----------
    if (w === 360 || w === 1280) {
      await open("lakshmi.k");
      await inTelugu(page);
      for (const [name, to] of [["telugu", "/import"], ["telugu-preview", null]]) {
        if (to) {
          await page.goto(path + to);
          await page.reload();
        } else await root.locator('[data-import="APRB-SSR-RB 2025-26"] button').click();
        await expect(page.locator("h1")).toHaveText(say("te", "Import a schedule"));
        await expect(root.locator(to ? ".sorImports" : ".sorTiles")).toBeVisible();
        await review(name);
      }
      // The next width starts in English again.
      await page.unroute("**/api/v1/auth/me");
    }
    expect(faults).toEqual([]);
  },
  300000,
);
