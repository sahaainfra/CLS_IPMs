import { expect } from "@playwright/test";
import { noOverflow, bigEnough } from "./cls-page-helpers";
export async function reviewProjects(page, w, name = "", folder = "11-proj") {
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((n, v) => n.classList.toggle("comfortable", v), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    const cut = await page
      .locator(".projHome,.projPage,.budHome,.budPage")
      .evaluateAll((roots) =>
        roots.flatMap((root) =>
          [
            ...root.querySelectorAll(
              "button,label,summary,h1,h2,dd,dt,.status,.steps li",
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
            .map((el) => el.textContent.slice(0, 64)),
        ),
      );
    expect(cut).toEqual([]);
  }
  if (name && process.env.PROJ_SHOTS) {
    if (name === "detail" || name === "chart")
      await page
        .locator(name === "detail" ? ".detail:visible" : ".setupChart")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
    const target = {
      "128-charts": ".budCharts",
      "128-review": ".detail:visible",
      "128-change": ".detail:visible",
      "import-preview": ".projEditor .compareLine",
      "location-report": ".projPage article",
      "assign-action": ".projEditor [name=sourceId]",
      "risk-form": ".projEditor [name=likelihood]",
      "119-money": ".projSummary article:last-of-type",
    }[name];
    if (target)
      await page
        .locator(target)
        .first()
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.screenshot({
      path: `audit-reports/fresh-ui/${folder === "12-bud" ? folder : "11-proj/126"}/${name}-${w}.png`,
    });
  }
}
