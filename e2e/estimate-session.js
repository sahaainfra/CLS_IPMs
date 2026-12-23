import { expect } from "@playwright/test";

import { projectSession } from "./two-projects-fixture";
import { bigEnough, noOverflow } from "./cls-page-helpers";
export async function estimateSession(page, w) {
  await projectSession(page, "lakshmi.k");
  const read = async (path) =>
    (await (await page.request.get("/api/v1/" + path)).json()).data;
  const { id } = (await read("est/estimates?projectId=LVR-A")).rows.find(
    (x) => x.code === "EST-0012",
  );
  const ra = (await read("mdm/rate-analyses?projectId=LVR-A")).rows.find(
    (x) => x.code === "RA-0231",
  );
  const root = page.locator(".estRecords").first();
  async function open(name, path, label) {
    await page.goto("/#/" + path);
    await expect(root).toContainText(label);
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
      await noOverflow(page);
      await bigEnough(page);
    }
    await page.evaluate(() => scrollTo(0, 0));
    if (process.env.EST_MODULE_SHOTS || process.env.EST_SHOTS)
      await page.screenshot({
        path:
          (process.env.EST_MODULE_SHOTS
            ? "audit-reports/fresh-ui/09-est/109-pricing-"
            : "audit-reports/fresh-ui/09-pricing/") +
          name +
          "-" +
          w +
          ".png",
      });
  }
  return { root, open, ra, id };
}
