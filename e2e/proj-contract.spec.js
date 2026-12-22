import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { reviewProjects } from "./proj-review";
usePersonalServer(undefined, () => Date.parse("2026-12-18T06:00:00Z"));
everySize(
  "Project contract summary",
  async (page, w) => {
    await projectSession(page, "sravani.t");
    const root = page.locator(".projSummary"),
      button = (name) => root.getByRole("button", { name, exact: true });
    const code = w === 390 ? "NH44-B" : "LVR-A";
    await page.goto("/#/proj/project?project=" + code);
    await expect(root.locator("h1")).toContainText(code);
    for (const text of code === "LVR-A"
      ? [
          "CL-LDL",
          "₹174,64,00,000.00",
          "286 days left",
          "14 days after LOA",
          "Behind",
        ]
      : ["CL-NHAI", "₹101,48,00,000.00", "378 days left", "10th day after LOA"])
      await expect(root).toContainText(text);
    await reviewProjects(page, w, "119-contract");
    if (w === 1280) {
      const [file] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        button("Print").click(),
      ]);
      expect(await file.failure()).toBeNull();
    }
    await button("Money").click();
    await expect(root).toContainText(
      code === "LVR-A" ? "₹2,25,00,000.00" : "₹5,68,00,000.00",
    );
    await reviewProjects(page, w, "119-money");
    await button("Contract").click();
    if (code === "LVR-A") {
      const pending = (
        await (
          await page.request.get("/api/v1/proj/projects/LVR-A/history")
        ).json()
      ).data.at(-1);
      const res = await page.request.post(
        "/api/v1/workflow/instances/" + pending.workflowId + "/withdraw",
        {
          headers: { "Idempotency-Key": crypto.randomUUID() },
          data: { action: "withdraw", comment: "Review extension" },
        },
      );
      expect(res.ok()).toBeTruthy();
      await page.reload();
    }
    await button("Change contract").click();
    await root
      .getByLabel("Contract value", { exact: true })
      .fill(code === "LVR-A" ? "1504000000" : "884000000");
    await expect(root.getByRole("dialog")).toContainText("2,40,00,000.00");
    await reviewProjects(page, w, "119-change");
    await button("Cancel").click();
    await button("Ask for extension").click();
    await root
      .getByLabel("New completion")
      .fill(code === "LVR-A" ? "2027-12-31" : "2028-03-31");
    await root
      .getByLabel("Reason", { exact: true })
      .fill("Client design change, Towers C and D");
    await button("Send for approval").click();
    await expect(
      root.locator("article").filter({ hasText: "Completion time" }),
    ).toContainText("Waiting for approval");
    await button("History").click();
    await expect(root).toContainText("EOT: Client design change");
    await reviewProjects(page, w, "119-history");
    await projectSession(page, "kiran.j");
    await page.goto("/#/proj/project?project=LVR-A");
    await expect(root.locator("h1")).toContainText("LVR-A");
    await expect(button("Change contract")).toHaveCount(0);
  },
  420000,
);
