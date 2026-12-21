import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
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
  const form = book.locator(".mdmDetail form").first();
  await form.locator("[name=name]").fill("Drain cover " + w);
  await form.locator("[name=category]").selectOption("Civil materials");
  await form.locator("[name=unit]").selectOption("NOS");
  await check();
  if (process.env.MDM_SHOTS)
    await page.screenshot({
      path: "audit-reports/fresh-ui/065/new-item-" + w + ".png",
    });
  await form.getByRole("button", { name: "Save draft" }).click();
  await expect(book.locator("article")).toContainText("Drain cover " + w);
  await book.getByRole("button", { name: "Submit for approval" }).click();
  await expect(book.locator(".protocol")).toBeVisible();
  await check();
});
