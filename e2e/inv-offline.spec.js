import { test, expect } from "@playwright/test";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";

const now = "2026-12-18T06:00Z";
usePersonalServer(undefined, () => Date.parse(now));
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(now);
  await page.unroute("**/api/v1/auth/me");
});

async function queue(page, submit, message, path, name) {
  const sent = [];
  page.on("request", (r) => {
    if (path.test(r.url()) && r.method() !== "GET") sent.push(r);
  });
  await page.context().setOffline(true);
  try {
    await submit.click();
    await expect(page.getByText(message)).toBeVisible();
    expect(sent).toHaveLength(0);
    await page
      .getByText(message)
      .evaluate((el) =>
        el.scrollIntoView({ block: "center", behavior: "instant" }),
      );
    if (page.viewportSize().width === 390) {
      await page.setViewportSize({ width: 360, height: 740 });
      await expect(page.getByText(message)).toBeVisible();
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-000/" + name + "-360.png",
      });
      await page.setViewportSize({ width: 390, height: 844 });
    }
    await page.screenshot({
      path:
        "audit-reports/fresh-ui/ERP-000/" +
        name +
        "-" +
        page.viewportSize().width +
        ".png",
    });
  } finally {
    await page.context().setOffline(false);
  }
  await expect(page.getByText(message)).toHaveCount(0);
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].headers()["idempotency-key"]).toBeTruthy();
  expect((await sent[0].response()).ok()).toBe(true);
}

test("offline issue waits for server posting", async ({ page }) => {
  await projectSession(page, "yadagiri.m");
  await page.goto("/#/inv/issues?project=NH44-B");
  const p = page.locator(".storesPage");
  await page
    .getByRole("button", { name: "New issue", exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await p.getByRole("button", { name: "Diesel to machine" }).click();
  const digger = p.locator(".rmcMachines button", { hasText: "EX-4" });
  await expect(digger.getByTestId("icon-erp.cx.excavator")).toBeVisible();
  await digger.click();
  await p.getByLabel(/^Quantity/).fill("150");
  await expect(p.locator(".procGate")).toContainText("litres not compared");
  await p.getByLabel(/^Meter reading, hours/).fill("2298");
  await p.getByLabel("Operator").fill("Sample Operator");
  await p.getByLabel(/^Receiver(?! photo)/).selectOption({
    label: "Srinu M",
  });
  await queue(
    page,
    page
      .getByRole("button", { name: "Post issue" })
      .filter({ visible: true })
      .first(),
    "Draft on this device. Not yet issued.",
    /\/inv\/issues$/,
    "issue",
  );
  await expect(p.locator(".pageHeader h1")).toHaveText(/^ISS-00/);
});

test("offline blind count waits with its photo", async ({ page }) => {
  await projectSession(page, "naresh.p");
  await page.goto("/#/inv/counts?project=LVR-A");
  const p = page.locator(".storesPage"),
    sheet = page.locator("dialog[open]");
  await p.getByRole("button", { name: "Start a count" }).click();
  await sheet
    .getByLabel("Store")
    .selectOption({ label: "Lakeview main store" });
  await sheet.getByRole("button", { name: "Start a count" }).click();
  const card = p.locator(".storesLines > li").first();
  await card.getByLabel(/^Counted/).fill("1");
  await card.getByLabel("Note").fill("Counted twice");
  await card
    .locator("input[type=file]")
    .first()
    .setInputFiles("seeds/demo/challan.png");
  await expect(card).toContainText("Photo added");
  await queue(
    page,
    card.getByRole("button", { name: "Save" }),
    "Draft on this device. Not yet counted.",
    /\/inv\/counts\/[^/]+\/lines\/[^/]+$/,
    "count",
  );
  await expect(card.locator(".status")).toContainText("1.000");
  await expect(card.locator("img").first()).toBeVisible();
});
