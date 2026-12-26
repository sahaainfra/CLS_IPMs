import { say } from "../src/shared/words/say.js";
import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { signIn } from "./frame-review";
import { noOverflow, bigEnough } from "./cls-page-helpers";

const folder = "audit-reports/fresh-ui/FX-D/";
const opsPage = /\/modules\/ops\/Pages/;
test("a page that fails keeps the menu, reloads once and opens again", async ({
  page,
}) => {
  mkdirSync(folder, { recursive: true });
  const width =
    page.viewportSize().width < 768
      ? 360
      : page.viewportSize().width < 1024
        ? 768
        : 1280;
  await page.setViewportSize({
    width,
    height: width === 360 ? 740 : width === 768 ? 1024 : 800,
  });
  await signIn(page, "it.admin");
  await page.goto("/#/home");
  await expect(page.locator("h1")).toBeVisible();
  // A new release has removed the file of this page.
  await page.route(opsPage, (route) => route.abort());
  let loads = 0;
  page.on("load", () => loads++);
  // A queued upload lives in the browser's own store.
  const queued = () =>
    page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  const before = await queued();
  await page.evaluate(() => (location.hash = "#/admin/backups?project=all"));
  const message = page.locator(".pageError");
  await expect.poll(() => loads).toBe(1);
  await expect(message).toContainText("This page could not open.");
  await expect(message).toContainText(say("te","This page could not open."));
  await page.waitForTimeout(1000);
  expect(loads).toBe(1);
  expect(await queued()).toEqual(expect.arrayContaining(before));
  await expect(
    page.locator(".bottom, .top").filter({ visible: true }).last(),
  ).toBeVisible();
  await noOverflow(page);
  await bigEnough(page);
  await page.screenshot({ path: folder + width + "-page-error.png" });
  await page
    .locator(".frame")
    .evaluate((el) => el.classList.add("comfortable"));
  await noOverflow(page);

  await message.getByRole("button", { name: /Home/ }).click();
  await expect(message).toHaveCount(0);
  await expect(page.locator("h1")).toBeVisible();

  await page.goto("/#/admin/backups?project=all");
  await expect(message).toBeVisible();
  await page.unroute(opsPage);
  await message.getByRole("button", { name: /Try again/ }).click();
  await expect(page.locator("h1")).toHaveText("Backups");
});

test("the administration page shows the daily audit check", async ({
  page,
}) => {
  await signIn(page, "super.admin");
  await page.route("**/api/v1/admin/super/home*", async (route) => {
    const response = await route.fetch(),
      json = await response.json();
    const { items } = json.data.groups.find((g) => g.name === "Security");
    for (const item of items)
      if (/audit/i.test(item.key))
        Object.assign(item, { lines: ["2026-12-24"], value: 1 });
    await route.fulfill({ response, json });
  });
  await page.goto("/#/admin/super?project=all");
  await expect(
    page.getByRole("button", { name: "Last audit check 2026-12-24" }),
  ).toBeVisible();
  const failed = page.getByRole("button", {
    name: /Audit record check failed/,
  });
  await expect(failed).toHaveClass(/warn/);
  await failed.scrollIntoViewIfNeeded();
  await failed.click();
  await noOverflow(page);
  mkdirSync(folder, { recursive: true });
  await page.screenshot({
    path: folder + page.viewportSize().width + "-audit.png",
  });
});
