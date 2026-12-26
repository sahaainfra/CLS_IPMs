import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
const root = ".paperFormats";
everySize("Papers and formats", async (page, w) => {
  const part = page.locator(root);
  const shot = (name) =>
    page.screenshot({
      path: "audit-reports/fresh-ui/00-core/" + name + "-" + w + ".png",
      fullPage: true,
    });
  page.setDefaultTimeout(20000);
  await projectSession(page, "sridhar.v");
  await page.goto("/#/admin/company-settings?tab=print&project=all");
  await expect(part.getByText("Purchase order")).toBeVisible();
  await expect(part.locator(".formatRow")).toHaveCount(5);
  await review(page, w, "", root);
  await shot("print-formats");
  await part.getByRole("button", { name: "Stores" }).click();
  await expect(part.getByText("Delivery challan")).toBeVisible();
  await part.getByRole("button", { name: "Purchase", exact: true }).click();
  await part.getByRole("button", { name: "Preview · Purchase order" }).click();
  const first = part.getByRole("img", { name: "Page 1" });
  await expect(first).toContainText("PURCHASE ORDER");
  await expect(first).toContainText("SAMPLE");
  const words = part.getByText(/^\d+ pages?$/),
    before = await words.textContent();
  // The terms move to the pages of the paper itself, and the sample shows it.
  // The two phone sizes share one database: at 390 the change already waits.
  if (w !== 390) {
    const send = part.getByRole("button", { name: "Send for approval" });
    await expect(send).toBeDisabled();
    await part.getByRole("button", { name: "Same page" }).click();
    await expect(words).not.toHaveText(before);
    await part.getByRole("button", { name: "Black and white" }).click();
    await part.getByRole("button", { name: "Telugu" }).click();
    await expect(first).toContainText(say("te", "Purchase order"));
    await review(page, w, "", root);
    await shot("print-format");
    await part.getByLabel("Reason for the change").fill("Shorter orders");
    await send.click();
  }
  await expect(part).toContainText("R1 · Shorter orders");
  await expect(
    part.getByRole("button", { name: "Boxes", exact: true }),
  ).toBeDisabled();
  await part.getByRole("button", { name: "Zoom in" }).click();
  await review(page, w, "", root);
  // In Telugu the page starts at the list again.
  await inTelugu(page);
  await page.reload();
  await part.getByRole("button", { name: say("te","Purchase order") }).click();
  await expect(part).toContainText(say("te", "Second language"));
  await shot("print-format-te");
  await page.unrouteAll();
});
