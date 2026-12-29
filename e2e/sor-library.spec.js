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
  path = "/#/admin/schedule-of-rates",
  // 360 and 390 share one server: each width writes its own slip and place.
  own = {
    360: ["5.4", "Indore", "21"],
    390: ["5.5", "Ujjain", "22"],
    768: ["5.4", "Indore", "21"],
    1280: ["5.4", "Indore", "21"],
  };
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
  "Schedule library, the rate as on a date, a correction slip and a cost index",
  async (page, w) => {
    const root = page.locator(".sorPage"),
      dialog = page.locator("dialog[open]"),
      book = (name) => root.locator('.sorBook[data-book="' + name + '"]'),
      row = (item) => root.locator('.sorTable tr[data-code="' + item + '"]'),
      tab = (name) => root.getByRole("button", { name, exact: true }).first(),
      [item, place, number] = own[w],
      faults = [];
    const open = async (who, to = path) => {
      now += 300000;
      await projectSession(page, who, () => code);
      await page.goto(to);
      await page.reload();
    };
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        // Every fault of every view is told at the end, not only the first.
        for (const measure of [noOverflow, bigEnough, noCutText, designD])
          await measure(page).catch((e) =>
            faults.push(name + " " + e.message.replaceAll(/\s+/g, " ")),
          );
      }
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-361/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    await page.clock.setFixedTime(clock);
    await open("lakshmi.k");
    await expect(page.locator("h1")).toHaveText("Schedule of rates");
    // Civil: the year in force is large, the older one a small button.
    const dsr = book("CPWD-DSR-CIV");
    await expect(dsr.locator(".noteBand strong")).toHaveText("2023");
    await expect(dsr.locator(".noteState")).toHaveText("Active");
    await expect(dsr.locator(".sorYears button")).toHaveText("2021 Superseded");
    await expect(dsr).toContainText("64 items");
    await expect(dsr).toContainText("Cost index Bhopal 112 %");
    await expect(book("MPPWD-SOR-BLD").locator("strong").last()).toHaveText(
      "2025",
    );
    await review("civil");
    await tab("Roads, highways and bridges").click();
    const roads = book("APRB-SSR-RB");
    await expect(roads.locator(".noteBand strong")).toHaveText("2024-25");
    await expect(roads.locator(".sorYears button")).toHaveText("2025-26 Draft");
    await expect(book("MORTH-SDB")).toContainText("Data book");
    await review("roads");
    // The search goes through every book of the discipline.
    await tab("Civil and building works").click();
    const search = root.getByRole("searchbox", { name: "Search every book" });
    await search.fill("providing reinforced M25 plinth");
    await search.press("Enter");
    const hit = root.locator('.sorFound li[data-code="5.1.3"]').first();
    await expect(hit).toContainText("₹9,120.00 per cum");
    await expect(hit.locator(".sorWhere")).toContainText("CPWD-DSR-CIV 2023");
    await review("search");
    await hit.locator(".sorWhere").click();
    // One book: the chapter, the item and the change from the older year.
    await expect(page.locator("h1")).toHaveText(
      "Delhi Schedule of Rates (Civil)",
    );
    const chapters = root.locator(".sorChapters");
    if (w < 768) await chapters.locator(".deskToggle").click();
    await chapters.getByRole("button", { name: /^5 Reinforced/ }).click();
    await expect(row("5.1.3")).toBeVisible();
    if (w < 768) {
      await chapters.locator(".deskToggle").click();
      await root.getByRole("button", { name: "Compare with 2021" }).click();
    }
    await expect(row("5.1.3")).toContainText("₹8,214.00");
    await expect(row("5.1.3")).toContainText("+11.03 %");
    await expect(row("5.22.6")).toContainText("Changed by slip 3");
    await expect(row("5.22.7")).toContainText("New in 2023");
    await expect(row("5.22.1")).toContainText("Deleted in 2023");
    await review("book");
    // The rate as on a date, step by step.
    await row("5.1.3").getByRole("button", { name: "5.1.3" }).click();
    await expect(dialog.locator(".sorWorking li")).toHaveCount(2);
    await expect(dialog.locator(".noteTotal")).toContainText(
      "₹10,214.40 per cum",
    );
    await expect(dialog).toContainText("from 1 Oct 2026");
    await review("rate", false);
    await dialog.getByLabel("Date").fill("2026-09-30");
    await expect(dialog.locator(".noteTotal")).toContainText("₹9,120.00");
    await expect(dialog).toContainText("No cost index for this place");
    await dialog.getByRole("button", { name: "Close" }).click();
    // The older year, brought to 2023, is labelled.
    await root
      .locator(".sorEditions")
      .getByRole("button", { name: /^2021/ })
      .click();
    await expect(root.locator(".sorHead strong")).toHaveText("2021");
    const inBook = root.getByRole("searchbox", { name: "Search this book" });
    await inBook.fill("5.1.3");
    await inBook.press("Enter");
    await expect(root.locator(".sorTable tbody tr")).toHaveCount(1);
    await row("5.1.3").getByRole("button", { name: "5.1.3" }).click();
    await dialog.getByLabel("Bring to the year").selectOption("2023");
    await expect(dialog.locator(".noteTotal")).toContainText("₹9,035.40");
    await expect(dialog).toContainText("not the book's own rate");
    await review("escalated", false);
    await dialog.getByRole("button", { name: "Close" }).click();
    // A slip: the item is looked up, its new rate typed, and it is sent.
    await root
      .locator(".sorEditions")
      .getByRole("button", { name: /^2023/ })
      .click();
    await expect(root.locator(".sorHead strong")).toHaveText("2023");
    await root.getByRole("button", { name: "Correction slip" }).click();
    await root.getByLabel("Slip number").fill(number);
    await root.getByLabel("Dated").fill("2026-12-18");
    await root.getByLabel("Counts from").fill("2026-12-20");
    await root.getByLabel("Item code").fill(item);
    await root.getByLabel("Item code").press("Tab");
    await expect(root.locator(".noteQuote")).toContainText(
      "Centering and shuttering",
    );
    await root.getByLabel("New rate").fill("950.50");
    await review("slip-form");
    await root.getByRole("button", { name: "Send for release" }).click();
    const paper = root.locator('[data-slip="' + number + '"]');
    await expect(paper.locator(".noteWho")).toContainText("In approval");
    await expect(paper.locator(".sorMove")).toContainText("₹950.50 per sqm");
    await review("slips");
    // The cost index of another place: sent, and not counted yet.
    await page.goto(path + "/cost-index");
    await expect(page.locator("h1")).toHaveText("Cost index");
    await expect(
      root.locator('[data-index="Bhopal 2023"] .sorRate'),
    ).toHaveText("112 %");
    await review("cost-index");
    await root.getByRole("button", { name: "Add cost index" }).click();
    await dialog.getByLabel("State").selectOption("MP");
    await dialog.getByLabel("City or district").fill(place);
    await dialog.getByLabel(/^Cost index/).fill("111.5");
    await dialog.getByLabel("Effective from").fill("2026-12-01");
    await dialog.getByLabel(/^Circular number/).fill("Demo " + w);
    await review("index-form", false);
    await dialog.getByRole("button", { name: "Send for release" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(
      root.locator('[data-index^="' + place + ' "] .sorState'),
    ).toHaveText("In approval");
    // A rate analysis is compared with the edition, the year and the place.
    await page.goto("/#/admin/rate-analyses/analysis?project=LVR-A&id=new");
    const builder = page.locator(".raPages");
    await builder.getByRole("button", { name: "Add machine" }).click();
    await builder.getByLabel("Title", { exact: true }).fill("Slab " + w);
    await builder.getByLabel("Work item", { exact: true }).fill("Slab");
    await builder.getByRole("button", { name: "Company schedules" }).click();
    await dialog.getByLabel("Place of the cost index").selectOption("Bhopal");
    await dialog.getByRole("searchbox").fill("slabs M30 floor 2023 5.2.3");
    await dialog.getByRole("button", { name: "Search" }).click();
    await expect(dialog.getByText("No item has all these words")).toBeVisible();
    await dialog.getByRole("searchbox").fill("slabs M30 floor");
    await dialog.getByRole("button", { name: "Search" }).click();
    await expect(dialog.locator('li[data-code="5.2.3"]').first()).toBeVisible();
    await review("compare", false);
    await dialog.getByRole("button", { name: "5.2.3" }).first().click();
    await builder.getByRole("button", { name: "Recalculate" }).click();
    await expect(builder.locator(".sorPick")).toContainText(
      "CPWD-DSR-CIV 2023 · 5.2.3 · Bhopal 112 % · ₹11,404.34",
    );
    // Telugu.
    await inTelugu(page);
    await page.goto(path);
    await page.reload();
    await expect(page.locator("h1")).toHaveText(say("te", "Schedule of rates"));
    await expect(dsr.locator(".sorYears button")).toHaveText(
      "2021 " + say("te", "Superseded"),
    );
    await review("civil-te");
    await page.unroute("**/api/v1/auth/me");
    // The Estimation Manager opens the paper from the slip and approves it.
    const get = async (to) =>
        (await (await page.request.get("/api/v1/mdm/sor/" + to)).json()).data,
      tree = await get("library"),
      edition = tree.authorities
        .find((a) => a.code === "CPWD")
        .disciplines.flatMap((d) => d.books)
        .find((b) => b.code === "CPWD-DSR-CIV").inForce;
    for (const who of ["prasad.v", "anil.m"]) {
      await open(who, path + "/book?id=" + edition + "&tab=slips");
      await paper.getByRole("button", { name: "Open approval" }).click();
      await page
        .getByRole("button", { name: "Approve", exact: true })
        .first()
        .click();
      const step = who === "prasad.v" ? "SUBMITTED" : "APPROVED";
      await expect
        .poll(async () => {
          const { slips } = await get("books/" + edition);
          return slips.find((s) => s.number === number).state;
        })
        .toBe(step);
    }
    await page.goto(path + "/book?id=" + edition + "&search=" + item);
    await page.reload();
    await expect(row(item)).toContainText("₹950.50 per sqm");
    await expect(row(item)).toContainText("Changed by slip " + number);
    // The Commercial Manager reads and does not draft.
    await expect(
      root.getByRole("button", { name: "Correction slip" }),
    ).toHaveCount(0);
    // A person without the right gets nothing from the server.
    now += 300000;
    await projectSession(page, "kiran.j", () => code);
    const denied = await page.request.get("/api/v1/mdm/sor/library");
    expect(denied.status()).toBe(403);
    expect(await denied.text()).not.toContain("CPWD");
    expect(faults).toEqual([]);
  },
  420000,
);
