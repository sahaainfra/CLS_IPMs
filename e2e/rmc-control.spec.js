import { test, expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { review, download } from "./rmc-review";
usePersonalServer();
everySize("Concrete control and site request", async (page, w) => {
  test.setTimeout(340000);
  page.setDefaultTimeout(12000);
  await projectSession(page, "ravi.t");
  const control = "/#/rmc/control?project=LVR-A",
    rows = page.locator(".rmcQueue .workRow"),
    plan = page.locator(".rmcPlan");
  await page.goto(control);
  await expect(rows).toHaveCount(w === 390 ? 6 : 5);
  await expect(plan).toContainText("Raft");
  await review(page, w, "093/control");
  await rows.filter({ hasText: "Podium" }).click();
  await expect(plan).toContainText("6 loads");
  await expect(plan).toContainText("36 min");
  await expect(plan.locator(".rmcWarning").first()).toContainText(
    /FITNESS.*Swap.*Renew/,
  );
  await expect(plan.getByText("Release to batching")).toBeVisible();
  await review(page, w, "093/plan", ".rmcPlan");
  if (w === 1280) {
    await plan.locator("summary").click();
    await download(page, plan, "PDF");
  }
  await projectSession(page, "kiran.j");
  await page.goto("/#/rmc/home?project=LVR-A");
  await expect(page.locator(".rmcTruck")).toHaveCount(3);
  await review(page, w, "094/site-home");
  await page.goto(control);
  await rows.filter({ hasText: "Podium" }).click();
  await expect(plan).toContainText("6 loads");
  await expect(plan.getByText("Release to batching")).toHaveCount(0);
  await page
    .locator(".rmcOps")
    .getByRole("button", { name: "Ask for concrete", exact: true })
    .click();
  const form = page.locator(".rmcEntry");
  await expect(form).toContainText("Deepa S");
  await review(page, w, "093/ask", ".rmcEntry");
  await form.getByLabel("Site", { exact: true }).selectOption({ index: 1 });
  await form.getByLabel("Plant", { exact: true }).selectOption({ index: 1 });
  await form.getByLabel("Where").fill("South wall " + w);
  await form.getByText("M30", { exact: true }).click();
  await form.getByLabel("Pour time").fill("15:15");
  await form.getByLabel("Quantity").fill("36");
  await form.getByLabel("Slump").fill("95");
  await review(page, w, "093/chain", ".rmcEntry .rmcPath");
  await page.context().setOffline(true);
  await form.getByText("Send request").click();
  await expect(page.locator(".rmcOps")).toContainText("Waiting to send");
  await review(page, w, "093/offline");
  await page.context().setOffline(false);
  await expect(page.locator(".rmcOps")).not.toContainText("Waiting to send");
  await expect(page.locator(".rmcOps")).toContainText("South wall " + w);
});
