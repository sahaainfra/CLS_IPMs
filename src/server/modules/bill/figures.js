// The figures of client billing for one project, counted once here. ERP-131 puts
// them on the dashboard, and the portal, the reports and the checks of the step
// read the same function. Money of a contract is without GST unless it says net.
import { billingRows } from "../bud/phasing.js";
import { current } from "../bud/service.js";
import { rows } from "../proj/provision.js";
import { sum } from "./calc.js";
import { securedOutstanding } from "./deductions.js";
import { daysAfter } from "./followups.js";
import { openBills } from "./receipts.js";
const one = (g, sql, ...args) => g.s.one(sql, g.s.c, g.projectId, ...args),
  all = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
// The billing in of the budget in force (Step 12) up to the end of last month;
// null where it has no plan. The plan is read here, never copied.
export const planMonths = (g) => {
  const budget = current(g);
  return budget ? billingRows(g, budget) : [];
};
export const planUpTo = (months, day) =>
  months.length
    ? sum(months.filter((m) => m.month < day.slice(0, 7)), "billing_paise")
    : null;
export const billingPlan = (g) => planUpTo(planMonths(g), g.day);
// Guarantees that end before the work or the defect period is over (Step 11),
// or within 60 days.
export function guaranteesToAct(g) {
  const { end_date: completion } = g.projects[0],
    soon = new Date(Date.parse(g.day) + 60 * 86400000).toISOString().slice(0, 10);
  return rows(g.s, "proj_guarantees", g.projectId)
    .filter((x) => x.valid_to)
    .map((x) => ({
      id: x.id,
      number: x.number,
      kind: x.kind,
      amountPaise: x.amount_paise,
      validTo: x.valid_to,
      word:
        x.kind === "PERFORMANCE" && x.valid_to < completion
          ? "EXTENSION_NEEDED"
          : x.valid_to <= soon
            ? "EXPIRING"
            : "VALID",
    }))
    .filter((x) => x.word !== "VALID");
}
export function billingFigures(g) {
  const month = g.day.slice(0, 7),
    salePaise = g.projects[0].value_paise,
    ledger = one(
      g,
      "SELECT coalesce(sum(CASE WHEN kind='ESCALATION' THEN 0 ELSE amount_paise END),0) work,coalesce(sum(CASE WHEN kind='ESCALATION' THEN amount_paise ELSE 0 END),0) escalation FROM bill_client_bills WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    ),
    waiting = all(
      g,
      "SELECT id,reference,gross_paise AS grossPaise,bill_kind_detail AS kind,client_state AS clientState,certification_due_on AS dueOn FROM bill_bills WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND deleted_at IS NULL ORDER BY certification_due_on,reference",
    ),
    work = waiting.filter((b) => b.kind !== "ESCALATION"),
    planPaise = billingPlan(g),
    billedPaise = ledger.work + sum(work, "grossPaise"),
    open = openBills(g).map((b) => ({
      id: b.id,
      reference: b.reference,
      amountPaise: b.openPaise,
      dueOn: b.dueOn,
      daysLate: Math.max(0, daysAfter(g.day, b.dueOn)),
      // Money came, and less than the certified net, with no reason given.
      short: b.receivedPaise > 0,
    })),
    late = open.filter((b) => b.daysLate),
    held = one(
      g,
      `SELECT count(*) count,coalesce(sum(i.amount_paise),0) amountPaise FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       WHERE i.company_id=? AND i.project_id=? AND i.held=1 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED')`,
    ),
    // What the client has in hand by certified bills; the ledger of Step 11.
    kept = (kind) =>
      one(
        g,
        "SELECT coalesce(sum(amount_paise),0) n FROM bill_deductions WHERE company_id=? AND project_id=? AND kind=? AND party_type='CLIENT' AND deleted_at IS NULL",
        kind,
      ).n,
    advances = rows(g.s, "bill_advances", g.projectId).filter(
      (r) => r.activation_id && r.direction === "received",
    );
  return {
    projectId: g.projectId,
    day: g.day,
    salePaise,
    planPaise,
    billedPaise,
    againstPlanPaise: planPaise === null ? null : billedPaise - planPaise,
    certifiedPaise: ledger.work,
    escalationPaise: ledger.escalation,
    receivedPaise: one(
      g,
      "SELECT coalesce(sum(amount_paise),0) n FROM fin_receipts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    ).n,
    balancePaise: salePaise - billedPaise,
    waiting: {
      count: work.length,
      amountPaise: sum(work, "grossPaise"),
      bills: work,
    },
    receivable: { amountPaise: sum(open), bills: open },
    overdue: {
      amountPaise: sum(late),
      days: Math.max(0, ...late.map((b) => b.daysLate)),
    },
    receivedThisMonthPaise: one(
      g,
      "SELECT coalesce(sum(amount_paise),0) n FROM bill_receipts WHERE company_id=? AND project_id=? AND state='APPROVED' AND substr(received_on,1,7)=? AND deleted_at IS NULL",
      month,
    ).n,
    held,
    retentionPaise: kept("Retention"),
    securityPaise: kept("Security deposit"),
    withheldPaise: one(
      g,
      "SELECT coalesce(sum(amount_paise),0) n FROM bill_withheld WHERE company_id=? AND project_id=? AND state IN ('WITHHELD','REFUND_ASKED') AND deleted_at IS NULL",
    ).n,
    advanceOutstandingPaise:
      sum(advances, "amount_paise") - sum(advances, "recovered_paise"),
    securedOutstandingPaise: securedOutstanding(g, ["CERTIFIED"]),
    guarantees: guaranteesToAct(g),
  };
}
