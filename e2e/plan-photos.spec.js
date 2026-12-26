import { expect } from "@playwright/test";
import { planning } from "./plan-delivery";
planning(
  "Progress photo stamped and stored",
  async (page, w, open, capture) => {
    // After midnight in India the UTC date still belongs to yesterday.
    if (w === 390) await page.clock.setFixedTime("2026-12-18T18:31:00Z");
    await open("kiran.j", "photos", "LVR-A");
    const desk = page.locator(".delivery");
    await expect(desk.locator(".proofGrid img").first()).toBeVisible();
    await capture("photos");
    if (w !== 390) return;
    const select = desk.locator("select").first();
    const id = await select
      .locator("option")
      .filter({ hasText: "LVR-A.03.004-TB-S11" })
      .first()
      .getAttribute("value");
    await select.selectOption(id);
    await expect(desk.locator("input[type=file]")).toHaveCount(1);
    await desk
      .locator("input[type=file]")
      .first()
      .setInputFiles("seeds/demo/plan-images/slab-1.png");
    await expect(desk.getByText("Photo saved")).toBeVisible({ timeout: 25000 });
    await desk.locator(".proofGrid img").first().click();
    await expect(desk.locator("dialog")).toContainText("Slab 11 casting");
    await expect(desk.locator("dialog")).toContainText("plan_documents");
  },
);
