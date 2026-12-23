import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Planning generation",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const desk = page.locator(".planPages");
    for (const p of ["LVR-A", "NH44-B"]) {
      await page.goto("/#/plan/generate?project=" + p);
      await expect(desk.locator("h2")).toBeVisible();
      const lake = p === "LVR-A";
      if (!lake)
        await desk.getByLabel("Mode", { exact: true }).selectOption("BOQ");
      await desk.getByLabel("Template prefix").fill("BAD");
      await expect(desk).toContainText("Code does not start");
      await expect(
        desk.getByRole("button", { name: "Create", exact: true }),
      ).toBeDisabled();
      await desk.getByLabel("Template prefix").fill("");
      await desk.getByRole("button", { name: "Preview", exact: true }).click();
      await expect(desk.locator("tbody tr")).toHaveCount(lake ? 20 : 8);
      if (lake)
        await expect(
          desk.locator("tr").filter({ hasText: "LVR-A.03.004-TB-S11" }).first(),
        ).toContainText("Already in the schedule");
      else
        for (const code of ["P7", "P8"])
          await expect(
            desk
              .locator("tbody tr")
              .filter({ hasText: "NH44-B.04.001-" + code })
              .first(),
          ).toContainText("192 m³");
      await updateView(page, w, "plan", "generation");
      await desk
        .locator("tbody")
        .first()
        .evaluate((el) =>
          el.closest(".programmeTable").scrollIntoView({ block: "center" }),
        );
      if ([360, 390, 1280].includes(w))
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/13-plan/generate-" + p + "-" + w + ".png",
          fullPage: false,
        });
      if (lake && w === 1280) {
        await desk.getByRole("button", { name: "Create", exact: true }).click();
        const open = desk.getByRole("button", {
          name: /Open activities · [1-9]/,
        });
        await expect(open).toBeVisible();
        await open.click();
        const slabs = desk.locator("details").filter({
          hasText: "LVR-A.03.004 · 03.04 RCC M30 in slabs and beams",
        });
        await expect(slabs).toContainText("₹10,87,58,808.00");
        await slabs.locator("summary").click();
        await expect(slabs.getByText("LVR-A.03.004-TB-S14")).toBeVisible();
      }
    }
  },
  300000,
);
