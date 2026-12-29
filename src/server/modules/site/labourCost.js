// The money of the daily labour: which budget line pays for a gang, the parts of
// the cost, its posting after the approval and its reversal by a correction.
import { labourType, paidLabour } from "../../../shared/site.js";
import { emit } from "../../platform/events/index.js";
import { current, effective } from "../bud/service.js";
import { optionOf } from "./options.js";
// The budget line that pays for a gang: the only labour line of its WBS code and
// cost code, or none when that is not clear.
function budgetLine(g, wbsCode, costCode) {
  const budget = current(g),
    found = budget
      ? effective(g, budget).filter(
          (l) =>
            l.wbs_code === wbsCode &&
            l.cost_code === costCode &&
            l.category === "LABOUR",
        )
      : [];
  return found.length === 1 ? found[0].id : null;
}
const costCode = (l) =>
  l.category === "HIRED"
    ? "LAB-CON"
    : /^un-?skilled$/i.test(l.skill ?? "")
      ? "LAB-UNS"
      : "LAB-SKL";
// Our own cost by WBS code and cost code. The parts of a line share its amount
// to the last paisa. A subcontractor's gang is not in here.
export function costParts(rows) {
  const parts = new Map();
  for (const l of rows.filter((x) => paidLabour.includes(x.category))) {
    let days = 0,
      given = 0;
    for (const p of JSON.parse(l.split_json)) {
      days += p.manDaysMilli;
      const upTo = l.man_days_milli
          ? Math.round((l.amount_paise * days) / l.man_days_milli)
          : 0,
        key = p.wbsCode + " " + costCode(l),
        part = parts.get(key) ?? {
          wbsCode: p.wbsCode,
          costCode: costCode(l),
          manDaysMilli: 0,
          amountPaise: 0,
          trades: [],
        };
      part.manDaysMilli += p.manDaysMilli;
      part.amountPaise += upTo - given;
      part.trades.push({
        trade: l.trade,
        manDaysMilli: p.manDaysMilli,
        ratePaise: l.rate_paise,
      });
      given = upTo;
      parts.set(key, part);
    }
  }
  return [...parts.values()].filter((p) => p.amountPaise);
}
const eventOf = (row, p) =>
  ["site-labour", row.id, p.wbsCode, p.costCode].join(":");
const post = (g, row, p, more) =>
  emit(g.deps, g.actor, "site.post.labour_cost", {
    projectId: g.projectId,
    docId: row.id,
    docNo: row.reference,
    ...p,
    // One for each document and part: the budget never counts it twice.
    eventId: eventOf(row, p),
    docType: labourType,
    docOn: row.day,
    postingDate: row.day,
    budgetLine: budgetLine(g, p.wbsCode, p.costCode),
    costHead: "LABOUR",
    ...more,
  });
export function postCost(g, row, lines) {
  if (optionOf(g.s, g.projectId, "site.opt.labour_cost_posting"))
    for (const p of costParts(lines)) post(g, row, p);
}
// Takes back what was posted, and only that: a paper that was approved while the
// option was off has nothing to give back.
export function reverseCost(g, row, lines) {
  for (const p of costParts(lines)) {
    const reverses = eventOf(row, p);
    if (
      g.s.one(
        "SELECT 1 FROM bud_cost_entries WHERE company_id=? AND event_id=? AND deleted_at IS NULL",
        g.s.c,
        reverses,
      )
    )
      post(g, row, p, {
        amountPaise: -p.amountPaise,
        manDaysMilli: -p.manDaysMilli,
        eventId: reverses + ":reversed",
        reverses,
      });
  }
}
