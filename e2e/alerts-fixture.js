import { seedApprovalAlerts } from "../seeds/demo/approvalAlerts.js";
import { bigEnough, noCutText, noOverflow } from "./cls-page-helpers";
import { designD } from "./design-measures";
import { seedMoney } from "./payments-fixture";
// The demo with its payments and its group chats, and the check of a page.
export const seedAlerts = ({ db, config }) => {
  seedMoney({ db, config });
  seedApprovalAlerts(db, config);
};
export const reviewAlerts = (page, w) => async (name, full = true) => {
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page);
  }
  if (full) await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: "audit-reports/fresh-ui/ERP-198/" + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main],.phoneAction{position:static!important}",
    }),
  });
};
