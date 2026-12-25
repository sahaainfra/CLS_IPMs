import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { expect } from "@playwright/test";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code;
usePersonalServer(
  (deps) => {
    seedDashboard(deps);
    expect(seedDashboard(deps)).toBe(0);
  },
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => (code = m.code),
);
everySize(
  "Subcontractor dashboard",
  async (page, w) => {
    if (w !== 390) await projectSession(page, "lakshmi.v", () => code);
    const phone = w < 600,
      project = phone ? "NH44-B" : "LVR-A";
    await page.goto("/#/ctr/subcontractors?project=" + project);
    await page
      .locator(".scrRow")
      .filter({ hasText: phone ? "Krishna Piling" : "Bhavani Constructions" })
      .click();
    await page.getByRole("button", { name: "Open dashboard" }).click();
    const main = page.locator(".subOverview");
    await expect(main).toContainText("On track");
    const alerts = main.getByRole("complementary", { name: "Alerts" });
    await expect(alerts).toContainText(
      phone ? "Guarantees ending within 90 days · 1" : "Shortfall · 58 / 80",
    );
    if (!phone) await expect(alerts).toContainText("Open NCRs · 1");
    await expect(main).toContainText(
      phone ? "₹1,21,21,900.00" : "₹1,61,44,350.00",
    );
    await expect(main).toContainText(phone ? "₹11,44,200.00" : "₹46,985.51");
    if (phone) await expect(main).toContainText("JMS-0003");
    await expect(main).toContainText(phone ? "91 · A" : "83.05 · B");
    if (phone) await expect(main).toContainText("Payment on hold");
    else await expect(main).toContainText("Budget comparison");
    if (!phone) {
      await expect(main).toContainText("Shortfall");
      await expect(main).toContainText("Severity unrecorded · 1 · Beam B14");
      await main.getByText("Rating breakdown", { exact: true }).click();
      await expect(main).toContainText("progress · 72 × 40%");
      await expect(main).toContainText("quality · 85 × 25%");
    }
    for (const density of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, d) => el.classList.toggle("comfortable", d), density);
      if (phone) {
        const columns = await main
          .locator(".subSummary")
          .evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
          );
        expect(columns).toBe(density ? 2 : 3);
      }
      await noOverflow(page);
      await bigEnough(page);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    if (w === 360 || w === 1280)
      await page.screenshot({
        path: "/tmp/sub-dashboard-" + w + ".png",
        fullPage: true,
      });
    if (w === 768) {
      await projectSession(page, "anil.m", () => code);
      await page.goto("/#/ctr/subcontractors?project=LVR-A");
      await page
        .getByRole("button", { name: /Open dashboard.*Bhavani Constructions/ })
        .click();
      await main.getByText("Run rating", { exact: true }).click();
      await main.locator('input[type="month"]').fill("2026-10");
      for (const field of ["progress", "quality", "safety", "compliance"])
        await main.locator('input[name="' + field + '"]').fill("90");
      await main.getByRole("button", { name: "Save assessment" }).click();
      await expect(main.locator('[role="status"]')).toContainText(
        "Assessment saved",
      );
      await main.getByRole("button", { name: /Run saved assessments/ }).click();
      await expect(main.locator('[role="status"]')).toContainText("Rated 1");
      await expect(main).toContainText("90 · A");
      await noOverflow(page);
      await bigEnough(page);
    }
    if (w === 1280) {
      await page.goto("/#/ctr/subcontractors?project=LVR-A");
      await page
        .getByRole("button", {
          name: /Open dashboard.*Vijaya Electrical Works/,
        })
        .click();
      await main.getByRole("button", { name: "Compare with others" }).click();
      await main.getByRole("button", { name: "Sri Sai Electricals" }).click();
      await expect(main.getByText(/Point wiring/)).toHaveCount(2);
      const comparison = main.locator("section .subFigures");
      await expect(comparison.getByText(/Registration ·/)).toHaveCount(2);
      await expect(
        comparison.getByText(/missing · .* expired · .* expiring/),
      ).toHaveCount(2);
      await noOverflow(page);
    }
  },
  420000,
);
