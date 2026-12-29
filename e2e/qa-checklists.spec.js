import { expect } from "@playwright/test";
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
// ERP-110: check lines and tests on 18 Dec 2026, 10:40.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code;
usePersonalServer(
  () => {},
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-110/";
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
  "Checklists and tests",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      phone = w < 700,
      // Both phone sizes share one server: 360 looks at every page and form, 390
      // and the larger sizes also decide.
      decide = w !== 360,
      as = (login) => projectSession(page, login, () => code),
      row = (id) => root.locator('[data-row="' + id + '"]'),
      line = (key) => root.locator('[data-line="' + key + '"]'),
      lever = (key) => line(key).getByRole("switch"),
      waiting = root.locator("[data-waiting]"),
      shuttering = root.locator('[data-list="ITP-RCC-01_1"]'),
      open = async (project, id = "") => {
        await page.goto("/#/qa/checklists?project=" + project);
        await expect(page.locator("h1")).toHaveText("Checklists and tests");
        await expect(row("POUR-CARD")).toBeVisible();
        if (id) await row(id).click();
      },
      // On a phone a list covers the page; the arrow goes back to what waits.
      back = async () => {
        if (phone) await page.locator(".pageBack").click();
      },
      // The first button of the page, on a phone too.
      add = (name) => page.locator(".pageHeader").getByRole("button", { name }).click(),
      shut = async () => {
        await button(dialog, "Close").last().click();
        await expect(dialog).toHaveCount(0);
      };
    await page.clock.setFixedTime(clock);

    // The Quality Engineer reads the lines of the shuttering at Lakeview.
    await as("sunitha.k");
    await open("LVR-A");
    if (phone) await expect(waiting).toContainText("Plywood joints taped");
    await review(page, w, "lists");
    await row("ITP-RCC-01_1").click();
    await expect(shuttering).toContainText("version 3");
    await expect(root.locator("[data-line]")).toHaveCount(6);
    // What the Quality Manager locked can never be switched off.
    for (const key of ["COVER", "LINE"]) {
      await expect(lever(key)).toBeDisabled();
      await expect(line(key).getByRole("img", { name: "Locked" })).toBeVisible();
    }
    await expect(line("JOINTS").locator("[data-asked]")).toHaveText("Switch-off asked");
    await expect(line("OWN_1")).toContainText("Sunitha K");
    await review(page, w, "lines");
    await root.locator("[data-versions] .deskToggle").click();
    await expect(root.locator("[data-version]")).toHaveCount(4);
    await expect(root.locator('[data-version="3"]')).toContainText("Approved by Murali D");
    await review(page, w, "versions");

    // A switch-off asks for a reason, waits, and changes nothing yet.
    await lever("CLEAN").click();
    await expect(dialog).toContainText("The Quality Manager approves it first.");
    await button(dialog, "Send for approval").click();
    await expect(dialog.getByLabel("Reason", { exact: true })).toBeFocused();
    await dialog.getByLabel("Reason", { exact: true }).fill("Cleaned by the vacuum of the column moulds");
    await dialog.getByLabel("Part of the work").selectOption("LVR-A.03.004");
    await review(page, w, "switch", { full: false });
    if (decide) {
      await button(dialog, "Send for approval").click();
      await expect(line("CLEAN").locator("[data-asked]")).toHaveText("Switch-off asked");
      await back();
      await expect(waiting).toContainText("Clean, no loose material");
      await expect(waiting).toContainText("With Murali D");
      if (phone) await row("ITP-RCC-01_1").click();
    } else await shut();

    // An own line.
    await add("Add a line");
    await dialog.getByLabel("Line", { exact: true }).fill("Kicker height checked");
    await dialog.getByLabel("What is entered").selectOption("VALUE");
    await dialog.getByLabel("Unit").fill("mm");
    await dialog.getByLabel("At most").fill("100");
    await dialog.getByLabel("Photo needed").check();
    await dialog.getByLabel("Reason", { exact: true }).fill("Kickers were out of line at two levels");
    await review(page, w, "add", { full: false });
    if (decide) {
      await button(dialog, "Send for approval").click();
      await expect(dialog).toHaveCount(0);
      // The Quality Manager approves it, and the list has its next version.
      await as("murali.d");
      await open("LVR-A");
      if (!phone) await row("ITP-RCC-01_1").click();
      const mine = waiting.locator("[data-change]").filter({ hasText: "Kicker height checked" });
      await review(page, w, "waiting");
      await button(mine, "Approve").click();
      await expect(dialog).toContainText("Kickers were out of line at two levels");
      await review(page, w, "approve", { full: false });
      await button(dialog, "Approve").click();
      await expect(mine).toHaveCount(0);
      if (phone) await row("ITP-RCC-01_1").click();
      await expect(shuttering).toContainText("version 4");
      await expect(line("OWN_2")).toContainText("Kicker height checked");
      await expect(line("OWN_2")).toContainText("At most 100.000 mm");
      // The older request keeps the checklist that it was raised with.
      await page.goto("/#/qa/inspection-requests?project=LVR-A");
      const request = page.locator('[data-rfi="RFI-0144"]');
      await (w < 768 ? request : request.locator("button")).click();
      await expect(page.locator(".content")).toContainText("Shutter oil applied, no excess");
      await expect(page.locator(".content")).not.toContainText("Kicker height checked");
    } else {
      await shut();
      await as("murali.d");
    }

    // The test plan of the steel bars at NH-44, and what Gopal K proposed.
    await open("NH44-B", "TEST_TMT");
    await expect(lever("TENSILE")).toBeDisabled();
    await expect(root.locator('[data-list="TEST_TMT"]')).toContainText("Example");
    await review(page, w, "tests");
    await add("Add a test");
    await expect(dialog.getByLabel("How often")).toBeVisible();
    await review(page, w, "add-test", { full: false });
    await shut();
    await back();
    await expect(waiting).toContainText("Weight per metre at site for 8 and 10 mm");
    await expect(waiting).toContainText("Gopal K");
    await button(waiting, "Send back").click();
    await expect(dialog.getByLabel("Reason", { exact: true })).toBeVisible();
    await review(page, w, "send-back", { full: false });
    await shut();
    await row("POUR-CARD").click();
    await expect(root.locator("[data-line]")).toHaveCount(9);
    await review(page, w, "pour");

    // The page in Telugu and Hindi.
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      if (language === "en") break;
      await page.goto("about:blank");
      await page.goto("/#/qa/checklists?project=LVR-A");
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await expect(page.locator("h1")).toHaveText(say(language, "Checklists and tests"));
      await review(page, w, "lists-" + language);
      await row("ITP-RCC-01_1").click();
      await expect(line("COVER")).toBeVisible();
      if (language === "te") await expect(line("COVER")).toContainText("కవర్ బ్లాకులు");
      await review(page, w, "lines-" + language);
    }
    // A Supervisor has no such page.
    await as("raju.b");
    const refused = await page.request.get("/api/v1/qa/checklists?projectId=LVR-A");
    expect(refused.status()).toBe(403);
  },
  300000,
);
