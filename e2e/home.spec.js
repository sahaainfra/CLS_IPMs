import { test, expect } from "@playwright/test";
test("project switch and record", async ({ page }) => {
  await page.goto("/src/client/platform/shell/");
  await expect(page.locator("h1")).toContainText("Ravi");
  if (page.viewportSize().width < 768)
    await page.locator(".projectPill").click();
  await page.locator(".segments:visible button").last().click();
  await expect(page.locator(".homeList .workRow")).toHaveCount(1);
  await page.locator(".workRow").click();
  await expect(page.locator(".detail")).toContainText("Pier P7");
});

import { everySize } from "./admin-checks";
import { review, signIn } from "./frame-review";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { usePersonalServer } from "./personal-fixture";
test.describe(() => {
  // The personal inbox must start before other dashboards run their month-close scheduler.
  usePersonalServer();
  everySize("Needs you", reviewNeedsYou);
});
async function reviewNeedsYou(page, w) {
  await page.goto("about:blank");
  await signIn(page, "mahesh.r");
  await page.goto("/?width=" + w + "#/home?project=all");
  const rows = page.locator(".homeList .workRow");
  await expect(page.locator("h1")).toContainText(
    /Good (morning|afternoon|evening), Mahesh/,
  );
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText("Review site progress");
  await expect(rows.nth(1)).toContainText("Cost alert");
  await expect(rows.nth(2)).toContainText("WO-0005");
  await expect(rows.nth(3)).toContainText("BUD-0011");
  // The debit note of a penalty (ERP-122) and the adjustment that waited too long with
  // the Project Managers.
  await expect(rows.nth(4)).toContainText("SDN-0005");
  await expect(rows.last()).toContainText("ADJ-0001");
  await expect(page.locator(".homeStats")).toContainText(
    /Spend this month₹[\d,]+\.\d\d/,
  );
  const controls =
    ".columns button,.homeStats button,.homeExtras button,.banner";
  await review(page, w, "today-home", controls);
  if (w < 768) await page.locator(".projectPill").click();
  await page
    .locator(".segments:visible")
    .getByText("Lakeview", { exact: true })
    .click();
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Lakeview");
  await expect(rows.nth(1)).toContainText("BUD-0011");
  await review(page, w, "today-project", controls);
  await rows.first().click();
  await expect(page).toHaveURL(/projects.*LVR-A/);
  if (w < 768) await page.locator(".projectPill").click();
  await page
    .locator(".segments:visible")
    .getByText("Both projects", { exact: true })
    .click();
  await expect(page).toHaveURL(/#\/projects$/);
  await page.goto("about:blank");
  await signIn(page, "meena.v");
  await page.goto("/?queue=" + w + "#/home?project=LVR-A");
  await expect(page.locator(".summary")).toBeVisible();
  await page.locator(".capture").click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("input[capture]").setInputFiles({
    name: "site.jpg",
    mimeType: "image/jpeg",
    buffer: await sitePhoto(),
  });
  const later = sheet.getByText("Save to link later");
  await expect(later).toBeEnabled();
  await page.context().setOffline(true);
  const banner = page.locator("button.banner");
  try {
    await later.click();
    await expect(banner).toContainText("photo waiting to upload");
    await review(page, w, "today-offline", controls);
    await banner.click();
    await expect(sheet.locator(".proofQueue")).toHaveCount(1);
    await review(page, w, "today-outbox", "dialog button");
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }
  await expect(banner).toHaveCount(0, { timeout: 20000 });
  await expect(page.locator(".homeList")).toContainText("Unlinked photo", {
    timeout: 15000,
  });
}

everySize("Offline return from a photo record", async (page, w) => {
  await page.goto("about:blank");
  await signIn(page, "raju.k");
  await page.goto("/?record=" + w + "#/inventory/grn?project=LVR-A&id=GRN-101");
  await expect(page.locator(".proofs select")).toHaveValue("GRN-101");
  const records = page.locator(".content");
  await records.locator("input[capture]").setInputFiles({
    name: "delivery.jpg",
    mimeType: "image/jpeg",
    buffer: await sitePhoto(),
  });
  const save = records.getByText("Save photo", { exact: true });
  await expect(save).toBeEnabled();
  // The shared GRN may have thumbnails from earlier camera and Chat tests.
  await expect(
    records
      .locator(".proofGrid")
      .or(records.getByText("No files on this record yet."))
      .first(),
  ).toBeVisible();
  await records
    .locator(".proofGrid img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  const banner = page.locator("button.banner");
  await page.context().setOffline(true);
  let attachment;
  try {
    await save.click();
    await expect(
      records.getByText("Waiting to upload", { exact: true }).first(),
    ).toBeVisible();
    if (w >= 768 && w < 1024) await page.locator(".drawerToggle").click();
    await page
      .locator(
        ".bottom button:visible,.rail button:visible,dialog .links button:visible",
      )
      .filter({ hasText: /^Home$/ })
      .first()
      .click();
    await expect(records).toContainText("Offline. Work will refresh");
    await expect(banner).toContainText("photo waiting to upload");
    await review(page, w, "today-offline-return", ".content button");
    await banner.click();
    await expect(page.locator("dialog .proofQueue")).toContainText("GRN-");
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).toHaveCount(0);
    attachment = page.waitForResponse(
      (response) =>
        response.url().endsWith("/core/record-files") &&
        response.request().method() === "POST",
    );
  } finally {
    await page.context().setOffline(false);
  }
  const response = await attachment;
  expect(response.ok()).toBeTruthy();
  const { data } = await response.json();
  const saved = await page.request.get("/api/v1/core/files/" + data.fileId);
  expect((await saved.json()).data.meta).toMatchObject({
    entity_id: "GRN-101",
    entity_type: "inventory_grn",
    purpose: "GRN",
    project_id: "LVR-A",
  });
  await expect(page.locator(".summary")).toBeVisible({ timeout: 15000 });
  await expect(banner).toHaveCount(0, { timeout: 20000 });
});
