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
    if (k === "runs") {
      await rows.filter({ hasText: "E1002" }).first().click();
      const warnings = view.locator(".payWarnings:visible");
      await expect(warnings).toContainText("No bank account · 1");
      await warnings.getByRole("button", { name: /No bank account/ }).click();
      await expect(warnings.locator("small")).toHaveCount(1);
      await noOverflow(page);
      await bigEnough(page);
    }
    await rows.last().click();
    await expect(view.locator(".payDetail:visible")).toContainText("NH44-B");
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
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
  await expect(slips).toHaveCount(1);
  await expect(slips.locator("summary")).toContainText("₹85,000.00");
  await expect(slips.locator("article")).toHaveCount(2);
  await slips.first().locator("summary").click();
  await expect(slips.first()).toContainText("Gross pay");
  await page.getByLabel("PDF language").selectOption("te");
  const download = page.waitForEvent("download");
  await slips.first().getByRole("button", { name: "Download" }).first().click();
  expect((await download).suggestedFilename()).toMatch(
    /^payslip-2026-11-(LVR-A|NH44-B)-te\.pdf$/,
  );
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/056/my-payslips-" + w + ".png",
    });
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  if (process.env.UPDATE_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/055/my-payslips-" + w + ".png",
    });
});
