import { expect } from "@playwright/test";
import { planning } from "./plan-delivery";
planning(
  "Planning Finance and Director protocol",
  async (page, w, open, capture) => {
    if (w !== 390) await open("lakshmi.v", "baselines");
    const card = page.locator(".revCard").first();
    await expect(card).toContainText("Needs a budget revision");
    await expect(card).toContainText("₹25,08,196.72");
    await capture("protocol");
    if (w === 360) return;
    for (const user of ["lakshmi.v", "mahesh.r"]) {
      if (user === "mahesh.r") await open(user, "baselines");
      const details = card.locator("details").first();
      if (!(await details.evaluate((d) => d.open)))
        await details.locator("summary").first().click();
      const approve = details
        .getByRole("button", { name: "Approve", exact: true })
        .filter({ visible: true })
        .first();
      await approve.click();
      await expect(card).toContainText(
        user === "mahesh.r" ? "In force" : "Waiting with Mahesh R",
      );
    }
    await page.goto("/#/plan/home?project=NH44-B");
    await expect(page.locator(".planHome")).toContainText(
      "12 days early against 14 Feb 2028",
    );
  },
);
