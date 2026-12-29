import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";

usePersonalServer();
test("Budget gate to draft, PM return and maker resubmission", async ({
  page,
}) => {
  test.setTimeout(180000);
  page.setDefaultTimeout(10000);
  const desk = page.locator(".budDesk");
  const button = (name) =>
    desk
      .getByRole("button", { name, exact: true })
      .and(desk.locator("button:visible"));
  const api = async (path, data = undefined) => {
    const r = await page.request.fetch("/api/v1/" + path, {
      method: data ? "POST" : "GET",
      data,
      headers: { "Idempotency-Key": crypto.randomUUID() },
    });
    expect(r.ok(), path).toBeTruthy();
    return (await r.json()).data;
  };
  await projectSession(page, "sravani.t");
  const bcr = (await api("bud/changes")).rows.find(
    (x) => x.reference === "BCR-0006",
  );
  const mapped = await api("bud/budgets/BUD-0012");
  for (const { protocol } of [bcr, mapped])
    await api("workflow/tasks/" + protocol.taskId + "/act", {
      action: "reject",
      comment: "Use a full revision instead",
    });
  await projectSession(page, "kavitha.n");
  await page.goto("/#/bud/check-settings?project=NH44-B");
  await desk.getByLabel("WBS node").fill("NH44-B.03.002");
  await desk.getByLabel("Item or resource").fill("Additional safety signs");
  await desk.getByLabel("Amount (₹)").fill("15000");
  await button("Check budget").click();
  await button("Start a revision").click();
  await expect(desk.locator("select[name=reasonType]")).toHaveValue("NEW_ITEM");
  await button("Create revision").click();
  // The new draft is open before its lines are.
  await expect(button("Send for approval")).toBeVisible();
  await button("Lines").click();
  await button("Add line").click();
  for (const [name, value] of Object.entries({
    resource: "Additional safety signs",
    unit: "no",
    wbsCode: "NH44-B.03.002",
    rate: "15000",
    reason: "New item for site safety",
  }))
    await desk.locator("input[name=" + name + "]:visible").fill(value);
  await button("Save line").click();
  await button("Lines").click();
  await expect(desk).toContainText("New in Rev 2");
  await button("Send for approval").click();
  await expect(desk).toContainText("Waiting for approval");
  const url = page.url();
  async function reviewAs(user) {
    await projectSession(page, user);
    await page.goto(url);
    await button("Approvals").click();
  }
  await reviewAs("sravani.t");
  await button("Approve").click();
  await expect(desk).toContainText("Waiting for Venkat S");
  await reviewAs("venkat.s");
  const more = desk.locator(".protocol .phoneAction > .sheetToggle:visible");
  await expect(button("Send back").or(more)).toBeVisible();
  if (await more.isVisible()) await more.click();
  await button("Send back").click();
  const dialog = desk.getByRole("dialog");
  await expect(
    dialog.getByRole("button", { name: "Send back" }),
  ).toBeDisabled();
  await dialog.locator("textarea").fill("Verify supplier quotation");
  await dialog.getByRole("button", { name: "Send back" }).click();
  await expect(dialog).not.toBeVisible();
  await button("Approvals").click();
  await expect(desk).toContainText("Verify supplier quotation");
  await projectSession(page, "kavitha.n");
  await page.goto(url);
  await desk.getByRole("button", { name: /Fix and resend/ }).click();
  await button("Send for approval").click();
  await expect(desk).toContainText("Waiting for approval");
  await reviewAs("sravani.t");
  await expect(desk.locator(".protocol")).toContainText("Cycle 2");
  await expect(button("Approve")).toBeVisible();
});
