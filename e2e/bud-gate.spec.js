import { chooseProject } from "./admin-checks";
import { review } from "./budget-review";
import { expect } from "@playwright/test";
review(
  "gate",
  "check-settings?project=LVR-A",
  "sravani.t",
  async (d, capture, page) => {
    async function check(wbs, stage, value, word, item = "") {
      await d.getByLabel("WBS node").fill(wbs);
      await d.getByLabel("Stage").selectOption(stage);
      await d.getByLabel("Item or resource").fill(item);
      await d.getByLabel("Amount (₹)").fill(value);
      await d
        .getByRole("button", { name: "Check budget", exact: true })
        .click();
      await expect(d.locator("[aria-live=polite]").first()).toContainText(word);
    }
    await check("LVR-A.03.004", "PO", "120000000", "Blocked");
    await check("LVR-A.03.004", "OTHER", "120000000", "Warning");
    // A thousand rupees more than what is left now. Rev 1 covers it.
    const left = await page.request.get(
      "/api/v1/bud/availability?projectId=LVR-A&wbsCode=LVR-A.04.002",
    );
    const { balance } = (await left.json()).data;
    await check(
      "LVR-A.04.002",
      "PO",
      String(balance / 100 + 1000),
      "Mahesh R",
    );
    await capture();
    await check(
      "LVR-A.05.007",
      "PR",
      "384800",
      "Not in the approved budget",
      "APP waterproofing membrane 4 mm",
    );
    await chooseProject(page, 2);
    // Project selection is asynchronous. Verify the new gate before filling
    // fields with the same labels as the previous project's form.
    await expect(d.getByRole("heading", { name: "NH44-B", exact: true })).toBeVisible();
    await expect(d.getByRole("heading", { name: "LVR-A", exact: true })).toHaveCount(0);
    await check("NH44-B.03.002", "WO", "2000000", "Within budget");
  },
);
