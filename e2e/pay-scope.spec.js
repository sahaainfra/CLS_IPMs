import { expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { projectSession } from "./two-projects-fixture";
everySize("Project manager salary register", async (page) => {
  await projectSession(page, "ramesh.p");
  await page.goto(
    "/#/payroll/reports?project=LVR-A&period=Range&from=2026-12&to=2026-12",
  );
  const desk = page.locator(".payPage");
  await expect(desk.locator(".payGrid h2")).toHaveText("Salary register");
  await expect(desk.locator("[data-report]")).toHaveCount(1);
  await expect(desk).not.toContainText("NH44-B");
  await expect(
    desk.getByRole("button", { name: /Excel|PDF|Print/ }),
  ).toHaveCount(0);
  await page.goto("/#/payroll/statement-runs?project=LVR-A&month=2026-12");
  const runs = page.locator(".payRuns");
  await runs
    .getByText("Salary", { exact: true })
    .first()
    .click({ timeout: 10000 });
  await expect(runs.locator(".payRecord").first()).toContainText("Net");
});
