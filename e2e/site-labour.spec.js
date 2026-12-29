import { test, expect } from "@playwright/test";
import {
  everySize,
  noOverflow,
  bigEnough,
  noCutText,
} from "./cls-page-helpers";
import { designD } from "./design-measures";
import { usePersonalServer } from "./personal-fixture";
import { projectSession } from "./two-projects-fixture";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
const clock = Date.parse("2026-12-18T06:30:00Z");
let code, data;
usePersonalServer(
  ({ db, config }) => {
    data = db;
    seedSiteLabourRows(db, config);
  },
  () => clock,
  (m) => {
    code = m.code ?? code;
  },
);
const pictures = "audit-reports/fresh-ui/ERP-094/";
async function review(page, w, name, full = true) {
  await page.evaluate(() => scrollTo(0, 0));
  for (const large of [true, false]) {
    await page
      .locator(".frame")
      .evaluate((e, b) => e.classList.toggle("comfortable", b), large);
    await noOverflow(page);
    await bigEnough(page);
    await noCutText(page);
    await designD(page, ".sitePage");
  }
  await page.screenshot({
    path: pictures + name + "-" + w + ".png",
    ...(full && {
      fullPage: true,
      style: "nav[aria-label=Main]{position:static!important}",
    }),
  });
}
const button = (root, name) => root.getByRole("button", { name, exact: true }),
  paper = (reference) =>
    data
      .prepare("SELECT * FROM site_daily_labour WHERE reference=?")
      .get(reference),
  speak = async (page, language) => {
    await page.evaluate(
      (l) =>
        fetch("/api/v1/iam/me/language", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ language: l }),
        }),
      language,
    );
    await page.reload();
  };
everySize(
  "Daily labour",
  async (page, w) => {
    const root = page.locator(".sitePage"),
      dialog = page.getByRole("dialog"),
      gang = (name) => root.locator('[data-gang="' + name + '"]');
    await page.clock.setFixedTime(clock);
    await projectSession(page, "ramesh.p", () => code);
    await page.goto("/#/site/labour?project=LVR-A");
    await expect(page.locator("h1")).toHaveText("Daily labour");
    const row = root.locator('.deskRow[data-ref="DLR-0034"]');
    await expect(row).toContainText("Our staff 9 · Our gang 14");
    await expect(row).toContainText("Subcontractors 58 / 80 · Short 22 (27.50 %)");
    await expect(row).toContainText("₹11,300.00");
    const month = root.locator("[data-month]");
    await expect(month.locator("[data-budget]")).toHaveAttribute(
      "data-budget",
      "Within budget",
    );
    await expect(month).toContainText("₹1,69,500.00");
    await expect(month.locator('[data-trade="Bar bender"]')).toContainText(
      "90.000",
    );
    await review(page, w, "list");
    await row.click();
    await expect(page.locator("h1")).toHaveText("DLR-0034");
    await expect(gang("Carpenter")).toContainText("₹900.00");
    await expect(root.locator('[data-total="gangs"]')).toContainText(
      "58 / 80",
    );
    await expect(root.locator('[data-total="gangs"]')).toContainText(
      "Short 22 (27.50 %)",
    );
    await expect(root.locator('[data-work="Slab 14 TMT"]')).toContainText(
      "6.000",
    );
    await expect(root.locator('[data-total="split"]')).toContainText("14.000");
    await expect(root.locator('[data-punch="Our staff"]')).toContainText("9");
    await expect(root).toContainText("Ramya D");
    await review(page, w, "paper");
    // The other project of the demo.
    await projectSession(page, "gopal.k", () => code);
    await page.goto("/#/site/labour?project=NH44-B");
    const piles = root.locator('.deskRow[data-ref="DLR-0035"]');
    await expect(piles).toContainText("22 / 24 · Short 2 (8.33 %)");
    // The engineer has no right to see the cost.
    await expect(root).not.toContainText("₹");
    // Today is not in: from there to the entry.
    await button(root.locator('[data-due="2026-12-18"]'), "Enter").click();
    await expect(page.locator("h1")).toHaveText("Enter labour");
    await gang("Bar bender").getByRole("button", { name: "Bar bender +" }).click();
    await gang("Bar bender").getByLabel("Bar bender", { exact: true }).fill("6");
    await gang("Bar bender")
      .getByLabel("Work · Bar bender")
      .selectOption({ label: "Pile cap P8: TMT fixing" });
    await expect(root.locator("[data-work]")).toContainText("needed 16");
    await expect(root.locator("[data-work]")).toContainText("Short");
    await expect(root.locator('[data-total="split"]')).toContainText("Adds up");
    await gang("Piling crew").getByLabel("Piling crew", { exact: true }).fill("26");
    await expect(gang("Piling crew")).toContainText("Excess");
    await review(page, w, "entry");
    // Divided between two works, with overtime.
    await gang("Bar bender").locator("summary").click();
    await gang("Bar bender")
      .getByLabel("Overtime hours · Bar bender", { exact: true })
      .fill("4");
    await button(gang("Bar bender"), "Divide between works").click();
    await gang("Bar bender")
      .getByLabel("Work · Bar bender")
      .nth(1)
      .selectOption("wbs:NH44-B.04.001");
    const parts = gang("Bar bender").locator(".labourPart");
    await parts.nth(0).getByLabel("Man-days · Bar bender", { exact: true }).fill("4");
    await expect(root.locator('[data-total="split"]')).toContainText(
      "Does not add up",
    );
    await parts.nth(1).getByLabel("Man-days · Bar bender", { exact: true }).fill("2");
    await expect(root.locator('[data-total="split"]')).toContainText("Adds up");
    await review(page, w, "entry-divided");
    await button(root, "Add hired labour").click();
    await dialog.getByLabel("Trade").fill("Welder");
    await dialog.getByLabel("Agreed rate for a day").fill("950");
    await dialog.getByLabel("Where the rate was agreed").fill("Note 21 of 16 Dec");
    await review(page, w, "hired", false);
    await button(dialog.locator("form"), "Close").click();
    await expect(dialog).toHaveCount(0);
  },
  300000,
);
// The day at the site: Kiran enters it on a phone without signal, it goes when
// the signal is back, Ramya sends it back once and then checks it, and a later
// correction takes its place.
test("The labour of a day without signal, its check and its correction", async ({
  page,
}) => {
  test.setTimeout(300000);
  if (page.viewportSize().width !== 390) return;
  const root = page.locator(".sitePage"),
    dialog = page.getByRole("dialog"),
    bar = page.locator(".phoneAction"),
    gang = (name) => root.locator('[data-gang="' + name + '"]'),
    today = () =>
      data
        .prepare(
          "SELECT * FROM site_daily_labour WHERE project_id='LVR-A' AND day='2026-12-18' ORDER BY reference",
        )
        .all();
  await page.clock.setFixedTime(clock);
  await projectSession(page, "kiran.j", () => code);
  await page.goto("/#/site/labour?project=LVR-A");
  await button(bar, "Enter labour").click();
  await expect(root.locator("[data-staff]")).toHaveAttribute("data-staff", "1");
  await page.context().setOffline(true);
  for (const [name, n, work] of [
    ["Bar bender", 6, "wbs:LVR-A.04.002"],
    ["Carpenter", 4, null],
  ]) {
    await gang(name).getByLabel(name, { exact: true }).fill(String(n));
    const list = gang(name).getByLabel("Work · " + name);
    if (work) await list.selectOption(work);
    else
      await list.selectOption({
        label: "Columns C1 to C24, level 12 Tower B: shuttering",
      });
  }
  // Nobody is present until he is counted: the empty trade stops the sending.
  await gang("Bar benders").getByLabel("Bar benders", { exact: true }).fill("26");
  await button(bar, "Send for check").click();
  await expect(root.getByRole("alert")).toContainText("0 where nobody came");
  await gang("Concrete gang")
    .getByLabel("Concrete gang", { exact: true })
    .fill("38");
  await expect(root.locator('[data-total="WOP-0001"]')).toContainText(
    "64 / 80",
  );
  await expect(root.locator('[data-total="WOP-0001"]')).toContainText(
    "Short 16 (20.00 %)",
  );
  await review(page, 390, "entry-day");
  await button(bar, "Send for check").click();
  await expect(root.locator(".siteQueue")).toContainText("Waiting to send");
  expect(today()).toHaveLength(0);
  await review(page, 390, "waiting");
  await page.context().setOffline(false);
  await expect(root.locator(".siteQueue")).toHaveCount(0, { timeout: 30000 });
  await expect.poll(() => today().length).toBe(1);
  // The page shows it without a new start.
  await expect(root.locator(".deskRow").first()).toContainText("18 Dec 2026");
  const { reference, id, entered_offline, state } = today()[0];
  expect([entered_offline, state]).toEqual([1, "SUBMITTED"]);
  // The Construction Manager finds it under Waiting check.
  await projectSession(page, "ramya.d", () => code);
  await page.goto("/#/site/labour?project=LVR-A");
  await root.locator('[data-filter="check"]').click();
  await root.locator('.deskRow[data-ref="' + reference + '"]').click();
  await expect(root).toContainText("Without signal");
  await expect(root.locator('[data-gang="Carpenter"]')).toContainText(
    "needed 8",
  );
  await expect(root.locator('[data-gang="Carpenter"]')).toContainText(
    "Short 4 (50.00 %)",
  );
  // Her role has no right to see the cost, so not even its name stands there.
  await expect(root).not.toContainText("Our labour cost");
  await review(page, 390, "check");
  const act = async (body) => {
    const answer = await page.evaluate(
      async ([docId, sent]) => {
        const send = (path, options) =>
            fetch("/api/v1/" + path, options).then((r) => r.json()),
          { data: p } = await send(
            "workflow/protocol?docType=SITE_DAILY_LABOUR&docId=" + docId,
          );
        return send("workflow/tasks/" + p.taskId + "/act", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify(sent),
        });
      },
      [id, body],
    );
    expect(answer.error, JSON.stringify(answer)).toBeUndefined();
  };
  await act({ action: "return", comment: "Count the helpers too" });
  await projectSession(page, "kiran.j", () => code);
  await page.goto("/#/site/labour?project=LVR-A&id=" + id);
  await expect(root).toContainText("Count the helpers too");
  await button(bar, "Change").click();
  await expect(gang("Bar bender").getByLabel("Bar bender", { exact: true })).toHaveValue("6");
  await button(root, "Add gang").click();
  await dialog.getByLabel("Trade").selectOption({ label: "Helper · Unskilled" });
  await button(dialog, "Add").click();
  await gang("Helper").getByLabel("Helper", { exact: true }).fill("4");
  await gang("Helper").getByLabel("Work · Helper").selectOption("wbs:LVR-A.03.004");
  await button(bar, "Send for check").click();
  await expect(page.locator("h1")).toHaveText(reference);
  await expect(root).toContainText("Waiting check");
  await projectSession(page, "ramya.d", () => code);
  await page.goto("/#/site/labour?project=LVR-A&id=" + id);
  await expect(page.locator("h1")).toHaveText(reference);
  await act({ action: "approve" });
  expect(paper(reference).amount_paise).toBe(1130000);
  // Approved: nothing changes in it. The correction is a new entry.
  await projectSession(page, "kiran.j", () => code);
  await page.goto("/#/site/labour?project=LVR-A&id=" + id);
  await button(bar, "Correct in a new entry").click();
  await dialog.getByLabel("Reason").fill("One carpenter left at noon");
  await review(page, 390, "correct", false);
  await button(dialog, "Make the correction").click();
  await expect(page.locator("h1")).toContainText("Change DLR-");
  await gang("Carpenter").getByLabel("Carpenter", { exact: true }).fill("3");
  await button(bar, "Send for check").click();
  await expect(root).toContainText("One carpenter left at noon");
  expect(today()).toHaveLength(2);
  await review(page, 390, "correction");
  for (const [language, words] of [
    ["te", "రోజు లేబర్"],
    ["hi", "रोज़ की लेबर"],
    ["en", "Daily labour"],
  ]) {
    await page.goto("/#/site/labour?project=LVR-A");
    await speak(page, language);
    await expect(page.locator("h1")).toHaveText(words);
    if (language === "en") break;
    await review(page, 390, "list-" + language);
    await page.goto("/#/site/labour?project=LVR-A&q=2026-12-16");
    await expect(root.locator("[data-staff]")).toBeVisible();
    await review(page, 390, "entry-" + language);
  }
});
