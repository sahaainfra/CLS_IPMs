import { expect } from "@playwright/test";
import { everySize, updateView, tileMatchesList } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
usePersonalServer();
everySize("my-profile", async (page, w) => {
  await projectSession(page, "mahesh.r");
  const profile = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/ui/me/profile" &&
      url.searchParams.get("projectId") === "LVR-A" &&
      response.request().method() === "GET";
  });
  await page.goto("/#/me?project=LVR-A");
  await expect(page.getByRole("button", { name: "Lakeview", exact: true })).toBeVisible();
  const response = await profile;
  expect(response.status()).toBe(200);
  const { data } = await response.json();
  expect(data.self).toBe(true);
  expect(data.who.posts.map((post) => post.project)).toEqual(["LVR-A"]);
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
