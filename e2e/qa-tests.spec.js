import { expect } from "@playwright/test";
import { seedQaLots } from "../seeds/demo/qaLots.js";
import { say } from "../src/shared/words/say.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
// The lots of the story, before the Quality Manager decides about LOT-0032.
usePersonalServer(
  ({ db, config }) => seedQaLots(db, config, { decided: false }),
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-108/";
async function review(page, w, name, { full = true } = {}) {
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  if (full) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Tests of materials and cubes",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      // Both phone sizes share one server: 360 looks at every page and form,
      // 390 and the larger sizes decide as well.
      decide = w !== 360,
      as = (login) => projectSession(page, login, () => code),
      tab = (name) => root.locator('[data-tab="' + name + '"]'),
      row = (name) => root.locator('[data-row="' + name + '"]'),
      count = (name) => root.locator('[data-count="' + name + '"]'),
      open = async (query = "") => {
        await page.goto("/#/qa/test-tracker" + query);
        await expect(page.locator("h1")).toHaveText("Tests");
      },
      // On a phone a test covers the list; the arrow goes back to it.
      back = async () => {
        if (phone) await page.locator(".pageBack").click();
      },
      shut = async () => {
        await dialog.getByRole("button", { name: "Close", exact: true }).last().click();
        await expect(dialog).toHaveCount(0);
      },
      // The phone keeps the second and later steps under More.
      act = async (name) => {
        const bar = page.locator(".phoneAction"),
          own = bar.locator(":scope > button").filter({ hasText: name });
        if (!phone) return button(page.locator(".siteButtons"), name).first().click();
        await expect(bar).toBeVisible();
        if (!(await own.count())) await button(bar, "More").click();
        await button(bar, name).click();
      };
    await page.clock.setFixedTime(clock);

    // The Quality Manager sees both projects.
    await as("murali.d");
    await open("?project=all");
    await expect(count("today")).toContainText("1");
    await expect(count("overdue")).toContainText("1");
    await expect(count("missed")).toContainText("0");
    await expect(count("waiting")).toContainText("1");
    const wall = row("Abutment A1, wall").first();
    await expect(wall).toContainText("Late by 2 days");
    await expect(wall).toContainText("Sri Sai Testing Laboratory");
    await expect(root.locator('[data-group="OVERDUE"]')).toContainText("Abutment A1, wall");
    const columns = row("Tower B · Columns, level 11").first();
    await expect(columns).toContainText("49.20 MPa");
    await expect(columns).toContainText("Sunitha K");
    await expect(columns).toContainText("Tested");
    await expect(row("PC-0047").first()).toContainText("3/6 sets");
    await review(page, w, "tracker");
    await count("overdue").click();
    await expect(root.locator("[data-group]")).toHaveCount(1);
    await count("overdue").click();
    if (!phone) {
      await button(root, "Periodic").click();
      await expect(root).toContainText("No tests here");
      await button(root.locator(".kitToolbar"), "All").click();
    }
    await root.locator("[data-compliance] .deskToggle").click();
    await expect(root.locator("[data-compliance] tbody tr").first()).toBeVisible();
    await noOverflow(page);

    // The cubes of each grade against fck and its margin.
    await tab("cubes").click();
    const grade = (name) => root.locator('[data-grade="' + name + '"]');
    await expect(grade("LVR-A-M40")).toContainText("Passes");
    await expect(grade("NH44-B-M35")).toContainText("Fails");
    await expect(grade("NH44-B-M35")).toContainText("NCR-0020");
    await expect(grade("NH44-B-M35")).toContainText("to confirm with the Quality Manager");
    await review(page, w, "cubes");

    // The lots, and the one that waits for the decision.
    await tab("lots").click();
    for (const [name, words] of [
      ["LOT-0032", ["Fly ash bricks 230 mm", "Tests 3/3", "On hold"]],
      ["LOT-0031", ["18.200 MT", "Deccan TMT Traders", "Tests 1/3", "On hold"]],
      ["LOT-0030", ["River sand", "120.000 m³", "Rejected"]],
      ["LOT-0029", ["Cement OPC 53 grade", "Accepted"]],
    ])
      for (const text of words) await expect(row(name)).toContainText(text);
    await review(page, w, "lots");
    await row("LOT-0032").click();
    const lot = (name) => root.locator('[data-lotref="' + name + '"]');
    await expect(lot("LOT-0032")).toContainText("Compressive strength");
    await act("Accept lot");
    await expect(dialog).toContainText("Every test of this lot is approved.");
    if (decide) {
      await button(dialog, "Accept lot").click();
      await expect(lot("LOT-0032").locator('[data-lot="ACCEPTED"]')).toBeVisible();
      // Stores released the line by itself.
      await button(lot("LOT-0032"), "Open receipt").click();
      await expect(page.locator(".content")).toContainText("Test passed");
      await noOverflow(page);
    } else await shut();

    // A lot that is rejected stays where it is.
    await open("?project=all&tab=lots");
    await row("LOT-0031").click();
    await expect(lot("LOT-0031")).toContainText("Heat H-26-4417");
    await expect(lot("LOT-0031")).toContainText("Tests of this lot are not approved yet");
    await review(page, w, "lot");
    await act("Reject lot");
    await expect(dialog).toContainText("What follows");
    await dialog.getByLabel("Return only").check();
    await button(dialog, "Reject lot").click();
    // Without a reason nothing is sent.
    await expect(dialog.getByLabel("Reason", { exact: true })).toBeFocused();
    await dialog.getByLabel("Reason", { exact: true }).fill("The bars are bent and rusted through");
    await review(page, w, "reject", { full: false });
    if (decide) {
      await button(dialog, "Reject lot").click();
      await expect(lot("LOT-0031").locator('[data-lot="REJECTED"]')).toBeVisible();
      await expect(lot("LOT-0031")).toContainText("Not needed");
      await button(lot("LOT-0031"), "Open receipt").click();
      await expect(page.locator(".content")).toContainText("Test failed: do not use");
    } else await shut();

    // A plan is an example until the Quality Manager puts it in force.
    await open("?project=NH44-B&tab=lots");
    const plans = root.locator("[data-plans]");
    await plans.locator(".deskToggle").click();
    const plan = (name) => plans.locator('[data-plan="' + name + '"]');
    await expect(plan("SAND")).toContainText("In force");
    await expect(plan("AGGREGATE")).toContainText("Example");
    await review(page, w, "plans");
    await plan("AGGREGATE").getByRole("button").click();
    await expect(dialog).toContainText("Every figure here is an example.");
    await dialog.locator("summary").first().click();
    await review(page, w, "plan", { full: false });
    await dialog.getByLabel("Category of the item master").selectOption("AGG");
    await dialog.getByLabel("Reason", { exact: true }).fill("Agreed with the client on 18 Dec");
    if (decide) {
      await button(dialog, "Put in force").click();
      await expect(plan("AGGREGATE")).toContainText("In force");
    } else await shut();

    // The laboratory: machines, orders and budget.
    await tab("laboratory").click();
    await expect(root.locator('[data-machine="CTM-2"]')).toContainText("Calibration due");
    await expect(root.locator('[data-order="TRQ-0031"]')).toContainText("₹24,000.00");
    await review(page, w, "laboratory");

    // The Quality Engineer checks the three sets of level 11 together.
    await as("sunitha.k");
    await open("?project=LVR-A");
    await row("Tower B · Columns, level 11").first().click();
    const sets = root.locator("[data-set]");
    await expect(sets).toHaveCount(3);
    await expect(sets.first()).toContainText("49.60 MPa");
    await review(page, w, "cube-sets");
    await act("Check");
    if (decide) {
      await button(dialog, "Check").click();
      await expect(sets.first()).toContainText("Checked by");
      await expect(sets.first()).toContainText("Murali D");
    } else await shut();
    await back();
    // The element of a cube set: cleared before the pour, tested after it.
    await row("PC-0051").first().click();
    await expect(root).toContainText("These tests come after the pour and never hold it.");
    await review(page, w, "element");

    // The technician enters a result; one that is too early is refused.
    await as("yusuf.m");
    await open("?project=NH44-B");
    await row("Abutment A1, wall").first().click();
    await act("Enter results");
    for (const [i, v] of ["26.1", "26.4", "26.0"].entries())
      await dialog.locator('input[name="strength' + i + '"]').fill(v);
    await dialog
      .locator('input[type="file"]')
      .last()
      .setInputFiles("seeds/demo/service-after.png");
    await expect(dialog).toContainText("service-after.png");
    await review(page, w, "result", { full: false });
    if (decide) {
      await button(dialog, "Save").click();
      await expect(dialog).toHaveCount(0);
      await expect(sets.first()).toContainText("26.17 MPa");
      await expect(sets.first()).toContainText("Rajesh V");
      await expect(sets.first()).toContainText("Report of the laboratory");
    } else await shut();
    // My day of the technician and of the Quality Manager.
    await page.goto("/#/my-day?project=NH44-B");
    await expect(page.locator(".content")).toContainText("Tests to look after");
    await expect(page.locator(".content")).toContainText("Abutment A1, wall");
    await noOverflow(page);
    await bigEnough(page);
    await page.screenshot({ path: pictures + "my-day-" + w + ".png" });

    // The page in Telugu and Hindi.
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await page.goto("about:blank");
      await page.goto("/#/qa/test-tracker?project=NH44-B");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Tests"));
      await expect(root.locator("[data-row]").first()).toBeVisible();
      await review(page, w, "tracker-" + language);
      await tab("lots").click();
      await row("LOT-0029").click();
      await expect(lot("LOT-0029")).toBeVisible();
      await review(page, w, "lot-" + language);
    }
    // Stores has no such page, and the server refuses the decision of others.
    await as("naresh.p");
    const refused = await page.request.get("/api/v1/qa/test-tracker?projectId=LVR-A");
    expect(refused.status()).toBe(403);
  },
  300000,
);
