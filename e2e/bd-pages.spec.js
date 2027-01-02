import { expect, test } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { bigEnough, everySize, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The pages 11 to 17 of Tenders: dashboard, register, record, new tender, go or no-go and
// calendar, on 20 Dec 2026 at ten in the morning.
const clock = Date.parse("2026-12-20T04:30:00Z");
let code,
  now = clock,
  // Tenders that an earlier width of this test has made on the same server.
  made = 0;
test.use({ actionTimeout: 25000, timezoneId: "Asia/Kolkata" });
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Tenders: dashboard, register, a tender, its decision, the calendar and a new one",
  async (page, w) => {
    const root = page.locator(".tdrPage"),
      card = (name) => root.locator('[data-card="' + name + '"]'),
      row = (ref) => root.locator('[data-tender="' + ref + '"]'),
      tab = (name) => page.locator(".deskTabs").getByRole("button", { name, exact: true }).click(),
      as = async (who) => {
        now += 300000;
        await projectSession(page, who, () => code);
      },
      open = async (path, title) => {
        await page.goto("about:blank");
        await page.goto("/#" + path);
        await expect(page.locator("h1")).toHaveText(title);
        await expect(root.getByText("Loading…")).toHaveCount(0);
      },
      // On a phone the parts of a page start folded.
      unfold = async () => {
        const closed = root.locator('.deskToggle[aria-expanded="false"]');
        for (let n = await closed.count(); n > 0; n--) {
          await closed.first().click();
          await expect(closed).toHaveCount(n - 1);
        }
      };
    await page.clock.setFixedTime(clock);
    async function review(name) {
      for (const large of [true, false]) {
        await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-359/" + name + "-" + w + ".png",
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      });
    }
    await as("kavitha.j");
    await open("/bd/tender-dashboard", "Tender dashboard");
    await expect(root.locator('[data-tile="open"] strong')).toHaveText(String(5 + made));
    await expect(root.locator('[data-tile="due"]')).toContainText("TDR-0021 · 23 Dec 2026, 3:00 PM");
    await expect(root.locator('[data-stage="IN_APPROVAL"]')).toContainText("₹151.20 Cr");
    await expect(root.locator('[data-stage="COSTING"]')).toContainText("₹24.86 Cr");
    await unfold();
    await expect(card("library")).toContainText("2025-26 waiting");
    await review("dashboard");
    // From the figure to the list behind it.
    await root.locator('[data-tile="due"]').click();
    await expect(page.locator("h1")).toHaveText("Tender register");
    await expect(root.locator("[data-tender]")).toHaveCount(1);
    await expect(row("TDR-0021")).toContainText("Preparing the bid");
    await expect(row("TDR-0021")).toContainText("23 Dec 2026, 3:00 PM");
    await expect(row("TDR-0021")).toContainText("76 h left");
    await expect(row("TDR-0021")).toContainText("No costing yet");
    await open("/bd/tenders", "Tender register");
    await expect(root.locator("[data-tender]")).toHaveCount(5 + made);
    await expect(row("TDR-0027")).toContainText("CPWD-DSR-CIV 2023");
    await review("register");
    await root.getByRole("searchbox").fill("kurnool");
    await expect(root.locator("[data-tender]")).toHaveCount(2);
    await expect(page).toHaveURL(/search=kurnool/);
    // The address brings the same list back.
    await page.reload();
    await expect(root.locator("[data-tender]")).toHaveCount(2);
    await open("/bd/tenders?status=all&sort=cost", "Tender register");
    await expect(root.locator("[data-tender]")).toHaveCount(9 + made);
    await expect(row("TDR-0015")).toContainText("No bid");
    for (const format of ["Excel", "PDF"]) {
      const wait = page.waitForEvent("download");
      await root.locator(".downloads").getByRole("button", { name: format }).click();
      expect((await wait).suggestedFilename()).toBe("bd-tenders-2026-12-20-all." + (format === "PDF" ? "pdf" : "xlsx"));
    }
    // One tender and its tabs.
    await row("TDR-0021").getByRole("button").click();
    await expect(page.locator("h1")).toHaveText("TDR-0021");
    await expect(root.locator('.tdrWay [aria-current="step"]')).toHaveText("Preparing the bid");
    await expect(root.locator('[data-ready="DEPOSITS"]')).toContainText("EMD and tender fee are paid");
    await expect(root.locator('[data-ready="GO"]')).toHaveCount(0);
    await expect(card("facts")).toContainText("23 Dec 2026, 3:00 PM");
    await unfold();
    await review("tender");
    for (const [name, part, words] of [
      ["Eligibility", "eligibility", "₹412,00,00,000.00"],
      ["Documents", "documents", "NIT"],
      ["Corrigenda", "addenda", "Corrigendum 2"],
      ["Queries", "queries", "S-104 R2"],
      ["Tasks", "tasks", "Finish rates for Towers C and D"],
      ["Approvals", "approvals", "EMD-0031"],
      ["Related", "bid", "SUB-0021"],
    ]) {
      await tab(name);
      await unfold();
      await expect(card(part)).toContainText(words);
      if (["Eligibility", "Approvals", "Related"].includes(name)) await review("tender-" + name.toLowerCase());
    }
    await tab("Go or no-go");
    await card("decision").getByRole("button", { name: /Go/ }).last().click();
    await expect(card("score")).toContainText("73 of 100");
    await expect(root.locator("[data-score]")).toHaveCount(5);
    await unfold();
    await review("decision");
    await open("/bd/bid-decisions", "Go or no-go");
    await expect(root.locator("[data-decision]").first()).toBeVisible();
    await review("decisions");
    // The calendar: a month, or a list by day on a phone.
    await open("/bd/tender-calendar?from=2026-12-01", "Tender calendar");
    await expect(root.locator('[data-day="2026-12-23"]')).toContainText("TDR-0021");
    await expect(root.locator('[data-day="2026-12-23"]')).toContainText("3:00 PM");
    await review("calendar");
    await root.getByRole("button", { name: "Next month" }).click();
    await expect(page).toHaveURL(/from=2027-01-01/);
    await expect(root.locator('[data-day="2027-01-06"]')).toContainText("TDR-0027");
    // A new tender from its NIT.
    await open("/bd/tender/new", "New tender");
    await root.getByLabel(/^Client/).selectOption("OTHER");
    await root.getByLabel("Name of the client").fill("Town council " + w);
    await root.getByLabel("NIT number").fill("NIT/TANK/" + w);
    await root.getByLabel("Tender portal").selectOption({ label: "CPPP" });
    await root.getByLabel("Name of work").fill("Water tank and pump room, ward " + w);
    await root.getByLabel("City for the cost index").fill("Bhopal");
    await root.getByLabel("Bid type").selectOption({ label: "Item rate" });
    await root.locator(".tdrKinds label").first().click();
    await root.getByLabel("Estimated cost").fill("52400000");
    await expect(card("money")).toContainText("Five crore twenty-four lakh rupees");
    await root.getByLabel("Published").fill("2026-12-18");
    await root.getByLabel("Pre-bid meeting").fill("2027-06-10T11:00");
    await root.getByLabel("Bids close").fill("2027-06-08T15:00");
    await unfold();
    await root.getByRole("button", { name: "Add a schedule" }).click();
    const book = root.locator('[data-book="0"]');
    await book.getByLabel("Schedule of rates").selectOption({ index: 1 });
    await expect(book.getByLabel("Year of the edition")).not.toHaveValue("");
    await book.getByLabel("Cost index in %").fill("112");
    await review("new");
    // The order of the dates is checked by the server, and nothing is lost.
    await root.getByRole("button", { name: "Save the tender" }).click();
    await expect(root.getByRole("alert")).toHaveText("Check the order of the dates");
    await root.getByLabel("Bids close").fill("2027-06-20T15:00");
    await root.getByRole("button", { name: "Save the tender" }).click();
    await expect(page.locator("h1")).toHaveText(/^TDR-\d{4}$/);
    made++;
    await expect(card("facts")).toContainText("20 Jun 2027, 3:00 PM");
    await expect(card("facts")).toContainText("₹5,24,00,000.00");
    await expect(root.locator('[data-ready="TENDER"]')).toBeVisible();
    for (const [language, words] of [["te", "టెండర్ రిజిస్టర్"], ["hi", "टेंडर रजिस्टर"], ["en", "Tender register"]]) {
      const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await open("/bd/tenders", words);
      await review("register-" + language);
      await open("/bd/tender-dashboard", say(language, "Tender dashboard"));
      await review("dashboard-" + language);
    }
    // A site engineer has no tenders.
    await as("kiran.j");
    for (const path of ["tenders", "tender-reports/dashboard", "decisions", "tender-calendar"]) expect((await page.request.get("/api/v1/bd/" + path)).status()).toBe(403);
  },
  400000,
  // The wrong order of the dates is refused on purpose.
  ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"],
);
