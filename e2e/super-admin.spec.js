import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("Super Admin", async (page, w) => {
  await projectSession(page, "it.admin");
  await page.goto("/#/admin/super?project=all");
  await expect(page.locator("h1")).toHaveText("Super Admin");
  await updateView(page, w, "J", "super-admin");
  await page.getByRole("button", { name: /High-risk roles/ }).click();
  await expect(page.locator(".opsList")).toContainText("DIR");
  await page.goto("/#/admin/backups?project=all");
  await expect(page.locator("h1")).toHaveText("Backups");
  await updateView(page, w, "J", "backups");
  await page.getByLabel("Reason").fill("Monthly test");
  await page.getByRole("button", { name: "Run backup now" }).click();
  await expect(page.locator("summary.warn").first()).toContainText("Failed");
  await projectSession(page, "ramesh.p");
  await page.goto("/#/admin/it-requisitions?project=LVR-A");
  await expect(page.locator("h1")).toHaveText("IT requisitions");
  await page
    .getByRole("combobox", { name: "Person", exact: true })
    .selectOption("CLS:kiran.j");
  await page
    .getByRole("combobox", { name: "Role", exact: true })
    .selectOption("SK");
  await page.getByLabel("Reason").fill("Cover the site store");
  await updateView(page, w, "J", "it-requisitions");
  const requests = page.locator(".ops article");
  const previousCount = await requests.count();
  await page.getByRole("button", { name: "Submit", exact: true }).click();
  await expect(requests).toHaveCount(previousCount + 1);
  await expect(page.locator(".ops article").first()).toContainText(
    "Management",
  );
  const first = page.locator(".ops article").first();
  if (!(await first.getByRole("button", { name: "Review approvals" }).count()))
    await first.getByRole("button").first().click();
  await first.getByRole("button", { name: "Review approvals" }).click();
  await expect(
    page.getByText("Cover the site store", { exact: true }).first(),
  ).toBeVisible();
});
