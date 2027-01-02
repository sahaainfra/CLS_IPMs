import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-20T04:30:00Z"),
  path = "/#/admin/rate-library",
  bhopal = path + "?category=" + encodeURIComponent("CITY|MP|Bhopal"),
  // 360 and 390 share one server: each width copies to a city of its own.
  cities = { 360: "Indore", 390: "Ujjain", 768: "Indore", 1280: "Indore" };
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
  "Basic rates by place, a copy to another city, a market survey, lead and lift",
  async (page, w) => {
    const root = page.locator(".sorPage"),
      dialog = page.locator("dialog[open]"),
      header = page.locator(".pageHeader").first(),
      row = (c) => root.locator('.basicTable tr[data-rate="' + c + '"]'),
      city = cities[w],
      faults = [];
    const open = async (who, to) => {
      now += 300000;
      await projectSession(page, who, () => code);
      await page.goto(to);
      await page.reload();
    };
    // An action of the heading, in its menu where the width has no room for it.
    const press = async (name) => {
      const button = header.getByRole("button", { name, exact: true });
      if (!(await button.first().isVisible())) await header.getByRole("button", { name: "More", exact: true }).click();
      await button.first().click();
    };
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        for (const measure of [noOverflow, bigEnough, noCutText, designD])
          await measure(page).catch((e) => faults.push(name + " " + e.message.replaceAll(/\s+/g, " ")));
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-363/" + name + "-" + w + ".png",
        ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
      });
    }
    await page.clock.setFixedTime(clock);
    await open("lakshmi.k", path);
    // The rates of the projects stay, with the switch to a place.
    const place = page.getByLabel("Place", { exact: true });
    await expect(page.locator("h1")).toHaveText("Resource Rate Library");
    await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
    await review("library");
    // On a phone the switch stands in the menu of the heading.
    if (!(await place.isVisible())) await header.getByRole("button", { name: "More", exact: true }).click();
    await expect(place.locator("option", { hasText: "Bhopal" })).toHaveCount(1);
    await place.selectOption({ label: "Bhopal" });
    await expect(page.locator("h1")).toHaveText("Basic rates");
    await expect(row("CEM43")).toContainText("₹385.00");
    await expect(row("CEM43")).toContainText("City · Bhopal");
    await expect(row("CEM43")).toContainText("₹372.00");
    await expect(row("CEM43")).toContainText("+3.49 %");
    await expect(row("FE500D")).toContainText("₹58,400.00");
    await expect(row("FE500D")).toContainText("State · Madhya Pradesh");
    await expect(row("SAND")).toContainText("Out of date");
    await expect(row("MASON")).toContainText("₹850.00");
    await expect(root.locator('[data-figure="Out of date in all places"] dd')).toHaveText("14");
    await review("bhopal");
    // One rate: its three quotations, every level, and the book.
    await row("SAND").getByRole("button").click();
    await expect(dialog.locator("[data-quotes] li")).toHaveCount(3);
    await expect(dialog.locator("[data-steps] li[data-used]")).toContainText("City");
    await expect(dialog.locator("[data-book]")).toContainText("CPWD-BASIC 2023 1.03");
    await review("rate", false);
    await dialog.getByRole("button", { name: "Close" }).click();
    // The rates of Bhopal for another city: a draft, one rate changed, sent.
    await press("Copy to another city");
    await dialog.getByLabel("City", { exact: false }).fill(city);
    await dialog.getByRole("button", { name: "Copy as a draft" }).click();
    const sheet = page.locator("[data-rate-sheet]");
    await expect(sheet.locator("[data-line]")).toHaveCount(6);
    await expect(sheet.locator('[data-line="SAND"]')).toContainText("Copied from Bhopal, 12 Aug 2026");
    await sheet.locator('[data-line="SAND"]').getByRole("button", { name: "Sand", exact: true }).click();
    const form = page.locator("dialog[open] .sorForm");
    await form.getByLabel(/^Rate \(/).fill("1500");
    await review("rate-form", false);
    await form.getByRole("button", { name: "Put into the draft" }).click();
    await expect(sheet.locator('[data-line="SAND"]')).toContainText("₹1,500.00");
    await expect(sheet.locator('[data-line="CEM43"]')).toContainText("Copied from Bhopal");
    await review("sheet", false);
    await sheet.getByRole("button", { name: "Send for release" }).click();
    await expect(sheet).toContainText("In approval");
    const id = new URL(page.url().replace("/#", "")).searchParams.get("id");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(root.locator("[data-sheets]")).toContainText("In approval");
    await expect(row("SAND")).toHaveCount(0);
    await expect(row("FE500D")).toContainText("₹58,400.00");
    // A new price of the cement from three quotations, and what it would move.
    await page.goto(bhopal);
    await row("CEM43").getByRole("button").click();
    await dialog.getByRole("button", { name: "New rate" }).click();
    await form.getByLabel("Where the rate comes from").selectOption("MARKET_SURVEY");
    for (const [i, rupees] of [392, 388, 401].entries()) {
      const quote = form.locator('[data-quote="' + (i + 1) + '"]');
      await quote.getByLabel("Supplier").fill("Dealer " + (i + 1));
      await quote.getByLabel("Rate", { exact: true }).fill(String(rupees));
      await quote.getByLabel("Date of the quotation").fill("2026-12-19");
    }
    await form.getByRole("radio", { name: "Quotation 2" }).check();
    await form.getByLabel("Date", { exact: true }).fill("2026-12-20");
    await review("survey", false);
    await form.getByRole("button", { name: "Put into the draft" }).click();
    await expect(sheet.locator('[data-line="CEM43"]')).toContainText("₹388.00");
    await expect(sheet.locator('[data-line="CEM43"]')).toContainText("Now ₹385.00 (City, +0.78 %)");
    await expect(sheet.locator('[data-tender="TDR-0027"]')).toBeVisible();
    await review("impact", false);
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(row("CEM43")).toContainText("₹385.00");
    // Lead and lift.
    await press("Lead and lift");
    await expect(page.locator("h1")).toHaveText("Lead and lift");
    const lead = (c) => root.locator('.leadTable tr[data-lead="' + c + '"]');
    await expect(lead("SAND")).toContainText("38 km");
    await expect(lead("SAND")).toContainText("33 km × ₹4.20");
    await expect(lead("SAND")).toContainText("₹138.60");
    await expect(lead("AGG20")).toContainText("₹71.40");
    await expect(lead("BRICK")).toContainText("₹3.15");
    await expect(lead("BRICK")).toContainText("per 100 nos");
    await expect(root.locator("[data-lift] dl > div").first()).toContainText("₹18.00");
    // One cum of slab on the eighth floor: three floors above the five in the rate.
    const item = root.locator("[data-item-extra]");
    await item.getByLabel("Rate analysis").selectOption({ label: "RA-0231 RCC M30 slabs and beams" });
    await item.getByLabel("Floor or height in metres").fill("8");
    await expect(item.locator(".noteTotal")).toContainText("₹55.08");
    await review("lead-lift");
    await lead("SAND").getByRole("button").click();
    await expect(dialog).toContainText("₹1,450.00 + ₹138.60 = ₹1,588.60");
    await review("lead", false);
    await dialog.getByRole("button", { name: "Close" }).click();
    await press("Add lead or lift");
    await dialog.getByLabel("Material").selectOption("AGG20");
    await dialog.getByLabel("Lead (km)").fill("60");
    await dialog.getByLabel("In the rate (km)").fill("5");
    await dialog.getByRole("button", { name: "Add a slab" }).click();
    await dialog.getByLabel("Up to (km)").fill("50");
    await dialog.getByLabel("Rate for a kilometre").first().fill("4.20");
    await dialog.getByLabel("Rate for a kilometre").last().fill("3.80");
    await dialog.getByLabel("Effective from").fill("2026-12-20");
    await review("lead-form", false);
    await dialog.getByRole("button", { name: "Save draft" }).click();
    await expect(dialog).toHaveCount(0);
    await root.locator("[data-open] .sorCode").first().click();
    // 45 km at ₹4.20 and 10 km at ₹3.80.
    await expect(dialog.locator(".noteTotal")).toContainText("₹227.00");
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(lead("AGG20")).toContainText("₹71.40");
    // Telugu and Hindi.
    await inTelugu(page);
    await page.goto(bhopal);
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Basic rates"));
    await expect(row("SAND")).toContainText(say("te", "Out of date"));
    await review("bhopal-te");
    await page.goto("/#/admin/rate-library/lead-lift");
    await page.reload();
    await expect(lead("SAND")).toContainText("₹138.60");
    await review("lead-lift-te");
    await page.unroute("**/api/v1/auth/me");
    // The Estimation Manager opens the sheet and releases it; the city has its rates.
    await open("prasad.v", path + "?id=" + id + "&tab=sheet&category=" + encodeURIComponent("CITY|MP|" + city));
    await sheet.getByRole("button", { name: "Open approval" }).click();
    await page.getByRole("button", { name: "Approve", exact: true }).first().click();
    await expect
      .poll(async () => (await (await page.request.get("/api/v1/mdm/resource-rates/sheets/" + id)).json()).data.state)
      .toBe("APPROVED");
    await page.goto(path + "?category=" + encodeURIComponent("CITY|MP|" + city));
    await page.reload();
    await expect(row("SAND")).toContainText("₹1,500.00");
    await expect(row("SAND")).toContainText("City · " + city);
    // A person without the right gets nothing from the server.
    now += 300000;
    await projectSession(page, "kiran.j", () => code);
    const denied = await page.request.get("/api/v1/mdm/resource-rates?level=CITY&state=MP&city=Bhopal");
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("SAND");
    expect(faults).toEqual([]);
  },
  420000,
);
