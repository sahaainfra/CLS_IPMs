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
everySize("Needs you", async (page, w) => {
  await page.goto("about:blank");
  await signIn(page, "mahesh.r");
  await page.goto("/?width=" + w + "#/home?project=all");
  const rows = page.locator(".homeList .workRow");
  await expect(page.locator("h1")).toContainText(
    /Good (morning|afternoon|evening), Mahesh/,
  );
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Review site progress");
  await expect(rows.last()).toContainText("Cost alert");
  await expect(page.locator(".homeStats")).toContainText(
    "Comes with Procurement",
  );
  const controls =
    ".columns button,.homeStats button,.homeExtras button,.banner";
  await review(page, w, "today-home", controls);
  if (w < 768) await page.locator(".projectPill").click();
  await page
    .locator(".segments:visible")
    .getByText("Lakeview", { exact: true })
    .click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Lakeview");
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
  await sheet
    .locator("input[capture]")
    .setInputFiles({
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
});
