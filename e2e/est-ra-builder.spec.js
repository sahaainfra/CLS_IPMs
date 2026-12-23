import { expect } from "@playwright/test";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { everySize, bigEnough, noOverflow } from "./cls-page-helpers";
usePersonalServer(undefined, () => Date.parse("2026-12-22T06:00:00Z"));
everySize(
  "New analysis and priced BOQ",
  async (page, w) => {
    await projectSession(page, "lakshmi.k");
    await page.goto("/#/admin/rate-analyses?project=LVR-A");
    const root = page.locator(".raPages");
    await root
      .getByRole("button", { name: "New analysis", exact: true })
      .click();
    await root.getByRole("button", { name: "Add machine" }).click();
    const line = root.locator(".priceLine").first();
    const rate = line.locator('input[type="number"]').last();
    expect(Number(await rate.inputValue())).toBeGreaterThan(0);
    await rate.fill("1200");
    await expect(line.locator("small")).toContainText("Typed");
    await root.getByLabel("Title", { exact: true }).fill("Lift " + w);
    await root.getByLabel("Work item", { exact: true }).fill("Lift");
    await root.getByLabel("Unit", { exact: true }).first().fill("hour");
    await root.getByRole("button", { name: "Recalculate" }).click();
    await expect(root).toContainText("1,200.00");
    await noOverflow(page);
    await bigEnough(page);
    await root.getByRole("button", { name: "Save", exact: true }).click();
    if (w < 768) await root.locator(".phoneAction .sheetToggle").click();
    await expect(
      root.getByRole("button", { name: "Send for approval" }),
    ).toBeVisible();
    if (w === 1280) {
      const base = "/api/v1/est/estimates";
      const list = await (
        await page.request.get(base + "?projectId=LVR-A")
      ).json();
      const id = list.data.rows.find((x) => x.code === "EST-0012").id;
      for (const [format, signature] of [
        ["csv", "LVR-A.03.004"],
        ["xlsx", "PK"],
        ["pdf", "%PDF"],
      ]) {
        const res = await page.request.get(
          base + "/" + id + "/priced-boq?projectId=LVR-A&format=" + format,
        );
        expect(res.status()).toBe(200);
        expect(
          (await res.body()).includes(Buffer.from(signature)),
        ).toBeTruthy();
      }
    }
    await projectSession(page, "ramesh.p");
    await page.goto("/#/admin/rate-analyses?project=LVR-A");
    await expect(root).toContainText("RA-0231");
    await expect(
      root.getByRole("button", { name: "New analysis" }),
    ).toHaveCount(0);
    await expect(
      root.getByRole("button", { name: "Send for approval" }),
    ).toHaveCount(0);
  },
  420000,
);
