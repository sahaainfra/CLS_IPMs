import { test, expect } from "@playwright/test";
test("offline chat, scan link and photo", async ({ page, context }) => {
  await page.goto("/src/client/platform/shell/");
  await page
    .locator(".tools [aria-label=Chat]:visible,.bottom button:visible")
    .filter({ hasText: /Chat|3/ })
    .last()
    .click();
  await page.getByLabel("Scan code", { exact: true }).click();
  await page.getByPlaceholder("PO-1187").fill("PO-1187");
  await page.getByText("Use code").click();
  await expect(page.locator(".mine button")).toContainText("steel");
  await context.setOffline(true);
  await page
    .locator(".composer input")
    .setInputFiles("audit-reports/fresh-ui/step-01-login/pin-360.png");
  await expect(page.getByText("Waiting to send")).toBeVisible({
    timeout: 10000,
  });
  await context.setOffline(false);
  await expect(page.getByText("Waiting to send")).toHaveCount(0);
  await expect(page.locator(".mine .stamp")).toBeVisible();
});
import { QRCodeSVG } from "qrcode.react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { everySize } from "./admin-checks";
import { signIn, review } from "./frame-review";
everySize("Project chat media", async (page, w) => {
  const context = page.context();
  await page.goto("about:blank");
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 17.43, longitude: 78.39 });
  await signIn(page, "raju.k");
  const chat = "/?size=" + w + "#/collab/messages?project=LVR-A";
  await page.goto(chat);
  const controls =
    ".composer button,.chatTitle button,.mediaBubble button,.scanBox button";
  await expect(page.locator(".chatTitle + .deskDetail")).toContainText("people");
  const image = {
    name: "site.jpg",
    mimeType: "image/jpeg",
    buffer: await sitePhoto(),
  };
  const take = async () => {
    const chooser = page.waitForEvent("filechooser");
    await page.locator(".composer").getByLabel("Take photo").click();
    await (await chooser).setFiles(image);
  };
  const sent = () =>
    page
      .waitForResponse(
        (r) =>
          r.url().includes("/msg/media?") && r.request().method() === "POST",
      )
      .then(async (r) => {
        expect(r.status()).toBe(200);
        return (await r.json()).data;
      });
  const first = sent();
  await take();
  const { fileId, id } = await first;
  const photo = page
    .locator('[data-message-id="' + id + '"]')
    .filter({ has: page.locator('img[src*="' + fileId + '"]') });
  await expect(photo).toContainText("17.43000, 78.39000");
  await expect
    .poll(() => photo.locator("img").evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  await review(page, w, "chatmedia-photo", controls);
  await page.getByLabel("Scan code", { exact: true }).click();
  const svg = renderToStaticMarkup(
    createElement(QRCodeSVG, { value: "GRN-101", size: 256, marginSize: 4 }),
  );
  const resolved = page.waitForResponse((r) =>
    r.url().includes("/ui/qr/resolve?code=GRN-101"),
  );
  const card = sent();
  await page.locator(".scanBox input[type=file]").setInputFiles({
    name: "qr.png",
    mimeType: "image/png",
    buffer: await sharp(Buffer.from(svg)).png().toBuffer(),
  });
  expect((await resolved).ok()).toBeTruthy();
  const posted = await card;
  expect(posted.linkedRecord.id).toBe("GRN-101");
  await expect(page.locator(".scanBox")).toHaveCount(0);
  await expect(
    page.locator('[data-message-id="' + posted.id + '"] .scanCard'),
  ).toContainText("GRN-101 · Cement delivery");
  // Let the new thread finish loading signed previews before cutting the connection.
  await page
    .locator(".mediaBubble img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  await review(page, w, "chatmedia-card", controls);
  await context.setOffline(true);
  await take();
  await expect(page.getByText("Waiting to send")).toBeVisible();
  await expect(page.getByText("Waiting to send")).toBeInViewport();
  await review(page, w, "chatmedia-waiting", controls);
  const retry = sent();
  await context.setOffline(false);
  const resent = await retry;
  await expect(page.getByText("Waiting to send")).toHaveCount(0);
  await expect(
    page.locator('.mediaBubble img[src*="' + resent.fileId + '"]'),
  ).toHaveCount(1);
  await page.goto("/#/work/files?project=LVR-A&id=" + fileId);
  await page.locator(".proofs select").first().selectOption("GRN-101");
  await page.getByText("Link photo", { exact: true }).click();
  await expect(page.getByText("Link photo", { exact: true })).toHaveCount(0);
  await page.goto(chat);
  const pill = photo.getByRole("button", { name: /Added to GRN-101/ });
  await expect(pill).toBeVisible();
  await photo.scrollIntoViewIfNeeded();
  await review(page, w, "chatmedia-linked", controls);
  await pill.click();
  await expect(page).toHaveURL(/inventory\/grn.*GRN-101/);
  await expect(page.getByText("Share in Chat").first()).toBeVisible();
  await review(page, w, "chatmedia-record", ".proofs button");
  const shared = sent();
  await page.getByText("Share in Chat").first().click();
  expect((await shared).linkedRecord.id).toBe("GRN-101");
});
