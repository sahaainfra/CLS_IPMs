// Every deduction and recovery of a bill, filled in from its source (ERP-130, ERP-135).
// Nobody types an amount: a request that carries one is ignored. A line keeps the figures
// that it was worked out from, so that its working can be read (workingOf in
// shared/billDeductions.js); calc.js has the arithmetic, and nothing else may have it.
import { partnerOf } from "../fin/posting/parts.js";
import { registrationOf } from "../inv/transferGst.js";
import { rows } from "../proj/provision.js";
import {
  advanceRecovery,
  inBand,
  interestFor,
  net,
  securedAdvance,
  shareOf,
  sum,
  upToLimit,
} from "./calc.js";
import { ledgerKinds } from "../../../shared/bill.js";
import { daysAfter } from "./followups.js";
import { materialsAtSite } from "./materialsAtSite.js";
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
export const receivedAdvances = (g) =>
  rows(g.s, "bill_advances", g.projectId).filter((r) => r.activation_id && r.direction === "received");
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
    advances = receivedAdvances(g),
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
    withheldIds: idsIn(open, "WITHHELD"),
    refundIds: idsIn(open, "WITHHELD_REFUND"),
  };
}
const idsIn = (bills, kind) =>
  new Set(
    bills.flatMap((b) =>
      JSON.parse(b.deductions_json)
        .filter((l) => l.kind === kind)
        .map((l) => l.sourceId),
    ),
  );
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
// The work is complete when no milestone of the contract is open, and in time when the last
// one was achieved by the last day of the contract. Payment stages are milestones too, with
// the same last day. An approved extension of time moves that day (Step 11).
export function completion(g) {
  const all = `FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id
     WHERE m.company_id=? AND m.project_id=? AND m.contractual=1 AND m.deleted_at IS NULL AND r.deleted_at IS NULL`,
    sum = g.s.one(`SELECT max(r.due_on) dueOn,max(m.actual) achievedOn,count(*) n,sum(m.actual IS NULL) open ${all}`, g.s.c, g.projectId);
  if (!sum.n) return null;
  const last = g.s.one(
      `SELECT r.reference AS code,r.title AS name ${all} ORDER BY r.due_on DESC,m.actual IS NOT NULL,coalesce(m.withheld_paise,0) DESC,r.reference LIMIT 1`,
      g.s.c,
      g.projectId,
    ),
    achievedOn = sum.open ? null : sum.achievedOn;
  return { ...last, dueOn: sum.dueOn, achievedOn, open: sum.open, inTime: !!achievedOn && achievedOn <= sum.dueOn };
}
export const refundInTime = (rule) => /in time/i.test(rule ?? "");
// Withheld money that comes back with a bill up to this day: by the rule of the contract,
// or because we asked for it where the rule is another one.
function refunds(g, on) {
  const done = completion(g),
    met = done?.inTime && done.achievedOn <= on;
  return g.s
    .all(
      `SELECT w.id,w.reference,w.amount_paise AS amountPaise,w.refund_rule AS rule,w.state,r.reference AS code FROM bill_withheld w JOIN proj_records r ON r.id=w.milestone_id
       WHERE w.company_id=? AND w.project_id=? AND w.state IN ('WITHHELD','REFUND_ASKED') AND w.deleted_at IS NULL ORDER BY w.reference`,
      g.s.c,
      g.projectId,
    )
    .filter((w) => (refundInTime(w.rule) ? met : w.state === "REFUND_ASKED"))
    .map((w) => ({
      ...w,
      reason: refundInTime(w.rule) ? "The work is complete in time" : "The refund is asked from the client",
    }));
}
// The registration of the client, from the partner master.
export function clientGstin(g, client) {
  const party = partnerOf(g.s, client);
  return party?.code
    ? JSON.parse(
        g.s.one(
          "SELECT details FROM mdm_catalog WHERE company_id=? AND page='partners' AND code=? AND deleted_at IS NULL",
          g.s.c,
          party.code,
        )?.details ?? "{}",
      ).gstin?.trim() || null
    : null;
}
export const splitOf = (taxPaise, sameState) =>
  sameState ? { cgstPaise: Math.ceil(taxPaise / 2), sgstPaise: Math.floor(taxPaise / 2) } : { igstPaise: taxPaise };
// The two registrations say the kind of tax: the first two digits are the state.
function gstSplit(g, client, on, taxPaise) {
  const theirs = clientGstin(g, client),
    ours = registrationOf(g.s, g.projectId, on)?.gstin;
  return theirs && ours ? splitOf(taxPaise, theirs.slice(0, 2) === ours.slice(0, 2)) : null;
}
// GST on the secured advance only where the option says so (ERP-139, off at first): what is
// paid adds to the taxable value, and what goes back takes it off again.
export function taxSecured(g, { terms, opt }, lines, grossPaise, on) {
  const gst = lines.find((l) => l.kind === "GST"),
    secured = ["SECURED_PAID", "SECURED_RECOVERED"].reduce((n, k) => n + lines.filter((l) => l.kind === k).reduce((m, l) => m + l.sign * l.amountPaise, 0), 0);
  if (!gst || !secured || !opt("secured_advance_taxable")) return lines;
  const basePaise = Math.max(0, grossPaise + secured),
    amountPaise = shareOf(basePaise, gst.bp),
    split = gstSplit(g, terms.client, on, amountPaise);
  return lines.map((l) => (l === gst ? { ...gst, basePaise, amountPaise, ...(split && { split }) } : l));
}
// The advance that is still with us and the days that it carries interest in this bill:
// since the bill before, or since the instalment came. What bills on their way take back
// comes off the oldest instalment.
function interestParts(g, id, to, outstandingPaise) {
  const before = g.s.one(
      `SELECT max(period_to) n FROM bill_bills WHERE company_id=? AND project_id=? AND ${earlier} AND deleted_at IS NULL
       AND bill_kind_detail<>'ESCALATION' AND state IN ('IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED')`,
      g.s.c,
      g.projectId,
      ...place(g, id),
    ).n,
    parts = new Map();
  let left = outstandingPaise;
  for (const r of receivedAdvances(g).toSorted((a, b) => b.received_on.localeCompare(a.received_on))) {
    const amount = Math.min(left, r.amount_paise),
      from = before > r.received_on ? before : r.received_on,
      days = Math.max(0, daysAfter(to, from));
    left -= amount;
    if (amount && days) parts.set(days, (parts.get(days) ?? 0) + amount);
  }
  return [...parts].map(([days, basePaise]) => ({ days, basePaise }));
}
const taxes = [
  ["TDS", "tdsBp", "tds"],
  ["GST_TDS", "gstTdsBp", "gst_tds"],
  ["CESS", "cessBp", "labour_cess"],
];
// The lines of one bill. sign says what the line does to the net. Without `materials` the
// stores are asked; the notes say why a line of the contract is not there.
export function fillDeductions(
  g,
  { terms, opt },
  { id, grossPaise, kind, on, materials },
) {
  if (!grossPaise) return { lines: [], notes: [], netPaise: 0 };
  const before = takenSoFar(g, id),
    lines = [],
    notes = [],
    note = (kind, reason) => notes.push({ kind, reason }),
    add = (kind, sign, amountPaise, more = {}) =>
      amountPaise > 0 && lines.push({ kind, sign, amountPaise, ...more }),
    rate = (kind, sign, bp, on = true) =>
      on &&
      bp &&
      add(kind, sign, shareOf(grossPaise, bp), { bp, basePaise: grossPaise, source: "TERMS" }),
    // Kept from each bill until the limit of the contract is reached.
    kept = (kind, bp, limitPaise, beforePaise) => {
      if (!bp) return;
      const amount = upToLimit(grossPaise, bp, limitPaise, beforePaise),
        stopped = amount < shareOf(grossPaise, bp);
      if (!amount) return note(kind, "The limit of the contract is reached");
      add(kind, -1, amount, {
        bp,
        basePaise: grossPaise,
        ...(limitPaise != null && { limitPaise, beforePaise }),
        ...(stopped && { stopped }),
        source: "TERMS",
      });
    },
    // A day that has not come yet tells nothing.
    until = on < g.day ? on : g.day,
    // Escalation carries its taxes, and no retention and no recovery.
    work = kind !== "ESCALATION";
  rate("GST", 1, terms.gstBp);
  const gst = lines.find((l) => l.kind === "GST"),
    split = gst && gstSplit(g, terms.client, on, gst.amountPaise);
  if (split) gst.split = split;
  else if (gst) note("GST", "The GSTIN of the client or of the project is not entered, so CGST, SGST and IGST are not split");
  if (work) {
    if (opt("secured_advance") && terms.securedBp) {
      const at = materials ?? materialsAtSite(g, terms.securedItems, on);
      add("SECURED_PAID", 1, securedAdvance(at, terms.securedBp), {
        bp: terms.securedBp,
        basePaise: securedAdvance(at, 10000),
        materials: at,
        source: "STORES",
      });
      if (!materials && !at.length)
        note("SECURED_PAID", terms.securedItems.length ? "None of the listed materials is at site" : "The terms do not list the materials of the secured advance");
    }
    // What was paid goes back, also when the option was switched off meanwhile.
    add("SECURED_RECOVERED", -1, before.securedOutstandingPaise, {
      source: "EARLIER_BILLS",
    });
    kept("RETENTION", terms.retentionBp, terms.retentionLimitPaise, before.retentionPaise);
    kept("SECURITY", terms.securityBp, terms.securityLimitPaise, before.securityPaise);
    if (terms.recovery) {
      const bill = {
          ...terms.recovery,
          grossPaise,
          billedPaise: before.billedPaise,
          valuePaise: terms.valuePaise,
        },
        amount = advanceRecovery({
          ...bill,
          advancePaise: before.advancePaise,
          outstandingPaise: before.advanceOutstandingPaise,
        });
      add("ADVANCE", -1, amount, {
        bp: terms.recovery.perBillBp,
        basePaise: inBand(bill),
        advancePaise: before.advancePaise,
        outstandingPaise: before.advanceOutstandingPaise,
        band: { fromBp: terms.recovery.fromBp, toBp: terms.recovery.toBp },
        source: "ADVANCES",
      });
      if (!amount)
        note("ADVANCE", before.advanceOutstandingPaise > 0 ? "The work is outside the progress in which the advance is recovered" : "No advance is outstanding");
    }
    if (terms.advanceInterest && before.advanceOutstandingPaise > 0) {
      if (terms.advanceInterestBp)
        for (const part of interestParts(g, id, on, before.advanceOutstandingPaise))
          add("ADVANCE_INTEREST", -1, interestFor(part.basePaise, terms.advanceInterestBp, part.days), {
            bp: terms.advanceInterestBp,
            ...part,
            source: "ADVANCES",
          });
      else note("ADVANCE_INTEREST", "The contract charges interest on the advance. Enter its rate in the billing terms");
    }
    if (opt("milestone_withheld")) {
      for (const m of lateMilestones(g, until).filter((m) => !before.withheldIds.has(m.id)))
        add("WITHHELD", -1, m.amountPaise, {
          bp: m.bp,
          daysLate: daysAfter(m.achievedOn ?? until, m.dueOn),
          source: "MILESTONE",
          sourceId: m.id,
          sourceNo: m.code,
        });
      for (const w of refunds(g, until).filter((w) => !before.refundIds.has(w.id)))
        add("WITHHELD_REFUND", 1, w.amountPaise, {
          reason: w.reason,
          source: "WITHHELD",
          sourceId: w.id,
          sourceNo: w.reference + " · " + w.code,
        });
    }
  }
  for (const [kind, term, option] of taxes) {
    rate(kind, -1, terms[term], opt(option));
    if (terms[term] && !opt(option)) note(kind, "Switched off for this contract");
  }
  const taxed = taxSecured(g, { terms, opt }, lines, grossPaise, on);
  return { lines: taxed, notes, netPaise: net(grossPaise, taxed) };
}
