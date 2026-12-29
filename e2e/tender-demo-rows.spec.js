import { test, expect } from "@playwright/test";
import { say } from "../src/shared/words/say.js";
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
const clock = Date.parse("2026-12-20T04:30:00Z"),
  path = "/#/bd/tender-data";
let code,
  now = clock;
test.use({
  actionTimeout: 25000,
  screenshot: "only-on-failure",
  timezoneId: "Asia/Kolkata",
});
usePersonalServer(
  () => {},
  () => now,
  (m) => {
    code = m.code ?? code;
  },
);
everySize(
  "Tender data: the list, a tender with its parts and its history, and who sees what",
  async (page, w) => {
    const root = page.locator(".tdrPage"),
      card = (name) => root.locator('[data-card="' + name + '"]'),
      row = (ref) => root.locator('[data-tender="' + ref + '"]'),
      open = async (who) => {
        now += 300000;
        await projectSession(page, who, () => code);
        await page.goto(path);
        await page.reload();
        await expect(page.locator("h1")).toHaveText("Tender data");
      },
      tab = (name) =>
        root.getByRole("button", { name, exact: true }).first().click(),
      // On a phone the parts of a tender start folded.
      unfold = async () => {
        // An opened bar leaves the list, so the first closed one is always next.
        const closed = root.locator('.deskToggle[aria-expanded="false"]');
        for (let n = await closed.count(); n > 0; n--) {
          await closed.first().click();
          await expect(closed).toHaveCount(n - 1);
        }
      };
    await page.clock.setFixedTime(clock);
    async function review(name) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page);
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-356/" + name + "-" + w + ".png",
        fullPage: true,
        style: "nav[aria-label=Main]{position:static!important}",
      });
    }
    // The Tender Manager sees every tender: the live ones first.
    await open("kavitha.j");
    await expect(root.locator("[data-tender]")).toHaveCount(5);
    await expect(row("TDR-0021")).toContainText("Preparing the bid");
    await expect(row("TDR-0021")).toContainText("₹151,20,00,000.00");
    await expect(row("TDR-0021")).toContainText("23 Dec 2026, 3:00 PM");
    await expect(row("TDR-0027")).toContainText("Costing");
    await review("list");
    await root.getByRole("searchbox").fill("kurnool");
    await expect(root.locator("[data-tender]")).toHaveCount(2);
    await root.getByRole("searchbox").fill("");
    const all = page.getByRole("button", { name: "All", exact: true });
    if (w < 768)
      await root.getByRole("button", { name: "Filters", exact: true }).click();
    await all.last().click();
    if (w < 768)
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Close", exact: true })
        .click();
    await expect(root.locator("[data-tender]")).toHaveCount(9);
    await expect(row("TDR-0015")).toContainText("No bid");
    await review("list-all");
    // Towers C and D, from its lead to the bid that is being made.
    await row("TDR-0021").getByRole("button").click();
    await expect(root).toContainText("LDL/CIV/2026/07");
    await expect(card("facts")).toContainText("₹1,51,20,000.00");
    await expect(card("followUp")).toContainText("EMD-0031");
    await expect(card("followUp")).toContainText("Waiting with Lakshmi V");
    await expect(card("followUp")).toContainText("No reply yet");
    await expect(card("tasks")).toContainText(
      "Finish rates for Towers C and D",
    );
    await review("towers");
    await tab("Related");
    await unfold();
    await expect(card("eligibility")).toContainText("₹412,00,00,000.00");
    await expect(card("eligibility")).toContainText("Bidding alone");
    await expect(card("decision")).toContainText("73 of 100");
    await expect(card("bid")).toContainText("SUB-0021 · ₹147,85,00,000.00");
    await expect(card("bid")).toContainText("EST-0012 v3");
    await expect(card("origin")).toContainText("LEAD-0014");
    await expect(card("documents").locator("li")).toHaveCount(8);
    await review("towers-related");
    await tab("History");
    await expect(card("dates")).toContainText("23 Dec 2026, 3:00 PM");
    await expect(card("queries")).toContainText("S-104 R2");
    await review("towers-history");
    // The address keeps the tender and the tab.
    await page.reload();
    await expect(card("addenda")).toContainText("Corrigendum 2");
    await root.getByRole("button", { name: "View records" }).click();
    await expect(row("TDR-0027")).toBeVisible();
    // The office block at Bhopal and its schedules.
    await row("TDR-0027").getByRole("button").click();
    await expect(card("facts")).toContainText("112.00 %");
    await tab("Related");
    await expect(card("schedules")).toContainText("CPWD-DSR-CIV 2023");
    await expect(card("boq")).toContainText("142 items");
    await expect(card("boq")).toContainText("₹24,86,40,000.00");
    const file = await page.request.get(
      await card("boq").getByRole("link").getAttribute("href"),
    );
    expect(file.ok()).toBe(true);
    expect(file.headers()["content-disposition"]).toContain(
      "TDR-0027-BOQ.xlsx",
    );
    await unfold();
    await review("bhopal-related");
    // A schedule opens its edition in the library.
    await card("schedules")
      .getByRole("button", { name: /CPWD-DSR-CIV 2023/ })
      .click();
    await expect(page.locator("h1")).toHaveText(
      "Delhi Schedule of Rates (Civil)",
    );
    await expect(page.locator(".sorHead strong")).toHaveText("2023");
    await page.goto(path);
    // The bridge: the opening and the award that waits for the Director.
    await row("TDR-0018").getByRole("button").click();
    await tab("Related");
    await unfold();
    await expect(card("results").locator('[data-rank="1"]')).toContainText(
      "CLS Infra",
    );
    await expect(card("results").locator('[data-rank="2"]')).toContainText(
      "1.58 % above L1",
    );
    await expect(card("award")).toContainText("Waiting with Ravi S");
    await review("bridge-related");
    await inTelugu(page);
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Tender data"));
    await unfold();
    await review("bridge-related-te");
    await root
      .getByRole("button", { name: say("te", "Details"), exact: true })
      .first()
      .click();
    await review("bridge-te");
    await root.getByRole("button", { name: say("te", "View records") }).click();
    await expect(row("TDR-0018")).toBeVisible();
    await review("list-te");
    await page.unroute("**/api/v1/auth/me");
    // An estimator is on two tenders, and not on the towers.
    await open("vamsi.d");
    await expect(root.locator("[data-tender]")).toHaveCount(2);
    await row("TDR-0026").getByRole("button").click();
    await expect(card("facts")).toContainText("APRB-SSR-RB 2024-25");
    const task = card("tasks").locator('[data-task="DECISION"]');
    // 360 and 390 share one server, so the first of them closes the task.
    if (w !== 390)
      await task.getByRole("button", { name: "Mark as done" }).click();
    await expect(task).toContainText("Done");
    await review("bypass");
    await tab("Related");
    await unfold();
    await expect(card("schedules")).toContainText("To compare");
    await expect(card("bid")).toHaveCount(0);
    await expect(card("decision")).toHaveCount(0);
    const list = await (await page.request.get("/api/v1/bd/tenders")).text();
    expect(list).not.toContain("TDR-0021");
    // The Director opens the award from the tender and approves it.
    if (w >= 700) {
      await open("ravi.s");
      await row("TDR-0018").getByRole("button").click();
      await card("followUp")
        .getByRole("button", { name: /AW-0006/ })
        .click();
      await page
        .getByRole("button", { name: "Approve", exact: true })
        .first()
        .click();
      await expect
        .poll(async () => {
          const { data } = await (
            await page.request.get("/api/v1/bd/tenders?q=TDR-0018")
          ).json();
          return data.rows[0].stage;
        })
        .toBe("WON");
    }
    // A storekeeper gets nothing from the server.
    now += 300000;
    await projectSession(page, "raju.k", () => code);
    const denied = await page.request.get("/api/v1/bd/tenders");
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("TDR-");
  },
  420000,
);
