import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { capture, clock, button } from "./proj-commercial";
import { sitePhoto } from "../seeds/demo/site-photo.js";
usePersonalServer(undefined, clock);
everySize(
  "Stage payments, evidence and contract preview",
  async (page, w) => {
    page.setDefaultTimeout(25000);
    await projectSession(page, "sravani.t");
    await page.context().grantPermissions(["geolocation"]);
    await page
      .context()
      .setGeolocation({ latitude: 17.4, longitude: 78.45, accuracy: 8 });
    await page.goto("/#/proj/project?project=LVR-A");
    await button(page.locator(".projTabs"), "Billing basis").click();
    const root = page.locator(".billingBoard");
    const sheet = page.locator(".stageProof");
    await expect(root).toContainText(
      w === 390 ? "₹68,08,00,000.00" : "₹67,48,80,000.00",
    );
    await capture(page, w, "124-billing", root);
    await button(root, "Send stages to the contract").click();
    await expect(page.getByRole("dialog")).toContainText("S-A-PS-7");
    await capture(page, w, "124-handoff", page.getByRole("dialog"));
    await button(page.getByRole("dialog"), "Cancel").click();
    const stage = w === 390 ? "B-MA-7" : "A-PS-7";
    await button(
      root.locator(".stageLine").filter({ hasText: stage }).first(),
      "Mark done",
    ).click();
    await sheet.getByLabel("Note", { exact: true }).fill("Floor inspected");
    await button(sheet, "Add photo proof").click();
    const proof = sheet.locator("dialog");
    await proof
      .locator("input[type=file]")
      .last()
      .setInputFiles({
        name: "floor.jpg",
        mimeType: "image/jpeg",
        buffer: await sitePhoto(),
      });
    await expect(proof.locator("img")).toBeVisible();
    await button(proof, "Save proof").click();
    await expect(sheet.locator(".proofThumb")).toHaveCount(1);
    await button(sheet, "Mark done").click();
    await expect(root).toContainText(
      w === 390 ? "₹68,67,20,000.00" : "₹68,08,00,000.00",
    );
    await page.goto("/#/proj/project?project=NH44-B");
    await button(page.locator(".projTabs"), "Billing basis").click();
    await expect(root).toContainText("₹4,90,20,000.00");
    await capture(page, w, "124-bridge", root);
    await projectSession(page, "ramesh.p");
    await page.goto("/#/proj/project?project=LVR-A");
    await button(page.locator(".projTabs"), "Billing basis").click();
    await expect(root).toBeVisible();
    await expect(button(root, "Send stages to the contract")).toHaveCount(0);
  },
  420000,
);
