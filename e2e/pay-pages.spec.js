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
          (Object.keys(pages).indexOf(k) < 6 ? "053" : "054") +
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
      await expect(view.locator("form")).toBeVisible();
      await noOverflow(page);
      await bigEnough(page);
    }
  }
});
