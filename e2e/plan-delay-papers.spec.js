import { expect } from "@playwright/test";
import { planning } from "./plan-delivery";
planning(
  "Saved impact analysis and delay papers without open delays",
  async (page, w, open, capture) => {
    page.setDefaultTimeout(15000);
    const title = "Late girder drawings " + w;
    await open("prasad.n", "delays");
    const desk = page.locator(".planPages");
    await desk.getByText("Add delay").click();
    await desk.getByLabel("Event").fill(title);
    await desk.getByLabel("Cause").fill("Drawing");
    await desk.getByLabel("From").fill("2026-12-21");
    await desk.getByLabel("To", { exact: true }).fill("2026-12-24");
    await desk.getByLabel("Impact days").fill("2");
    await desk.getByRole("button", { name: "Save delay" }).click();
    await expect(desk.getByRole("status").first()).toContainText("Saved");

    await open("prasad.n", "tia");
    const delay = desk.locator("select[name=delay]");
    const value = await delay
      .locator("option", { hasText: title })
      .getAttribute("value");
    await delay.selectOption(value);
    await expect(desk).toContainText("Not analysed");
    await desk.getByLabel("Step 1").fill("Wait for drawings");
    await desk.getByLabel("Duration in days").fill("3");
    await desk.getByRole("button", { name: "Preview impact" }).click();
    await desk.getByRole("button", { name: "Save with the delay" }).click();
    await expect(desk).toContainText("Saved analysis");
    await capture("tia-saved");

    await open("prasad.n", "delay-summary");
    await expect(desk).not.toContainText("Drawing");
    await desk.getByLabel("Include not approved").check();
    await expect(desk).toContainText("Drawing");

    await open("prasad.n", "reports");
    await expect(desk.locator("table")).toBeVisible();
    await desk.locator("select").first().selectOption("claim");
    const note = desk.getByRole("note");
    await expect(note).toContainText("not approved");
    await expect(desk.locator("section.panel h2").first()).not.toContainText(
      "WAITING",
    );
    await capture("claim");
    const download = async (name) => {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        desk.getByRole("button", { name: "PDF", exact: true }).click(),
      ]);
      expect(await file.failure()).toBeNull();
      await file.saveAs("test-results/papers/" + name + "-" + w + ".pdf");
    };
    if (w === 1280) await download("claim-approved");
    if (w < 768)
      await desk.getByRole("button", { name: "Filter" }).first().click();
    await page.getByLabel("Include not approved").check();
    if (w < 768) await page.keyboard.press("Escape");
    await expect(desk.locator("section.panel h2").first()).toContainText(
      "WAITING",
    );
    await expect(note).toHaveCount(0);
    if (w === 1280) {
      await download("claim-all");
      await desk.locator("select").first().selectOption("tia");
      await expect(desk.locator("table")).toContainText("Analysed: ");
      await download("tia");
    }
  },
);
