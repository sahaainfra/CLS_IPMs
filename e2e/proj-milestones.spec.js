import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { reviewProjects } from "./proj-review";
import { sitePhoto } from "../seeds/demo/site-photo.js";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Contract milestones",
  async (page, w) => {
    const root = page.locator(".msRegister"),
      sheet = page.locator(".msDialog"),
      list = root.locator(".worklist");
    const button = (name, scope = root) =>
      scope.getByRole("button", { name, exact: true });
    const row = (code) => list.locator(".workRow").filter({ hasText: code });
    async function capture(name, focus = root) {
      await reviewProjects(page, w);
      if (process.env.PROJ_SHOTS) {
        if (focus)
          await focus.evaluate((n) => {
            n.scrollIntoView({ block: "start" });
            window.scrollBy(0, -68);
          });
        await page.screenshot({
          path: "audit-reports/fresh-ui/11-proj/126/120-" + name + "-" + w + ".png",
        });
      }
    }
    await projectSession(page, "sravani.t");
    await page.context().grantPermissions(["geolocation"]);
    await page
      .context()
      .setGeolocation({ latitude: 17.4, longitude: 78.45, accuracy: 8 });
    await page.goto("/#/proj/project?project=NH44-B");
    await button("Milestones", page.locator(".projSummary")).click();
    await expect(row("M-04")).toContainText("₹86,00,000.00");
    await expect(row("M-04")).toContainText("20 days late");
    await expect(row("M-13")).toContainText("Stage 02 Substructure");
    await expect(row("M-13")).toContainText("Needs 50 %, at 38 %");
    await expect(root).toContainText("Billed 34%");
    await capture("register");
    await button("Payment-linked 4", list).click();
    await expect(list.locator(".workRow")).toHaveCount(4);
    await capture("payments", list);
    await row("M-04").click();
    await expect(sheet).toContainText("₹4,30,000.00");
    await capture("withholding", null);
    await button("Close", sheet).click();
    await button("Micro 3", list).click();
    await expect(list.locator(".workRow")).toHaveCount(3);
    await expect(root).toContainText("Kept 1 of 2");
    await capture("micro", root.locator(".msActions"));
    await button("Make the fortnight list").click();
    await expect(sheet.locator("input").first()).toBeVisible();
    await button("Cancel", sheet).click();
    await button("Late 2", list).click();
    await row("M-09").click();
    await button("Move date", sheet).click();
    await sheet.getByLabel("New target date").fill("2026-12-21");
    await button("Save", sheet).click();
    await expect(sheet.getByRole("alert")).toContainText("Enter a reason");
    if (w === 1280) {
      await sheet.getByLabel("Reason").fill("Access restored");
      await button("Save", sheet).click();
      await expect(sheet).toHaveCount(0);
      await button("All 10", list).click();
      await row("M-09").click();
      await expect(sheet).toContainText("Access restored");
      await button("Close", sheet).click();
      await button("Add milestone").click();
      await sheet.getByLabel("Milestone code").fill("M-23");
      await sheet
        .getByLabel("Name", { exact: true })
        .fill("Road safety survey");
      await sheet.getByLabel("Target date").fill("2027-03-01");
      await button("Save", sheet).click();
      await expect(row("M-23")).toContainText("Road safety survey");
    } else await button("Cancel", sheet).click();
    await page.goto("/#/proj/project?project=LVR-A&q=milestones");
    const code = w === 390 ? "M-15" : "M-14";
    await row(code).click();
    await button("Mark achieved", sheet).click();
    await sheet
      .getByLabel("Note", { exact: true })
      .fill("Site inspection complete");
    await capture("achievement", null);
    await button("Add photo proof", sheet).click();
    const proof = sheet.locator("dialog");
    await proof
      .locator("input[type=file]")
      .last()
      .setInputFiles({
        name: "proof-" + w + ".jpg",
        mimeType: "image/jpeg",
        buffer: await sitePhoto(),
      });
    await expect(proof.locator("img")).toBeVisible();
    await button("Save proof", proof).click();
    await expect(sheet.locator(".proofThumb")).toHaveCount(1, {
      timeout: 25000,
    });
    if (w === 768) await page.context().setOffline(true);
    await button("Save", sheet).click();
    if (w === 768) {
      await expect(root).toContainText("Waiting to send");
      await page.context().setOffline(false);
    }
    await expect(row(code)).toContainText("Achieved");
    await row(code).click();
    await expect(sheet.locator(".proofThumb")).toHaveCount(1);
    await button("Close", sheet).click();
    await projectSession(page, "kiran.j");
    await page.goto("/#/proj/project?project=LVR-A&q=milestones");
    await expect(row("M-05")).toContainText("12 days late");
    await expect(root.locator(".msActions")).toHaveCount(0);
    await row("M-18").click();
    await expect(sheet).toContainText("Target");
    for (const action of [
      "Mark achieved",
      "Waive",
      "Move date",
      "Add photo proof",
    ])
      await expect(button(action, sheet)).toHaveCount(0);
  },
  420000,
);
