import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
let code = "",
  // Every sign-in with a code is a minute later, so the next code is not refused.
  minutes = 0;
usePersonalServer(
  () => {},
  () => Date.parse("2026-12-18T06:00Z") + minutes * 60_000,
  // Accounts signs in with a code as well.
  (message) => {
    code = message.code ?? code;
    minutes++;
  },
);
const root = ".protocol";
everySize(
  "Approvals of the Procurement documents",
  async (page, w) => {
    page.setDefaultTimeout(20000);
    const m = page.locator(root),
      phone = w < 768,
      // The two phone sizes share one database: the first approves.
      first = w !== 390;
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    const open = async (reference, project = "NH44-B") => {
      await page.goto("/#/home?project=" + project);
      await page.reload();
      const row = page.locator(".homeList .workRow").filter({
        hasText: reference,
      });
      await expect(row).toBeVisible();
      return row;
    };
    await projectSession(page, "venkat.s");
    if (first) {
      const row = await open("CS-0021");
      await expect(row).toContainText("₹28,75,392.00");
      await expect(row).toContainText("Within budget · Lowest");
      await review(page, w, "", ".homeList");
      await shot("approve-home");
      await row.click();
      await expect(m).toContainText("₹33,92,962.56");
      await expect(m).toContainText("Lowest");
      await expect(m).toContainText("Skipped: Below ₹5 crore");
      if (phone)
        await expect(page.locator(".phoneAction .actionNote")).toContainText(
          "Within budget · Lowest",
        );
      await review(page, w, "", root);
      await shot("approve-statement");
      await page.getByRole("link", { name: "Open the document" }).click();
      await expect(page.locator(".procPage")).toContainText("CS-0021");
      await page.goBack();
      await button("Approve").click();
      await expect(m).toContainText("Waiting with Lakshmi V");
    }
    await page.goto("/#/work?project=NH44-B");
    await page.reload();
    await expect(
      page.locator(".wfItem").filter({ hasText: "PPL-0006" }),
    ).toBeVisible();
    await review(page, w, "", ".wfInbox");
    await shot("approve-work");
    await projectSession(page, "lakshmi.v", () => code);
    if (first) {
      await (await open("CS-0021")).click();
      await button("Send back").click();
      const sheet = page.getByRole("dialog");
      // Without a remark nothing is sent back.
      await expect(
        sheet.getByRole("button", { name: "Send back" }),
      ).toBeDisabled();
      await shot("approve-remark");
      await sheet.getByRole("textbox").fill("Ask for a shorter delivery");
      await sheet.getByRole("button", { name: "Send back" }).click();
      await expect(m).toContainText("Ask for a shorter delivery");
      await expect(m).toContainText("Waiting with Anand K");
    }
    await (await open("HO-0021")).click();
    await expect(m).toContainText("Kurnool Equipment Hire");
    await inTelugu(page);
    await page.reload();
    await expect(m).toContainText(say("te", "Total with GST"));
    await review(page, w, "", root);
    await shot("approve-hire-te");
    await page.unrouteAll();
  },
  180000,
);
