import { say } from "../src/shared/words/say.js";
import { expect } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
const now = "2026-12-18T06:00Z",
  root = ".storesPage",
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
everySize(
  "Stock, its words and the item card",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      rows = p.locator(".treeRow");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await projectSession(page, "mahesh.r", code);
    await page.goto("/#/inv/stock?project=all");
    await expect(p.locator("h1")).toHaveText("Stock");
    for (const [item, amount, word] of [
      ["Cement OPC 53", "94.000 t", "Runs out before the next receipt"],
      ["M-sand", "34.000 m³", "Runs out before the next receipt"],
      ["20 mm aggregate", "168.200 m³", "OK"],
      ["Bulk cement", "132.000 t", "Use first"],
      ["GI pipe", "120.000 m", "No movement 60 days"],
    ]) {
      const row = rows.filter({ hasText: item }).first();
      await expect(row).toContainText(amount);
      await expect(row).toContainText(word);
    }
    await expect(rows.filter({ hasText: "11.620 MT" })).toContainText(
      "All reserved",
    );
    await review(page, w, "", root);
    await shot("stock");
    await p.getByLabel("Search").fill("cement opc");
    await expect(rows).toHaveCount(1);
    await rows.first().locator("button").click();
    await expect(p.locator("h1")).toHaveText("Cement OPC 53 grade");
    const moves = p.locator(w < 768 ? ".storesSite" : ".storesMoves");
    for (const words of [
      "412.000",
      "₹25,70,880.00",
      "318.000",
      "₹19,84,320.00",
      "94.000",
      "₹5,86,560.00",
    ])
      await expect(moves).toContainText(words);
    await expect(p.locator(".storesHead")).toContainText("₹6,240.00");
    await review(page, w, "", root);
    await shot("item-card");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      p.getByRole("button", { name: "Excel" }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(/^item-card-.+\.xlsx$/);
    await p.getByRole("button", { name: "PDF" }).click();
    const paper = page.locator("dialog[open]");
    await expect(paper).toContainText("Closing balance", { timeout: 20000 });
    await page.keyboard.press("Escape");
    // A Site Engineer sees quantities without values.
    await projectSession(page, "kiran.j");
    await page.goto("/#/inv/stock?project=LVR-A");
    await page.reload();
    await expect(rows.first()).toBeVisible();
    await expect(p).not.toContainText("₹");
  },
  120000,
);
everySize(
  "Reorder: what runs out first, and one draft for the buyer",
  async (page, w) => {
    const shot = shoot(page, w),
      p = page.locator(root),
      first = p.locator(".storesReorder").first().locator("li");
    page.setDefaultTimeout(15000);
    await page.clock.setFixedTime(now);
    await page.unroute("**/api/v1/auth/me");
    await projectSession(page, "naresh.p");
    await page.goto("/#/inv/reorder?project=LVR-A");
    await expect(p.locator(".storesReorder h2")).toHaveText([
      "Runs out before the next receipt · 2",
      "All reserved or below minimum · 1",
      "OK · 1",
    ]);
    const [sand, cement] = [first.nth(0), first.nth(1)];
    for (const words of [
      "M-sand, Lakeview aggregate yard: 34.000 m³, about 3 days",
      "No open order",
      "On purchase plan PPL-0005, order by 25 Dec 2026",
    ])
      await expect(sand).toContainText(words);
    for (const words of [
      "94.000 t, about 5 days (7 with what is in transit)",
      "STO-0001 40.000 t in transit",
      "Next: PO-0412 3,200.000 bag 4 Jan 2027",
      "Runs out about 25 Dec 2026 · 10 days without stock",
    ])
      await expect(cement).toContainText(words);
    // The item has its factor, so the draft can be made in bags.
    await expect(cement).not.toContainText("Procurement buys this in");
    await expect(
      cement.getByRole("button", { name: "Ask Procurement" }),
    ).toBeVisible();
    await review(page, w, "", root);
    await shot("reorder");
    // The sizes of one project share a server: the first one asks, the others
    // find the draft.
    const ask = sand.getByRole("button", { name: "Ask Procurement" });
    await ask.click();
    await expect(sand.getByRole("status")).toHaveText(
      /sked: draft MR-\d{4} with Sunil T/,
    );
    await page.reload();
    await ask.click();
    await expect(sand.getByRole("status")).toHaveText(
      /^Already asked: draft MR-\d{4} with Sunil T$/,
    );
    await shot("reorder-asked");
    // A new level waits for the Project Manager.
    if (w !== 360 && w !== 768) {
      const other = p.getByRole("button", {
        name: /^Level · 20 mm|^Level · TMT/,
      });
      await other.first().click();
      const sheet = page.locator("dialog[open]");
      await expect(sheet.getByLabel(/^Minimum/)).toHaveValue(/\d/);
      await review(page, w, "", root);
      await shot("reorder-level");
      await sheet.getByLabel(/^Minimum/).fill("12");
      await sheet.getByRole("button", { name: "Send for approval" }).click();
      await expect(p).toContainText(
        "New level: 12.000 MT · Waiting for approval",
      );
    }
    await inTelugu(page);
    await page.reload();
    await expect(p.locator("h1")).toHaveText(say("te", "Reorder"));
    await review(page, w, "", root);
    await shot("reorder-te");
  },
  120000,
);
