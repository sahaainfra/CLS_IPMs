import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Planning registers",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const desk = page.locator(".planHome");
    for (const name of ["material", "schedule"]) {
      await page.goto("/#/plan/" + name + "?project=LVR-A");
      if (name === "material")
        await expect(desk.locator(".planLine").first()).toBeVisible();
      else await expect(desk.locator("summary").first()).toBeVisible();
      if (name === "schedule") {
        await desk.locator("summary").filter({ hasText: "Baselines" }).click();
        await expect(desk).toContainText("BL/00003");
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await updateView(page, w, "plan", name);
      if (w === 360 || w === 1280)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/13-plan/" +
            name +
            "-register-" +
            w +
            ".png",
        });
    }
  },
  300000,
);
import { planningPages } from "../src/shared/planning";
everySize(
  "Planning pages 1 to 17 and milestones",
  async (page, w) => {
    page.setDefaultTimeout(15000);
    await projectSession(page, "sravani.t");
    const desk = page.locator(".planPages");
    const open = async (name, p = "LVR-A") => {
      await page.goto("/#/plan/" + name + "?project=" + p);
      await expect(desk.locator(".pageHeader h1")).toHaveText(
        planningPages.find((x) => x[0] === name)[1],
      );
      await expect(
        desk.locator("h2").filter({ visible: true }).first(),
      ).toBeVisible();
    };
    for (const [name] of planningPages) {
      await open(
        name,
        [
          "critical",
          "baselines",
          "variance",
          "delays",
          "delay-summary",
          "tia",
          "milestones",
        ].includes(name)
          ? "NH44-B"
          : "LVR-A",
      );
      if (name === "delays") {
        await expect(desk).toContainText("DL/00009");
        await expect(desk).toContainText("15 evidence items");
        await desk.locator(".planTask").first().click();
        await expect(desk.locator(".proofs:visible").last()).toBeVisible();
      }
      if (name === "delay-summary") await expect(desk).toContainText("Neutral");
      if (name === "weekly") await expect(desk).toContainText("WP/00102");
      if (name === "calendars")
        await expect(desk.locator(".monthDays:visible").first()).toBeVisible();
      if (name === "tia") {
        await desk.getByLabel("Step 1").fill("Water recedes");
        await desk.getByLabel("Duration in days").fill("2");
        await desk.getByText("Preview impact").click();
        await expect(desk).toContainText("activities affected");
      }
      if (name === "activities")
        await expect(desk).toContainText("₹10,87,58,808.00");
      if (name === "lookahead") {
        await expect(desk).toContainText("55 Ready");
        await desk.getByRole("button", { name: "Only not ready" }).click();
        await desk
          .locator(".planTask")
          .filter({ hasText: "TMT in slab" })
          .first()
          .click();
        await expect(desk).toContainText("22.0 MT left");
        await updateView(page, w, "plan", "sheet");
        await desk.getByRole("button", { name: "Close", exact: true }).click();
      }
      if (name === "schedules") {
        await expect(desk).toContainText("SCH/00001 · v7");
        await desk.locator(".workRow").first().click();
        await expect(desk.locator(".detail:visible")).toContainText(
          "negative float",
        );
      }
      if (name === "critical")
        await expect(desk.locator("tbody tr").first()).toContainText(
          "Pile cap P7",
        );
      if (name === "variance") {
        await desk.getByRole("button", { name: "Slipped 4" }).click();
        await expect(desk.locator("tbody tr")).toHaveCount(4);
      }
      if (name === "baselines") await expect(desk).toContainText("Lakshmi V");
      if (name === "generate") {
        await desk.getByLabel("Schedule name").fill("Tower B work");
        await desk.getByLabel("Start date").fill("2026-12-21");
        await desk
          .getByRole("button", { name: "Preview", exact: true })
          .click();
        await expect(desk).toContainText("Preview ·");
      }
      if (name === "import") {
        await desk.getByLabel("Schedule name").fill("Concrete works");
        await desk.locator("input[type=file]").setInputFiles({
          name: "plan.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(
            "code,title,wbs,start,finish\nA,Pour,LVR-A.03.004,2026-12-21,2026-12-22",
          ),
        });
        await desk.getByRole("button", { name: "3 · Check" }).click();
        await expect(desk).toContainText("Preview · 1");
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await updateView(page, w, "plan", name);
      if (
        w === 360 ||
        w === 1280 ||
        (w === 390 &&
          [
            "schedules",
            "activities",
            "generate",
            "milestones",
            "gantt",
            "lookahead",
            "constraints",
            "weekly",
            "delays",
            "tia",
            "delay-summary",
            "calendars",
          ].includes(name))
      )
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/13-plan/" + name + "-page-" + w + ".png",
          fullPage: false,
        });
    }
    await projectSession(page, "swathi.g");
    await page.goto("/#/plan/schedules?project=LVR-A");
    await expect(page.locator(".frame")).toBeVisible();
    await expect(desk).toHaveCount(0);
  },
  360000,
);
