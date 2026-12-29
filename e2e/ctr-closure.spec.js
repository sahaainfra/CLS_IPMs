import { test, expect } from "@playwright/test";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
    // An order of these records that is closed, for its certificate.
    d.db
      .prepare(
        "UPDATE ctr_work_orders SET state='CLOSED',closed_on='2026-12-18' WHERE company_id='CLS' AND reference='WOP-0002'",
      )
      .run();
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Closing a work order",
  async (page, w) => {
    const root = page.locator(".closingPage"),
      dialog = page.getByRole("dialog"),
      button = (name, place = root) =>
        place.getByRole("button", { name, exact: true }),
      band = root.locator(".noteBand");
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        const still = await page.addStyleTag({
          content: ".notePage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-076/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    // The list, then what is still open on the order of Bhavani.
    await projectSession(page, "pavan.r", () => code);
    await page.goto("/#/ctr/closing?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Final bill");
    await expect(root).toContainText("WOP-0001");
    await review("closing-list");
    await page.goto("/#/ctr/work-orders/WOP-0001/closure?project=LVR-A");
    await expect(band).toContainText("WOP-0001");
    await expect(root).toContainText("4 things are open");
    await review("closing-live");
    await button("Open checklist").first().click();
    const row = (name) =>
      root.locator(".closingItem").filter({ hasText: name });
    await expect(row("Advance recovered")).toContainText("₹5,27,730.00");
    await expect(row("Advance recovered")).toContainText("Open");
    await expect(row("Debit notes decided")).toContainText(
      "SDN-0003 · Disputed",
    );
    await expect(row("NCRs closed")).toContainText("Open");
    await expect(row("Material account")).toContainText(
      "Recovered on SRA-0001",
    );
    await expect(row("Material account")).toContainText("Clear");
    await review("checklist");
    // Each row opens the page where it is put right.
    await row("Debit notes decided").click();
    await expect(page.locator("h1")).toHaveText("Debit notes");
    await page.goto("/#/ctr/work-orders/WOP-0001/closure?project=LVR-A");
    await expect(band).toContainText("WOP-0001");
    if (w !== 390) {
      await button("Start closing").click();
      await expect(dialog).toContainText("Say why it closes now");
      await dialog
        .getByLabel("Why it closes now")
        .fill("The tower is handed over early");
      await review("start", false);
      await button("Start closing", dialog).click();
      await expect(dialog).toHaveCount(0);
    }
    await expect(band).toContainText("Closing started");
    // The other project is refused, and shows nothing.
    const denied = await page.request.get(
      "/api/v1/ctr/no-dues?projectId=NH44-B",
    );
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("Sri Ganga");
    // The order that was closed before the ERP, and its no-dues.
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/ctr/work-orders/WOP-0003/closure?project=NH44-B");
    await expect(band).toContainText("Closed");
    await expect(root).toContainText("Sri Ganga Earthworks");
    await expect(root).toContainText("NDC-0001");
    await expect(root).toContainText("₹1,12,400.00");
    await review("closing-closed");
    await page.goto("/#/ctr/no-dues?project=NH44-B");
    await expect(page.locator("h1")).toHaveText("No dues");
    await expect(root).toContainText("NDC-0001");
    await review("no-dues-list");
    if (w !== 390) {
      // Quality answers from My day.
      await projectSession(page, "deepa.s", () => code);
      await page.goto("/#/ctr/no-dues/NDC-0001?project=NH44-B");
      await expect(root).toContainText("Yadagiri M · 18 Dec 2026");
      await expect(root).toContainText("4 / 6");
      await expect(root).toContainText("Your answer");
      await review("no-dues");
      await button("Name amount").click();
      await dialog.getByLabel("Amount to recover").fill("2500");
      await dialog.getByLabel("What it is for").fill("Cube tests not paid");
      await review("name-amount", false);
      await button("Close", dialog).first().click();
      await page.goto("/#/my-day?project=NH44-B");
      const mine = page.locator(".dayAnswer");
      await expect(mine).toHaveCount(1);
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-076/my-day-" + w + ".png",
      });
      await button("Confirm nil", mine).click();
      await button("Confirm nil", dialog).click();
      await expect(mine).toHaveCount(0);
    }
    if (w !== 360)
      for (const [login, said] of [
        ["venkat.s", "Waiting for approval"],
        ["lakshmi.v", "Approved"],
      ]) {
        await projectSession(page, login, () => code);
        await page.goto("/#/ctr/no-dues/NDC-0001?project=NH44-B");
        await expect(root).toContainText("5 / 6");
        if (login === "venkat.s") {
          await button("Approvals").click();
          await button("Approve").click();
          await button("Details").click();
        } else {
          await button("Confirm nil").click();
          await button("Confirm nil", dialog).click();
          await expect(root).toContainText("6 / 6");
        }
        await expect(band).toContainText(said);
      }
    if (w !== 360) await review("no-dues-approved");
    await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/ctr/completion-certificates?project=NH44-B");
    await expect(page.locator("h1")).toHaveText("Completion certificates");
    if (w !== 390) {
      await expect(root).toContainText("No certificates here");
      await button("New certificate").click();
      await dialog
        .getByLabel("Work order")
        .selectOption({ label: "WOP-0002 · Krishna Piling" });
      await review("new-certificate", false);
      await button("Make", dialog).click();
      await expect(band).toContainText("SCC-0001");
      await button("Submit for approval").click();
      await expect(band).toContainText("Waiting for approval");
      await projectSession(page, "gopal.k", () => code);
      await page.goto("/#/ctr/completion-certificates/SCC-0001?project=NH44-B");
      await button("Approve").click();
      await expect(button("Approve")).toHaveCount(0);
      await page.goto("/#/ctr/completion-certificates?project=NH44-B");
    }
    await expect(root).toContainText("SCC-0001");
    await review("certificates");
    if (w !== 360) {
      await projectSession(page, "venkat.s", () => code);
      await page.goto("/#/ctr/completion-certificates/SCC-0001?project=NH44-B");
      await root.getByLabel("Remarks").fill("Good work on the deep piles");
      await review("certificate-remarks");
      await button("Approve").click();
      await expect(root.locator(".noteQuote")).toContainText(
        "Good work on the deep piles",
      );
    }
    await page.goto("/#/ctr/completion-certificates/SCC-0001?project=NH44-B");
    await expect(root).toContainText("Krishna Piling");
    await review("certificate");
  },
  420000,
);
