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
    for (const name of [
      "weekly",
      "milestones",
      "lookahead",
      "material",
      "schedule",
    ]) {
      await page.goto("/#/plan/" + name + "?project=LVR-A");
      if (name === "material")
        await expect(desk.locator(".planLine").first()).toBeVisible();
      else await expect(desk.locator("summary").first()).toBeVisible();
      if (name === "schedule") {
        await desk.locator("summary").filter({ hasText: "Baselines" }).click();
        await expect(desk).toContainText("BL/00003");
      }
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
  "Planning pages 1 to 12",
  async (page, w) => {
    page.setDefaultTimeout(15000);
    await projectSession(page, "sravani.t");
    const desk = page.locator(".planPages");
    const open = async (name, p = "LVR-A") => {
      await page.goto("/#/plan/" + name + "?project=" + p);
      await expect(desk.locator("h1")).toHaveText(
        planningPages.find((x) => x[0] === name)[1],
      );
      await expect(desk.locator("h2").first()).toBeVisible();
    };
    for (const [name] of planningPages) {
      await open(
        name,
        ["critical", "baselines", "variance"].includes(name)
          ? "NH44-B"
          : "LVR-A",
      );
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
        await desk
          .locator("input[type=file]")
          .setInputFiles({
            name: "plan.csv",
            mimeType: "text/csv",
            buffer: Buffer.from(
              "code,title,wbs,start,finish\nA,Pour,LVR-A.03.004,2026-12-21,2026-12-22",
            ),
          });
        await desk.getByRole("button", { name: "3 · Check" }).click();
        await expect(desk).toContainText("Preview · 1");
      }
      await updateView(page, w, "plan", name);
      if (w === 360 || w === 1280)
        await page.screenshot({
          path:
            "audit-reports/fresh-ui/13-plan/" + name + "-page-" + w + ".png",
          fullPage: ["schedules", "baselines", "generate", "import"].includes(
            name,
          ),
        });
    }
    await projectSession(page, "swathi.g");
    await page.goto("/#/plan/schedules?project=LVR-A");
    await expect(page.locator(".frame")).toBeVisible();
    await expect(desk).toHaveCount(0);
  },
  360000,
);
