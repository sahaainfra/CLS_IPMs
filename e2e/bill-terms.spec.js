import { expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import "../src/shared/words/billTerms.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { epcContract, testProject } from "../tests/helpers/epcContract.js";
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  ({ db, config, clock }) => epcContract({ db, config, clock }),
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize("Contract billing terms", async (page, w) => {
  const root = page.locator(".billPage"),
    dialog = page.getByRole("dialog"),
    term = (key) => root.locator('[data-term="' + key + '"]'),
    clause = (name) => root.locator('[data-clause="' + name + '"]'),
    tab = (name) => root.locator(".deskTabs").getByRole("button", { name, exact: true }).click(),
    button = (name) => page.getByRole("button", { name, exact: true }),
    phone = w < 700;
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
        path: "audit-reports/fresh-ui/ERP-132/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
  }
  async function open(project, more = "") {
    await page.goto("about:blank");
    await page.goto("/#/bill/terms?project=" + project + more);
    await expect(root.locator(".termBand")).toBeVisible();
  }
  // On a phone each card is one bar that opens.
  async function unfold() {
    const bars = root.locator('.deskToggle[aria-expanded="false"]');
    for (const bar of (await bars.all()).reverse()) {
      await bar.focus();
      await page.keyboard.press("Enter");
    }
    await expect(bars).toHaveCount(0);
  }
  // Harish N, the Billing Manager: Lakeview.
  await projectSession(page, "harish.n", () => code);
  await open("LVR-A");
  await expect(page.locator("h1")).toHaveText("Contract billing terms");
  if (phone) {
    await review("terms-folded");
    await unfold();
    await expect(button("New version")).toHaveCount(0);
    await expect(root).toContainText("The terms are changed on a computer or a tablet.");
  }
  await expect(term("retentionBp")).toContainText("5 %");
  await expect(term("retentionBp")).toContainText("Step 11 · version");
  await expect(term("minimumPaise")).toContainText("₹50,00,000.00");
  await expect(term("tdsBp")).toContainText("2 %");
  await expect(term("tdsBp")).toContainText("confirm with tax adviser");
  await expect(term("tdsBp").locator(".billState")).toHaveText("On");
  await expect(term("cessBp").locator(".billState")).toHaveText("On");
  await expect(term("gstTdsBp")).toContainText("Not in contract");
  await expect(term("gstTdsBp").locator(".billState")).toHaveText("Off");
  await expect(term("certifyingChain")).toContainText("Spectrum Consultants (PMC) certifies");
  await expect(term("certifyingChain")).toContainText("Here · version 1");
  await expect(term("certificationDays")).toContainText("From the billing settings");
  await review("lakeview");
  await tab("Clauses");
  await expect(clause("Retention")).toContainText("Built in");
  await review("lakeview-clauses");
  // NH-44, the EPC contract.
  await open("NH44-B");
  if (phone) await unfold();
  await expect(term("gstTdsBp").locator(".billState")).toHaveText("On");
  await expect(term("certifyingChain")).toContainText("AE recommends, PIU approves");
  await expect(term("securedBp")).toContainText("Not in contract");
  await review("nh44");
  // The government tender goes into a test contract.
  await open(testProject, "&q=clauses");
  if (phone) {
    await expect(button("Load NIT template")).toHaveCount(0);
    const { terms } = (
      await (await page.request.get("/api/v1/bill/terms?projectId=" + testProject)).json()
    ).data;
    // Both phone widths share one server: the second one finds it loaded.
    const res = !terms.version && await page.request.post("/api/v1/bill/terms/load-template", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: {
        contractId: terms.contractId,
        template: "GOV_EPC_2024",
        parts: { MAJOR: terms.parts[0].id, MINOR: terms.parts[1].id },
        confirm: true,
      },
    });
    if (res) expect(res.ok()).toBeTruthy();
    await open(testProject, "&q=clauses");
  } else {
    await button("Load NIT template").click();
    await expect(dialog.getByLabel("Civil part").locator("option:checked")).toHaveText("Civil works");
    await expect(dialog.getByLabel("E&M part").locator("option:checked")).toHaveText("E&M works");
    await expect(dialog.locator('[data-plan="partMinimum"]')).toContainText("Civil works: ₹80,00,000.00");
    await expect(dialog.locator('[data-plan="partMinimum"]')).toContainText("Fills");
    await review("load-template", false);
    await dialog.getByRole("button", { name: "Load into a draft" }).click();
    await expect(dialog).toHaveCount(0);
  }
  await expect(root.locator("[data-clause]")).toHaveCount(17);
  await expect(clause("Clause 7A")).toContainText("Built in");
  await expect(clause("Clause 7A")).toContainText("Title not entered");
  await expect(clause("Clause 7A")).toContainText("ERP-134");
  await expect(clause("Mobilisation and secured advance")).toContainText("Not in contract");
  if (phone) await unfold();
  await expect(root.locator('[data-card="POINTS"]')).toContainText("₹80 lakh in one place and ₹30 lakh in another");
  await review("nit-clauses");
  await root.locator(".billFilter select").selectOption("NOT_IN_CONTRACT");
  await expect(root.locator("[data-clause]")).toHaveCount(2);
  await tab("Terms");
  await expect(root.locator('[data-card="FINAL"]')).toBeVisible();
  if (phone) await unfold();
  await expect(term("mobilisationBp")).toContainText("Not in contract");
  await expect(term("securedBp")).toContainText("Not in contract");
  await expect(term("priceComponents")).toContainText("Steel 35 %");
  await expect(term("partMinimum")).toContainText("E&M works: ₹30,00,000.00");
  await expect(root.locator(".termBand")).toContainText("Draft");
  await review("nit-terms");
  if (!phone) {
    // The Billing Manager enters a clause title, changes a term and sends the draft.
    await tab("Clauses");
    await button("Change: Clause 7A").click();
    await dialog.getByLabel("Title, as in the contract").fill("Labour licence and registrations");
    await review("clause-form", false);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(clause("Clause 7A")).toContainText("Labour licence and registrations");
    await button("Change the draft").click();
    const field = (key) => root.locator('[data-field="' + key + '"]');
    await field("cutOffDay").locator("input").fill("25");
    await field("certificationDays").locator("input").fill("21");
    await expect(field("partMinimum").getByLabel("Civil works")).toHaveValue("8000000");
    await review("draft-form");
    await button("Submit for approval").click();
    await expect(root.locator(".termBand")).toContainText("In approval");
    await expect(button("Change the draft")).toHaveCount(0);
    await review("approval-waits");
    // The Project Manager approves: no bill follows these terms yet.
    await projectSession(page, "venkat.s", () => code);
    await open(testProject, "&q=approval");
    await button("Approve").click();
    await expect(root.locator(".termBand .billState")).toHaveText("In force");
    await tab("Terms");
    await expect(term("cutOffDay")).toContainText("Day of the month: 25");
    await expect(term("certificationDays")).toContainText("21 days");
    // A change of terms that bills followed shows what was there before.
    await projectSession(page, "harish.n", () => code);
    await open("LVR-A");
    await button("New version").click();
    await field("certificationDays").locator("input").fill("21");
    await root.getByLabel("Why, and where it stands").fill("Clause 7, letter of 10 Dec 2026");
    await button("Save the draft").click();
    await expect(root.locator(".termBand")).toContainText("Version 2");
    await expect(term("certificationDays")).toHaveAttribute("data-changed", "true");
    await expect(term("retentionBp")).not.toHaveAttribute("data-changed", "true");
    await button("Change the draft").click();
    await expect(root.locator('[data-was="certificationDays"]')).toContainText("21 days");
    await button("Submit for approval").click();
    await expect(root).toContainText("What changes");
    await review("change-after-bills");
    await tab("Versions");
    await expect(root.locator("[data-version]")).toHaveCount(2);
    await review("versions");
  }
  // The same page in each language.
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { language },
    });
    expect(res.ok()).toBeTruthy();
    await open("NH44-B");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(page.locator("h1")).toHaveText(say(language, "Contract billing terms"));
    if (language === "en") continue;
    if (phone) await unfold();
    await review("terms-" + language);
    await open(testProject, "&q=clauses");
    await expect(root.locator("[data-clause]")).toHaveCount(17);
    await review("clauses-" + language);
  }
  // The Quantity Surveyor reads and cannot change; the storekeeper has no page.
  await projectSession(page, "pavan.r", () => code);
  await open("LVR-A");
  await expect(button("New version")).toHaveCount(0);
  await expect(root.locator(".termSource")).toBeVisible();
  const mine = (await (await page.request.get("/api/v1/bill/terms")).json()).data.terms;
  const refused = await page.request.put("/api/v1/bill/terms", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { contractId: mine.contractId, newVersion: true, note: "Not allowed", changes: { cutOffDay: 5 } },
  });
  expect(refused.status()).toBe(403);
  await projectSession(page, "raju.k", () => code);
  expect((await page.request.get("/api/v1/bill/terms")).status()).toBe(403);
  const menu = (await (await page.request.get("/api/v1/ui/navigation")).json()).data;
  expect(JSON.stringify(menu.groups)).not.toContain("/bill/terms");
}, 400000);
