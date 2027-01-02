import { test, expect } from "@playwright/test";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The register of the requests for inspection, one request, the work of each
// activity and the period report, on 18 Dec 2026 at 10:40.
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
const pictures = "audit-reports/fresh-ui/ERP-103/";
async function review(page, w, name) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    fullPage: true,
    style: "nav[aria-label=Main]{position:static!important}",
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  request = (reference) =>
    data
      .prepare("SELECT * FROM qa_inspection_requests WHERE reference=?")
      .get(reference);
everySize(
  "Requests for inspection",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      row = (name) => root.locator('[data-rfi="' + name + '"]'),
      list = (key) => root.locator('[data-list="' + key + '"]'),
      open = (name) =>
        w < 768 ? row(name).click() : row(name).locator("button").click();
    await page.clock.setFixedTime(clock);
    await projectSession(page, "kiran.j", () => code);
    await page.goto("/#/qa/inspection-requests?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Requests for inspection");
    // The one that waits stands first, with who has it and how long there is.
    await expect(root.locator("[data-rfi]").first()).toHaveAttribute(
      "data-rfi",
      "RFI-0144",
    );
    await expect(row("RFI-0144")).toContainText("Sunitha K");
    await expect(row("RFI-0144")).toContainText("1 h 20 min to the time");
    await expect(list("planned")).toContainText("2");
    await expect(list("rejected")).toContainText("1");
    await review(page, w, "register");
    await list("rejected").click();
    await expect(root.locator("[data-rfi]")).toHaveCount(1);
    await open("RFI-0136");
    await expect(page.locator("h1")).toHaveText("RFI-0136");
    await expect(root).toContainText("Cover blocks missing under bottom bars of B15");
    await expect(root.locator('[data-check="COVER"]')).toContainText("Not OK");
    await review(page, w, "rejected");
    await button(root, "Asked again as RFI-0137").click();
    await expect(page.locator("h1")).toHaveText("RFI-0137");
    await expect(button(root, "Re-inspection of RFI-0136")).toBeVisible();
    // The request of this morning, and a message on it.
    await page.goto(
      "/#/qa/inspection-requests?project=LVR-A&id=" + request("RFI-0144").id,
    );
    await expect(page.locator("h1")).toHaveText("RFI-0144");
    await expect(root.locator('[data-drawing="LVR-STR-TB-208"]')).toContainText("Rev B");
    await expect(root.locator(".sitePhotos img")).toHaveCount(2);
    await expect(root.locator("[data-check]")).toHaveCount(6);
    // The messages stand in the thread of the request (ERP-112).
    const panel = root.locator('[data-protocol="QA_INSPECTION_REQUEST"]');
    await button(panel, "Thread").click();
    await panel.getByLabel("Comment").fill("The lift side is ready at 11:30, seen at " + w);
    await button(panel, "Send").click();
    await expect(panel.locator("li", { hasText: "seen at " + w })).toHaveCount(1);
    expect(request("RFI-0144").state).toBe("SUBMITTED");
    await review(page, w, "request");
    // The places with what is cleared and what nobody asked for.
    await page.goto("/#/qa/inspection-requests?project=LVR-A");
    await root.locator('[data-view="activities"]').click();
    const slab = root.locator('[data-activity="Tower B, slab 14"]');
    await expect(slab.locator(".deskCount")).toHaveText("1 / 5");
    await review(page, w, "activities");
    // The report is for the managers.
    await root.locator('[data-view="report"]').click();
    await expect(root).toContainText("may see the quality reports");
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/qa/inspection-requests?project=LVR-A");
    await root.locator('[data-view="report"]').click();
    await root.getByLabel("From", { exact: true }).fill("2026-12-11");
    await root.getByLabel("To", { exact: true }).fill("2026-12-12");
    await button(root, "Generate").click();
    const report = root.locator("[data-report]");
    await expect(report).toHaveAttribute("data-report", "ISSUED");
    await expect(root.locator("[data-group] [data-rfi]")).toHaveCount(2);
    await review(page, w, "report");
    // By the finalized date the request of today is not in it.
    await root.getByLabel("To", { exact: true }).fill("2026-12-18");
    await root.getByLabel("From", { exact: true }).fill("2026-12-18");
    await root.getByLabel("Date that counts").selectOption("FINALIZED");
    await button(root, "Generate").click();
    await expect(root.locator("[data-group]")).toHaveCount(0);
    await expect(root.locator("[data-open]")).toHaveAttribute("data-open", "1");
    const file = page.waitForEvent("download");
    await button(root, "Excel").click();
    expect((await file).suggestedFilename()).toMatch(/^rfi-register-.*\.xlsx$/);
  },
  300000,
);
test("An address of the other project is refused", async ({ page }) => {
  await page.clock.setFixedTime(clock);
  await projectSession(page, "kiran.j", () => code);
  await page.goto(
    "/#/qa/inspection-requests?project=LVR-A&id=" + request("RFI-0213").id,
  );
  await expect(page.locator(".sitePage")).toContainText("Not found");
});
