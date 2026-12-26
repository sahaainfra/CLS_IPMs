import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
// The demo's hire order is put aside, so the pump constraint can be answered again.
usePersonalServer(
  ({ db }) =>
    db.exec(
      "UPDATE proc_orders SET state='CANCELLED' WHERE reference='HO-0021'",
    ),
  () => Date.parse("2026-12-18T06:00Z"),
);
const root = ".procPage";
everySize(
  "Hire and service orders",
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
    const list = async (type) => {
      await page.goto("/#/proc/orders?project=NH44-B&q=" + type);
      await page.reload();
    };
    await projectSession(page, "anand.k");
    if (first) {
      await list("HIRE");
      await page.getByRole("button", { name: "New hire order" }).click();
      await m
        .getByRole("combobox", { name: "Vendor" })
        .selectOption({ label: "Kurnool Equipment Hire" });
      await m
        .getByLabel("Why there is no statement")
        .fill("Only hire firm in Kurnool with a 36 m boom free in January");
      await m
        .getByLabel("Plant constraint it answers")
        .selectOption({ label: "Pier P8 shaft: second concrete pump" });
      await m.getByLabel("Line of the budget").selectOption({
        label: "Concrete boom pump 36 m, hire · NH44-B.04.001",
      });
      await m.getByLabel("Machine").fill("Concrete boom pump 36 m");
      // A pump is not hired by the m³ it carries.
      const basis = m.getByLabel("Hire basis");
      await expect(basis.locator("option")).toHaveText([
        "Choose",
        "Month",
        "Day",
        "Hour",
      ]);
      await basis.selectOption("MONTH");
      await m.getByLabel("Minimum period (month)").fill("1");
      await m.getByLabel("Rate", { exact: true }).fill("320000");
      await m.getByLabel("Start date").fill("2027-01-05");
      await m.getByLabel("Operator").selectOption("VENDOR");
      await m.getByLabel("Fuel").selectOption("US");
      await m.getByRole("combobox", { name: "GST" }).selectOption("GST18");
      await m.getByRole("button", { name: "Check the budget" }).click();
      await expect(m.locator(".procGate")).toContainText(
        "Within budget · Rev 0",
      );
      await expect(m.locator(".procGate")).toContainText("₹3,20,000.00");
      await review(page, w, "", root);
      await shot("hire-form");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(m.getByRole("heading", { level: 1 })).toContainText(
        "HO-0022",
      );
      await expect(m).toContainText("Until at least");
      await page.getByRole("button", { name: "Submit" }).first().click();
      await expect(m).toContainText("Waiting for approval");
      await list("SERVICE");
      await page.getByRole("button", { name: "New service order" }).click();
      await m.getByLabel("Paid as").selectOption("LUMP");
      await expect(m.getByRole("spinbutton", { name: "Lump sum" })).toHaveCount(
        1,
      );
      await review(page, w, "", root);
      await shot("service-form");
    }
    await list("HIRE");
    await expect(named("HO-0022")).toContainText("Kurnool Equipment Hire");
    await review(page, w, "", root);
    await shot("orders-hire");
    // The approver sees the basis, the least value and the budget's word.
    await projectSession(page, "rajesh.b");
    await page.goto("/#/proc/orders?project=NH44-B&id=HO-0022");
    await page.reload();
    await expect(m).toContainText("Pier P8 shaft: second concrete pump");
    if (phone) {
      const bar = page.locator(".phoneAction .actionNote");
      await expect(bar).toContainText("₹3,20,000.00");
      await expect(bar).toContainText("Month");
      await expect(bar).toContainText("Within budget");
    }
    await review(page, w, "", root);
    await shot("order-hire");
    await page.goto("/#/proc/orders?project=NH44-B&id=SO-0009");
    await page.reload();
    await expect(m).toContainText("Routine load test on pile P5");
    await expect(m).toContainText("₹4,80,000.00");
    await expect(m).toContainText("Lump sum");
    await review(page, w, "", root);
    await shot("order-service");
    await list("WORK");
    await expect(m).toContainText("Make work orders in Subcontracts");
    await expect(m).toContainText("WO-0005");
    await expect(page.getByRole("button", { name: /^New/ })).toHaveCount(0);
    await projectSession(page, "anand.k");
    await page.goto("/#/proc/orders?project=NH44-B&id=HO-0022");
    await inTelugu(page);
    await page.reload();
    await expect(m).toContainText(say("te", "Hire terms"));
    await review(page, w, "", root);
    await shot("order-hire-te");
    await page.unrouteAll();
  },
  600000,
);
