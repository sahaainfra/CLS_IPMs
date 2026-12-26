import { expect, test } from "@playwright/test";
import {
  everySize,
  bigEnough,
  noOverflow,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
let code;
const sessions = new Map();
test.use({ actionTimeout: 10000 });
usePersonalServer(
  undefined,
  () => Date.parse("2026-12-18T06:30:00Z"),
  (m) => (code = m.code),
);
everySize("Work RFQs and comparisons", async (page, w) => {
  const main = page.locator(".workPackages");
  const as = async (user) => {
    await page.goto("about:blank");
    await page.context().clearCookies();
    if (sessions.has(user)) await page.context().addCookies(sessions.get(user));
    else {
      await projectSession(page, user, () => code);
      sessions.set(user, await page.context().cookies());
    }
  };
  const lake = "/#/ctr/work-rfqs?project=LVR-A&q=comparisons&id=CS-0023";
  const button = (name) => main.getByRole("button", { name, exact: true });
  const review = async (name) => {
    for (const comfortable of [true, false]) {
      await page
        .locator(".frame")
        .evaluate(
          (el, x) => el.classList.toggle("comfortable", x),
          comfortable,
        );
      await noOverflow(page);
      await bigEnough(page);
      await noCutText(page);
    }
    if (name && (w === 360 || w === 1280))
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-065/" + name + "-" + w + ".png",
        fullPage: w === 1280,
      });
  };
  await as("sunil.t");
  await page.goto("/#/proc/comparisons?project=LVR-A");
  await page
    .locator(".chips")
    .getByRole("button", { name: "Work", exact: true })
    .click();
  await main.getByRole("button", { name: /CS-0023/ }).click();
  await expect(main).toContainText("16.32%");
  await expect(main).toContainText("93.46%");
  if (w !== 390) {
    await expect(main).toContainText("SCR-0005 with Lakshmi V");
    await expect(button("Submit for approval")).toBeDisabled();
  }
  await review("lakeview");
  if (w < 1024) {
    await button("Show all quotes").click();
    await expect(main).toContainText("₹720.00");
    await review();
  }
  await button("RFQ-0036").click();
  await expect(main).toContainText("₹650.00");
  await review();
  await page.goto("/#/proc/rfqs?project=LVR-A");
  await page
    .locator(".chips")
    .getByRole("button", { name: "Work", exact: true })
    .click();
  await main.getByRole("button", { name: "New work RFQ" }).click();
  await expect(main).toContainText("Scope of work");
  await review();
  await as("lakshmi.v");
  await page.goto("/#/ctr/work-rfqs?project=NH44-B&q=comparisons&id=CS-0024");
  await expect(main).toContainText("₹82,80,000.00");
  await expect(main).toContainText("No client rate");
  await expect(main.locator(".protocol")).toContainText("Approved");
  await review("bridge");
  if (w === 390) return;
  await page.goto("/#/ctr/subcontractors?project=LVR-A");
  await page.locator(".scrRow").filter({ hasText: "SCR-0005" }).click();
  await page
    .locator(".scrPage")
    .getByRole("button", { name: "Approve", exact: true })
    .first()
    .click();
  await expect(page.locator(".scrPage")).toContainText(
    "CS-0023 · Ready to send",
  );
  await as("sunil.t");
  await page.goto(lake);
  await button("Submit for approval").click();
  await expect(main.locator(".protocol")).toContainText("Anil M");
  await review("submitted");
  await as("anil.m");
  await page.goto(lake);
  await expect(main.locator(".protocol")).toContainText("Approve");
  await expect(main.locator(".protocol")).toContainText("Send back");
  await review("approval");
  for (const language of ["te", "hi", "en"]) {
    const res = await page.request.put("/api/v1/iam/me/language", {
      data: { language },
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });
    expect(res.ok()).toBeTruthy();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await expect(main.locator(".protocol")).toContainText("Anil M");
    await review();
  }
});
