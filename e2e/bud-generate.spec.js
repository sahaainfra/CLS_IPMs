import { expect, test } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { updateView } from "./cls-page-helpers";
usePersonalServer(({ db }) => {
  const p = db
    .prepare(
      "SELECT id,budget_snapshot FROM proj_records WHERE kind='PACK' AND state='APPROVED' AND project_id='LVR-A' AND budget_snapshot IS NOT NULL",
    )
    .get();
  const snap = JSON.parse(p.budget_snapshot);
  Object.values(snap.itemsByLine)
    .flatMap((l) => l.rows)
    .find((r) => r.resource === "Curing compound").rate_paise = 0;
  db.prepare("UPDATE proj_records SET budget_snapshot=? WHERE id=?").run(
    JSON.stringify(snap),
    p.id,
  );
  db.prepare(
    "UPDATE bud_documents SET deleted_at='fixture' WHERE project_id='LVR-A' AND kind='BUDGET'",
  ).run();
});
test("Generate budget from an unbudgeted contract", async ({ page }) => {
  test.setTimeout(180000);
  await projectSession(page, "kavitha.n");
  await page.goto("/#/bud/generate?project=LVR-A");
  const desk = page.locator(".budDesk");
  await desk.getByLabel(/Curing compound/).fill("180");
  await desk.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(desk).toContainText("₹131,40,00,000.00");
  await updateView(page, page.viewportSize().width, "-budget", "rates");
  await desk.getByRole("button", { name: "Save draft" }).click();
  await expect(desk).toContainText("Budget Workbench");
  await expect(desk).toContainText("Draft");
  await desk.getByRole("button", { name: "Phasing", exact: true }).click();
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes("/phasing/generate") && r.ok(),
    ),
    desk.getByRole("button", { name: "Phase all lines" }).click(),
  ]);
  await expect(
    desk.getByRole("button", { name: "Phasing", exact: true }),
  ).toBeVisible();
  await desk.getByRole("button", { name: "Phasing", exact: true }).click();
  await expect(desk).toContainText("Phasing adds up");
});
