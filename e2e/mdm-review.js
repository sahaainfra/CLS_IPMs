import { expect } from "@playwright/test";
import { bigEnough, noOverflow } from "./cls-page-helpers";

export async function reviewMaster(page, key, width) {
  if (!process.env.MDM_REVIEW) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, large) => el.classList.toggle("comfortable", large), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page
      .locator(".mdmHome, .mdmBook")
      .evaluateAll((roots) => {
        const failures = [];
        for (const root of roots) {
          for (const el of root.querySelectorAll(
            "button, summary, h1, h2, .status, label, a[href]",
          )) {
            // The one-line page title: density.spec.js checks its tooltip.
            if (el.matches(".pageTitle[title] > h1")) continue;
            if (!el.checkVisibility() || !el.clientWidth) continue;
            const css = getComputedStyle(el);
            if (
              (css.overflowX !== "visible" &&
                el.scrollWidth > el.clientWidth + 2) ||
              (css.overflowY !== "visible" &&
                el.scrollHeight > el.clientHeight + 2)
            )
              failures.push(el.textContent.slice(0, 64));
          }
        }
        return failures;
      });
    expect(clipped, key + " " + width + " XL=" + comfortable).toEqual([]);
  }
  await page.screenshot({
    path: "audit-reports/fresh-ui/26-mdm/" + key + "-" + width + ".png",
  });
}
