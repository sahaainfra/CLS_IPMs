// Every deduction and recovery of a bill, filled in from its source. Nobody
// types an amount: a request that carries one is ignored. ERP-135 adds the
// materials at site, the interest and the page.
import { rows } from "../proj/provision.js";
import {
  advanceRecovery,
  net,
  securedAdvance,
  shareOf,
  sum,
  upToLimit,
} from "./calc.js";
import { ledgerKinds } from "../../../shared/bill.js";
// A bill reads what the bills before it took. One that came later does not count,
// also when the client certifies the older one after it.
const earlier = "id<>? AND (period_to<? OR period_to=? AND reference<?)",
  place = (g, id) => {
    const b = id && g.s.find("bill_bills", id);
    return b
      ? [b.id, b.period_to, b.period_to, b.reference]
      : ["", "9999-12-31", "9999-12-31", ""];
  };
// A bill that is on its way counts, so that two bills never take the same money.
const onItsWay = (g, id) =>
  g.s.all(
    `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND ${earlier} AND deleted_at IS NULL
     AND state IN ('IN_APPROVAL','APPROVED','SUBMITTED') ORDER BY period_to,reference`,
    g.s.c,
    g.projectId,
    ...place(g, id),
  );
const lineOf = (bill, kind) =>
  sum(JSON.parse(bill.deductions_json).filter((l) => l.kind === kind));
// Secured advance is paid and taken back from bill to bill, never in the ledger.
export const securedOutstanding = (g, states, billId = "") =>
  Math.max(
    0,
    g.s
      .all(
        `SELECT deductions_json FROM bill_bills WHERE company_id=? AND project_id=? AND ${earlier} AND deleted_at IS NULL
         AND state IN (SELECT value FROM json_each(?))`,
        g.s.c,
        g.projectId,
        ...place(g, billId),
        JSON.stringify(states),
      )
      .reduce(
        (n, b) => n + lineOf(b, "SECURED_PAID") - lineOf(b, "SECURED_RECOVERED"),
        0,
      ),
  );
// What the client holds or has taken back before this bill, by kind.
export function takenSoFar(g, billId) {
  const open = onItsWay(g, billId),
    work = open.filter((b) => b.bill_kind_detail !== "ESCALATION"),
    ledger = (kind) =>
      g.s.one(
        `SELECT coalesce(sum(d.amount_paise),0) n FROM bill_deductions d JOIN bill_client_bills b ON b.id=d.bill_id
         WHERE d.company_id=? AND d.project_id=? AND d.kind=? AND d.party_type='CLIENT' AND d.deleted_at IS NULL AND b.deleted_at IS NULL`,
        g.s.c,
        g.projectId,
        ledgerKinds[kind],
      ).n + sum(open.map((b) => ({ amountPaise: lineOf(b, kind) }))),
    certified = g.s.one(
      "SELECT coalesce(sum(amount_paise),0) n FROM bill_client_bills WHERE company_id=? AND project_id=? AND kind<>'ESCALATION' AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    ).n,
    advances = rows(g.s, "bill_advances", g.projectId).filter(
      (r) => r.activation_id && r.direction === "received",
    ),
    received = sum(advances, "amount_paise"),
    secured = securedOutstanding(
      g,
      ["IN_APPROVAL", "APPROVED", "SUBMITTED", "CERTIFIED"],
      billId,
    );
  return {
    billedPaise: certified + sum(work, "gross_paise"),
    retentionPaise: ledger("RETENTION"),
    securityPaise: ledger("SECURITY"),
    advancePaise: received,
    advanceOutstandingPaise:
      received -
      sum(advances, "recovered_paise") -
      sum(open.map((b) => ({ amountPaise: lineOf(b, "ADVANCE") }))),
    securedOutstandingPaise: secured,
    withheldIds: new Set(
      open.flatMap((b) =>
        JSON.parse(b.deductions_json)
          .filter((l) => l.kind === "WITHHELD")
          .map((l) => l.sourceId),
      ),
    ),
  };
}
// Milestone money that the client keeps back: a milestone with a share of the
// contract, late or missed on this day, and not withheld in a bill before.
export const lateMilestones = (g, on) =>
  g.s.all(
    `SELECT m.record_id AS id,r.reference AS code,r.title AS name,r.due_on AS dueOn,m.actual AS achievedOn,m.withheld_bp AS bp,m.withheld_paise AS amountPaise,m.release_rule AS refundRule
     FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id
     WHERE m.company_id=? AND m.project_id=? AND m.contractual=1 AND m.withheld_paise>0 AND m.deleted_at IS NULL AND r.deleted_at IS NULL
      AND r.progress_state<>'CLOSED' AND r.due_on<? AND (m.actual IS NULL OR m.actual>r.due_on)
      AND NOT EXISTS(SELECT 1 FROM bill_withheld w WHERE w.milestone_id=m.record_id AND w.deleted_at IS NULL)
     ORDER BY r.due_on`,
    g.s.c,
    g.projectId,
    on,
  );
// The lines of one bill. sign says what the line does to the net. `materials`
// (materials at site: quantityMilli, ratePaise) comes from Stores with ERP-135.
export function fillDeductions(
  g,
  { terms, opt },
  { id, grossPaise, kind, on, materials = [] },
) {
  if (!grossPaise) return { lines: [], netPaise: 0 };
  const before = takenSoFar(g, id),
    lines = [],
    add = (kind, sign, amountPaise, more = {}) =>
      amountPaise > 0 && lines.push({ kind, sign, amountPaise, ...more }),
    rate = (kind, sign, bp, on = true) =>
      on && bp && add(kind, sign, shareOf(grossPaise, bp), { bp, source: "TERMS" }),
    // Escalation carries its taxes, and no retention and no recovery.
    work = kind !== "ESCALATION";
  rate("GST", 1, terms.gstBp);
  if (work) {
    if (opt("secured_advance") && terms.securedBp)
      add("SECURED_PAID", 1, securedAdvance(materials, terms.securedBp), {
        bp: terms.securedBp,
        source: "STORES",
      });
    // What was paid goes back, also when the option was switched off meanwhile.
    add("SECURED_RECOVERED", -1, before.securedOutstandingPaise, {
      source: "EARLIER_BILLS",
    });
    add(
      "RETENTION",
      -1,
      upToLimit(
        grossPaise,
        terms.retentionBp ?? 0,
        terms.retentionLimitPaise,
        before.retentionPaise,
      ),
      { bp: terms.retentionBp, source: "TERMS" },
    );
    add(
      "SECURITY",
      -1,
      upToLimit(
        grossPaise,
        terms.securityBp ?? 0,
        terms.securityLimitPaise,
        before.securityPaise,
      ),
      { bp: terms.securityBp, source: "TERMS" },
    );
    if (terms.recovery)
      add(
        "ADVANCE",
        -1,
        advanceRecovery({
          ...terms.recovery,
          grossPaise,
          billedPaise: before.billedPaise,
          valuePaise: terms.valuePaise,
          advancePaise: before.advancePaise,
          outstandingPaise: before.advanceOutstandingPaise,
        }),
        {
          bp: terms.recovery.perBillBp,
          basePaise: before.advanceOutstandingPaise,
          source: "ADVANCES",
        },
      );
    if (opt("milestone_withheld"))
      for (const m of lateMilestones(g, on).filter(
        (m) => !before.withheldIds.has(m.id),
      ))
        add("WITHHELD", -1, m.amountPaise, {
          bp: m.bp,
          source: "MILESTONE",
          sourceId: m.id,
          sourceNo: m.code,
        });
  }
  rate("TDS", -1, terms.tdsBp, opt("tds"));
  rate("GST_TDS", -1, terms.gstTdsBp, opt("gst_tds"));
  rate("CESS", -1, terms.cessBp, opt("labour_cess"));
  return { lines, netPaise: net(grossPaise, lines) };
}
