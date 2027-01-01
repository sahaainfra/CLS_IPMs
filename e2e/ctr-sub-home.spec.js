import { say } from "../src/shared/words/say.js";
import { expect, test } from "@playwright/test";
import { everySize } from "./cls-page-helpers";
import { projectSession } from "./two-projects-fixture";
import { usePersonalServer } from "./personal-fixture";
import { inTelugu, review } from "./fin-review";
import { subcontractRows } from "../tests/helpers/subcontractRows.js";
let code;
const sessions = {};
test.use({ actionTimeout: 15000 });
// The papers that later prompts put into the demo.
usePersonalServer(
  ({ db }) => {
    const { s, placed, itemsOf, newOrder, billed } = subcontractRows(db),
      lvr = placed("WOP-0001"),
      nh = placed("WOP-0002"),
      line = (wbs, name) =>
        db
          .prepare(
            "SELECT l.* FROM bud_lines l JOIN bud_documents b ON b.id=l.budget_id WHERE b.kind='BUDGET' AND b.state='APPROVED' AND l.wbs_code=? AND l.resource=?",
          )
          .get(wbs, name);
    // The work-order seed now supplies the blocked chasing order.
    const chasing = placed("WO-0006");
    expect(chasing.project_id).toBe(lvr.project_id);
    expect(itemsOf(chasing)[0]).toMatchObject({
      wbs_code: "LVR-A.06.003",
      amount_paise: 24000000,
      description: "Chasing and making good for conduits in RCC walls",
    });
    // What the first revision of the piling adds.
    newOrder(nh, "WO-0004", [
      {
        wbs_code: "NH44-B.03.002",
        budget_line_id: line(
          "NH44-B.03.002",
          "Bored piling, cages and concrete by us",
        ).id,
        description: "Two more piles",
        amount_paise: 86400000,
      },
    ]);
    billed(
      nh,
      "SRA-0002",
      [
        {
          work_order_item_id: itemsOf(nh)[0].id,
          quantity_milli: 100000,
          amount_paise: 118020000,
        },
      ],
      {
        net_paise: 114420000,
        due_on: "2027-01-16",
        hold_words: "bank change being checked",
      },
    );
    // The draft of NCR-0019 went to the subcontractor and came back disputed.
    s.save("ctr_debit_notes", {
      project_id: "LVR-A",
      reference: "SDN-0003",
      work_order_id: lvr.id,
      kind: "REPAIR",
      day: "2026-12-14",
      words: "the beam B14 repair",
      amount_paise: 1860000,
      state: "SENT",
      answer: "DISPUTED",
      answer_words: "Concrete came stiff from your plant",
      answered_at: "2026-12-16T05:00:00.000Z",
    }, db.prepare("SELECT * FROM ctr_debit_notes WHERE reference='SDN-0003'").get());
  },
  undefined,
  (m) => (code = m.code),
);
const home = ".subHome",
  page2 = ".subPage",
  path = "/#/ctr/sub?project=all",
  compare = "/#/ctr/sub/budget?project=all";
everySize("Subcontracts dashboard", async (page, w) => {
  const as = async (who, to) => {
    await page.goto("about:blank");
    await page.context().clearCookies();
    if (sessions[who]) await page.context().addCookies(sessions[who]);
    else {
      await projectSession(page, who, () => code);
      sessions[who] = await page.context().cookies();
    }
    await page.goto(to);
    await page.reload();
  };
  const shot = (name) =>
    page.screenshot({
      path: "audit-reports/fresh-ui/17-subcontracts/" + name + "-" + w + ".png",
      fullPage: true,
    });
  await as("mahesh.r", "/#/contracts?project=all");
  await expect(page.locator(".subHome .setupHome")).toBeVisible();
  await page.goto(path);
  const m = page.locator(home),
    tiles = m.locator(".setupHome > .stats > button");
  await expect(tiles).toHaveCount(w < 768 ? 4 : 15);
  await expect(tiles.filter({ hasText: "Budget used" })).toContainText("%");
  if (w >= 768) {
    await expect(tiles.filter({ hasText: "Committed" })).toContainText(
      "₹77,09,400.00",
    );
    await expect(tiles.filter({ hasText: "Labour shortfall" })).toContainText(
      "Comes with labour on site",
    );
  }
  const decide = m.locator(".subDecisions");
  await expect(decide).toContainText(
    "SDN-0003 Bhavani Constructions disputes ₹18,600.00 for the beam B14 repair: “Concrete came stiff from your plant”. Decide.",
  );
  await expect(decide).toContainText("₹11,44,200.00 approved, due 16 Jan 2027");
  await expect(decide).toContainText("SRA-0002");
  const card = m.locator(".subBudgets");
  await expect(card).toContainText("Lakeview Residency");
  await expect(card).toContainText("Not in the approved budget");
  await shot("sub-home");
  await review(page, w, "", home);
  for (const chip of ["Disputed", "On hold", "Blocked"])
    await expect(
      m.locator(".chips button").filter({ hasText: chip }).first(),
    ).toContainText("1");
  await m
    .locator(".chips button")
    .filter({ hasText: "Blocked" })
    .first()
    .click();
  await expect(m.locator(".worklist")).toContainText("WO-0006");
  await expect(m.locator(".worklist")).not.toContainText("SRA-0002");
  // The full comparison.
  await page.goto(path);
  await m.getByRole("button", { name: "Open the full comparison" }).click();
  const b = page.locator(page2),
    row = (text) => b.locator(".treeRow").filter({ hasText: text });
  await expect(row("NH44-B.03.002").filter({ hasText: "Bored" })).toContainText(
    "Close to budget",
  );
  await expect(row("Chasing and making good")).toContainText(
    "Not in the approved budget",
  );
  await review(page, w, "", page2);
  await shot("sub-budget");
  const total = async () => {
    if (w < 768) {
      const last = b.locator(".treeRow").last();
      await last.getByRole("button").click();
      const facts = b.locator("dl.facts").last();
      await expect(facts).toContainText("Work order value");
      const words = await facts.innerText();
      await last.getByRole("button").click();
      return words;
    }
    return b.locator(".treeRow").last().innerText();
  };
  const first = await total();
  for (const way of ["By work order", "By subcontractor", "By WBS"]) {
    await b.getByRole("button", { name: way, exact: true }).click();
    await expect(
      b.getByRole("button", { name: way, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    if (way === "By work order")
      await expect(row("WO-0006")).toContainText("Not in the approved budget");
    if (way === "By subcontractor")
      await expect(row("Bhavani Constructions")).toHaveCount(1);
    expect(await total()).toBe(first);
  }
  await b.getByRole("button", { name: "By work order", exact: true }).click();
  await row("WOP-0001").getByRole("button").click();
  if (w < 768)
    await b.locator("dl.facts").getByRole("button", { name: "Open" }).click();
  await expect(page).toHaveURL(/opening-work-orders/);
  await expect(page.locator(page2)).toContainText("₹2,10,96,800.00");
  if (w === 390 || w === 1280) {
    await inTelugu(page);
    await page.goto(path);
    await page.reload();
    await expect(m.locator(".subBudgets")).toContainText(say("te", "Budget"));
    await review(page, w, "", home);
    await shot("sub-home-te");
    await page.goto(compare);
    await page.reload();
    await expect(b.locator(".treeRow").first()).toBeVisible();
    await review(page, w, "", page2);
    await shot("sub-budget-te");
    await page.unroute("**/api/v1/auth/me");
  }
  // Quantities and words for the Site Engineer.
  await as("kiran.j", path);
  await expect(tiles.first()).toBeVisible();
  await expect(m).not.toContainText("₹");
  await page.goto("/#/ctr/sub/budget?project=LVR-A");
  await page.reload();
  await expect(row("LVR-A.04.002")).toContainText("Close to budget");
  await expect(b).not.toContainText("₹");
});
