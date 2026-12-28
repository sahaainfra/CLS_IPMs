import { checkTargets } from "./target-size";
import { expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { projectSession } from "./two-projects-fixture";
const reports = [
  "pf",
  "esi",
  "pt",
  "tds",
  "bank-transfer",
  "cash-pay",
  "no-bank",
  "attendance-vs-pay",
  "lop",
  "overtime",
];
const pages = [
  "home",
  "reports",
  "runs",
  "warnings",
  "my-payslips",
  "wage-register",
  ...reports,
];
everySize("Payroll home and statement", async (page, width) => {
  await projectSession(page, "swathi.g");
  const dir = process.env.PAY_REVIEW;
  for (const slug of pages) {
    const home = slug === "home",
      hub = slug === "reports";
    await page.goto(
      "/#/payroll" +
        (home
          ? "/costs"
          : "/" +
            ({
              runs: "statement-runs",
              "my-payslips": "my-statement",
              "wage-register": "wage-statement",
            }[slug] || slug)) +
        "?project=LVR-A&month=2026-12&to=2026-12",
    );
    await expect(
      page.locator(
        home ? ".payLinks" : hub ? ".payGrid" : '[data-ready="' + slug + '"]',
      ),
    ).toBeVisible();
    if (home) await expect(page.locator(".payLinks a")).toHaveCount(14);
    if (slug === "my-payslips")
      await expect(page.locator(".payPage").first()).toContainText("E1002");
    if (reports.includes(slug))
      await expect(page.locator(".payGrid")).toContainText("Total");
    await page.evaluate(() => document.fonts.ready);
    for (const comfortable of [true, false]) {
      const issues = await page.evaluate((x) => {
        document.querySelector(".frame").classList.toggle("comfortable", x);
        const problems = [];
        if (document.documentElement.scrollWidth > innerWidth)
          problems.push("sideways scroll");
        for (const e of document.querySelectorAll(
          ".payPage :is(a,input,select,button,summary,td,th,span,h1,h2,small,strong)",
        )) {
          const { width, height } = e.getBoundingClientRect();
          // The one-line page title: density.spec.js checks its tooltip.
          if (!width || e.matches(".pageTitle[title] > h1")) continue;
          if (e.clientWidth && e.scrollWidth > e.clientWidth + 1)
            problems.push(["clipped", e.tagName, e.textContent]);
        }
        return problems;
      }, comfortable);
      await checkTargets(page.locator(".payPage :is(a,input,select,button,summary)"));
      expect.soft(issues, slug + " " + width + " comfortable=" + comfortable).toEqual([]);
    }
    if (dir && ([1280, 360].includes(width) || home))
      await page.screenshot({
        path: dir + "/" + slug + "-" + width + ".png",
        fullPage: true,
        style: ".frame{position:relative}.frame .bottom{position:absolute}",
      });
    if (width === 1280 && reports.includes(slug)) {
      for (const label of ["Excel", "PDF"]) {
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 12000 }),
          page
            .locator(".payGrid")
            .getByRole("button", { name: label, exact: true })
            .click(),
        ]);
        expect(file.suggestedFilename()).toContain("pay-" + slug + "-");
        if (dir) await file.saveAs(dir + "/" + file.suggestedFilename());
      }
    }
    if (slug === "runs") {
      await page.locator(".payRuns .workRow").first().click();
      await expect(page.locator(".payRuns .protocol")).toContainText(
        "Suresh K",
      );
    }
    if (slug === "bank-transfer") {
      await page
        .locator(".payReportFields select")
        .selectOption("Demo Bank Central");
      await expect(page.locator(".payGrid")).not.toContainText(
        "Demo Bank South",
      );
      await expect(page).toHaveURL(/bank=Demo/);
    }
  }
});
