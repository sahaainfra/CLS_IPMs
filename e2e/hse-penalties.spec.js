import { expect, test } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { everySize, noOverflow, bigEnough, noCutText } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// Violations and penalties on 18 Dec 2026 at 10:40.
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
const pictures = "audit-reports/fresh-ui/ERP-122/";
async function review(page, w, name, { full = true } = {}) {
  for (const large of [true, false]) {
    await page.locator(".frame").evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  if (full)
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.querySelector(".siteScroll")?.scrollTo(0, 0);
    });
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && { fullPage: true, style: "nav[aria-label=Main]{position:static!important}" }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true });
async function language(page, value) {
  const res = await page.request.put("/api/v1/iam/me/language", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { language: value },
  });
  expect(res.ok()).toBeTruthy();
  await page.goto("about:blank");
}
async function open(page, path, title) {
  await page.goto("/#" + path);
  await expect(page.locator("h1")).toHaveText(title);
}
const bar = (page, w) => page.locator(w < 768 ? ".phoneAction" : ".sitePage");

everySize(
  "Violations and penalties",
  async (page, w) => {
    const tile = (key) => page.locator('[data-tile="' + key + '"] dd'),
      row = (reference) => page.locator('[data-violation="' + reference + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "mahesh.r", () => code);
    await open(page, "/hse/penalties", "Violations and penalties");
    await expect(tile("instances")).toHaveText("5");
    await expect(tile("warnings")).toHaveText("1");
    await expect(tile("approved")).toHaveText("₹12,000.00");
    await expect(tile("recovered")).toHaveText("₹0.00");
    await expect(tile("client")).toHaveText("₹10,000.00");
    await expect(row("OBS-0451")).toContainText("₹10,000.00");
    await expect(row("OBS-0451")).toContainText("2 × ₹5,000.00");
    await expect(row("OBS-0451")).toContainText("SDN-0004 · Draft");
    await expect(row("OBS-0447")).toContainText("SDN-0005 · Acknowledged");
    await expect(row("OBS-0438")).toContainText("Warning letter F-07");
    await expect(page.locator('[data-party="Krishna Piling"]')).toContainText("R-01 × 2");
    await expect(page.locator('[data-csp="CSP-0001"]')).toContainText("Waiting: Ramesh P");
    await review(page, w, "penalties");
    await page.getByLabel("Month").fill("2026-11");
    await expect(page.locator("[data-violations]")).toContainText("No violation in this month");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/penalties", say(l, "Violations and penalties"));
      await expect(row("OBS-0451")).toBeVisible();
      await review(page, w, "penalties-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "Penalty schedule",
  async (page, w) => {
    const dialog = page.getByRole("dialog"),
      company = page.locator('[data-schedule="COMPANY"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/penalty-schedule?project=LVR-A", "Penalty schedule");
    await expect(page.locator("[data-confirmed]")).toContainText("Enter your rates");
    await expect(company.locator('[data-rule="R-01"]')).toContainText("Warning letter");
    await expect(company.locator('[data-rule="R-01"]')).toContainText("₹2,000.00");
    await expect(company.locator('[data-rule="R-03"]')).toContainText("Demo rate");
    await expect(page.locator('[data-schedule="WOP-0001"] [data-rule="R-02"]')).toContainText("₹5,000.00");
    await review(page, w, "schedule");
    // A rule of each width waits for the Project Manager, then the Project Director.
    await button(bar(page, w), "Change the schedule").click();
    await dialog.locator("[name=scope]").selectOption("WORK_ORDER");
    await dialog.locator("[name=workOrderId]").selectOption({ index: 1 });
    await dialog.locator("[name=code]").fill("T-" + w);
    await dialog.locator("[name=words]").fill("Barricade removed " + w);
    await dialog.locator("[name=warns]").check();
    await expect(dialog.locator("[name=firstPaise]")).toBeDisabled();
    await dialog.locator("[name=secondPaise]").fill("1500");
    await dialog.locator("[name=thirdPaise]").fill("3000");
    await dialog.getByLabel("Reason").fill("Agreed with the party for this order");
    await review(page, w, "schedule-change", { full: false });
    await button(dialog, "Send for approval").click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-waiting]")).toContainText("Barricade removed " + w);
    await expect(page.locator("[data-waiting]")).toContainText("Waiting: Ramesh P");
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/penalty-schedule?project=LVR-A", say(l, "Penalty schedule"));
      await expect(company).toBeVisible();
      await review(page, w, "schedule-" + l);
    }
    await language(page, "en");
  },
  240000,
);

everySize(
  "Client penalties",
  async (page, w) => {
    const dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "ramesh.p", () => code);
    await open(page, "/hse/client-penalties?project=LVR-A", "Client penalties");
    await review(page, w, "client-penalties");
    await page.locator('[data-csp="CSP-0001"]').click();
    await expect(page.locator("h1")).toHaveText("CSP-0001");
    await expect(page.locator("[data-back]")).toContainText("Bhavani Constructions");
    await expect(page.locator("[data-back]")).toContainText("Waiting: Ramesh P");
    await review(page, w, "client-penalty");
    await button(page, "Part").click();
    await dialog.getByLabel("Amount").fill("6000");
    await review(page, w, "client-penalty-part", { full: false });
    await button(dialog, "Close").last().click();
    const id = data.prepare("SELECT id FROM hse_client_penalties WHERE reference='CSP-0001'").get().id;
    for (const l of ["te", "hi"]) {
      await language(page, l);
      await open(page, "/hse/client-penalties?project=LVR-A&id=" + id, "CSP-0001");
      await expect(page.locator("[data-back]")).toBeVisible();
      await review(page, w, "client-penalty-" + l);
    }
    await language(page, "en");
    // The Safety Manager enters a notice.
    await projectSession(page, "naveen.t", () => code);
    await open(page, "/hse/client-penalties?project=LVR-A", "Client penalties");
    await button(bar(page, w), "Add a notice").click();
    await dialog.locator("[name=firm]").fill("Spectrum Consultants");
    await dialog.locator("[name=noticeOn]").fill("2026-12-18");
    await dialog.locator("[name=amount]").fill("5000");
    await dialog.locator("[name=words]").fill("Open edge at slab 14, notice " + w);
    await dialog.locator("[name=about]").selectOption({ label: "OBS-0452 · Open edge without guard rail and toe board at slab 14, grid F" });
    await expect(dialog.locator("[name=location]")).toHaveValue("Tower B, slab 14");
    await review(page, w, "client-notice", { full: false });
    await button(dialog, "Save").click();
    await expect(dialog).toHaveCount(0);
    await page.locator("[data-csp]", { hasText: "notice " + w }).click();
    await expect(page.locator("[data-back]")).toContainText("Bhavani Constructions (OBS-0452)");
  },
  300000,
);

test("Ramesh P passes the client's penalty on in full, and Subcontracts has its draft debit note", async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.setFixedTime(clock);
  await projectSession(page, "ramesh.p", () => code);
  await open(page, "/hse/penalties?project=LVR-A", "Violations and penalties");
  await page.locator('[data-csp="CSP-0001"]').click();
  await expect(page.locator("h1")).toHaveText("CSP-0001");
  await button(page, "Full").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("₹10,000.00");
  await button(dialog, "Recover it").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-note="SDN-0006"]')).toContainText("Draft");
  await review(page, 1280, "client-penalty-decided");
  const notes = data
    .prepare("SELECT n.reference,n.state,n.kind,n.amount_paise,o.subcontractor_id=(SELECT subcontractor_id FROM ctr_work_orders WHERE reference='WOP-0001') bhavani FROM ctr_debit_notes n JOIN ctr_work_orders o ON o.id=n.work_order_id WHERE n.reference='SDN-0006'")
    .all()
    .map((x) => Object.values(x));
  expect(notes).toEqual([["SDN-0006", "DRAFT", "SAFETY_PENALTY", 1000000, 1]]);
  await button(page, "Open the debit note").click();
  await expect(page.locator(".notePage")).toContainText("SDN-0006");
  await expect(page.locator(".notePage")).toContainText("Toe boards missing at the slab 13 edge");
  await open(page, "/hse/penalties?project=LVR-A", "Violations and penalties");
  await expect(page.locator('[data-csp="CSP-0001"]')).toContainText("Recovery pending");
  await expect(page.locator('[data-tile="client"] dd')).toHaveText("₹10,000.00");
});
