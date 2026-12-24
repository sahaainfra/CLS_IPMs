import { expect } from "@playwright/test";
import { everySize, updateView } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
usePersonalServer();
everySize(
  "Budget approval",
  async (page, w) => {
    await projectSession(page, "kavitha.n");
    await page.goto("/#/bud/change?project=NH44-B");
    const desk = page.locator(".budDesk");
    await desk.locator("select[name=from]").selectOption({ index: 2 });
    await desk.locator("select[name=to]").selectOption({ index: 0 });
    await desk.locator("input[name=amount]").fill("6000000");
    await desk
      .locator("select[name=reasonType]")
      .selectOption("TRANSFER_BETWEEN_LINES");
    await desk.locator("input[name=reason]").fill("Resource movement " + w);
    await desk.locator("input[name=due]").fill("2027-04-30");
    await desk.getByText("Preview effect").click();
    await expect(desk).toContainText("PCMGR");
    await desk.getByText("Save draft").click();
    await desk.getByText("Send for approval").click();
    await expect(desk).toContainText("Waiting for approval");
    const url = page.url();
    await expect(desk.getByText("Approve", { exact: true })).toHaveCount(0);
    await projectSession(page, "sravani.t");
    await page.goto(url);
    await expect(
      desk
        .getByRole("button", { name: "Approve", exact: true })
        .and(desk.locator("button:visible")),
    ).toBeVisible();
    await updateView(page, w, "-budget", "approval");
    if (w === 360 || w === 1280)
      await page.screenshot({
        path: "audit-reports/fresh-ui/129-135/approval-" + w + ".png",
        fullPage: true,
      });
    await desk
      .getByRole("button", { name: "Approve", exact: true })
      .and(desk.locator("button:visible"))
      .click();
    await expect(desk.locator(".pageHeader")).toContainText(
      "Waiting for approval",
    );
  },
  300000,
);
