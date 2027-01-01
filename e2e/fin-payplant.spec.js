import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedCentres } from "../seeds/demo/centres.js";
import { seedPayrollPlant } from "../seeds/demo/payrollPlant.js";
import { seedPostings } from "../seeds/demo/postings.js";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
// The demo: the payroll of November against the books, the machines that earned
// their hire, the piling rig whose bill needs its work, and pier P7 with its
// concrete at the November cost of the plant.
const clock = Date.parse("2026-12-18T06:10:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    seedCentres(db, config);
    seedPayrollPlant(db, config);
    // The shifts of December name no work, as before this page.
    db.prepare(
      "UPDATE plant_shift_details SET wbs_code=NULL WHERE id IN (SELECT id FROM plant_entries WHERE machine_id='CLS:NH44-B:machine:PR-2' AND day>'2026-12')",
    ).run();
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Payroll and plant in the books",
  async (page, w) => {
    const root = page.locator(".payPlant"),
      dialog = page.getByRole("dialog");
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        await noCutText(page);
        await designD(page);
      }
      if (!name) return;
      if (full) await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-177/" + name + "-" + w + ".png",
        ...(full && {
          fullPage: true,
          style: "nav[aria-label=Main]{position:static!important}",
        }),
      });
    }
    const as = async (user) => {
      if (sessions.has(user)) {
        await page.goto("about:blank");
        await page.context().clearCookies();
        await page.context().addCookies(sessions.get(user));
        return;
      }
      await projectSession(page, user, () => code);
      sessions.set(user, await page.context().cookies());
    };
    const get = (path) => page.request.get("/api/v1/fin/payroll-plant/" + path),
      read = async (path) => (await (await get(path)).json()).data,
      open = async (tab = "") => {
        await page.goto("about:blank");
        await page.goto("/#/finance/payroll-plant" + (tab && "?q=" + tab));
        await expect(root).toBeVisible();
      };

    // Payroll of November, which is the month that ended last.
    await as("suresh.b");
    const pay = await read("payroll?month=2026-11");
    await open();
    for (const r of pay.rows) {
      const card = root.locator('[data-project="' + r.id + '"]');
      await expect(card.locator('[data-fact="Approved papers"]')).toContainText(
        cash(r.approvedPaise),
      );
      await expect(card.locator('[data-fact="In the books"]')).toContainText(
        cash(r.booksPaise),
      );
      expect(r.booksPaise).toBe(r.approvedPaise);
      await expect(card.locator('[data-fact="In the books"]')).toContainText("Equal");
      for (const k of r.kinds.filter((x) => x.papers))
        await expect(card.locator('[data-kind="' + k.kind + '"]')).toContainText(
          cash(k.booksPaise),
        );
    }
    // The people of Lakeview who worked on the bridge are a cost of the bridge.
    await expect(
      root.locator('[data-project="NH44-B"] [data-fact="Of this, paid by another project"]'),
    ).toContainText(cash(66000));
    await review("payroll");
    // A line opens its papers, and they make up the line.
    await root
      .locator('[data-project="LVR-A"] [data-kind="SALARY"]')
      .getByRole("button")
      .click();
    await expect(dialog.locator('[data-fact="Total"]')).toContainText(cash(4800000));
    await expect(dialog.locator("[data-paper]").first()).toContainText("JV/26-27/");
    await review([360, 1280].includes(w) ? "papers" : null, false);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // The machines, by their tab.
    await button(root, "Machines").click();
    await expect(root).toHaveAttribute("data-tab", "machines");
    const machines = await read("machines?month=2026-11"),
      digger = machines.own.find((m) => m.code === "EXC-00004"),
      own = root.locator('[data-machine="EXC-00004"]');
    expect([digger.quantityMilli, digger.revenuePaise]).toEqual([100000, 19200000]);
    await expect(own).toContainText("100 hour");
    await expect(own).toContainText(cash(digger.revenuePaise));
    await expect(own).toContainText(cash(digger.resultPaise));
    await expect(own).toContainText("The rate is below the cost");
    await expect(root.locator('[data-hire="MHB-0001"]')).toContainText("Partner not mapped");
    await review("machines");
    await root.getByRole("combobox", { name: "Period" }).selectOption("2026-12");
    await expect(root.locator('[data-machine="EXC-00004"]')).toContainText("Diesel differs");
    await expect(root.locator('[data-other="EQ-00022"]')).toContainText("Not in the machine log");
    await review("diesel");

    // The concrete plants: November is closed, December charges pier P7.
    await button(root, "Batching plant").click();
    await expect(root).toHaveAttribute("data-tab", "batching-plant");
    const plants = await read("batching-plant?month=2026-12"),
      yard = plants.rows.find((r) => r.project === "NH44-B"),
      card = root.locator('[data-plant="NH44-B"]');
    expect([yard.deliveredMilli, yard.chargedPaise]).toEqual([99000, 50688000]);
    await expect(card.locator('[data-figure="Cost of the plant"]')).toContainText(cash(yard.poolPaise));
    await expect(card.locator('[data-figure="Charged to the works"]')).toContainText(cash(50688000));
    await expect(card.locator('[data-figure="Variance"]')).toContainText(
      cash(yard.poolPaise - yard.chargedPaise),
    );
    await expect(card).toContainText("The month is open");
    await expect(card.locator('[data-fact="Charges in the books"]')).toContainText("Equal");
    await expect(card.locator('[data-grade="M35"]')).toContainText(cash(512000));
    await review("plant");
    await root.getByRole("combobox", { name: "Period" }).selectOption("2026-11");
    const lake = root.locator('[data-plant="LVR-A"]');
    await expect(lake.locator('[data-grade="M30"]')).toContainText("Equal to the rate analysis");
    await expect(lake).toContainText("No load is recorded for this month");
    await review("plant-closed");

    // The accountant has no salary right: words, and no figure.
    await as("naveen.k");
    await open();
    await expect(root.locator('[data-project="LVR-A"] [data-fact="In the books"]')).toContainText("Hidden");
    await expect(root.locator('[data-project="LVR-A"] [data-kind="SALARY"]')).not.toContainText("₹");
    await review([360, 1280].includes(w) ? "payroll-hidden" : null);

    // The bill of the piling rig asks for its work once, and keeps it.
    await as("srinu.m");
    await page.goto("about:blank");
    await page.goto("/#/plant/hire-bill?project=NH44-B");
    const rent = page.locator(".rentDraft");
    await expect(rent).toBeVisible();
    await rent.getByLabel("Month").fill("2026-12");
    await expect(rent.locator(".rentCards article")).toHaveCount(1);
    const work = rent.getByLabel("Work (WBS) of the shifts that name none");
    if (await work.count()) {
      await work.selectOption("NH44-B.02");
      await noOverflow(page);
      await bigEnough(page);
      await page.screenshot({
        path: "audit-reports/fresh-ui/ERP-177/hire-work-" + w + ".png",
      });
      await button(rent, "Save draft").click();
    } else await rent.locator(".rentCards article button.primary").click();
    await expect(page.locator(".plantOps")).toContainText("NH44-B.02");

    await as("suresh.b");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const tab of ["", "machines", "batching-plant"]) {
        await open(tab);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(root.locator(".accCard").first()).toBeVisible();
        await expect(page.locator("h1")).toHaveText(
          say(language, "Payroll and plant in the books"),
        );
        await review(
          language === "te" && w === 360 ? "telugu-" + (tab || "payroll") : null,
        );
      }
    }
    // A Site Engineer has neither the page nor its figures.
    await as("kiran.j");
    for (const path of ["payroll", "machines", "batching-plant"])
      expect((await get(path)).status()).toBe(403);
  },
  480000,
);
