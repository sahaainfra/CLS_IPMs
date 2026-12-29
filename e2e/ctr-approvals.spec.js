import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { designD } from "./design-measures";
import { inTelugu } from "./fin-review";
const clock = Date.parse("2026-12-18T12:30:00Z"),
  words = "Add Bhavani's invoice date";
let code,
  // A person signs in again some minutes later.
  now = clock;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  (d) => {
    seedMaterial(d);
    expect(seedMaterial(d)).toBe(0);
  },
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
// SRA-0001 goes one way only. On the phone the size of 390 sends it back.
everySize(
  "Subcontract approvals, the day, the rules and the history",
  async (page, w) => {
    const root = page.locator(".notePage"),
      bill = page.locator(".raPage"),
      dialog = page.getByRole("dialog"),
      card = (reference) =>
        root.locator('.subAsk[data-reference="' + reference + '"]'),
      section = (key) => root.locator('[data-section="' + key + '"]'),
      open = async (who, path) => {
        now += 300000;
        await projectSession(page, who, () => code);
        await page.goto("/#" + path);
        await page.reload();
      };
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        const still = await page.addStyleTag({
          content: ".notePage>.phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-077/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    if (w !== 390) {
      // The day of a Site Engineer and of a Quantity Surveyor.
      await open("gopal.k", "/ctr/my-day?project=NH44-B");
      await expect(page.locator("h1")).toHaveText("Subcontracts day");
      await expect(section("sign")).toContainText("JMS-0003");
      await expect(root.getByRole("button", { name: "Measure" })).toBeVisible();
      await review("my-day-se");
      await open("mounika.s", "/ctr/my-day?project=NH44-B");
      await expect(section("retention")).toContainText("RTR-0001");
      await expect(section("retention")).toContainText("31 Dec 2026");
      await expect(section("guarantees")).toContainText("Ends in 72 days");
      await review("my-day-qs");
      // The same list stands on the person's own My day.
      await page.goto("/#/my-day?project=NH44-B");
      await expect(page.locator(".content")).toContainText("RTR-0001");
      await noOverflow(page);
      // Another project tells nothing.
      const denied = await page.request.get(
        "/api/v1/ctr/my-day?projectId=LVR-A",
      );
      expect(denied.status()).toBe(403);
      expect(await denied.text()).not.toContain("Bhavani");
    }
    await open("lakshmi.v", "/ctr/sub-approvals?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Subcontract approvals");
    await expect(card("SRA-0001")).toContainText("₹2,73,364.49");
    await expect(card("SRA-0001")).toContainText("Bhavani");
    await review("approvals");
    if (w !== 360) {
      await card("SRA-0001").getByRole("button", { name: "Send back" }).click();
      await dialog.getByLabel("Reason for sending back").fill(words);
      await review("send-back", false);
      await dialog.getByRole("button", { name: "Send back" }).last().click();
      await expect(dialog).toHaveCount(0);
      await expect(card("SRA-0001")).toHaveCount(0);
      // The maker reads the remark, corrects the bill and sends it again.
      await open("pavan.r", "/ctr/my-day?project=LVR-A");
      await expect(section("returned")).toContainText("SRA-0001");
      await section("returned")
        .getByRole("button", { name: /SRA-0001/ })
        .click();
      await expect(bill).toContainText(words);
      await expect(bill.locator(".wfBlocked")).toContainText("Pavan R");
      await bill.getByLabel("Invoice date").fill("2026-12-17");
      await bill.getByRole("button", { name: "Submit", exact: true }).click();
      await expect(bill).toContainText(/Waiting with .*Kiran J/);
      for (const [login, name] of [
        ["kiran.j", "Confirm"],
        ["ramesh.p", "Approve"],
        ["lakshmi.v", "Approve"],
      ]) {
        await open(login, "/ctr/sub-approvals?project=LVR-A");
        await expect(card("SRA-0001")).toContainText("Cycle 2");
        await card("SRA-0001").getByRole("button", { name }).click();
        await expect(card("SRA-0001")).toHaveCount(0);
      }
      const id = (
        await (
          await page.request.get("/api/v1/ctr/sub-bills?projectId=LVR-A")
        ).json()
      ).data.rows.find((x) => x.reference === "SRA-0001").id;
      await page.goto("/#/ctr/sub-bills?project=LVR-A&id=" + id);
      await bill.getByRole("button", { name: "Protocol", exact: true }).click();
      const steps = bill.locator(".protocol");
      await expect(steps).toContainText("Pavan R");
      await expect(steps).toContainText("Skipped: below ₹25,00,000.00");
      await expect(steps).toContainText(
        "Skipped: no Site Accountant on this project",
      );
      await noOverflow(page);
      await bigEnough(page);
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-077/bill-protocol-" + w + ".png",
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      });
      await bill.getByRole("button", { name: "History", exact: true }).click();
      const trail = bill.locator(".storesHistory");
      await expect(trail).toContainText("Sent back");
      await expect(trail).toContainText(words);
      await expect(trail).toContainText("Sent again · Cycle 2");
      await noOverflow(page);
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-077/bill-history-" + w + ".png",
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      });
      const pdf = await page.request.get(
        "/api/v1/ctr/sub-bills/" + id + "/print",
      );
      expect(pdf.status()).toBe(200);
      expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
    }
    // A bill that is approved and cannot be paid yet.
    await page.goto("/#/ctr/sub-approvals?project=NH44-B");
    await expect(root).toContainText("Approved, on hold");
    await expect(root).toContainText("SRA-0002");
    await review("approvals-held");
    // A disputed debit note is decided on its own page.
    await open("ramesh.p", "/ctr/sub-approvals?project=LVR-A");
    await expect(root.locator('[data-group="decide"]')).toContainText(
      "SDN-0003",
    );
    await card("SDN-0003").getByRole("button", { name: "Decide" }).click();
    await expect(page.locator("h1")).toHaveText("Debit notes");
    await root.getByRole("button", { name: "Approvals", exact: true }).click();
    await expect(root.locator(".subProtocol")).toContainText("Kiran J");
    await review("debit-note-protocol");
    await root
      .locator(".subProtocol")
      .getByRole("button", { name: "History", exact: true })
      .click();
    await expect(root.locator(".storesHistory")).toContainText("Srinivas B");
    await review("debit-note-history");
    await page.goto("/#/ctr/approval-rules?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Approval rules");
    await expect(root).toContainText("from ₹25,00,000.00");
    await expect(root).toContainText(
      "The maker never checks or approves their own paper.",
    );
    await review("rules");
    await inTelugu(page);
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Approval rules"));
    await review("rules-te");
    await page.goto("/#/ctr/sub-approvals?project=LVR-A");
    await expect(page.locator("h1")).toHaveText(
      say("te", "Subcontract approvals"),
    );
    await expect(card("SDN-0003")).toBeVisible();
    await review("approvals-te");
    // The next width starts in English again.
    await page.unroute("**/api/v1/auth/me");
  },
  420000,
);
