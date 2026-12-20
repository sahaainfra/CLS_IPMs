import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { pages } from "../src/shared/payPages";
usePersonalServer();
everySize("Payroll registers", async (page, w) => {
  await projectSession(page, "swathi.g");
  for (const [k, def] of Object.entries(pages)) {
    await page.goto("/#/payroll/" + k + "?project=all");
    const view = page.locator(".payBook");
    await expect(view.locator("h1")).toHaveText(def.label);
    const rows = view.locator(".payRow");
    await expect(rows.first()).toContainText("LVR-A");
    await expect(rows.last()).toContainText("NH44-B");
    await rows.last().click();
    await expect(view.locator(".payDetail:visible")).toContainText("NH44-B");
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const xl of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, x) => el.classList.toggle("xl", x), xl);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (process.env.UPDATE_SHOTS)
      await page.screenshot({
        path:
          "audit-reports/fresh-ui/" +
          (Object.keys(pages).indexOf(k) < 6
            ? "053"
            : Object.keys(pages).indexOf(k) < 12
              ? "054"
              : "055") +
          "/" +
          k +
          "-" +
          w +
          ".png",
      });
    if (!def.view) {
      await view
        .getByRole("button", { name: /New record/ })
        .first()
        .click();
      await expect(view.locator("form")).toContainText("Save draft");
      if (k === "contractor-wages") {
        await view.getByLabel("Title").fill("Verified crew");
        await view.getByLabel("Effective date").fill("2026-12-20");
        await view.getByLabel("Contractor", { exact: true }).fill("Tile crew");
        await view.getByLabel("Workers").fill("4");
        await view.locator("[name=claimedPaise]").fill("1400");
        await view.locator("[name=amountPaise]").fill("1300.45");
        await view.getByLabel("Verification evidence").fill("December muster");
        await view.getByRole("button", { name: "Save draft" }).click();
        await expect(view.locator(".payDetail:visible")).toContainText(
          "₹1,300.45",
        );
      }
      await noOverflow(page);
      await bigEnough(page);
    }
  }

  await page.goto("/#/payroll/my-payslips?project=all");
  const slips = page.locator(".paySlips details");
  await expect(slips).toHaveCount(2);
  await slips.first().locator("summary").click();
  await expect(slips.first()).toContainText("Gross pay");
  for (const xl of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("xl", x), xl);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/055/my-payslips-" + w + ".png",
    });
});
