import { everySize, base } from "./admin-checks";
import { test, expect } from "@playwright/test";
import { core } from "../src/client/modules/core/index";
everySize("25-core", [
  ...core.slice(1),
  { ...core[1], path: core[1].path + "?tab=print" },
]);
test("company and sample exports", async ({ page }, info) => {
  await page.goto(base + "/admin/company-settings");
  await page.locator("[name=address]").fill("Hyderabad · హైదరాబాద్ · हैदराबाद");
  await page.getByText("Save changes").click();
  await page.getByText("Print and reports", { exact: true }).click();
  await expect(page.locator(".letter")).toContainText("Hyderabad");
  for (const [name, ext] of [
    ["Excel", "xlsx"],
    ["PDF", "pdf"],
  ]) {
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name, exact: true }).first().click();
    const file = await event;
    expect(file.suggestedFilename()).toMatch(new RegExp("all." + ext + "$"));
    await file.saveAs(
      process.env.STEP3_SHOTS && info.project.name === "desktop"
        ? "../" + file.suggestedFilename()
        : info.outputPath("sample." + ext),
    );
  }
});
test("draft number series persists", async ({ page }) => {
  await page.goto(base + "/admin/numbering");
  await page.getByText("New number series").click();
  await page.getByLabel("Series name").fill("Service bills");
  await page.getByLabel("Prefix").fill("SB");
  await page.getByText("Save draft").click();
  await page.reload();
  await expect(page.locator(".workRow[aria-expanded=true]")).toContainText(
    "Service bills",
  );
});
