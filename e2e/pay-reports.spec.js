import { checkTargets } from "./target-size";
import { expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { projectSession } from "./two-projects-fixture";
everySize("Payroll", async (page, width) => {
  await projectSession(page, "swathi.g");
  const dir = process.env.PAY_SAMPLES;
  await page.goto("/#/payroll/costs?project=all");
  await expect(page.locator(".payTiles")).toBeVisible();
  if (dir) await page.screenshot({ path: dir + "/home-" + width + ".png" });
  await page
    .locator(".payPage")
    .getByRole("link", { name: "Reports", exact: true })
    .click();
  await page.goto(
    "/#/payroll/reports?project=all&period=Range&from=2026-04&to=2026-12",
  );
  await expect(page.locator(".payGrid h2")).toHaveText(
    "Staff cost by designation",
  );
  await expect(page.locator("[data-report]")).toHaveCount(21);
  for (const comfortable of [true, false]) {
    const issues = await page.evaluate((x) => {
      document.querySelector(".frame").classList.toggle("comfortable", x);
      const errors = [];
      if (document.documentElement.scrollWidth > innerWidth)
        errors.push([
          innerWidth,
          document.documentElement.scrollWidth,
          ...Array.from(document.querySelectorAll("*"))
            .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
            .slice(0, 6)
            .map((e) => [
              e.tagName,
              e.className,
              e.getBoundingClientRect().right,
            ]),
        ]);
      for (const el of document.querySelectorAll(
        ".payPage button,.payPage input,.payPage select,.payPage a,.payEntry .downloads",
      )) {
        const { width, height } = el.getBoundingClientRect();
        if (
          width &&
          (el.scrollWidth > el.clientWidth + 1)
        )
          errors.push([el.textContent, width, height, el.scrollWidth]);
      }
      return errors;
    }, comfortable);
    await checkTargets(page.locator(".payPage :is(button,input,select,a)"));
    expect.soft(issues).toEqual([]);
  }
  if (dir) await page.screenshot({ path: dir + "/payroll-" + width + ".png" });
  if (width === 1280) {
    await page.getByRole("button", { name: "Download pack" }).click();
    await page.getByRole("checkbox", { name: "Staff cost by month" }).check();
    await page.getByRole("checkbox", { name: "Month on month trend" }).check();
    const files = [];
    const capture = (file) => files.push(file.suggestedFilename());
    page.on("download", capture);
    await page.getByRole("button", { name: "Excel (2)" }).click();
    await expect.poll(() => files.length).toBe(2);
    page.off("download", capture);
    expect(files[0]).toContain("pay-cost-by-month");
    expect(files[1]).toContain("pay-trend");

    for (const key of dir
      ? [
          "cost-by-month",
          "yearly-cost",
          "cost-by-project",
          "cost-by-designation",
          "cost-by-department",
          "trend",
        ]
      : ["trend"]) {
      const row = page.locator('[data-report="' + key + '"]');
      for (const label of ["Excel", "PDF"]) {
        const [file] = await Promise.all([
          page.waitForEvent("download", { timeout: 15000 }),
          row.getByRole("button", { name: label, exact: true }).click(),
        ]);
        expect(file.suggestedFilename()).toContain("pay-" + key);
        if (dir) await file.saveAs(dir + "/" + file.suggestedFilename());
      }
    }
  }
  await page.locator(".payFilters select").nth(1).selectOption("LVR-A");
  await expect(page.locator(".payMeter")).toHaveCount(1);
  await page.locator(".payFilters select").nth(2).selectOption("Department");
  await page.reload();
  await expect(page.locator(".payGrid h2")).toHaveText("Cost by department");
});
