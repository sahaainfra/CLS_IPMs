import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { review } from "./rmc-review";
usePersonalServer();
everySize("Material reconciliation", async (page, w) => {
  test.setTimeout(320000);
  page.setDefaultTimeout(11500);
  await projectSession(page, "kiran.b");
  const root = page.locator(".rmcReconcile"),
    rows = root.locator(".workRow");
  await page.goto("/#/rmc/consumption?project=NH44-B");
  const cement = root.locator("tbody tr").filter({ hasText: "Cement" }).first();
  await expect(cement).toContainText("+2.5%");
  await expect(cement).toContainText("Over limit");
  await expect(cement).toContainText("88,027");
  await expect(cement).toContainText("88,500");
  await expect(
    root.locator("tbody tr").filter({ hasText: "Water" }),
  ).toContainText("meter");
  await expect(root.locator(".rmcWarning")).toContainText(
    /B-2291.*B-2292.*WS-21.*Calibration due/,
  );
  await expect(root.locator(".rmcBins")).toContainText("12,800");
  await review(page, w, "095/material");
  await review(page, w, "095/stock", ".rmcWarning");
  await rows.first().click();
  await expect(root.locator(".rmcDetail")).toContainText("473");
  await review(page, w, "095/gap", ".rmcDetail");
  const filters = root.locator(".kitToolbar .sheetToggle");
  if (w < 768) await filters.click();
  await root.getByLabel("Plant", { exact: true }).selectOption({ index: 1 });
  await expect(cement).toContainText("+2.5%");
  await root.getByLabel("Period").selectOption("week");
  if (w < 768) await page.keyboard.press("Escape");
  await expect(root).toContainText("2026-12-14");
  if (w === 1280)
    for (const [label, ext] of [
      ["Excel", "xlsx"],
      ["PDF", "pdf"],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 20000 }),
        root.getByRole("button", { name: label, exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      expect(file.suggestedFilename()).toContain("rmc-consumption");
      if (process.env.RMC94_SHOTS)
        await file.saveAs("/workspace/scratch/95/materials." + ext);
    }
  if (w < 768) await filters.click();
  await root.getByLabel("Period").selectOption("month");
  if (w < 768) await page.keyboard.press("Escape");
  await expect(root).toContainText("2026-12-01");
  await root.getByText("By day", { exact: true }).click();
  // The plant poured on every day of the month up to the demo day.
  await expect(rows).toHaveCount(18);
  await expect(rows.first()).toContainText("2026-12-18");
  await rows.first().click();
  await expect(root.locator(".rmcDetail")).toContainText("+2.5%");
  await review(page, w, "095/day", ".rmcDetail");
  await root.locator(".chips").getByText("By batch", { exact: true }).click();
  await expect(rows.first()).toContainText("B-2291");
  await rows.first().click();
  await expect(root.locator(".rmcDetail")).toContainText("+3.4%");
  await review(page, w, "095/batch", ".rmcDetail");
  await root.getByText("Open batch").click();
  await expect(page.locator(".rmcDetail")).toContainText("Water");
  await review(page, w, "095/weights", ".rmcDetail");
  await page.goto("/#/rmc/home?project=NH44-B");
  await page.locator(".rmcHome .stats button").last().click();
  await expect(
    root.getByRole("button", { name: "By batch", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(root.getByLabel("Status", { exact: true })).toHaveValue(
    "Over limit",
  );
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("B-2291");
  await review(page, w, "095/over");
});
