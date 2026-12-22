import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { capture, clock, button } from "./proj-commercial";
import { demoContract } from "../seeds/demo/proj-setup";
usePersonalServer(undefined, clock);
everySize(
  "Payment terms and signed amendments",
  async (page, w) => {
    page.setDefaultTimeout(25000);
    await projectSession(page, "sravani.t");
    const root = page.locator(".termsBoard");
    const project = w === 390 ? "LVR-A" : "NH44-B";
    for (const id of ["LVR-A", "NH44-B"]) {
      await page.goto("/#/proj/project?project=" + id);
      await button(page.locator(".projTabs"), "Payment terms").click();
      await expect(root).toContainText(
        id === "LVR-A" ? "₹7,40,00,000.00" : "Ends 92 days before completion",
      );
    }
    await capture(page, w, "121-terms", root);
    if (project === "LVR-A") {
      await page.goto("/#/proj/project?project=" + project);
      await button(page.locator(".projTabs"), "Payment terms").click();
    }
    await button(root, "Add a point").click();
    const sheet = page.getByRole("dialog");
    await sheet
      .getByLabel("Point", { exact: true })
      .last()
      .fill("Confirm delivery schedule");
    await expect(button(sheet, "Send amendment")).toBeDisabled();
    await sheet.getByLabel("Amendment reason").fill("Client programme meeting");
    await capture(page, w, "121-amend", sheet);
    await button(sheet, "Send amendment").click();
    await expect(root).toContainText("Waiting for approval");
    const draft = demoContract(1, 18);
    draft.basics.code = "BR-" + w;
    draft.terms["Points to raise"] = [];
    const res = await page.request.post("/api/v1/proj/projects", {
      data: draft,
      headers: { "Idempotency-Key": "create-project-" + w },
    });
    expect(res.status(), await res.text()).toBe(200);
    await page.goto("about:blank");
    await page.goto("/#/proj/project?project=" + draft.basics.code);
    await button(page.locator(".projTabs"), "Payment terms").click();
    await button(root, "Add a point").click();
    await sheet
      .getByLabel("Point", { exact: true })
      .last()
      .fill("How many copies?");
    const save = async () => {
      const patch = page.waitForResponse(
        (r) =>
          r.request().method() === "PATCH" &&
          r.url().includes("/proj/baseline-packs/"),
      );
      await button(sheet, "Save draft").click();
      expect((await patch).status()).toBe(200);
      await expect(sheet).toHaveCount(0);
    };
    await save();
    await button(root, "Mark raised").click();
    await save();
    await button(root, "Mark answered").click();
    await sheet
      .getByLabel("Answer", { exact: true })
      .last()
      .fill("Three copies");
    await save();
    await page.reload();
    await button(page.locator(".projTabs"), "Payment terms").click();
    await expect(root).toContainText("Three copies");
    await projectSession(page, "kiran.j");
    await page.goto("/#/proj/project?project=LVR-A");
    await expect(page.locator(".projTabs")).toBeVisible();
    await expect(
      button(page.locator(".projTabs"), "Payment terms"),
    ).toHaveCount(0);
  },
  420000,
);
