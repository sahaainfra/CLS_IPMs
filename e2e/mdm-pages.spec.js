import { reviewMaster } from "./mdm-review";
import { test, expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { sitePhoto } from "../seeds/demo/site-photo";
import { pages } from "../src/shared/mdmPages";
test.describe.configure({ timeout: 150000 });
usePersonalServer();
everySize("Item Master registers", async (page, w) => {
  await projectSession(page, "gopal.r");
  const book = page.locator(".mdmBook");
  async function check() {
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate(
          (el, b) => el.classList.toggle("comfortable", b),
          comfortable,
        );
      await noOverflow(page);
      await bigEnough(page);
      for (const bar of await book.locator(".mdmActions .downloads").all()) {
        const overflow = await bar.evaluate(
          (el) => el.scrollWidth - el.clientWidth,
        );
        expect(overflow, "Item download controls").toBeLessThanOrEqual(1);
      }
    }
  }
  for (const { key, path, label } of pages) {
    await page.goto("/#" + path + "?project=all");
    await expect(book.locator("h1")).toHaveText(label);
    const rows = book.locator(".workRow");
    await expect(rows.first()).toBeVisible();
    await check();
    await reviewMaster(page, key, w);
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
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate(
          (el, x) => el.classList.toggle("comfortable", x),
          comfortable,
        );
      await noOverflow(page);
      await bigEnough(page);
    }
    if (key === "part-1" || n !== "068")
      await reviewMaster(page, key === "part-1" ? "new-item" : key, w);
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
    const row =
      key === "rates"
        ? book
            .locator(".workRow")
            .filter({ hasText: "Cement OPC 53 grade" })
            .first()
        : book.locator(".workRow").first();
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
  // What Stores needs of an item: read on the record, changed by its revision.
  await page.goto("/#/admin/items?project=LVR-A&id=CLS%3ACEM-00019");
  const facts = book.locator("article dl").first();
  for (const words of ["Stock unit", "bag = 0.05", "Shelf life (days)", "90"])
    await expect(facts).toContainText(words);
  await page.goto("/#/admin/items?project=LVR-A&id=CLS%3ACEM-00019&tab=edit");
  for (const name of ["stockUnit", "otherUnits", "shelfLife", "scrapItem"])
    await expect(book.locator('form [name="' + name + '"]')).toBeVisible();
  await expect(book.getByText("like bag = 0.05")).toBeVisible();
  await shot("066", "item-edit");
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
    await form.locator(".phoneAction > .sheetToggle").click();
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
  await expect(
    form.getByRole("button", { name: "Send request" }),
  ).toBeVisible();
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

everySize("Category and GST masters", async (page, w) => {
  await projectSession(page, "gopal.r");
  const book = page.locator(".mdmBook");
  const shot = async (n, name) => {
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate(
          (el, x) => el.classList.toggle("comfortable", x),
          comfortable,
        );
      await noOverflow(page);
      await bigEnough(page);
    }
    if (name === "states" || name === "gst")
      await reviewMaster(page, name === "gst" ? "gst-rates" : name, w);
    if (!process.env.ITEM_SHOTS) return;
    const capture = (key) =>
      page.screenshot({
        path: "audit-reports/fresh-ui/" + n + "/" + key + "-" + w + ".png",
      });
    const focus = async (locator) =>
      locator.evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    if (name === "new-item") await focus(page.locator("[name=gst]"));
    if (name === "item-label") await focus(book.locator(".mdmLink"));
    if (name === "cement")
      await focus(book.getByText("Category history", { exact: true }));
    await capture(name);
    if (name === "gst" && w < 768) {
      await focus(book.locator(".taxSum"));
      await capture("tax-example");
    }
  };
  await page.goto("/#/admin/items/categories?project=LVR-A");
  const cement = book
    .locator(".categoryTree .workRow")
    .filter({ hasText: "Cement" });
  await expect(cement).toContainText("CEM");
  await shot("069", "categories");
  await cement.click();
  const record = book.locator(".mdmDetail");
  await expect(record).toContainText("CEM-00019");
  await expect(record).toContainText("CEM-00004");
  await record.getByText("Category history", { exact: true }).click();
  await expect(record).toContainText("Gopal R");
  await shot("069", "cement");
  await page.goto("/#/admin/items/item?project=LVR-A&id=CLS%3ACEM-00019");
  await expect(book.getByRole("link", { name: "QR label" })).toBeVisible();
  await shot("069", "item-label");
  await page.goto("/#/admin/master-data/common/gst-rates?project=LVR-A");
  await expect(book.locator(".taxSum")).toContainText("495.60");
  await expect(book.locator(".taxGrid")).toContainText("IGST ₹75.60");
  await expect(book.locator(".oldRate")).toHaveCount(2);
  await shot("071", "gst");
  for (const [tab, key] of [
    ["HSN and SAC", "hsn-sac"],
    ["States", "states"],
  ]) {
    const tools = book.locator(".pageHeader .sheetToggle");
    if (await tools.isVisible()) await tools.click();
    await book.getByRole("button", { name: tab, exact: true }).click();
    await expect(page).toHaveURL(new RegExp("/" + key));
    await expect(book.locator(".workRow").first()).toBeVisible();
    await shot("071", key);
  }
  await page.goto("/#/admin/items/new?project=LVR-A");
  const form = page.locator(".mdmWizard");
  await form.locator("[name=categoryId]").selectOption({ label: "Cement" });
  if (w < 768)
    await form
      .getByRole("button", { name: "Next", exact: true })
      .first()
      .click();
  await form.locator("[name=name]").fill("Special test material");
  await form.locator("[name=Grade]").selectOption("53");
  await form.locator('[name="Pack size"]').fill("50");
  if (w < 768)
    await form
      .getByRole("button", { name: "Next", exact: true })
      .first()
      .click();
  await form.locator("[name=hsn]").fill("");
  await form.locator("[name=hsn]").fill("2523");
  await expect(form).toContainText("GST 18% from HSN 2523");
  await expect(form.locator("[name=gst]")).toHaveValue("GST18");
  await form.locator("[name=gst]").selectOption("GST5");
  await expect(form).toContainText("Changed from the HSN rate");
  await shot("071", "new-item");
});
