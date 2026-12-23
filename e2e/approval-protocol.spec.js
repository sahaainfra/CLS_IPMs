import { checkTargets } from "./target-size";
import { everySize } from "./admin-checks";
import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const password = parseEnv(readFileSync(".env.example", "utf8")).DEMO_PASSWORD;
everySize("approval protocol", async (page, w) => {
  async function capture(name) {
    if (process.env.FOUNDATION_SHOTS && name === "protocol")
      await page.screenshot({
        path: "audit-reports/fresh-ui/009/" + name + "-" + w + ".png",
      });
    if (process.env.APPROVAL_SHOTS)
      await page.screenshot({
        path: "audit-reports/fresh-ui/004/" + name + "-" + w + ".png",
      });
  }
  const login = await page.request.post("/api/v1/iam/auth/login", {
    headers: { "Idempotency-Key": crypto.randomUUID() },
    data: { user: "ramesh.p", password },
  });
  expect(login.ok()).toBeTruthy();
  for (const path of ["work", "home"]) {
    await page.goto("/#/" + path);
    await expect(page.locator(".wfItem").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page
      .locator(".wfInbox")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture(path);
  }
  await page.locator(".wfItem").filter({ hasText: "REQ-LVR-A-001" }).click();
  const protocol = page.locator(".protocol");
  await expect(protocol).toContainText("Kavitha N");
  await expect(protocol).toContainText(
    "Please attach the revised cost estimate.",
  );
  await expect(protocol.locator("h3")).toHaveText(["Cycle 2", "Cycle 1"]);
  await expect(protocol.locator(".wfSteps li")).toHaveCount(4);
  await expect(protocol.locator(".wfWaiting")).toContainText("Ramesh P");
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".frame").evaluate((el) => el.classList.add("comfortable"));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.locator(".frame").evaluate((el) => el.classList.remove("comfortable"));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await capture("protocol");
  if (w < 768) {
    const bar = await protocol.locator(".phoneAction").boundingBox();
    const waiting = await protocol.locator(".wfWaiting").boundingBox();
    expect(bar.y).toBeGreaterThanOrEqual(waiting.y + waiting.height);
    await protocol
      .locator("blockquote")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await capture("history");
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  const send = protocol.getByRole("button", { name: "Send back" });
  await checkTargets(send);
  await send.click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("textarea").fill("no");
  await expect(sheet.getByRole("button", { name: "Send back" })).toBeDisabled();
  await sheet.locator("textarea").fill("Please review");
  await expect(sheet.getByRole("button", { name: "Send back" })).toBeEnabled();
  await capture("send-back");
  await sheet.getByRole("button", { name: "Cancel" }).click();
  // Only one browser mutates the shared second project.
  if (w === 1280) await checkResubmission(page);
});

async function checkResubmission(page) {
  async function signIn(user) {
    await page.goto("about:blank");
    await page.context().clearCookies();
    const result = await page.request.post("/api/v1/iam/auth/login", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: { user, password },
    });
    expect(result.ok()).toBeTruthy();
    await page.goto("/#/work");
  }
  const row = page.locator(".wfItem").filter({ hasText: "REQ-NH44-B-001" });
  await signIn("venkat.s");
  await row.click();
  await page.getByRole("button", { name: "Send back" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.locator("textarea").fill("Confirm quantities");
  await sheet.getByRole("button", { name: "Send back" }).click();
  await expect(page.locator(".wfWaiting")).toContainText("Kavitha N");
  await signIn("kavitha.n");
  await page
    .locator(".wfInbox")
    .getByRole("button", { name: "Sent back", exact: true })
    .click();
  await row.click();
  await page.getByRole("button", { name: "Send again" }).click();
  await expect(page.locator(".wfWaiting")).toContainText("Venkat S");
  await expect(page.locator(".wfLog")).toContainText("Cycle 3");
  await expect(page.locator(".wfLog")).toContainText("Confirm quantities");
  await page.getByRole("button", { name: "Withdraw" }).click();
  await expect(page.locator(".protocol header")).toContainText("Withdrawn");
}
