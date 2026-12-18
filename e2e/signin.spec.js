import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { TOTP, Secret } from "otpauth";
import { test, expect } from "@playwright/test";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
async function login(page, user) {
  await page.goto("/");
  await page.locator("#user").fill(user);
  await page.locator("#pass").fill(password);
  await page.locator(".primary").click();
  await expect(page).toHaveURL(/#\/home$/);
}
test("project-scoped home for Ramesh P", async ({ page }) => {
  await login(page, "ramesh.p");
  await expect(page.locator("h1")).toContainText("Ramesh P");
  if (page.viewportSize().width < 768) {
    const bar = page.locator(".bottom");
    await expect(bar.locator("button")).toHaveText([
      "Home",
      "My Work",
      /Chat$/,
      "My Day",
      "More",
    ]);
    await bar.getByText("My Day").click();
    await expect(page.locator(".punch option")).toHaveCount(1);
    await expect(page.getByLabel("Punch site")).toHaveValue("LVR-A");
  }
  await page.goto("/#/home?project=NH44-B");
  await expect(page.locator(".summary")).toContainText("Lakeview");
  await expect(page.locator(".summary")).not.toContainText("NH-44");
});
test("sign in, enrol and save backup codes", async ({ page }, info) => {
  await login(
    page,
    { mobile: "gopal.k", tablet: "srinu.m", desktop: "padma.l" }[
      info.project.name
    ],
  );
  await page.reload();
  await expect(page.locator(".homeList")).toBeVisible();
  async function account() {
    if (page.viewportSize().width >= 1024)
      await page.locator("[title=Account]").click();
    else {
      await page.locator(".drawerToggle").click();
      await page.getByText("Settings and text size").click();
    }
  }
  await account();
  await page.getByText("Set up a new authenticator").click();
  const secret = Secret.fromBase32(
    await page.locator("article code").innerText(),
  );
  await page.locator(".digits input").fill(new TOTP({ secret }).generate());
  await page.locator(".primary").click();
  await expect(page.locator(".codes code")).toHaveCount(10);
  await expect(page.locator(".primary")).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.locator(".primary").click();
  await account();
  await page.getByText("Sign out", { exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("You signed out.");
  await page.goBack();
  await expect(page.locator("#user")).toBeVisible();
  await page.reload();
  await expect(page.locator(".frame")).toHaveCount(0);
  await expect(page.locator("#user")).toBeVisible();
});
