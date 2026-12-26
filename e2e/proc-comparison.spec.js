import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer();
const root = ".procPage";
everySize(
  "Comparative statements",
  async (page, w) => {
    const m = page.locator(root),
      phone = w < 768;
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    page.setDefaultTimeout(20000);
    await projectSession(page, "rajesh.b");
    await page.goto("/#/proc/comparisons?project=all");
    const named = (reference) =>
      m.locator(".treeRow").filter({ hasText: reference });
    // The two phone sizes share one database: the first sends CS-0021 back.
    const first = w !== 390;
    await expect(named("CS-0021")).toContainText(
      first ? "Waiting for approval" : "Not lowest",
    );
    await expect(named("CS-0018")).toContainText("₹39,55,200.00");
    await review(page, w, "", root);
    await shot("statements");
    await named("CS-0019").getByRole("button").click();
    await expect(m).toContainText(
      "The order will need Rev 1: ₹64,900.00 more than Rev 0 has",
    );
    await expect(m).toContainText("Above budget rate");
    const file = page.waitForEvent("download");
    await m.getByRole("button", { name: "Print" }).click();
    const sheet = page.getByRole("dialog", { name: "Print" });
    await expect(sheet.getByRole("img", { name: "Page 1" })).toContainText(
      "COMPARATIVE STATEMENT",
    );
    await sheet.getByRole("button", { name: "Download" }).click();
    expect((await file).suggestedFilename()).toBe("CS-0019.pdf");
    await shot("statement-print");
    await sheet.getByRole("button", { name: "Close" }).click();
    await review(page, w, "", root);
    await shot("statement-steel");
    // The Project Manager reads the vendors in the order of the landed rate.
    await projectSession(page, "venkat.s");
    await page.goto("/#/proc/comparisons?project=NH44-B&id=CS-0021");
    await page.reload();
    const chosen = phone
      ? m.locator(".procCards li").filter({ hasText: "Chosen" })
      : m.locator(".procGrid thead [data-chosen]");
    await expect(chosen).toContainText("Chosen");
    await expect(chosen).toContainText(first ? "Rayalaseema" : "Deccan");
    await expect(m).toContainText("Within budget · Rev 0");
    if (phone && first)
      await expect(page.locator(".phoneAction .actionNote")).toContainText(
        "₹28,75,392.00",
      );
    await review(page, w, "", root);
    await shot("statement");
    if (first) {
      await page.getByRole("button", { name: "Send back" }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.getByRole("textbox").fill("Ask for quicker delivery");
      await dialog.getByRole("button", { name: "Send back" }).click();
      await expect(m).toContainText("Sent back");
      await projectSession(page, "anand.k");
      await page.goto("/#/proc/comparisons?project=NH44-B&id=CS-0021");
      await page.reload();
      await page.getByRole("button", { name: "Change the choice" }).click();
      const vendor = m.getByRole("combobox"),
        reason = m.getByLabel(/Why not the lowest/);
      await expect(reason).toHaveCount(0);
      await vendor.selectOption({ index: 1 });
      await page.getByRole("button", { name: "Save", exact: true }).click();
      // The form asks for the reason and stays open.
      await expect(reason).toBeVisible();
      await reason.fill("Quicker delivery for Pier P8");
      await review(page, w, "", root);
      await shot("statement-choice");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(m).toContainText("₹29,14,560.00");
      await expect(m).toContainText("Quicker delivery for Pier P8");
    }
    await projectSession(page, "ramesh.p");
    await page.goto("/#/proc/comparisons?project=LVR-A&id=CS-0019");
    await inTelugu(page);
    await page.reload();
    await expect(m).toContainText(say("te","The order will need {revision}: {extra} more than {amount} has",{revision:"Rev 1",extra:"₹64,900.00",amount:"Rev 0"}));
    await review(page, w, "", root);
    await shot("statement-te");
    await page.unrouteAll();
  },
  600000,
);
