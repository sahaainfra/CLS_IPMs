import { QRCodeSVG } from "qrcode.react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { test, expect } from "@playwright/test";
test("photo capture, attach and local save", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 17.43, longitude: 78.39 });
  await page.goto("/src/client/platform/shell/");
  await page
    .locator(".bottom button:visible,.tools button.primary:visible")
    .filter({ hasText: /Scan|Camera/ })
    .click();
  await page
    .locator("dialog input[type=file]")
    .first()
    .setInputFiles("audit-reports/fresh-ui/step-01-login/pin-360.png");
  await expect(page.locator("dialog")).toContainText("17.4300");
  await page.getByText("Material receipt (GRN)").click();
  await expect(page.getByAltText("Attached photo")).toBeVisible();
  await page.getByText("Save photo").click();
  await page.reload();
  await expect(page.locator("img.thumb")).toHaveCount(1);
});
import { everySize } from "./admin-checks";
import { signIn, review } from "./frame-review";
everySize("Server scan", async (page, w) => {
  const context = page.context();
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 17.43, longitude: 78.39 });
  await signIn(page, "raju.k");
  await page.goto("/?size=" + w + "#/home?project=LVR-A");
  const sheet = page.getByRole("dialog");
  await expect(page.locator(".summary")).toBeVisible();
  if (w < 768 && (await page.locator(".capture").isVisible())) {
    await page.locator(".drawerToggle").click();
    await sheet.getByText("Settings and text size").click();
    await sheet.getByText("Center Scan on phone").click();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  }
  const open = () =>
    page.locator(w < 768 ? ".scanShortcut" : ".capture").click();
  await open();
  await expect(sheet.locator(".target")).toHaveCount(1);
  await review(page, w, "capture-sheet", "dialog button");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await open();
  await sheet.getByText("Scan code", { exact: true }).click();
  await sheet.getByLabel("Record code").fill("GRN-101");
  await review(page, w, "capture-code", "dialog button");
  if (w === 390 || w === 1280) {
    const svg = renderToStaticMarkup(
      createElement(QRCodeSVG, { value: "GRN-101", size: 256, marginSize: 4 }),
    );
    await sheet
      .locator("input[type=file]")
      .setInputFiles({
        name: "delivery-qr.png",
        mimeType: "image/png",
        buffer: await sharp(Buffer.from(svg)).png().toBuffer(),
      });
  } else await sheet.getByText("Use code").click();
  await expect(page).toHaveURL(/inventory\/grn.*GRN-101/, { timeout: 15000 });
  const image = {
    name: "delivery.jpg",
    mimeType: "image/jpeg",
    buffer: await sitePhoto(),
  };
  await open();
  await sheet.locator("input[capture]").setInputFiles(image);
  await expect(sheet).toContainText("17.4300");
  await review(page, w, "capture-ready", "dialog button");
  await sheet.locator(".target").click();
  await expect(page.getByAltText("Attached photo")).toBeVisible();
  await review(page, w, "capture-record", ".proofs button,.proofs select");
  await page.getByText("Save photo", { exact: true }).click();
  await expect(page.getByText("Photo saved")).toBeVisible({ timeout: 15000 });
  await expect(page.locator(".proofThumb").first()).toBeVisible();
  await review(page, w, "capture-saved", ".proofs button");
  await open();
  await sheet.locator("input[type=file]:not([capture])").setInputFiles(image);
  const upload = page.waitForResponse((r) => r.url().endsWith("/complete"));
  await sheet.getByText("Save to link later").click();
  const file = (await (await upload).json()).data;
  await expect(sheet).toHaveCount(0);
  await page.goto("/#/work/files?project=LVR-A&id=" + file.id);
  await page.locator(".proofs select").first().selectOption("GRN-101");
  await review(page, w, "capture-link", ".proofs select,.proofs button");
  await page.getByText("Link photo", { exact: true }).click();
  await expect(page.getByText("Link photo", { exact: true })).toHaveCount(0);
});
