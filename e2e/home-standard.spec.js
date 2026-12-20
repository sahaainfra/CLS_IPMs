import { expect } from "@playwright/test";
import { everySize, updateView, tileMatchesList } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("home-standard", async (page, w) => {
  await projectSession(page, "suresh.k");
  await page.goto("/#/hr/home?project=all");
  const home = page.locator(".setupHome");
  await expect(home).toContainText("Approvals by age");
  await expect(home).toContainText("Dashboard snapshot");
  await updateView(page, w, "F", "home-standard");
  if (w === 1280) {
    await home.getByText("Dashboard snapshot", { exact: true }).click();
    for (const name of ["PDF", "Excel"]) {
      const download = page.waitForEvent("download", { timeout: 35000 });
      await home
        .locator(".updates")
        .getByRole("button", { name, exact: true })
        .click();
      expect((await download).suggestedFilename()).toContain("hr-dashboard");
    }
  }
  await tileMatchesList(page, home.locator(".stats button").nth(2));
  for (const [user, mod] of [
    ["admin.cls", "iam"],
    ["sridhar.v", "core"],
  ]) {
    await projectSession(page, user);
    await page.goto("/#/" + mod + "/home?project=all");
    await expect(home).toContainText("Approvals by age");
    await updateView(page, w, "F", mod + "-home");
  }
});
