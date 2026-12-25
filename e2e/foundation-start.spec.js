import { test, expect } from "@playwright/test";
import { modules } from "../src/client/modules/ui/home/homeConfig.js";
test("foundation routes serve health and existing module homes", async ({
  page,
  request,
}) => {
  const response = await request.get("/api/v1/health");
  expect(response.status()).toBe(200);
  expect((await response.json()).data).toMatchObject({
    status: "ok",
    db: "ok",
  });
  const errors = [];
  page.on("response", (r) => {
    if (r.status() >= 500) errors.push(r.url());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  // Finance opens only after a sign-in: its own files check it.
  for (const item of modules.filter((m) =>
    [
      "home",
      "company",
      "users",
      "hr",
      "collab/messages",
      "payroll",
      "master",
      "plant",
      "batching",
      "estimates",
      "projects",
      "contracts",
      "budgets",
      "planning",
      "work",
    ].includes(m.permission),
  )) {
    await page.goto("/src/client/platform/shell/#" + item.path);
    // The legacy contracts link now opens a protected dashboard.
    // ctr-sub-home exercises this link after authentication.
    if (item.permission === "contracts") {
      await expect(page.locator("h1")).toHaveText("Record or page unavailable");
      await expect(page.locator(".subHome")).toHaveCount(0);
      continue;
    }
    if (item.permission === "collab/messages")
      await expect(page.locator(".thread")).toBeVisible();
    else if (item.permission === "home")
      await expect(page.locator(".homeList")).toBeVisible();
    else await expect(page.locator("h1")).toHaveText(item.name);
    await expect(page.locator(".content")).not.toContainText(
      /not enabled|server error|page unavailable/i,
    );
  }
  expect(errors).toEqual([]);
});
