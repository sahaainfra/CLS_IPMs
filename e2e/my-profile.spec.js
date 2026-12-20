import { expect } from "@playwright/test";
import { everySize, updateView, tileMatchesList } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("my-profile", async (page, w) => {
  await projectSession(page, "mahesh.r");
  await page.goto("/#/me?project=LVR-A");
  const view = page.locator(".profileGrid");
  await expect(view).toContainText("My modules");
  await expect(view).toContainText("My numbers");
  await updateView(page, w, "G", "my-profile");
  await page
    .locator(".updates summary")
    .filter({ hasText: "Save layout" })
    .click();
  await page
    .locator(".updates button")
    .filter({ hasText: "Hide" })
    .last()
    .click();
  await page
    .locator(".updates .primary")
    .filter({ hasText: "Save layout" })
    .click();
  await expect(page.locator(".resultNote")).toContainText("Saved");
});
