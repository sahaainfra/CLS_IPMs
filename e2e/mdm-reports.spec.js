import { reviewMaster } from "./mdm-review";
import { test, expect } from "@playwright/test";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
test.describe.configure({ timeout: 150000 });
usePersonalServer();
everySize("Item Master reports", async (page, w) => {
  await projectSession(page, "gopal.r");
  await page.goto("/#/admin/items/reports?project=LVR-A");
  const book = page.locator(".mdmReports");
  const rows = book.locator(".registerRow");
  await expect(rows).toHaveCount(10);
  await expect(book.locator(".reportTiles strong").first()).toHaveText("3,980");
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((el, x) => el.classList.toggle("comfortable", x), comfortable);
    await noOverflow(page);
    await bigEnough(page);
  }
  await reviewMaster(page, "reports", w);
  if (process.env.ITEM_SHOTS) {
    await page.screenshot({
      path: "audit-reports/fresh-ui/070/reports-" + w + ".png",
    });
    await rows
      .nth(3)
      .evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
    await page.screenshot({
      path: "audit-reports/fresh-ui/070/downloads-" + w + ".png",
    });
  }
  await book.locator("[name=category]").selectOption("Plumbing");
  await book.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page).toHaveURL(/category=Plumbing/);
  await page.reload();
  await expect(book.locator(".reportTiles strong").first()).toHaveText("610");
  for (const [format, ext] of [
    ["Excel", "xlsx"],
    ["PDF", "pdf"],
  ]) {
    const pending = page.waitForEvent("download", { timeout: 60000 });
    await rows.first().getByRole("button", { name: format }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toMatch(
      new RegExp("^item-register-\\d{4}-\\d{2}-\\d{2}-LVR-A\\." + ext + "$"),
    );
    expect(await download.failure()).toBeNull();
    if (w === 1280 && process.env.ITEM_SHOTS)
      await download.saveAs(
        "audit-reports/samples/070/" + download.suggestedFilename(),
      );
  }
  if (w === 1280) {
    await book.getByRole("button", { name: "Clear", exact: true }).click();
    await expect(book.locator(".reportTiles strong").first()).toHaveText(
      "3,980",
    );
    for (const [label, key] of [
      ["Items with no HSN or GST", "item-missing-tax"],
      ["HSN and tax code list", "item-tax-list"],
    ]) {
      for (const [button, ext] of [
        ["Excel", "xlsx"],
        ["PDF", "pdf"],
      ]) {
        const pending = page.waitForEvent("download", { timeout: 60000 });
        await rows
          .filter({ hasText: label })
          .getByRole("button", { name: button })
          .click();
        const download = await pending;
        expect(download.suggestedFilename()).toMatch(
          new RegExp("^" + key + "-.*-LVR-A\\." + ext + "$"),
        );
        expect(await download.failure()).toBeNull();
        if (process.env.ITEM_SHOTS)
          await download.saveAs(
            "audit-reports/samples/071/" + download.suggestedFilename(),
          );
      }
    }
  }
  await projectSession(page, "ramesh.p");
  await page.goto("/#/admin/items/reports?project=LVR-A");
  await expect(
    book.getByText("You don't have access", { exact: true }),
  ).toHaveCount(2);
  await noOverflow(page);
  await bigEnough(page);
});
