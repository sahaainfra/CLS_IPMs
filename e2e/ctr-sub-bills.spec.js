import { test, expect } from "@playwright/test";
import { seedBills } from "../seeds/demo/subBills.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code, db;
test.use({
  actionTimeout: 30000,
  screenshot: "only-on-failure",
  permissions: ["geolocation"],
  geolocation: { latitude: 15.83, longitude: 78.05 },
});
usePersonalServer(
  (d) => {
    db = d.db;
    seedBills(d);
    expect(seedBills(d)).toBe(0);
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
everySize(
  "Subcontractor RA bills",
  async (page, w) => {
    const root = page.locator(".raPage"),
      button = (name) => root.getByRole("button", { name, exact: true });
    async function review(key) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
      }
      if (w === 360 || w === 1280) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-070/" + key + "-" + w + ".png",
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        });
      }
    }
    async function print() {
      await button("Print").click();
      const dialog = page.getByRole("dialog");
      const paper = page.waitForEvent("download");
      await dialog.getByRole("button", { name: "Download" }).click();
      expect(await (await paper).failure()).toBeNull();
      await dialog.getByRole("button", { name: "Close" }).click();
    }
    const check = async (values) => {
      for (const v of values) await expect(root).toContainText(v);
    };
    if (w !== 390) await projectSession(page, "lakshmi.v", () => code);
    await page.goto("/#/ctr/sub-bills?project=LVR-A");
    await check(["SRA-0001", "2,73,364.49"]);
    await button("Waiting with me").click();
    await root.getByRole("button", { name: /SRA-0001/ }).click();
    await check(["Bhavani", "3,24,850.00", "2,73,364.49", "58,473.00"]);
    await button("Abstract").click();
    await check([
      "25.400 MT",
      "6,200.00",
      "99,47,900.00",
      "1,57,480.00",
      "1,01,05,380.00",
      "398.500",
      "420.00",
      "58,71,600.00",
      "1,67,370.00",
      "60,38,970.00",
      "1,58,19,500.00",
      "1,61,44,350.00",
      "BC/RA-18/26-27",
      // Since BTC-0001 (ERP-146) the client pays every part of Lakeview by its items, so the
      // steel is compared with what the client certified.
      "Paid ahead of the client",
      "Same",
    ]);
    await review("abstract");
    await button("Protocol").click();
    await check(["Lakshmi", "Pavan", "Skipped"]);
    await button("Deductions").click();
    await check([
      "CGST",
      "SGST",
      "29,236.50",
      "7,90,975.00",
      "16,242.50",
      "8,07,217.50",
      "15,81,950.00",
      "32,485.00",
      "16,14,435.00",
      "4,95,245.00",
      "46,985.51",
      "4,500.00",
      "6,497.00",
      "3,248.50",
      "SDN-0002",
    ]);
    await expect(root).not.toContainText("SDN-0003");
    await button("SMR-0001").click();
    await check(["0.638 MT"]);
    await review("deductions");
    if (w !== 360) {
      const actual = () =>
        db
          .prepare(
            "SELECT coalesce(sum(amount_paise),0) n FROM bud_cost_entries WHERE doc_no='SRA-0001' AND kind='ACTUAL' AND consumes IS NOT NULL",
          )
          .get().n;
      const before = actual();
      await button("Approve").click();
      await expect(button("Approve")).toHaveCount(0);
      await check(["Approved", "17 Jan 2027"]);
      expect(actual() - before).toBe(32485000);
      await print();
    }
    await page.goto("/#/ctr/sub-bills?project=NH44-B");
    await check(["SRA-0002", /bank change/i]);
    await root.getByRole("button", { name: /SRA-0002/ }).click();
    await check([
      "Krishna",
      "11,80,200.00",
      "11,44,200.00",
      "16 Jan 2027",
      "Payment on hold",
      /bank change/i,
    ]);
    await expect(button("Pay")).toHaveCount(0);
    await review("hold");
    if (w !== 360) await print();
  },
  420000,
);
