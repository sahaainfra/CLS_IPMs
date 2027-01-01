import { checkTargets } from "./target-size";
import { test, expect } from "@playwright/test";
export const base = "/src/client/platform/shell/#";
export function everySize(group, pages, timeout = 150000, refusals = []) {
  test(group + " routes, touch sizes and Comfortable", async ({ page }) => {
    test.setTimeout(timeout);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      // A missing file says its address too. A refusal that the test asks for is told by
      // the browser as an error, and is none.
      if (m.type() === "error" && !refusals.includes(m.text()))
        errors.push([m.text(), m.location().url].filter(Boolean).join(" "));
    });
    const width = page.viewportSize().width;
    for (const w of width === 390 ? [360, 390] : [width]) {
      await page.setViewportSize({
        width: w,
        height: { 360: 740, 390: 844, 768: 1024, 1280: 800 }[w],
      });
      if (typeof pages === "function") {
        await pages(page, w);
        continue;
      }
      for (const { path, label } of pages) {
        await page.goto(base + path);
        await expect(page.locator("h1")).toHaveText(label);
        if (path.includes("tab=print"))
          await expect(page.locator(".chainGrid>div")).toHaveCount(18);
        await page.evaluate(() => document.fonts.ready);
        for (const comfortable of [false, true]) {
          const issues = await page.evaluate((x) => {
            document.querySelector(".frame").classList.toggle("comfortable", x);
            const res = [];
            if (document.documentElement.scrollWidth > innerWidth)
              res.push("overflow");
            for (const el of document.querySelectorAll(
              ".adminView button,.adminView select,.adminView input,.adminView summary",
            )) {
              const { width, height } = el.getBoundingClientRect();
              if (width && el.scrollWidth > el.clientWidth + 1)
                res.push(el.textContent + " " + width + "x" + height);
            }
            return res;
          }, comfortable);
          await checkTargets(
            page.locator(".adminView :is(button,select,input,summary)"),
            path,
          );
          expect
            .soft(issues, path + " " + w + " Comfortable=" + comfortable)
            .toEqual([]);
          if (!comfortable && process.env.STEP3_SHOTS)
            await page.screenshot({
              path:
                "audit-reports/fresh-ui/" +
                group +
                "/" +
                path.split("/").pop().replace("?tab=", "-") +
                "-" +
                w +
                ".png",
              fullPage: true,
              style:
                ".frame{position:relative}.frame .bottom{position:absolute}",
            });
        }
      }
    }
    expect(errors).toEqual([]);
  });
}
export function home(group) {
  test(group + " routes and filters", async ({ page }) => {
    const url = base + "/" + group + "/home";
    await page.goto(url);
    await expect(page.locator(".workRow")).toHaveCount(6);
    await page.locator(".workRow").first().press("ArrowDown");
    await expect(page.locator(".workRow").nth(1)).toHaveAttribute(
      "aria-current",
      "true",
    );
    await page.locator(".worklist>.chips button").nth(1).click();
    await page.reload();
    await expect(page.locator(".workRow")).toHaveCount(1);
    await page.locator(".detail:visible button").first().click();
    await expect(
      page.locator("button[aria-expanded=true].workRow"),
    ).toHaveCount(1);
    await page.goto(url + "?project=LVR-A");
    await expect(page.locator(".workRow")).toHaveCount(3);
    await expect(page.locator(".stats strong").first()).toHaveText(
      group === "core" ? "24" : "52",
    );
    await page.locator(".stats button").first().click();
    await expect(page).toHaveURL(/project=LVR-A/);
    await page.evaluate(() => localStorage.setItem("cls:role", "1"));
    await page.reload();
    await expect(page.locator("h1")).toContainText("unavailable");
  });
}

export async function chooseProject(page, index) {
  const phone = page.viewportSize().width < 768;
  if (phone) await page.locator(".top .projectPill").click();
  const choices = page.locator(
    (phone ? "dialog" : ".top") + " .segments button",
  );
  await choices.nth(index).click();
}
