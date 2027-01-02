// Site work approvals (ERP-098) in the browser: the Project Manager sends the
// measurement back with a remark, its maker sends it again, and cycle 2 stands in
// the history. A thread says something and decides nothing.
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
import { siteDesk } from "../seeds/demo/site.js";
import { seedSiteReports } from "../seeds/demo/siteDay.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
import { activePermit } from "../tests/helpers/liftPermit.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, data, desk;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    seedSiteReports(db, config);
    seedSiteRequestRows(db, config);
    desk = siteDesk(db, config);
    // The cap of 17 Dec lies in a deep pit: it is measured under its permit (ERP-118).
    activePermit(db, "NH44-B", "EXC", { title: "Pile cap P8", location: "Pier P8" }, "2026-12-17");
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-098/";
async function review(page, w, name, full = true) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    scrollTo(0, 0);
  });
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    // Names what is too wide, where something is.
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll(".content *")]
          .filter((e) => e.getBoundingClientRect().right > innerWidth + 0.5 && !e.closest(".deskTabs, [hidden]"))
          .map((e) => e.tagName + "." + e.getAttribute("class") + " " + e.textContent.slice(0, 30)),
      ),
    ).toEqual([]);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  one = (sql, ...args) => data.prepare(sql).get(...args),
  type = "SITE_DAILY_MEASURES",
  sheet = () => one("SELECT * FROM site_daily_measure_sheets WHERE reference='DMS-0062'"),
  paper = () => one("SELECT * FROM wf_instances WHERE doc_type=? AND doc_id=?", type, sheet().id),
  // A step that this spec does not look at.
  approve = (login) => {
    desk.at("2026-12-18 12:00");
    const flow = workflow(desk.deps),
      { taskId } = flow.protocol(desk.who(login), { docType: type, docId: sheet().id });
    flow.transition(desk.who(login), taskId, "act", { action: "approve" }, crypto.randomUUID());
  },
  remark = "Measure the cap again at the north face";
everySize(
  "Site work approvals, sent back and sent again",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      wide = w >= 1024,
      row = (reference) => root.locator('[data-ref="' + reference + '"]'),
      cycle = paper().cycle;
    page.setDefaultTimeout(20000);
    await page.clock.setFixedTime(clock);
    await projectSession(page, "venkat.s", () => code);
    await page.goto("/#/site/approvals?project=NH44-B");
    await expect(page.locator("h1")).toHaveText("Site work approvals");
    await expect(row("DMS-0062")).toContainText("Pile cap P8");
    await expect(row("DMS-0062")).toContainText("Venkat S");
    await expect(row("SRQ-0022")).toBeVisible();
    await expect(row("WI-0203")).toBeVisible();
    await expect(root.locator('[data-list="me"]')).toHaveAttribute("aria-pressed", "true");
    if (wide) await expect(row("DMS-0062")).toContainText("12 h");
    await review(page, w, "with-me");
    await root.locator('[data-list="open"]').click();
    await expect(row("DPR-0007")).toContainText("Srikanth M");
    await review(page, w, "all");
    await root.locator('[data-list="done"]').click();
    await expect(row("DLR-0035")).toContainText("Approved");
    await review(page, w, "decided", false);
    await root.locator('[data-list="me"]').click();
    // On the computer from the list, on a phone from the bar at the bottom.
    if (wide) {
      await button(row("DMS-0062"), "Send back").click();
      await expect(dialog).toContainText("At least 10 characters");
      await review(page, w, "send-back", false);
    } else {
      await row("DMS-0062").click();
      await expect(page.locator("h1")).toHaveText("DMS-0062");
      await expect(root).toContainText("NH44-STR-PC-08 Rev 1");
      await expect(root).toContainText("Not in the progress and not in the daily match until Venkat S approves");
      await expect(button(page.locator(w < 768 ? ".phoneAction" : ".protocol"), "Approve").first()).toBeVisible();
      await review(page, w, "one");
      await button(page, "Send back").filter({ visible: true }).first().click();
    }
    await dialog.locator("textarea").fill(remark);
    await button(dialog, "Send back").click();
    await expect.poll(() => paper().status).toBe("RETURNED");
    await page.goto("/#/site/approvals?project=NH44-B");
    await expect(row("SRQ-0022")).toBeVisible();
    await expect(row("DMS-0062")).toHaveCount(0);
    // Its maker reads the remark on the sheet, answers in the thread and sends it.
    await projectSession(page, "mahender.g", () => code);
    await page.goto("/#/site/measure?project=NH44-B&id=" + sheet().id);
    await expect(root).toContainText(remark);
    const box = root.locator('[data-protocol="' + type + '"]');
    await button(box, "Thread").click();
    await box.locator("textarea").fill("Approved by phone. See DLR-0035");
    await button(box, "Send").click();
    await expect(box.getByRole("link", { name: "DLR-0035" }).first()).toBeVisible();
    // The words changed nothing.
    expect(paper().status).toBe("RETURNED");
    await review(page, w, "thread");
    await button(box, "Approval").click();
    await expect(box).toContainText("Discussed in the thread");
    await button(page, "Send for check").filter({ visible: true }).first().click();
    await expect.poll(() => paper().status).toBe("SUBMITTED");
    expect(paper().cycle).toBe(cycle + 1);
    await expect(box).toContainText("Cycle " + (cycle + 1));
    await expect(box).toContainText(remark);
    await review(page, w, "cycle-2");
    await button(box, "History").click();
    await expect(box).toContainText("Sent again");
    await expect(box).toContainText("Mahender G");
    await review(page, w, "history");
    // The next width starts with the Project Manager again.
    approve("gopal.k");
  },
  400000,
);
everySize(
  "The Site work group and a work item",
  async (page, w) => {
    const root = page.locator(".sitePage");
    await page.clock.setFixedTime(clock);
    await projectSession(page, "srikanth.m", () => code);
    await page.goto("/#/site/approvals?project=NH44-B");
    await expect(root.locator('[data-ref="DPR-0007"]')).toBeVisible();
    await root.locator('[data-list="group"]').click();
    const group = root.locator('[data-group="NH44-B"]');
    await group.locator("textarea").fill("WI-0203 waits for the binding wire");
    await button(group, "Send").click();
    await expect(group.getByRole("link", { name: "WI-0203" }).first()).toBeVisible();
    await review(page, w, "group");
    await group.getByRole("link", { name: "WI-0203" }).first().click();
    const box = root.locator('[data-protocol="SITE_WORK_ITEM"]');
    await expect(box).toContainText("Reviewer check");
    await expect(box).toContainText("Venkat S");
    await review(page, w, "work-item");
    expect(one("SELECT state FROM site_work_items WHERE reference='WI-0203'").state).toBe("REVIEW");
  },
  200000,
);
test("without the right there is no page", async ({ page }) => {
  await projectSession(page, "pavan.r", () => code);
  await page.goto("/#/home");
  const status = await page.evaluate(() => fetch("/api/v1/site/approvals").then((r) => r.status));
  expect(status).toBe(403);
});
