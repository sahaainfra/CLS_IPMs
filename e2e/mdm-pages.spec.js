import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { sitePhoto } from "../seeds/demo/site-photo";
import { pages } from "../src/shared/mdmPages";
usePersonalServer();
everySize("Item Master registers", async (page, w) => {
  await projectSession(page, "gopal.r");
  const book = page.locator(".mdmBook");
  async function check() {
    for (const xl of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, b) => el.classList.toggle("xl", b), xl);
      await noOverflow(page);
      await bigEnough(page);
    }
  }
  for (const { key, path, label } of pages) {
    await page.goto("/#" + path + "?project=all");
    await expect(book.locator("h1")).toHaveText(label);
    const rows = book.locator(".workRow");
    await expect(rows.first()).toBeVisible();
    await check();
    if (process.env.MDM_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/065/" + key + "-" + w + ".png",
      });
    // Both phone widths share a database. Use a different approved unit for each revision.
    const target =
      key === "uom"
        ? rows
            .filter({ hasText: w === 390 ? "KG · LVR-A" : "NOS · LVR-A" })
            .filter({ hasText: "Approved" })
            .first()
        : rows.first();
    await target.click();
    await expect(book.locator("article h2").first()).toBeVisible();
    if (key !== "items") await expect(book.locator(".protocol")).toBeVisible();
    await check();
    if (key === "uom") {
      await book.getByRole("button", { name: "Start revision" }).click();
      await book.locator("[name=name]").fill("Updated unit " + w);
      await book.locator("[name=reasonType]").selectOption("CORRECTION");
      await book.locator("[name=reason]").fill("Correct spelling of the unit");
      await book.getByRole("button", { name: "Save draft" }).click();
      await book.locator(".mdmHistory summary").click();
      await expect(book.locator(".revCompare")).toContainText(
        "Updated unit " + w,
      );
      await check();
    }
  }
  await book
    .getByRole("button", { name: "Close", exact: true })
    .first()
    .click();
  await book.getByRole("button", { name: "New item", exact: true }).click();
  await expect(book.locator("h1")).toHaveText("New item");
  await check();
});

import { catalog } from "../src/shared/mdmPages";
everySize("Item and partner records", async (page, w) => {
  await projectSession(page, "gopal.r");
  const book = page.locator(".mdmBook");
  const action = (name) =>
    book.getByRole("button", { name, exact: true }).first();
  async function shot(n, key, fullPage = false) {
    await page.evaluate(() => document.fonts.ready);
    for (const xl of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, x) => el.classList.toggle("xl", x), xl);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (process.env.MDM_SHOTS || process.env.MDM_CATALOG_SHOTS) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/" + n + "/" + key + "-" + w + ".png",
        fullPage,
      });
    }
  }
  for (const { key, path, label } of catalog) {
    await page.goto("/#" + path + "?project=LVR-A");
    await expect(book.locator("h1")).toHaveText(label);
    const row = book.locator(".workRow").first();
    await expect(row).toBeVisible();
    await shot(["partners", "approvals"].includes(key) ? "067" : "066", key);
    await row.click();
    await expect(book.locator("article h2").first()).toBeVisible();
    if (key !== "migration")
      await expect(book.locator(".protocol")).toBeVisible();
    if (key === "partners") {
      await expect(book.locator("h1").first()).toHaveText("Partner 360");
      await shot("067", "partner");
      await action("Close").click();
      await action("Partner Registration").click();
      await expect(book.locator("input[name=name]")).toBeVisible();
      await shot("067", "registration");
      await book.locator("[name=name]").fill("Demo supplier " + w);
      await book.locator("[name=code]").fill("V" + w);
      await book.locator("[name=city]").fill("Hyderabad");
      await book.locator("[name=kind]").selectOption("Supplier");
      await action("Save draft").click();
      await action("Submit for approval").click();
      await expect(book.locator(".protocol")).toBeVisible();
    }
    await noOverflow(page);
    await bigEnough(page);
  }
  await page.goto("/#/admin/items/item?project=LVR-A&id=CLS%3ACEM-00004");
  await expect(book.locator(".steps").first()).toContainText("Live");
  await shot("066", "item");
  await page.goto("/#/admin/items/new?project=LVR-A");
  const form = page.locator(".mdmWizard");
  const input = (k) => form.locator('[name="' + k + '"]');
  await input("categoryId").selectOption({ label: "Cement" });
  await expect(form).toContainText("CEM-•••••");
  await expect(form).toContainText("CEM-00020");
  await shot("068", "part-1");
  if (w < 768) await action("Next").click();
  await input("name").fill("Cement OPC 53 50kg");
  await input("Grade").selectOption("53");
  await input("Pack size").fill("50");
  await expect(form.locator(".mdmMatches")).toContainText(
    "OPC 53 Grade Cement 50 kg",
  );
  await shot("068", "part-2");
  await action("Mine is different").click();
  if (w < 768) await action("Next").click();
  await expect(input("hsn")).toHaveValue("2523");
  await input("reorderQuantity").fill("25");
  await shot("068", "part-3");
  if (w < 768) await action("Next").click();
  await input("reason").fill("Different supply specification " + w);
  if (w === 1280) {
    const camera = form.locator('input[capture="environment"]');
    await camera.setInputFiles({
      name: "delivery.jpg",
      mimeType: "image/jpeg",
      buffer: await sitePhoto(),
    });
    await expect(form.locator(".thumb")).toBeVisible({ timeout: 12000 });
  }
  await shot("068", "part-4", w >= 768);
  if (w === 360) {
    await action("Save draft").click();
    await expect(book.locator("article")).toContainText("Cement OPC 53 50kg");
    await action("Edit").click();
    await expect(input("categoryId")).toBeVisible();
    await action("Next").click();
    await expect(form.locator(".mdmMatches")).toBeVisible();
    await action("Mine is different").click();
    await action("Next").click();
    await action("Next").click();
  }
  await form.locator("button[type=submit]:visible").click();
  await expect(page.locator(".mdmReceipt")).toContainText("Padma L");
  await shot("068", "submitted");
  await action("Open item").click();
  await expect(book.locator(".protocol")).toBeVisible();
  await expect(book.locator(".steps").first()).toContainText("Code given");
  if (w === 1280) await expect(book.locator(".proofThumb")).toBeVisible();
  await noOverflow(page);
  await bigEnough(page);
});
