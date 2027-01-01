import { expect } from "@playwright/test";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  undefined,
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
async function review(page, w, name) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".billPage");
  }
  await page.screenshot({
    path: "audit-reports/fresh-ui/ERP-131/" + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
async function speak(page, language) {
  await page.evaluate(
    (l) =>
      fetch("/api/v1/iam/me/language", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: JSON.stringify({ language: l }),
      }),
    language,
  );
  await page.reload();
}
everySize(
  "Client billing dashboard",
  async (page, w) => {
    const root = page.locator(".billHome"),
      tile = (key) => root.locator('[data-tile="' + key + '"]'),
      figure = (key) => tile(key).locator("strong"),
      bill = (no) => root.locator('.billRows [data-row="' + no + '"]'),
      chip = (name) => root.locator('[data-chip="' + name + '"]'),
      phone = w < 700;
    await page.clock.setFixedTime(clock);
    // The Billing Manager sees both projects.
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/home?project=all");
    await expect(page.locator("h1")).toHaveText("Client billing dashboard");
    if (phone) {
      await expect(root.locator("[data-tile]")).toHaveCount(4);
      await expect(figure("billed")).toHaveText("₹121.36 Cr");
      await expect(figure("overdue")).toHaveText("₹12.40 L");
    } else {
      await expect(figure("billed")).toHaveText("₹121,35,76,200.00");
      await expect(tile("billed")).toContainText("Behind");
      await expect(figure("certified")).toHaveText("₹115,08,00,000.00");
      await expect(tile("certified")).toContainText("49.18 %");
      await expect(figure("waiting")).toHaveText("₹6,27,76,200.00");
      await expect(tile("waiting")).toContainText("2 bills · due 20 Dec 2026");
      await expect(figure("receivable")).toHaveText("₹5,74,94,000.00");
      await expect(tile("receivable")).toContainText("Overdue ₹12,40,000.00 · 21 days");
      await expect(figure("held")).toHaveText("₹2,83,80,000.00");
      await expect(tile("held")).toContainText("2 lines");
      await expect(figure("receivedMonth")).toHaveText("₹2,32,05,745.00");
      await expect(tile("nextBill")).toContainText("RA-19 · 31 Dec 2026");
    }
    const lake = root.locator('.billCompare [data-project="LVR-A"]:visible');
    await expect(lake).toContainText("₹148,00,00,000.00");
    await expect(lake).toContainText("₹88,76,36,200.00");
    await expect(lake).toContainText("Behind");
    await expect(root.locator('.billCompare [data-project="total"]:visible')).toContainText("₹234,00,00,000.00");
    const decide = root.locator('[data-kind="HELD_SMALL"]');
    await expect(decide).toContainText("NH44-B/SPS-16 has 2 held lines (₹2,83,80,000.00) and does not reach the minimum bill of ₹1,00,00,000.00.");
    await expect(root.locator('[data-kind="SHORT"]')).toContainText("NH44-B/SPS-13 was paid ₹12,40,000.00 short");
    await expect(root.locator('[data-row="due-LVR-A/RA-17"]')).toContainText("₹4,08,60,000.00");
    await review(page, w, "home");
    // A tile and a chip show the same bills.
    await tile("receivable").click();
    await expect(chip("Certified not paid")).toHaveAttribute("aria-pressed", "true");
    await expect(root.locator(".billChips ~ .billRows > li")).toHaveCount(3);
    await chip("Overdue").click();
    await expect(root.locator(".billChips ~ .billRows > li")).toHaveCount(1);
    await expect(bill("NH44-B/SPS-13")).toContainText("21 days late");
    // The figures behind the charts, and the parts of the contracts.
    await root.getByRole("button", { name: "Figures of the months" }).click();
    await expect(root.locator(".billMonths > li")).toHaveCount(12);
    await root.locator(".billParts summary").click();
    await expect(root.locator(".billParts")).toContainText("Bridge works");
    await expect(root.locator(".billParts")).toContainText("₹62,40,000.00");
    // On a phone the tile told its whole figure for a few seconds.
    await expect(page.locator(".fullFigure")).toHaveCount(0);
    await review(page, w, "home-open");
    // The surveyor of NH-44 sees only that project.
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/bill/home?project=NH44-B");
    await expect(bill("NH44-B/SPS-15")).toContainText("Recommended · 16 Dec 2026");
    await expect(bill("NH44-B/SPS-15")).toContainText("Certification due 20 Dec 2026");
    await expect(bill("NH44-B/SPS-16")).toContainText("2 held lines ₹2,83,80,000.00");
    await expect(root).not.toContainText("LVR-A/");
    await expect(root).toContainText("Bill to prepare");
    await review(page, w, "home-surveyor");
    for (const language of ["te", "hi"]) {
      await speak(page, language);
      await expect(bill("NH44-B/SPS-15")).toBeVisible();
      await review(page, w, "home-" + language);
    }
    await speak(page, "en");
  },
  400000,
);
everySize(
  "QS dashboard",
  async (page, w) => {
    const root = page.locator(".billHome"),
      block = (name) => root.locator('[data-block="' + name + '"]'),
      step = (project, key) =>
        block("chain").locator('[data-project="' + project + '"] [data-step="' + key + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "mahesh.r", () => code);
    await page.goto("/#/bill/qs?project=all");
    await expect(page.locator("h1")).toHaveText("QS dashboard");
    await expect(root.locator("[data-tile]")).toHaveCount(w < 700 ? 4 : 6);
    await expect(root.locator("[data-block]")).toHaveCount(7);
    await expect(step("NH44-B", "certified")).toContainText("₹29,24,00,000.00");
    await expect(step("NH44-B", "certified")).toContainText("₹3,35,40,000.00 has not come this far · the oldest 13 days");
    await expect(block("next_bill")).toContainText("LVR-A/RA-19");
    await expect(block("next_bill").locator('[data-row="tests"]').last()).toContainText("NCR-0022, NCR-0020");
    await expect(block("variations").locator('[data-row="DS-03"]')).toContainText("+30 %");
    await expect(block("escalation").locator('[data-row="material-Steel"]')).toContainText("Above the limit");
    await expect(block("budget")).toContainText("₹86,00,00,000.00");
    await expect(root.locator('[data-row="MATERIAL"]')).toContainText("37.440 MT");
    await review(page, w, "qs");
    // Each surveyor has the own project.
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/bill/qs");
    await expect(step("LVR-A", "billed")).toContainText("₹88,76,36,200.00");
    await expect(root).not.toContainText("NH44-B/");
    await review(page, w, "qs-surveyor");
    for (const language of ["te", "hi"]) {
      await speak(page, language);
      await expect(step("LVR-A", "billed")).toBeVisible();
      await review(page, w, "qs-" + language);
    }
    await speak(page, "en");
    // The Billing Manager has the other dashboard, not this one.
    await projectSession(page, "harish.n", () => code);
    await page.goto("/#/bill/qs");
    await expect(page.locator(".billHome [data-block]")).toHaveCount(0);
  },
  400000,
);
