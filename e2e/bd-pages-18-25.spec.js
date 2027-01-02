import { expect, test } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { bigEnough, everySize, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The pages 18 to 25 of Tenders: credentials, EMD and fees, the bid, its opening, the
// competitors and the awards, on 20 Dec 2026 at ten in the morning.
const clock = Date.parse("2026-12-20T04:30:00Z");
let code,
  now = clock;
test.use({ actionTimeout: 25000, timezoneId: "Asia/Kolkata" });
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Tenders: credentials, EMD, bids, openings, competitors and awards",
  async (page, w) => {
    const root = page.locator(".tdrPage"),
      card = (name) => root.locator('[data-card="' + name + '"]'),
      entry = (ref) => root.locator('[data-entry="' + ref + '"]'),
      dialog = page.locator("dialog[open]"),
      as = async (who) => {
        now += 300000;
        await projectSession(page, who, () => code);
      },
      open = async (path, title) => {
        await page.goto("about:blank");
        await page.goto("/#" + path);
        await expect(page.locator("h1")).toHaveText(title);
        await expect(root.getByText("Loading…")).toHaveCount(0);
      };
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        if (full) await designD(page);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-360/" + name + "-" + w + ".png",
        fullPage: full,
        style: "nav[aria-label=Main]{position:static!important}",
      });
    }
    // The Tender Executive reads the end of the number only.
    await as("naveen.r");
    await open("/bd/emd", "EMD and tender fees");
    await expect(entry("EMD-0027")).toContainText("••••8821");
    await expect(entry("EMD-0027")).not.toContainText("BG-HDFC");
    await expect(entry("EMD-0027")).toContainText("28 Feb 2027");
    await expect(entry("EMD-0027")).toContainText("₹88,40,000.00");
    await expect(card("ageing").locator("[data-bucket]")).toHaveCount(4);
    await review("emd");
    await root.getByRole("searchbox").fill("lakeview");
    await expect(root.locator("[data-entry]")).toHaveCount(2);
    await expect(page).toHaveURL(/search=lakeview/);
    await page.reload();
    await expect(root.locator("[data-entry]")).toHaveCount(2);
    await entry("EMD-0031").getByRole("button").click();
    await expect(page.locator("h1")).toHaveText("EMD-0031");
    await expect(root.locator(".steps [aria-current]")).toContainText("Requested");
    await review("emd-waiting");
    // A new credential: saved, its paper added, sent.
    await open("/bd/credentials", "Credentials");
    await expect(entry("CR-0004")).toContainText("₹96,00,00,000.00");
    await expect(entry("CR-0004")).toContainText(/Used in tenders\s*1/);
    await review("credentials");
    await page.getByRole("button", { name: "New credential" }).click();
    await dialog.getByLabel("Kind").selectOption({ label: "Registration" });
    await dialog.getByLabel("Name of the credential").fill("Class I registration " + w);
    await dialog.getByLabel("Issuer").fill("Public Works Department");
    await dialog.getByLabel("Date of the paper").fill("2024-01-15");
    await dialog.getByLabel("Valid until").fill("2023-01-15");
    await review("credential-form", false);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Check the order of the dates");
    await dialog.getByLabel("Valid until").fill("2027-01-14");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("h1")).toHaveText(/^CR-\d{4}$/);
    await expect(card("credential")).toContainText("14 Jan 2027 Ends soon");
    await card("files")
      .locator('input[type="file"]')
      .last()
      .setInputFiles({ name: "registration.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF") });
    await expect(card("files").getByRole("link", { name: "registration.pdf" })).toBeVisible();
    await review("credential");
    await card("credential").getByRole("button", { name: "Send for approval" }).click();
    await dialog.getByRole("button", { name: "Send for approval" }).click();
    await expect(page.locator(".pageHeader")).toContainText("In approval");
    await expect(card("files").locator('input[type="file"]')).toHaveCount(0);
    // The Tender Manager: the bids, the opening, the firms and the awards.
    await as("kavitha.j");
    await open("/bd/submission", "Bid submission");
    await expect(entry("SUB-0021")).toContainText("3 of 6");
    await review("submission");
    await entry("SUB-0021").getByRole("button").click();
    await expect(page.locator("h1")).toHaveText("SUB-0021");
    await review("submission-record");
    await open("/bd/bid-results", "Bid opening results");
    await expect(entry("TDR-0018")).toContainText("₹85,95,00,000.00");
    await review("bid-results");
    await entry("TDR-0018").getByRole("button").click();
    await expect(root.locator("[data-entry]")).toHaveCount(5);
    await expect(entry("Nallamala Roads")).toContainText("Did not qualify");
    await review("bid-result");
    await open("/bd/competitors", "Competitors");
    await expect(root.locator("[data-entry]")).toHaveCount(4);
    await expect(entry("Deccan Bridgeways")).toContainText("1.58 %");
    await review("competitors");
    await root.getByLabel("From").fill("2026-12-01");
    await expect(page).toHaveURL(/from=2026-12-01/);
    await root.getByLabel("From").fill("");
    await root.getByLabel("Region").selectOption({ label: "Madhya Pradesh" });
    await expect(root.locator("[data-entry]")).toHaveCount(1);
    await open("/bd/competitors", "Competitors");
    await entry("Krishna Valley Infra").getByRole("button").click();
    await expect(root.locator("[data-entry]")).toHaveCount(3);
    await review("competitor");
    await open("/bd/awards", "Awards and losses");
    await expect(root.locator("[data-entry]")).toHaveCount(4);
    await expect(entry("AW-0005")).toContainText("Set up · WGL-LIB");
    await expect(entry("TDR-0019")).toContainText("Krishna Valley Infra");
    await review("awards");
    await root.locator(".deskTabs").getByRole("button", { name: /^Waiting/ }).click();
    await expect(root.locator("[data-entry]")).toHaveCount(1);
    await entry("AW-0006").getByRole("button").click();
    await expect(card("award")).toContainText("NHAI/PIU-KNL/LOA/2026/112");
    await review("award");
    // Accounts reads the whole number and enters the refund, once.
    await as("lakshmi.v");
    await open("/bd/emd", "EMD and tender fees");
    await expect(entry("EMD-0027")).toContainText("BG-HDFC-0458821");
    await entry("EMD-0027").getByRole("button").click();
    await expect(page.locator("h1")).toHaveText("EMD-0027");
    if (w !== 390) {
      await expect(card("payment")).toContainText("70 days left");
      await root.getByRole("button", { name: "Refund or other end" }).click();
      await expect(dialog.getByLabel("Kept as security deposit")).toBeDisabled();
      await review("settle", false);
      await dialog.getByLabel("Refunded").check();
      await dialog.getByRole("button", { name: "Save" }).click();
      await expect(dialog).toHaveCount(0);
    }
    await expect(page.locator(".pageHeader")).toContainText("Refunded");
    await expect(root.getByRole("button", { name: "Refund or other end" })).toHaveCount(0);
    await review("emd-record");
    await as("naveen.r");
    for (const [language, rest] of [["te", true], ["hi", true], ["en", false]]) {
      const res = await page.request.put("/api/v1/iam/me/language", { headers: { "Idempotency-Key": crypto.randomUUID() }, data: { language } });
      expect(res.ok()).toBeTruthy();
      if (!rest) break;
      for (const [path, title, name] of [["/bd/emd", "EMD and tender fees", "emd"], ["/bd/credentials", "Credentials", "credentials"], ["/bd/awards", "Awards and losses", "awards"]]) {
        await open(path, say(language, title));
        await review(name + "-" + language);
      }
    }
    // A site engineer has nothing of this.
    await as("kiran.j");
    for (const path of ["emd", "emd/ageing", "credentials", "submissions", "bid-results", "competitors", "awards"]) expect((await page.request.get("/api/v1/bd/" + path)).status()).toBe(403);
  },
  400000,
  // The wrong order of the dates is refused on purpose.
  ["Failed to load resource: the server responded with a status of 422 (Unprocessable Entity)"],
);
