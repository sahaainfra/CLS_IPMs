import { expect } from "@playwright/test";
import { everySize, noOverflow, bigEnough } from "./cls-page-helpers";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { masterPath } from "../src/shared/payComponents";
usePersonalServer();
everySize("Pay components master", async (page, w) => {
  async function view(name) {
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate((el, flag) => el.classList.toggle("comfortable", flag), comfortable);
      await noOverflow(page);
      await bigEnough(page);
    }
    if (process.env.UPDATE_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/057/" + name + "-" + w + ".png",
      });
  }
  await projectSession(page, "swathi.g");
  const project = w === 390 ? "NH44-B" : "LVR-A";
  await page.goto("/#/pay/home?project=" + project);
  const header = page.locator(".payHome header");
  await expect(header.locator(".payMenu summary")).toBeAttached();
  if (await header.locator(".payMenu summary").isHidden())
    await header.getByRole("button", { name: "More", exact: true }).click();
  await page.locator(".payMenu summary").click();
  await view("payroll-menu");
  await page.getByRole("link", { name: "Pay components list" }).click();
  const root = page.locator(".payMaster"),
    rows = root.locator(".masterList article");
  await expect(rows).toHaveCount(9);
  await view("pay-components");
  for (const [chip, n] of [
    ["Earnings", 4],
    ["Deductions", 3],
    ["Employer share", 2],
    ["All", 9],
  ]) {
    await root.getByRole("button", { name: chip, exact: true }).click();
    await expect(rows).toHaveCount(n);
  }
  await root.getByRole("searchbox").fill("basic");
  await expect(rows).toHaveCount(1);
  await rows.getByRole("link").click();
  await expect(page.locator(".payBook")).toBeVisible();
  await expect(page).toHaveURL(
    new URL("/#/payroll/components?project=" + project, page.url()).href,
  );
  await page.goBack();
  await rows.first().locator(".masterName").click();
  await root.locator("summary").click();
  await root.locator("input[name=name]").fill("Basic revised");
  await root.locator("select[name=reasonType]").selectOption("CORRECTION");
  await root.locator("textarea").fill("Correct the component name");
  await page.evaluate(() => window.scrollTo(0, 0));
  await view("revision");
  await root.getByRole("button", { name: "Submit for approval" }).click();
  await expect(root.locator(".revBadge")).toHaveCount(2);
  await root.locator("button").first().scrollIntoViewIfNeeded();
  await view("history");
  await root.getByRole("button", { name: "Review approvals" }).first().click();
  await expect(
    page.getByText("Basic revised", { exact: true }).first(),
  ).toBeVisible();
  await projectSession(page, "kiran.j");
  const nav = await page.request.get("/api/v1/ui/navigation");
  expect((await nav.json()).data.paths).not.toContain(masterPath);
  await page.goto("/#" + masterPath + "?project=LVR-A");
  await expect(page.locator("[role=alert]").first()).toBeVisible();
  await expect(root).toHaveCount(0);
});
