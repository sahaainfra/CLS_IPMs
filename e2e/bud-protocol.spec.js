import { review } from "./budget-review";
import { expect } from "@playwright/test";
review("protocol", "budget?project=LVR-A", "kavitha.n", async (d, capture) => {
  await d.getByRole("button", { name: "Approvals", exact: true }).click();
  await expect(d.locator(".protocol")).toContainText("Attach the rate basis");
  await expect(d.locator(".protocol")).toContainText("Ravi S");
  await capture();
});
