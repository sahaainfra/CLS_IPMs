import { review } from "./budget-review";
import { expect } from "@playwright/test";
review("revisions", "budget?project=LVR-A", "kavitha.n", async (d, capture) => {
  await d.getByRole("button", { name: "Continue Rev 1", exact: true }).click();
  await expect(d).toContainText("4 WBS changes");
  await d.getByText(/Revision summary ·/).click();
  await expect(d).toContainText("59,92,000");
  await capture();
});
