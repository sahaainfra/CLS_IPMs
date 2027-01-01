import { expect } from "@playwright/test";
import { cash } from "../src/shared/rupees.js";
import { say } from "../src/shared/words/say.js";
import { seedCentres } from "../seeds/demo/centres.js";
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
// The centres of the demo: the tree of both projects, the excavator that earned
// its hire of November, the head office cost of November shared by the rule of
// the CFO, and a cost that moved from Lakeview to the bridge.
const clock = Date.parse("2026-12-18T06:10:00Z");
let code;
const sessions = new Map();
usePersonalServer(
  ({ db, config }) => {
    seedPostings(db, config);
    seedCentres(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const button = (root, name) => root.getByRole("button", { name, exact: true });
everySize(
  "Cost and profit centres",
  async (page, w) => {
    const root = page.locator(".centrePage"),
      dialog = page.getByRole("dialog"),
      wide = w >= 1100,
      phone = w < 700;
    await page.clock.setFixedTime(clock);
    async function review(name, full = true) {
      for (const large of [true, false]) {
        await page
          .locator(".frame")
          .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
        await noOverflow(page);
        await bigEnough(page);
        // The bar of a phone stands over the page. Its own words are checked, and
        // those behind it, each at their place.
        const still = await page.addStyleTag({
          content: ".centrePage .phoneAction,dialog .phoneAction{position:static!important}",
        });
        await noCutText(page);
        await still.evaluate((e) => e.remove());
        await designD(page);
      }
      if (full) await page.evaluate(() => scrollTo(0, 0));
      if (name)
        await page.screenshot({
          path: "audit-reports/fresh-ui/ERP-163/" + name + "-" + w + ".png",
          ...(full && {
            fullPage: true,
            style:
              "nav[aria-label=Main],.phoneAction{position:static!important}",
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
    const get = (path) => page.request.get("/api/v1/fin/" + path),
      read = async (path) => (await (await get(path)).json()).data,
      open = async (path) => {
        await page.goto("about:blank");
        await page.goto("/#/finance/" + path);
        await expect(root).toBeVisible();
      };

    // The tree, each figure from the server.
    await as("suresh.b");
    const tree = await read("cost-centres?projectId=all&month=2026-12");
    await open("cost-centres");
    for (const p of tree.rows) {
      const card = root.locator('[data-centre="' + p.id + '"]');
      await expect(card).toBeVisible();
      await expect(card).toContainText(cash(p.monthBudgetPaise));
      if (wide)
        await expect(card.locator("[data-sum]")).toContainText(
          cash(p.monthPaise),
        );
    }
    await expect(root.locator('[data-centre="HO"]')).toContainText("Accounts");
    await review("tree");
    // A work opens its cost codes.
    const lake = tree.rows[0],
      work = lake.works.find((x) => x.code && x.codes.length),
      row = root.locator('[data-centre="LVR-A"] [data-row="' + work.code + '"]');
    await row.getByRole("button").click();
    const first = work.codes[0],
      line = root.locator(
        '[data-centre="LVR-A"] [data-code="' + first.code + '"]',
      );
    await expect(line.first()).toContainText(cash(first.budgetPaise));
    await review(w === 390 ? null : "work");

    // The statement of a project equals its line among the profit centres.
    const year = "from=2026-04-01&to=2026-12-18",
      st = await read("centres/LVR-A/statement?" + year);
    await button(root.locator('[data-centre="LVR-A"]'), "Statement of the centre").click();
    const page1 = page.locator('[data-statement="LVR-A"]');
    await expect(page1.locator('[data-figure="Revenue"] dd')).toHaveText(
      cash(st.revenuePaise),
    );
    await expect(
      page1.locator('[data-figure="Share of the head office"] dd'),
    ).toHaveText(cash(st.sharePaise));
    await expect(page1.locator('[data-figure="Result"] dd')).toHaveText(
      cash(st.resultPaise),
    );
    await review("statement");

    await open("profit-centres");
    const profit = await read("profit-centres?projectId=all&" + year),
      machine = profit.machines.find((r) => r.code === "EXC-00004");
    expect(machine.revenuePaise).toBe(38000000);
    const mine = root.locator('[data-centre="EQ.EXC-00004"]');
    await expect(mine).toContainText(cash(machine.revenuePaise));
    await expect(mine).toContainText(cash(machine.resultPaise));
    await expect(mine).toContainText(machine.resultPaise < 0 ? "Loss" : "Profit");
    await expect(root.locator('[data-centre="LVR-A"]')).toContainText(
      cash(st.resultPaise),
    );
    await review("profit");
    await mine.getByRole("button").first().click();
    await expect(root.locator('[data-month="2026-11"]')).toContainText(
      cash(19200000),
    );
    await expect(root.locator('[data-month="2026-09"]')).toContainText(
      "Not charged",
    );
    await review("machine");

    // The head office cost of November, by the rule of the CFO.
    await open("overheads");
    const run = root.locator('[data-run="2026-11"]');
    await expect(run.locator("[data-total]")).toHaveText(cash(1246000000));
    await expect(run).toContainText("Approved by the CFO, Suresh B, 05 Dec 2026".replace("05", "5"));
    const shares = (await read("overheads/runs")).rows[0].shares;
    expect(shares.reduce((n, x) => n + x.paise, 0)).toBe(1246000000);
    for (const x of shares) {
      await expect(run.locator('[data-share="' + x.project + '"]')).toContainText(
        cash(x.paise),
      );
      await expect(run.locator('[data-share="' + x.project + '"]')).toContainText(
        x.journal,
      );
    }
    await review("overheads");

    // Between the projects: the clearing is zero.
    await as("naveen.k");
    await open("cost-centres?q=moves");
    await expect(root.locator("[data-clearing]")).toContainText(
      "Zero, as it must be",
    );
    await expect(root.locator("[data-transfer]")).not.toHaveCount(0);
    await review("moves");
    await root.locator('[data-transfer="IPT/26-27/0001"]').getByRole("button").click();
    await expect(dialog).toContainText(cash(9000000));
    await expect(dialog).toContainText("Suresh B");
    await review(phone || w === 1280 ? "move" : null, false);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    if (phone) await expect(button(root, "Move a cost")).toHaveCount(0);
    else {
      await button(root, "Move a cost").click();
      const pick = (name) =>
        dialog.getByRole("combobox", { name, exact: true });
      await pick("From").selectOption("LVR-A");
      await pick("To").selectOption("NH44-B");
      await pick("Work that gives").selectOption("LVR-A.01");
      await pick("Work that takes").selectOption("NH44-B.04.001");
      await pick("Cost code").selectOption("SOH-STAFF");
      await dialog.getByLabel("Who worked there").fill("One foreman");
      await dialog.getByLabel("Amount (₹)").fill(String(1000 + w));
      await dialog
        .getByLabel("Reason")
        .fill("Worked on the bridge for three days");
      await review("move-form", false);
      await button(dialog, "Send for approval").click();
      await expect(dialog).toHaveCount(0);
      await expect(root).toContainText(cash((1000 + w) * 100));
    }

    // The Project Manager sees one line of the own project and no head office.
    await as("ramesh.p");
    await open("overheads");
    await expect(root.locator("[data-share]")).toHaveCount(1);
    await expect(root.locator("[data-total]")).toHaveCount(0);
    await review(phone ? "overheads-pm" : null);
    await open("cost-centres");
    await expect(root.locator('[data-centre="LVR-A"]')).toBeVisible();
    await expect(root.locator('[data-centre="HO"]')).toHaveCount(0);
    expect((await get("centres/HO/statement")).status()).toBe(403);
    expect((await get("centres/NH44-B/statement")).status()).toBe(403);

    await as("suresh.b");
    for (const language of ["te", "hi", "en"]) {
      const res = await page.request.put("/api/v1/iam/me/language", {
        headers: { "Idempotency-Key": crypto.randomUUID() },
        data: { language },
      });
      expect(res.ok()).toBeTruthy();
      for (const [path, title] of [
        ["cost-centres", "Cost centres"],
        ["cost-centres?q=moves", "Cost centres"],
        ["profit-centres", "Profit centres"],
        ["profit-centres?id=EQ.EXC-00004", null],
        ["profit-centres?id=LVR-A", null],
        ["overheads", "Head office cost"],
      ]) {
        await open(path);
        await expect(page.locator("html")).toHaveAttribute("lang", language);
        await expect(root.locator(".accCard").first()).toBeVisible();
        if (title)
          await expect(page.locator("h1")).toHaveText(say(language, title));
        await review(
          language === "te" && ["cost-centres", "overheads"].includes(path)
            ? "telugu-" + path
            : null,
        );
      }
    }
    // A Site Engineer has neither the pages nor their figures.
    await as("kiran.j");
    for (const path of ["cost-centres", "profit-centres", "overheads/runs"])
      expect((await get(path)).status()).toBe(403);
  },
  480000,
);
