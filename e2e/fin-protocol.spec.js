import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
let code;
const sessions = new Map();
test.use({ actionTimeout: 15000 });
usePersonalServer(undefined, undefined, (m) => (code = m.code));
const root = ".finMaster";
everySize(
  "Approval of finance master changes",
  async (page, w) => {
    const m = page.locator(root),
      as = async (user) => {
        // One sign-in for each person: a code by phone has a limit.
        if (sessions.has(user)) {
          await page.goto("about:blank");
          await page.context().clearCookies();
          await page.context().addCookies(sessions.get(user));
          return;
        }
        await projectSession(page, user, () => code);
        sessions.set(user, await page.context().cookies());
      },
      open = async (path) => {
        await page.goto("/#/finance/" + path);
        await page.reload();
        await expect(m.locator("h1").first()).toBeVisible();
      },
      button = (name) =>
        page.getByRole("button", { name }).filter({ visible: true }).first();
    // The second width of a phone run finds 560007 approved.
    if (w !== 390) {
      await as("lakshmi.v");
      await open("accounts/account?id=560007");
      const steps = m.locator(".wfSteps li");
      await expect(steps).toHaveCount(2);
      await expect(steps.first()).toContainText(
        "Accounts Manager (Finance) check",
      );
      await expect(steps.last()).toContainText("Suresh B");
      await expect(m.locator(".finChanges")).toContainText(
        "Prolongation site overheads",
      );
      await expect(m.locator(".finEffect")).toContainText(
        "Nothing uses it yet",
      );
      await review(page, w, "protocol", root);
      await button("Approve").click();
      await expect(m.locator(".wfWaiting")).toContainText("Suresh B");
      await as("suresh.b");
      await open("accounts/account?id=560007");
      await button("Approve").click();
      await expect(m.locator(".pageHeader .status")).toHaveText("Active");
    }
    // A test change is sent back, corrected, sent back again and withdrawn.
    const key = "MAT-T" + w;
    await as("sravani.t");
    const sent = await page.request.post("/api/v1/fin/changes", {
      headers: { "Idempotency-Key": crypto.randomUUID() },
      data: {
        reason: "Signage is bought for each section",
        items: [
          {
            kind: "COST_CODE",
            key,
            values: { name: "Signage", head: "1.6", account: "510001" },
          },
        ],
      },
    });
    expect(sent.status()).toBe(202);
    const sendBack = async (remark) => {
      await as("lakshmi.v");
      await open("cost-codes?id=" + key);
      await button("Send back").click();
      const dialog = page.getByRole("dialog");
      await dialog.locator("textarea").fill(remark);
      await dialog.getByRole("button", { name: "Send back" }).click();
      await expect(m.locator(".wfLog")).toContainText(remark);
      await as("sravani.t");
    };
    await sendBack("Say which signage");
    await page.goto("/#/finance/setup");
    await page.reload();
    await expect(page.locator(".finSetup")).toContainText("Sent back to you");
    await open("cost-codes?id=" + key);
    await button("Correct and send again").click();
    const correct = m.locator(".finCorrect");
    await expect(correct.locator("[name=name]")).toHaveValue("Signage");
    await correct.locator("[name=name]").fill("Road signage");
    await review(page, w, "protocol-correct", root);
    await correct.getByRole("button", { name: "Send for approval" }).click();
    await expect(m.locator(".protocol header")).toContainText("2");
    await expect(m.locator(".finChanges").first()).toContainText(
      "Road signage",
    );
    await sendBack("Use MAT-OTH for signage");
    await open("cost-codes?id=" + key);
    await expect(m.locator(".pageHeader .status")).toHaveText("Sent back");
    await inTelugu(page);
    await page.reload();
    await expect(m.locator(".protocol")).toBeVisible();
    await review(page, w, "protocol-telugu", root);
    await page.unroute("**/api/v1/auth/me");
    await page.reload();
    await button("Withdraw").click();
    await m.locator("textarea[name=reason]").fill("MAT-OTH is used");
    await review(page, w, "protocol-withdraw", root);
    await button("Withdraw").click();
    // The proposed code is gone with its request.
    await expect(page.getByText("Not found")).toBeVisible();
  },
  420000,
);
