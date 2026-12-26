import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
  picture = "seeds/demo/challan.png",
  codes = [];
usePersonalServer(
  () => {},
  () => Date.parse(now),
  (m) => codes.push(m.code),
);
const code = () => codes.at(-1);
const shoot = (page, w) => (name) =>
  page.screenshot({
    path: "audit-reports/fresh-ui/16-stores/" + name + "-" + w + ".png",
    fullPage: true,
    style: ".frame{position:relative}.frame .bottom{position:absolute}",
  });
// The sizes of one project share a server. The first one approves, the others
// find the figures of after.
everySize(
  "ADJ-0001: seen by the Project Manager, approved by two",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      first = w !== 390;
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "ramesh.p");
    await page.goto("/#/inv/adjustments?id=ADJ-0001&project=LVR-A");
    await expect(p.locator("h1").first()).toContainText("ADJ-0001");
    const line = p.locator(".storesLines li").first();
    for (const words of [
      "20 mm aggregate",
      "168.200 m³",
      "161.800 m³",
      "−6.400 m³ (−3.80 %)",
      "Over allowance",
      "2 %",
      "₹9,280.00",
      "₹1,450.00",
      "Reason: Measurement",
    ])
      await expect(line).toContainText(words);
    await expect(line.locator("img")).toHaveCount(1);
    if (first) {
      await expect(p.locator(".storesBand")).toContainText(
        "Waiting with Ramesh P",
      );
      await review(page, w, "", root);
      await shot("adjustment");
      await p.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(p.locator(".storesBand")).toContainText(
        "Waiting with Lakshmi V",
      );
      await projectSession(page, "lakshmi.v", code);
      await page.goto("/#/inv/adjustments?id=ADJ-0001&project=LVR-A");
      await page.reload();
      await p.getByRole("button", { name: "Approve", exact: true }).click();
    }
    await expect(p.locator(".storesBand")).toContainText(
      "Stock and cost changed on 18 Dec 2026",
    );
    await review(page, w, "", root);
    await shot("adjustment-posted");
    await projectSession(page, "ramesh.p");
    await page.goto("/#/inv/stock?project=LVR-A");
    await page.reload();
    const row = p.locator(".treeRow").filter({ hasText: "20 mm aggregate" });
    await expect(row).toContainText("161.800 m³");
    if (w >= 1024) await expect(row).toContainText("₹2,34,610.00");
    await inTelugu(page);
    await page.goto("/#/inv/adjustments?id=ADJ-0001&project=LVR-A");
    await page.reload();
    await expect(p.locator(".storesLines")).toContainText(say("te", "Over allowance"));
    await review(page, w, "", root);
    await shot("adjustment-te");
  },
  120000,
);
everySize(
  "A blind count, from the start to its adjustment, and the scrap",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      sheet = page.locator("dialog[open]"),
      cards = p.locator(".storesLines > li");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/counts?project=LVR-A");
    await page.reload();
    await expect(p.locator("h1")).toHaveText("Stock counts");
    await expect(p.locator(".chips").first()).toContainText("Waiting approval");
    await expect(
      p.locator(".treeRow").filter({ hasText: "CNT-0001" }),
    ).toBeVisible();
    await review(page, w, "", root);
    await shot("counts");
    if (w !== 360 && w !== 1280) {
      await p.getByRole("button", { name: "Start a count" }).click();
      await sheet
        .getByLabel("Store")
        .selectOption({ label: "Lakeview main store" });
      await review(page, w, "", root);
      await shot("count-start");
      await sheet.getByRole("button", { name: "Start a count" }).click();
      await expect(cards.first()).toBeVisible();
      const all = await cards.count();
      expect(all).toBeGreaterThan(2);
      // Nothing on the page tells what the books say.
      await expect(p).not.toContainText("Book");
      await expect(p).not.toContainText("94.000");
      await review(page, w, "", root);
      await shot("count");
      for (let i = 0; i < all; i++) {
        const card = cards.nth(i);
        await expect(p.locator(".storesProgress")).toContainText(
          i + " of " + all + " counted",
        );
        await card.getByLabel(/^Counted/).fill(String(i + 1));
        await card.getByLabel("Note").fill("Counted twice");
        if (!i) {
          await card.locator("input[type=file]").first().setInputFiles(picture);
          await expect(card).toContainText("Photo added");
        }
        await card.getByRole("button", { name: "Save" }).click();
        await expect(card.locator(".status")).toContainText(i + 1 + ".000");
      }
      await shot("count-all");
      await page.getByRole("button", { name: "Send the count" }).click();
      await expect(p).toContainText("Waiting for approval");
      await expect(p).toContainText("Book 94.000 t");
      await expect(p).toContainText("Waiting with Ramesh P");
      await review(page, w, "", root);
      await shot("count-sent");
    }
    await page.goto("/#/inv/counts?project=LVR-A&chip=Scrap");
    await page.reload();
    // The narrow phone has recorded ten kilos before the wider one looks.
    await expect(cards.first()).toContainText(
      w === 390
        ? "0.650 MT / 26.800 MT = 2.43 %"
        : "0.640 MT / 26.800 MT = 2.39 %",
    );
    await expect(cards.first()).toContainText("Under the limit 3 %");
    await review(page, w, "", root);
    await shot("scrap");
    if (w === 360 || w === 1280) {
      await p.getByRole("button", { name: "Record scrap" }).click();
      await sheet.getByLabel("Quantity").fill("0.010");
      await sheet.getByLabel("Note").fill("Left of slab 13");
      await sheet.locator("input[type=file]").first().setInputFiles(picture);
      await expect(sheet).toContainText("Photo added");
      await review(page, w, "", root);
      await shot("scrap-new");
      await sheet.getByRole("button", { name: "Record scrap" }).click();
      await expect(cards.filter({ hasText: "Left of slab 13" })).toContainText(
        "0.010 MT",
      );
    }
    await inTelugu(page);
    await page.goto("/#/inv/counts?project=LVR-A");
    await page.reload();
    await expect(p.locator("h1")).toHaveText(say("te", "Stock counts"));
    await review(page, w, "", root);
    await shot("counts-te");
  },
  120000,
);
