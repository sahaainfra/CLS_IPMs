import { test, expect } from "@playwright/test";
import { seedFinance } from "../seeds/demo/subFinance.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code;
test.use({
  actionTimeout: 30000,
  screenshot: "only-on-failure",
  permissions: ["geolocation"],
  geolocation: { latitude: 15.83, longitude: 78.05 },
});
usePersonalServer(
  (d) => {
    seedFinance(d);
    expect(seedFinance(d)).toBe(0);
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => {
    code = m.code;
  },
);
everySize(
  "Advances, guarantees and retention",
  async (page, w) => {
    const root = page.locator(".financePage"),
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
          path: "audit-reports/fresh-ui/ERP-071/" + key + "-" + w + ".png",
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        });
      }
    }
    const check = async (values) => {
      for (const v of values) await expect(root).toContainText(v);
    };

    if (w !== 390) await projectSession(page, "mounika.s", () => code);
    await page.goto("/#/ctr/advances?project=NH44-B");
    await check([
      "WOP-0002",
      "Krishna Piling",
      "14,55,400.00",
      "12,12,190.00",
      "2,43,210.00",
      "Ends in 72 days",
      "SAD-0001",
    ]);
    await review("advances");
    await button("New advance").click();
    await check(["Advance type", "Maximum"]);
    await review("new-advance");
    await button("Cancel").click();
    await root.getByRole("button", { name: /SAD-0001/ }).click();
    await check(["8,28,000.00", "Waiting for work order approval"]);
    await button("Submit").click();
    await expect(root.getByRole("alert")).toHaveText(
      "Waiting for the bank guarantee",
    );
    await review("advance-draft");
    await page.goto("/#/ctr/sub-guarantees?project=NH44-B");
    await check(["7720", "28 Feb 2027", "Ends in 72 days", "Ask to extend"]);
    await review("guarantees");
    await button("Defect liability").click();
    await check(["Sri Ganga", "13 days left", "31 Dec 2026", "1,12,400.00"]);
    await review("defects");
    await button("Retention").click();
    await check(["7,18,495.00", "6,06,095.00", "RTR-0001"]);
    await button("Due in 30 days").click();
    await expect(root).not.toContainText("WOP-0002");
    await check(["RTR-0001", "31 Dec 2026"]);
    await review("retention");
    await root.getByRole("button", { name: /RTR-0001/ }).click();
    await check([
      "Release checklist",
      "No open NCR",
      "No recovery pending",
      "31 Dec 2026",
    ]);
    await review("checklist");
  },
  420000,
);
