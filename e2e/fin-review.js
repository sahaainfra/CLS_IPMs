import { expect } from "@playwright/test";
import { noOverflow, bigEnough } from "./cls-page-helpers";
// The same person with Telugu chosen.
export const inTelugu = (page) =>
  page.route("**/api/v1/auth/me", async (r) => {
    const res = await r.fetch(),
      body = await res.json();
    (body.data ?? body).language = "te";
    await r.fulfill({ response: res, json: body });
  });
// Both densities at one width: no sideways scroll, targets, no clipped text.
export async function review(page, w, key, root = ".finSetup") {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate(
        (node, large) => node.classList.toggle("comfortable", large),
        comfortable,
      );
    await noOverflow(page);
    await bigEnough(page);
    const clipped = await page.locator(root).evaluateAll((roots) =>
      roots.flatMap((node) =>
        [
          ...node.querySelectorAll(
            "button,summary,h1,h2,label,.status,.steps li,li b",
          ),
        ]
          .filter((el) => {
            const css = getComputedStyle(el);
            return (
              // The one-line page title: density.spec.js checks its tooltip.
              !el.matches(".pageTitle[title] > h1") &&
              el.checkVisibility() &&
              el.clientWidth &&
              ((css.overflowX !== "visible" &&
                el.scrollWidth > el.clientWidth + 2) ||
                (css.overflowY !== "visible" &&
                  el.scrollHeight > el.clientHeight + 2))
            );
          })
          .map((el) => el.textContent.slice(0, 60)),
      ),
    );
    expect(clipped, key + " " + w + " " + comfortable).toEqual([]);
  }
  if (process.env.FIN_SHOTS && [360, 1280].includes(w))
    await page.screenshot({
      path: "audit-reports/fresh-ui/14-finance/" + key + "-" + w + ".png",
      fullPage: true,
      style: ".frame{position:relative}.frame .bottom{position:absolute}",
    });
}
