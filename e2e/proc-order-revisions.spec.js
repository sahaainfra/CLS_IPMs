import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
usePersonalServer(
  () => {},
  () => Date.parse("2026-12-18T06:00Z"),
);
const root = ".procOrder";
everySize(
  "Order revisions, short close and cancel",
  async (page, w) => {
    page.setDefaultTimeout(20000);
    const m = page.locator(root),
      phone = w < 768,
      // The two phone sizes share one database: the first changes it.
      first = w !== 390;
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    const open = async (reference) => {
      await page.goto("/#/proc/orders?project=LVR-A");
      await page.reload();
      await page
        .getByText(new RegExp("^" + reference))
        .first()
        .click();
      await expect(m.locator(".pageHeader h1")).toHaveText(reference);
    };
    await projectSession(page, "ramesh.p");
    await open("PO-0398");
    if (first) {
      await expect(m).toContainText(
        "Rev 1 waiting: +200.000 m³, +₹2,90,000.00",
      );
      // The order itself keeps the figures in force.
      await expect(m).toContainText("₹16,24,000.00");
      await expect(m.locator(".procChanges")).toContainText("Rev 0 · in force");
      await expect(m.locator(".procChanges")).toContainText(
        "waiting with Ramesh P",
      );
      await expect(button("Amend")).toHaveCount(0);
      await review(page, w, "", root);
      await shot("order-rev-waiting");
      await button("Revisions").click();
      const compare = m.locator(".revCompare");
      await expect(compare.locator("tbody tr")).toHaveCount(1);
      await expect(compare).toContainText("1,120.000 m³ → 1,320.000 m³");
      await expect(compare).toContainText("₹19,14,000.00");
      await expect(compare).toContainText("+₹2,90,000.00");
      await expect(m.locator(".revHistory li")).toHaveCount(2);
      await review(page, w, "", root);
      await shot("order-revisions");
      // A second change is refused with the name of the open one.
      const id = new URL(page.url().replace("/#", "")).searchParams.get("id");
      await projectSession(page, "sunil.t");
      const refused = await page.request.post(
        "/api/v1/proc/orders/" + id + "/amend",
        {
          headers: { "Idempotency-Key": crypto.randomUUID() },
          data: { reasonType: "QTY_CHANGE", reason: "Ten letters or more" },
        },
      );
      expect(refused.status()).toBe(409);
      expect((await refused.json()).error.message).toBe(
        "Rev 1 is already open",
      );
      // Another approved order is amended by its buyer.
      await open("PO-0412");
      await button("Cancel the order").click();
      const sheet = page.locator("dialog[open]");
      await expect(sheet).toContainText("₹39,55,200.00");
      await review(page, w, "", "dialog[open]");
      await shot("order-cancel");
      await sheet.getByRole("button", { name: "Close", exact: true }).click();
      await button("Amend").click();
      await sheet.locator("select").selectOption("QTY_CHANGE");
      await sheet.locator("textarea").fill("Two more slabs in January");
      await review(page, w, "", "dialog[open]");
      const form = page.locator(".procForm");
      // Hold the refresh after Start. The live order must never become a
      // temporary editor that discards input when the revision arrives.
      const orderId = new URL(page.url().replace("/#", "")).searchParams.get(
        "id",
      );
      const detail = "**/api/v1/proc/orders/" + orderId;
      const release = Promise.withResolvers();
      await page.route(
        detail,
        async (route) => {
          await release.promise;
          await route.continue();
        },
        { times: 1 },
      );
      try {
        await Promise.all([
          page.waitForRequest(detail),
          sheet.getByRole("button", { name: "Start", exact: true }).click(),
        ]);
        await expect(form).toHaveCount(0);
      } finally {
        release.resolve();
      }
      await expect(form).toBeVisible();
      await form
        .getByLabel(/^Quantity/)
        .first()
        .fill("13000");
      await form.getByLabel("Delivery quantity 4").fill("3400");
      await review(page, w, "", ".procPage");
      await shot("order-amend");
      await expect(form.getByLabel(/^Quantity/).first()).toHaveValue("13000");
      await button("Save").click();
      await expect(m).toContainText("Rev 1 not sent yet: +200.000 bag");
      await button("Submit").click();
      await expect(m.locator(".procChanges")).toContainText(
        "waiting with Rajesh B",
      );
    }
    await inTelugu(page);
    await page.reload();
    await expect(m.locator(".procChanges")).toBeVisible();
    await review(page, w, "", root);
    await page.unrouteAll();
  },
  180000,
);
