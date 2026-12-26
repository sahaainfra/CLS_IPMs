import { say } from "../src/shared/words/say.js";
import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { bigEnough, everySize, noOverflow } from "./cls-page-helpers";

const folder = "audit-reports/fresh-ui/JOIN-A/";
async function check(page, w, name) {
  for (const comfortable of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, on) => e.classList.toggle("comfortable", on), comfortable);
    await noOverflow(page);
    await bigEnough(page);
    if (!comfortable)
      await page.screenshot({
        path: folder + name + "-" + w + ".png",
        fullPage: true,
        animations: "disabled",
      });
  }
}
everySize("New staff wait for management", async (page, w) => {
  const name = "Joining " + w + test.info().project.name;
  await projectSession(page, "swathi.g");
  await page.goto("/?w=" + w + "#/hr/employees/new?project=LVR-A");
  const form = page.locator("form.fields");
  await form.getByLabel("Full name").fill(name);
  await form.getByLabel("Designation").fill("SE");
  await form.getByLabel("Joining date").fill("2026-12-01");
  const submit = form.getByRole("button", { name: "Submit for approval" });
  await expect(submit).toBeDisabled();
  await form.getByLabel("Monthly gross pay").fill("45000");
  await form.getByLabel("Basic pay").fill("30000");
  await expect(form.getByRole("status")).toContainText("Still to share");
  await expect(submit).toBeDisabled();
  await form.getByLabel("House rent allowance").fill("15000");
  await check(page, w, "form");
  await submit.click();
  const root = page.locator(".staffPages");
  await expect(root.locator(".staffWaiting")).toContainText(
    "Waiting for approval",
  );
  await expect(root.locator(".steps [aria-current]")).toContainText("HR check");
  await expect(root.locator(".staffCard")).toContainText("₹45,000.00");
  await check(page, w, "record");
  await page.goto(
    "/?l=" + w + "#/hr/employees?project=LVR-A&q=" + encodeURIComponent(name),
  );
  const row = root.locator("article", { hasText: name });
  await expect(row).toContainText("Waiting for approval");
  await expect(row).toContainText("HR check");
  await check(page, w, "list");

  // The HR Manager decides on the same record.
  await projectSession(page, "suresh.k");
  await page.goto(
    "/?h=" + w + "#/hr/employees?project=LVR-A&q=" + encodeURIComponent(name),
  );
  await row.locator(".workRow").click();
  await root
    .getByRole("button", { name: "Approve", exact: true })
    .locator("visible=true")
    .first()
    .click();
  await expect(root.locator(".steps [aria-current]")).toContainText(
    "Management",
  );
  // The same record in Telugu.
  await page.route("**/api/v1/auth/me", async (r) => {
    const response = await r.fetch(),
      body = await response.json();
    body.data.language = "te";
    await r.fulfill({ response, json: body });
  });
  await page.reload();
  await expect(root.locator(".staffWaiting")).toContainText(say("te", "Waiting for approval"));
  await expect(root.locator(".staffCard")).toContainText(say("te", "Basic pay"));
  await check(page, w, "record-te");
  await page.unroute("**/api/v1/auth/me");
});
