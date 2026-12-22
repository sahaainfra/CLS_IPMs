import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { capture, clock, button } from "./proj-commercial";
import { approvedEstimate } from "../tests/helpers/approvedEstimate";
usePersonalServer((ctx) => approvedEstimate(ctx), clock);
everySize(
  "Estimate BOQ to project WBS",
  async (page, w) => {
    page.setDefaultTimeout(25000);
    const root = page.locator(".projPage");
    await projectSession(page, "lakshmi.k");
    await page.goto("/#/proj/boq-import?project=LVR-A");
    await button(root, "From an approved estimate").click();
    await button(root, "Check rows").click();
    await expect(root).toContainText("LVR-A.03.004");
    await capture(page, w, "123-estimate", root.locator("article").first());
    await button(root, "Continue").click();
    await button(root, "Add BOQ").click();
    await expect(root).toContainText("RCC M30 in slabs and beams");
    await expect(root).toContainText("LVR-A.03.004");
    await projectSession(page, "sravani.t");
    await page.goto("/#/proj/wbs?project=LVR-A");
    await button(root, "Make the WBS from the BOQ").click();
    const sheet = page.getByRole("dialog");
    await button(sheet, "Check").click();
    await expect(button(sheet, "Create WBS")).toBeVisible();
    await capture(page, w, "123-create", sheet);
    await button(sheet, "Create WBS").click();
    await expect(sheet).toHaveCount(0);
    await page.goto("/#/proj/wbs?project=LVR-A&q=LVR-A.03.004");
    await expect(root.getByLabel("Search by code")).toHaveValue("LVR-A.03.004");
    await expect(root).toContainText("LVR-A.03.004");
    await capture(page, w, "123-wbs", root);
    const versions = (
      await (await page.request.get("/api/v1/proj/wbs?projectId=LVR-A")).json()
    ).data.projects[0].versions;
    const res = await page.request.get(
      "/api/v1/proj/versions/" + versions[0].id + "/unmapped",
    );
    expect((await res.json()).data.rows).toEqual([]);
    await projectSession(page, "kiran.j");
    await page.goto("/#/proj/wbs?project=LVR-A");
    await expect(root.getByLabel("Search by code")).toBeVisible();
    await expect(button(root, "Make the WBS from the BOQ")).toHaveCount(0);
    const nav = await page.request.get("/api/v1/ui/navigation");
    const paths = (await nav.json()).data.paths;
    expect(paths).not.toContain("/proj/boq-import");
    expect(paths).not.toContain("/proj/boq-mapping");
  },
  420000,
);
