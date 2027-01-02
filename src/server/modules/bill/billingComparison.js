// What a contract is worth, what the plan says, and what is billed, certified and
// received: the one place that works it out. The two dashboards call it, and so do
// the billing portal, the back-to-back page and the reports of the step when they
// come. Every figure is read from the module that owns it and none is kept here.
// All of it is gross and without escalation. Received is the money of the bank.
import { homeFlag, homeView } from "../../../shared/billHome.js";
import { check } from "../eng/validators.js";
import { rows } from "../proj/provision.js";
import { partsOf, partWays } from "./billLines.js";
import { mulDiv, priced, shareOf, sum } from "./calc.js";
import { billingFigures, planMonths, planUpTo } from "./figures.js";
import { billProjects, billScope, dayOf } from "./service.js";
const one = (g, sql, ...args) => g.s.one(sql, g.s.c, g.projectId, ...args),
  all = (g, sql, ...args) => g.s.all(sql, g.s.c, g.projectId, ...args);
// A bill counts as billed when the client has it.
const sent = "('SUBMITTED','CERTIFIED')",
  ours = "('DRAFT','IN_APPROVAL','APPROVED')";
export const shareBp = (part, of) => (of ? mulDiv(part, 10000, of) : null);
// Within one per cent of the plan is on plan.
export function planWord(billedPaise, planPaise) {
  if (planPaise == null) return null;
  const away = billedPaise - planPaise;
  if (Math.abs(away) * 100 <= planPaise) return "ON_PLAN";
  return away > 0 ? "AHEAD" : "BEHIND";
}
// ---------- work done that the client does not have yet ----------
// Approved measurements and achieved stages that stand in no bill, or in a bill
// that is still with us. A stage counts only where the ledger of certified bills
// is split by stages: elsewhere nobody can say which stages it holds.
export function unbilledWork(g) {
  const entries = all(
      g,
      `SELECT e.id,e.reference,e.quantity_milli,e.rate_paise,e.measured_on FROM bill_mb_entries e
       LEFT JOIN bill_client_bill_items i ON i.id=e.item_id AND i.deleted_at IS NULL LEFT JOIN bill_bills b ON b.id=i.bill_id AND b.deleted_at IS NULL
       WHERE e.company_id=? AND e.project_id=? AND e.state='APPROVED' AND e.stage_id IS NULL AND e.deleted_at IS NULL AND (b.id IS NULL OR b.state NOT IN ${sent}) ORDER BY e.measured_on`,
    ),
    measured = entries.filter((e) => e.rate_paise),
    ledger = one(
      g,
      `SELECT coalesce(sum(b.amount_paise),0) paise,coalesce(sum((SELECT coalesce(sum(l.amount_paise),0) FROM bill_client_lines l WHERE l.bill_id=b.id AND l.deleted_at IS NULL)),0) split
       FROM bill_client_bills b WHERE b.company_id=? AND b.project_id=? AND b.kind<>'ESCALATION' AND b.deleted_at IS NULL`,
    ),
    known = ledger.paise === ledger.split,
    ways = partWays(g),
    // The stages of a part that is paid by its items only plan the progress.
    byStages = new Set(partsOf(g).filter((p) => ways.get(p.id) === "STAGE").map((p) => p.name)),
    stages = !known
      ? []
      : all(
          g,
          `SELECT s.*,(SELECT coalesce(sum(l.claimed_bp),0) FROM bill_client_lines l WHERE l.stage_id=s.id AND l.deleted_at IS NULL)
           +(SELECT coalesce(sum(i.stage_pct_claimed_bp),0) FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.stage_id=s.id AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state='SUBMITTED') claimed
           FROM proj_payment_stages s WHERE s.company_id=? AND s.project_id=? AND s.deleted_at IS NULL AND s.achieved_bp>0 AND s.amount_paise>0
            AND NOT EXISTS (SELECT 1 FROM proj_payment_stages x WHERE x.company_id=s.company_id AND x.project_id=s.project_id AND x.part=s.part AND x.parent_code=s.code AND x.deleted_at IS NULL)`,
        ).filter((s) => s.achieved_bp > s.claimed && byStages.has(s.part)),
    measuredPaise = measured.reduce(
      (n, e) => n + priced(e.quantity_milli, e.rate_paise),
      0,
    ),
    stagePaise = stages.reduce(
      (n, s) =>
        n + shareOf(s.amount_paise, s.achieved_bp) - shareOf(s.amount_paise, s.claimed),
      0,
    );
  return {
    amountPaise: measuredPaise + stagePaise,
    measuredPaise,
    stagePaise,
    entries: measured.length,
    stages: stages.length,
    // Measured and without a rate in the contract: it has no value here.
    unpriced: entries.length - measured.length,
    stagesKnown: known,
    oldestOn:
      [...measured.map((e) => e.measured_on), ...stages.map((s) => s.achieved_on)]
        .filter(Boolean)
        .sort()[0] ?? null,
  };
}
// ---------- held by a gate ----------
// Only the log of the gates says that a line is held, by what and why.
export const heldLines = (g) =>
  all(
    g,
    `SELECT l.id,l.gate,l.source_no AS sourceNo,l.reason,i.id AS itemId,i.item_code AS code,i.description,i.amount_paise AS amountPaise,b.id AS billId,b.reference
     FROM bill_gate_log l JOIN bill_client_bill_items i ON i.id=l.item_id AND i.held=1 AND i.deleted_at IS NULL JOIN bill_bills b ON b.id=l.bill_id AND b.deleted_at IS NULL
     WHERE l.company_id=? AND l.project_id=? AND l.action='HELD' AND l.state='OPEN' AND l.deleted_at IS NULL AND b.state IN ${ours}
     GROUP BY i.id ORDER BY b.reference,i.position`,
  );
// ---------- escalation and extra items, each on its own line ----------
function apart(g, f) {
  const waiting = one(
      g,
      "SELECT coalesce(sum(gross_paise),0) n FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND state='SUBMITTED' AND deleted_at IS NULL",
    ).n,
    extra = one(
      g,
      `SELECT coalesce(sum(CASE WHEN state='APPROVED' THEN coalesce(approved_paise,amount_paise) END),0) approved,coalesce(sum(CASE WHEN state='WITH_CLIENT' THEN amount_paise END),0) waiting
       FROM bill_extra_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL`,
    ),
    billed = one(
      g,
      `SELECT coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       WHERE i.company_id=? AND i.project_id=? AND i.item_kind='EXTRA' AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state IN ${sent}`,
    ).n;
  return {
    escalation: { certifiedPaise: f.escalationPaise, waitingPaise: waiting },
    // Their part of the bills is in the gross already, so it is only named.
    extra: {
      approvedPaise: extra.approved,
      waitingPaise: extra.waiting,
      billedPaise: billed,
    },
  };
}
// ---------- the parts of a contract ----------
function partRows(g, f) {
  const parts = rows(g.s, "proj_payment_parts", g.projectId),
    certified = new Map(
      all(
        g,
        `SELECT coalesce(l.part_id,p.id) part,sum(l.amount_paise) paise FROM bill_client_lines l JOIN bill_client_bills b ON b.id=l.bill_id AND b.kind<>'ESCALATION' AND b.deleted_at IS NULL
         LEFT JOIN proj_payment_stages s ON s.id=l.stage_id LEFT JOIN proj_payment_parts p ON p.company_id=l.company_id AND p.project_id=l.project_id AND p.name=s.part AND p.deleted_at IS NULL
         WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL GROUP BY 1`,
      ).map((r) => [r.part, r.paise]),
    ),
    waiting = new Map(
      all(
        g,
        `SELECT i.part_id part,sum(i.amount_paise) paise FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
         WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state='SUBMITTED' AND b.bill_kind_detail<>'ESCALATION' GROUP BY 1`,
      ).map((r) => [r.part, r.paise]),
    ),
    single = parts.length === 1,
    out = parts.map((p) => {
      const cert = single ? f.certifiedPaise : (certified.get(p.id) ?? 0),
        wait = single ? f.waiting.amountPaise : (waiting.get(p.id) ?? 0);
      return {
        id: p.id,
        name: p.name,
        salePaise: p.amount_paise,
        certifiedPaise: cert,
        billedPaise: cert + wait,
        balancePaise: p.amount_paise - cert - wait,
      };
    }),
    // A bill of before the ERP that names no part belongs to none of the rows.
    openPaise = f.billedPaise - sum(out, "billedPaise");
  return {
    rows: openPaise
      ? out.map((r) => ({ ...r, balancePaise: null }))
      : out,
    unsplitPaise: openPaise,
  };
}
export function projectComparison(g) {
  const f = billingFigures(g),
    contract = g.s.one(
      "SELECT id,contract_no FROM proj_contracts WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    );
  return {
    projectId: g.projectId,
    name: g.projects[0].name,
    contractId: contract?.id ?? null,
    contractNo: contract?.contract_no ?? null,
    ...wordsOf(f),
    ...apart(g, f),
    parts: partRows(g, f),
    unbilled: unbilledWork(g),
    held: heldLines(g),
    figures: f,
  };
}
const wordsOf = (f) => ({
  salePaise: f.salePaise,
  planPaise: f.planPaise,
  billedPaise: f.billedPaise,
  certifiedPaise: f.certifiedPaise,
  receivedPaise: f.receivedPaise,
  balancePaise: f.balancePaise,
  againstPlanPaise: f.againstPlanPaise,
  billedBp: shareBp(f.billedPaise, f.salePaise),
  certifiedBp: shareBp(f.certifiedPaise, f.salePaise),
  word: planWord(f.billedPaise, f.planPaise),
});
export function totalOf(list) {
  const add = (key) => sum(list, key),
    // One project without a plan leaves the sum of the plans without a meaning.
    planned = list.length > 0 && list.every((r) => r.planPaise !== null),
    billedPaise = add("billedPaise"),
    planPaise = planned ? add("planPaise") : null;
  return wordsOf({
    salePaise: add("salePaise"),
    planPaise,
    billedPaise,
    certifiedPaise: add("certifiedPaise"),
    receivedPaise: add("receivedPaise"),
    balancePaise: add("balancePaise"),
    againstPlanPaise: planned ? billedPaise - planPaise : null,
  });
}
// ---------- as it was on another day ----------
// The ledger holds the bills of before the ERP as one opening, so an earlier day
// is found by going back from today: what was certified, sent or received after
// that day is taken off. Before the first bill on record nobody can say.
function going(g) {
  const bills = all(
      g,
      "SELECT state,gross_paise,certified_paise,submitted_on,certified_on FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail<>'ESCALATION' AND state IN ('SUBMITTED','CERTIFIED') AND deleted_at IS NULL",
    ),
    money = all(
      g,
      "SELECT amount_paise,received_on FROM bill_receipts WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL",
    ),
    now = billingFigures(g),
    plan = planMonths(g),
    knownFrom = bills.map((b) => b.submitted_on).filter(Boolean).sort()[0] ?? null;
  return {
    bills,
    money,
    plan,
    knownFrom,
    at(day) {
      if (day !== g.day && (!knownFrom || day < knownFrom)) return null;
      const later = (key) => bills.filter((b) => b[key] && b[key] > day),
        certifiedPaise = now.certifiedPaise - sum(later("certified_on"), "certified_paise"),
        waitingPaise = sum(
          bills.filter(
            (b) =>
              b.submitted_on <= day &&
              (b.state === "SUBMITTED" || b.certified_on > day),
          ),
          "gross_paise",
        );
      return {
        planPaise: planUpTo(plan, day),
        certifiedPaise,
        billedPaise: certifiedPaise + waitingPaise,
        receivedPaise:
          now.receivedPaise -
          sum(money.filter((m) => m.received_on > day), "amount_paise"),
      };
    },
  };
}
const dayBefore = (day) =>
  new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
const keys = ["planPaise", "billedPaise", "certifiedPaise", "receivedPaise"];
function periodRow(g, from, to) {
  const history = going(g),
    end = history.at(to),
    start = from ? history.at(dayBefore(from)) : null,
    known = !!end && (!from || !!start),
    salePaise = g.projects[0].value_paise,
    f = Object.fromEntries(
      keys.map((k) => [
        k,
        !known || end[k] === null ? null : end[k] - (from ? (start[k] ?? 0) : 0),
      ]),
    );
  return {
    projectId: g.projectId,
    name: g.projects[0].name,
    knownFrom: history.knownFrom,
    known,
    salePaise,
    ...f,
    balancePaise: known ? salePaise - end.billedPaise : null,
    againstPlanPaise:
      known && f.planPaise !== null ? f.billedPaise - f.planPaise : null,
    word: known ? planWord(f.billedPaise, f.planPaise) : null,
  };
}
export function getComparison(deps, { actor, query: q = {} }) {
  const day = "Check the days",
    from = dayOf(q.from, day),
    to = dayOf(q.to, day),
    scopes = billProjects(deps, actor, q.projectId, homeView, homeFlag).map((p) =>
      billScope(deps, actor, p.code, homeView, homeFlag),
    ),
    today = scopes[0].day,
    until = to ?? today;
  check((!from || from <= until) && until <= today, 422, day);
  // Without days it is the whole contract up to today, with its parts.
  if (!from && until === today) {
    const list = scopes.map(projectComparison);
    return {
      day: today,
      from: null,
      to: today,
      rows: list.map(({ figures, ...r }) => ({
        ...r,
        heldPaise: sum(r.held),
        receivablePaise: figures.receivable.amountPaise,
        overduePaise: figures.overdue.amountPaise,
        receivable: figures.receivable.bills,
        retentionPaise: figures.retentionPaise,
        securityPaise: figures.securityPaise,
        withheldPaise: figures.withheldPaise,
        advanceOutstandingPaise: figures.advanceOutstandingPaise,
        securedOutstandingPaise: figures.securedOutstandingPaise,
      })),
      total: totalOf(list),
    };
  }
  const list = scopes.map((g) => periodRow(g, from, until)),
    known = list.every((r) => r.known);
  return {
    day: today,
    from: from ?? null,
    to: until,
    rows: list,
    total: known ? totalOf(list) : null,
  };
}
// ---------- the last twelve months ----------
const monthsUpTo = (day, count = 12) =>
  Array.from({ length: count }, (_, i) => {
    const d = new Date(day.slice(0, 7) + "-01T00:00:00Z");
    d.setUTCMonth(d.getUTCMonth() - (count - 1 - i));
    return d.toISOString().slice(0, 7);
  });
const lastDay = (month) => {
  const d = new Date(month + "-01T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + 1);
  return dayBefore(d.toISOString().slice(0, 10));
};
// By month and added up. A month before the first bill on record has its plan
// and no figures: nothing is drawn as zero that is not known.
export function monthRows(g) {
  const history = going(g),
    inMonth = (list, on, key, m) =>
      sum(list.filter((r) => r[on]?.startsWith(m)), key);
  return monthsUpTo(g.day).map((month) => {
    const now = month === g.day.slice(0, 7),
      end = now ? g.day : lastDay(month),
      then = history.at(end),
      known = !!history.knownFrom && end >= history.knownFrom;
    return {
      month,
      planPaise: history.plan.length
        ? inMonth(history.plan, "month", "billing_paise", month)
        : null,
      billedPaise: known ? inMonth(history.bills, "submitted_on", "gross_paise", month) : null,
      certifiedPaise: known ? inMonth(history.bills, "certified_on", "certified_paise", month) : null,
      receivedPaise: known ? inMonth(history.money, "received_on", "amount_paise", month) : null,
      planTotalPaise: planUpTo(history.plan, now ? g.day : dayAfter(end)),
      billedTotalPaise: known ? then.billedPaise : null,
    };
  });
}
const dayAfter = (day) =>
  new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
export const routes = [
  ["get", "/bill/billing-comparison", homeView, getComparison],
];
