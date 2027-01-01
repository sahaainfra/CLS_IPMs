import { test, expect } from "@playwright/test";
import { bigEnough, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The penalty panel on the page of an observation, from the phone of Anil R to the draft
// debit note, on 18 Dec 2026.
const clock = Date.parse("2026-12-18T05:10:00Z");
let code, data;
usePersonalServer(
  ({ db }) => {
    data = db;
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
async function review(page, name, width) {
  await page.setViewportSize({ width, height: width < 700 ? 844 : 800 });
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({ path: "audit-reports/fresh-ui/ERP-122/" + name + "-" + width + ".png", fullPage: true, style: "nav[aria-label=Main]{position:static!important}" });
}
const idOf = (reference) => data.prepare("SELECT id FROM hse_observations WHERE reference=?").get(reference).id;
test("a penalty from the phone goes through its steps and makes one draft debit note", async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(clock);
  const panel = page.locator("[data-penalty]"),
    dialog = page.getByRole("dialog"),
    at = "/#/hse/observations?project=LVR-A&id=" + idOf("OBS-0452"),
    agree = async (who) => {
      await projectSession(page, who, () => code);
      await page.goto(at);
      await panel.getByRole("button", { name: "Approve", exact: true }).click();
      await dialog.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(dialog).toHaveCount(0);
    };
  await projectSession(page, "anil.r", () => code);
  await page.goto(at);
  await expect(panel).toContainText("₹5,000.00");
  await expect(panel).toContainText("Not proposed yet");
  for (const w of [360, 390, 768, 1280]) await review(page, "observation-penalty", w);
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.getByRole("button", { name: "Propose the penalty" }).click();
  await expect(dialog.locator("[data-amount]")).toHaveAttribute("data-amount", "500000");
  await review(page, "observation-propose", 390);
  await dialog.getByRole("button", { name: "Send for approval" }).click();
  await expect(panel).toContainText("Waiting: Naveen T");
  await agree("naveen.t");
  await expect(panel).toContainText("Waiting: Ramesh P");
  await agree("ramesh.p");
  await expect(panel.locator('[data-note="SDN-0006"]')).toContainText("Draft");
  for (const w of [390, 1280]) await review(page, "observation-approved", w);
  expect(data.prepare("SELECT count(*) n FROM ctr_debit_notes WHERE source_id=?").get(idOf("OBS-0452")).n).toBe(1);
  // The first time of a warning rule is a letter with no amount.
  await page.setViewportSize({ width: 390, height: 844 });
  await projectSession(page, "farhan.s", () => code);
  await page.goto("/#/hse/observations?project=NH44-B&id=" + idOf("OBS-0438"));
  await expect(panel).toContainText("Written warning, no amount");
  await panel.getByRole("button", { name: "Warning letter" }).click();
  await expect(dialog).toContainText("OBS-0438");
});
