import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// The order of the cement statement is put aside, so the test makes it again.
let code = "";
usePersonalServer(
  ({ db }) =>
    db.exec(`DELETE FROM bud_cost_entries WHERE doc_no='PO-0412';
    UPDATE proc_purchase_plan_lines SET order_id=NULL,state='INDENTED' WHERE order_id IS NOT NULL;
    UPDATE proc_indent_lines SET ordered_milli=0 WHERE id IN (SELECT l.indent_line_id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference='PO-0412');
    UPDATE proc_order_lines SET deleted_at='2026-12-18' WHERE order_id IN (SELECT id FROM proc_orders WHERE reference='PO-0412');
    UPDATE proc_orders SET deleted_at='2026-12-18' WHERE reference='PO-0412';`),
  undefined,
  // Accounts signs in with a code as well.
  (message) => {
    code = message.code ?? code;
  },
);
const root = ".procPage";
everySize(
  "Purchase orders",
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
    const named = (reference) =>
        m.locator(".treeRow").filter({ hasText: reference }),
      // The two phone sizes share one database: the first makes the order.
      first = w !== 390;
    await projectSession(page, "sunil.t");
    if (first) {
      await page.goto("/#/proc/comparisons?project=LVR-A&id=CS-0018");
      await page.getByRole("button", { name: "Make orders" }).click();
      await expect(m.getByRole("heading", { level: 1 })).toContainText(
        "PO-0416",
      );
      await expect(m).toContainText("CS-0018");
      await expect(m).toContainText("₹39,55,200.00");
      await expect(m).toContainText("₹3,55,968.00");
      await expect(m).toContainText("₹46,67,136.00");
      await expect(m).toContainText("Within budget · Rev 0");
      // The buyer splits the delivery, and the parts must add up.
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await m.getByLabel("Delivery quantity 1").fill("6400");
      await expect(m).toContainText("Still to schedule: 6,400.000 bag");
      await m.getByRole("button", { name: "Add a delivery" }).click();
      await m.getByLabel("Delivery date 1").fill("2027-01-04");
      await m.getByLabel("Delivery date 2").fill("2027-01-11");
      await review(page, w, "", root);
      await shot("order-form");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(m).toContainText("11 Jan 2027");
      await page.getByRole("button", { name: "Submit" }).click();
      await expect(m).toContainText("Waiting for approval");
    }
    await page.goto("/#/proc/orders?project=LVR-A&id=PO-0415");
    await page.reload();
    await expect(m).toContainText(
      "Needs ₹64,900.00 more than Rev 0 has on LVR-A.04.002. Allowed once Rev 1 is approved (waiting with Mahesh R)",
    );
    await expect(
      page.getByRole("button", { name: "Submit" }).first(),
    ).toBeDisabled();
    await expect(m).toContainText("₹18,14,604.00");
    await review(page, w, "", root);
    await shot("order-stopped");
    await page.goto("/#/proc/orders?project=LVR-A");
    await page.reload();
    await expect(named("PO-0415")).toContainText("Waiting for a revision");
    await expect(named("PO-0398")).toContainText("Approved");
    await m.getByRole("button", { name: /^Before the ERP/ }).click();
    await expect(named("OPN-0001")).toContainText("Deccan TMT Traders");
    await m.getByRole("button", { name: /^Work orders/ }).click();
    await expect(m).toContainText("Make work orders in Subcontracts");
    await expect(m).toContainText("WO-0006");
    await expect(m.getByRole("button", { name: "New work order" })).toHaveCount(0);
    await m.getByRole("button", { name: /^Purchase/ }).click();
    await review(page, w, "", root);
    await shot("orders");
    await page.getByRole("button", { name: "New order" }).click();
    await m
      .getByRole("combobox", { name: "Vendor" })
      .selectOption({ label: "Sai Krishna Aggregates" });
    await m
      .getByLabel("Item in the budget")
      .selectOption({ label: "M-sand · LVR-A.01" });
    await expect(m).toContainText("Budget rate");
    await review(page, w, "", root);
    await shot("order-new");
    if (first) {
      // The release needs two people: Procurement and Finance.
      for (const [who, next] of [
        ["rajesh.b", "Lakshmi V"],
        ["lakshmi.v", "Approved"],
      ]) {
        await projectSession(page, who, () => code);
        await page.goto("/#/proc/orders?project=LVR-A&id=PO-0416");
        await page.reload();
        await expect(m).toContainText("₹46,67,136.00");
        if (phone)
          await expect(page.locator(".phoneAction .actionNote")).toContainText(
            "Within budget",
          );
        if (who === "rajesh.b") {
          await review(page, w, "", root);
          await shot("order-approve");
        }
        await page
          .getByRole("button", { name: "Approve", exact: true })
          .first()
          .click();
        const dialog = page.getByRole("dialog");
        if (await dialog.isVisible().catch(() => false))
          await dialog.getByRole("button", { name: "Approve" }).click();
        await expect(m).toContainText(next);
      }
      await projectSession(page, "sunil.t");
      await page.goto("/#/proc/orders?project=LVR-A&id=PO-0416");
      await page.reload();
      await page.getByRole("button", { name: "Issue", exact: true }).click();
      await expect(m).toContainText("Issued on");
    } else {
      await page.goto("/#/proc/orders?project=LVR-A&id=PO-0416");
      await expect(m).toContainText("Issued on");
    }
    const file = page.waitForEvent("download");
    await m.getByRole("button", { name: "Print" }).click();
    const sheet = page.getByRole("dialog", { name: "Print" });
    await expect(sheet.getByRole("img", { name: "Page 1" })).toContainText(
      "PURCHASE ORDER",
    );
    await shot("order-print");
    await sheet.getByRole("button", { name: "Download" }).click();
    expect((await file).suggestedFilename()).toBe("PO-0416.pdf");
    await sheet.getByRole("button", { name: "Close" }).click();
    await page.goto("/#/proc/orders?project=LVR-A&id=PO-0415");
    await inTelugu(page);
    await page.reload();
    await expect(m).toContainText(say("te", "Waiting for a revision"));
    await review(page, w, "", root);
    await shot("order-te");
    await page.unrouteAll();
  },
  600000,
);
