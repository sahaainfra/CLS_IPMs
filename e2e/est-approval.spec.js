import { prepareTender } from "../scripts/estimate-walk.mjs";
import { expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { estimateSession } from "./estimate-session";
import { everySize } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize(
  "Estimates approval",
  async (page, w) => {
    const { root, open, id } = await estimateSession(page, w);
    const path = "est/estimate?project=LVR-A&id=" + id;
    await open("protocol", path + "&tab=approvals", "View full estimate");
    if (w === 390) {
      const draft = await prepareTender(async (user) => {
        await projectSession(page, user);
        return async (path, data, { method = "POST" } = {}) => {
          const res = await page.request.fetch("/api/v1/" + path, {
            method: data ? method : "GET",
            headers: { "Idempotency-Key": crypto.randomUUID() },
            data,
          });
          expect(res.ok(), await res.text()).toBeTruthy();
          return (await res.json()).data;
        };
      });
      const detail = "/#/est/estimate?project=LVR-A&id=" + draft.id;
      await page.goto(detail);
      const slab = root
        .locator(".priceGrid")
        .filter({ hasText: "LVR-A.03.004" });
      await expect(slab).toContainText("6,651.56");
      await slab.getByRole("button", { name: "Price", exact: true }).click();
      const panel = page.getByRole("dialog");
      await expect(panel).toContainText("RA-0231");
      await panel.locator("select").first().selectOption(draft.analysisId);
      await panel.getByLabel("Markup %").fill("14");
      await panel.getByRole("button", { name: "Preview" }).click();
      await expect(panel).toContainText("6,651.56");
      await panel.getByRole("button", { name: "Save", exact: true }).click();
      await expect(panel).toHaveCount(0);
      await expect(root).toContainText("6,651.56");
      await page.goto("/#/est/review?project=LVR-A&id=" + draft.id);
      await expect(root.locator(".estCheck")).toHaveCount(5);
      for (const box of await root.locator(".estCheck").all())
        await box.click();
      await root.getByRole("button", { name: "Save review" }).click();
      await expect(root).toContainText("Review saved");
      await page.goto(detail + "&tab=approvals");
      await root.getByRole("button", { name: "Send for approval" }).click();
      await panel.getByRole("button", { name: "Submit" }).click();
      await expect(root).toContainText("In approval");
      await expect(panel).toHaveCount(0);
      await projectSession(page, "anil.m");
      await page.goto(detail + "&tab=approvals");
      await root.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(root).toContainText("Mahesh");
      await projectSession(page, "mahesh.r");
      await page.goto(detail + "&tab=approvals");
      await root.getByRole("button", { name: "Approve", exact: true }).click();
      await expect
        .poll(
          async () =>
            (
              await (
                await page.request.get(
                  "/api/v1/est/estimates/" +
                    draft.id +
                    "/history?projectId=LVR-A",
                )
              ).json()
            ).data.status,
        )
        .toBe("APPROVED");
      await projectSession(page, "lakshmi.k");
      await page.goto("/#/est/reports?project=LVR-A");
      await root
        .locator(".reportFilters select")
        .nth(1)
        .selectOption({ label: "EST-0012" });
      await root.locator(".reportFilters select").nth(2).selectOption(draft.id);
      await root.locator('[data-report="priced-boq"] .pickReport').click();
      const preview = root.locator(".phoneReport");
      await expect(preview).toContainText("LVR-A.03.004");
      await expect(preview).toContainText("Mahesh R");
      await expect(preview).not.toContainText("NOT APPROVED");
      await projectSession(page, "ramesh.p");
      await page.goto(detail + "&tab=summary");
      await expect(root).toContainText("Bid value");
      await expect(root).not.toContainText("Margin");
      await page.goto("/#/est/rates?project=LVR-A&tab=plant");
      await expect(root).toContainText("Own plant");
      await expect(root).not.toContainText("Put in rate library");
    }
  },
  420000,
);
