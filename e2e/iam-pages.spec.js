import { test, expect } from "@playwright/test";
import { everySize } from "./admin-checks";
import { review } from "./frame-review";
import { projectSession, projectServer } from "./two-projects-fixture";

import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

// Apply the existing everySize budget before the fixture builds and seeds the app.
test.describe.configure({ timeout: 150000 });
test.use({
  baseURL: async ({}, use) => {
    const fixture = await projectServer(
      parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD,
    );
    try {
      await use(fixture.base);
    } finally {
      fixture.close();
    }
  },
});
import { iam } from "../src/client/modules/iam/index";

everySize("IAM pages", async (page, w) => {
  await projectSession(page, "admin.cls");
  const open = async (p, scope = "all") => {
    await page.goto("/?w=" + w + "#" + p.path + "?project=" + scope);
    await expect(page.locator(".adminView h1")).toHaveText(p.label);
    await expect(page.locator(".iamPage")).toBeVisible();
  };
  for (const p of iam.slice(1)) {
    await open(p);
    const content = page.locator(".iamPage");
    if (p.path === "/welcome")
      await expect(content).toContainText("Lakeview Residency");
    if (p.path === "/account/security")
      await expect(content).toContainText("Set PIN");
    if (p.path === "/account/sessions")
      await expect(content).toContainText("This browser");
    if (p.path.endsWith("/policy"))
      await expect(content).toContainText("Password history");
    else if (p.path.startsWith("/admin/")) {
      await expect(content.locator(".groupTitle")).toHaveCount(2);
      await content.locator(".workRow").first().click();
      await expect(content.locator("dl:visible")).toHaveCount(1);
    }
    await review(
      page,
      w,
      p.path,
      ".adminView button,.adminView select,.adminView input",
    );
    if (process.env.IAM_PAGES) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path:
          "audit-reports/fresh-ui/" +
          process.env.IAM_PAGES +
          "/" +
          p.path.split("/").pop() +
          "-" +
          w +
          ".png",
      });
    }
    if (p.path === "/admin/assignments") {
      await content.getByRole("button", { name: "Roles", exact: true }).click();
      await expect(content).toContainText("Admin CLS");
    }
    if (p.path === "/admin/organisation") {
      await content.getByRole("button", { name: "Designations" }).click();
      await expect(content).toContainText("G4");
    }
    if (p.path === "/admin/effective-access")
      await expect(content).toContainText("iam.session.view");
    if (p.path === "/account/profile") {
      const name = content.locator("[name=name]");
      const value = await name.inputValue();
      await name.fill("Admin " + w);
      await content.locator("button.primary").click();
      await expect(content.getByRole("status")).toHaveText("Saved");
      await page.reload();
      await expect(name).toHaveValue("Admin " + w);
      await name.fill(value);
      await content.locator("button.primary").click();
      await expect(content.getByRole("status")).toHaveText("Saved");
    }
  }
  await open(iam[5], "NH44-B");
  await expect(page.locator(".workRow")).toHaveCount(34);
  await page.locator(".iamPage input").fill("impossible-result");
  await expect(page.locator(".iamPage")).toContainText("No matching records");
  await projectSession(page, "kiran.j");
  await open(iam[1]);
  await expect(page.locator(".iamPage")).not.toContainText("NH-44");
  await page.goto("/?w=" + w + "#/admin/roles");
  await expect(page.locator("h1")).toContainText("unavailable");
});
