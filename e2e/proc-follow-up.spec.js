import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { asideReceipts } from "../tests/helpers/asideReceipts";
// Before Stores receives the loads: inv-grn.spec.js shows them received.
usePersonalServer(
  ({ db }) => asideReceipts(db),
  () => Date.parse("2026-12-18T06:00Z"),
);
const root = ".procPage";
everySize(
  "Delivery follow-up and last purchase rates",
  async (page, w) => {
    page.setDefaultTimeout(20000);
    const m = page.locator(root),
      phone = w < 768,
      // The two phone sizes share one database: the first changes it.
      first = w !== 390,
      row = m.locator(phone ? ".procCards li" : "tbody tr");
    const shot = (name) =>
      page.screenshot({
        path:
          "audit-reports/fresh-ui/15-procurement/" + name + "-" + w + ".png",
        fullPage: true,
      });
    const chip = (name) =>
      m.locator(".chips").getByRole("button", { name }).click();
    await projectSession(page, "rajesh.b");
    await page.goto("/#/proc/follow-up?project=all");
    await expect(m.locator(".chips button")).toHaveText([
      "Late 1",
      "Due this week 1",
      "Delivered by vendor 2",
      "Received 1",
      /^All \d+$/,
    ]);
    await expect(row).toHaveCount(1);
    for (const words of [
      "OPN-0002",
      "Rayalaseema Steel Stockists",
      "10 Dec 2026",
      "12.000 MT",
      "Late 8 days",
      "Anand K · 16 Dec 2026",
      "Truck loaded, promised 19 Dec",
      "Promised 19 Dec 2026",
    ])
      await expect(row).toContainText(words);
    await expect(row.getByRole("link")).toHaveAttribute("href", /^tel:0+/);
    await expect(m).toContainText("Received: Comes with Stores (Step 16)");
    await review(page, w, "", root);
    await shot("follow-up");
    await chip("Delivered by vendor");
    await expect(row).toHaveCount(2);
    await expect(row.first()).toContainText("280.000 m³");
    await chip("Due this week");
    await expect(row).toContainText("19 Dec 2026");
    const log = row.getByRole("button", { name: /^Log a call/ });
    await log.click();
    const sheet = page.getByRole("dialog", { name: "Log a call" });
    await expect(sheet).toContainText("PO-0398");
    await review(page, w, "", ".kitSheet");
    await shot("follow-up-call");
    if (first) {
      await sheet.getByLabel("What the vendor said").fill("Truck on the way");
      await sheet.getByLabel("Promised date").fill("2026-12-19");
      await sheet.getByRole("button", { name: "Save", exact: true }).click();
      await expect(sheet).toHaveCount(0);
    } else await sheet.getByRole("button", { name: "Close" }).click();
    await expect(row).toContainText("Truck on the way");
    await expect(row).toContainText("Rajesh B · 18 Dec 2026");
    // The order shows its deliveries and what later steps fill.
    await row.getByRole("button", { name: "PO-0398", exact: true }).click();
    const take = m.getByRole("region", { name: "Deliveries", exact: true }),
      match = m.getByRole("region", { name: "Ordered, received and billed" });
    await expect(take).toContainText("Filled by Stores (Step 16)");
    await expect(take).toContainText("Tolerance 2 %");
    await expect(take).toContainText("At most 285.600 m³");
    await expect(take).toContainText("Truck on the way");
    await expect(match).toContainText("Filled by vendor bills (Step 22)");
    await expect(match).toContainText("1,120.000 m³");
    await review(page, w, "", root);
    await shot("order-deliveries");
    await page.goto("/#/proc/last-rates?project=all");
    const ideas = m.getByRole("region", { name: "Rate suggestions" });
    await expect(ideas).toContainText("−26.43 %");
    await expect(ideas).toContainText("₹420.00");
    await expect(ideas).toContainText("₹309.00");
    await review(page, w, "", root);
    await shot("last-rates");
    if (first)
      await ideas
        .getByRole("button", { name: "Send to the rate library" })
        .click();
    await expect(ideas).toContainText("Waiting for approval");
    await expect(ideas).toContainText("₹420.00");
    await m.getByLabel("Search an item").fill("fe550d");
    await expect(m.locator(".procItems li")).toHaveCount(1);
    await m.locator(".procItems button").click();
    await expect(row).toHaveCount(2);
    await expect(row.nth(0)).toContainText("₹61,800.00");
    await expect(row.nth(1)).toContainText("₹66,950.00");
    await review(page, w, "", root);
    await shot("last-rates-item");
    await inTelugu(page);
    await page.goto("/#/proc/follow-up?project=all");
    await page.reload();
    await expect(
      page.getByRole("heading", { name: say("te", "Delivery follow-up") }).first(),
    ).toBeVisible();
    await expect(row).toContainText(say("te","Late {count} days",{count:8}));
    await review(page, w, "", root);
    await shot("follow-up-te");
    await page.goto("/#/proc/last-rates?project=all");
    await expect(m).toContainText(say("te", "Rate suggestions"));
    await review(page, w, "", root);
    await page.unrouteAll();
    // A site engineer has neither page.
    await projectSession(page, "kiran.j");
    for (const url of ["proc/follow-up", "proc/last-rates"])
      expect((await page.request.get("/api/v1/" + url)).status()).toBe(403);
  },
  180000,
);
