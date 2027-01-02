// What the client took off, against what we expect (ERP-138): the deductions of the
// contract as our arithmetic has them, and the penalties and recoveries that we knew of
// before (bill_client_deductions, ERP-135). Nothing is decided here: each difference gets
// its word, and its reason from the paper.
import { clientDeductionKinds, deductionKinds } from "../../../shared/bill.js";
import { deductionReasons } from "../../../shared/billCert.js";
import { check } from "../eng/validators.js";
import { recordClientDeduction } from "./clientDeductions.js";
import { sum } from "./calc.js";
import { listOf, textOf, whole } from "./service.js";
// A line of the worked deductions by its kind and its source: two milestones are two lines.
export const deductionKey = (l) => l.kind + (l.sourceId ? ":" + l.sourceId : "") + (l.days ? ":" + l.days : "");
// given: [{ key, amountPaise, reason, note }], only what differs from our working. A kind
// that our working does not have at all has its kind as the key.
export function compareDeductions(worked, given) {
  const asked = new Map(listOf(given, "Check the deductions", 50).map((d) => [d?.key, d])),
    out = [];
  const differ = (d, line) => {
    check(whole(d.amountPaise), 422, "Check the deductions");
    if (d.amountPaise === (line?.amountPaise ?? 0)) return;
    check(Object.hasOwn(deductionReasons, d.reason ?? ""), 422, "Give the reason of each difference");
    out.push({
      key: d.key,
      kind: line?.kind ?? d.key,
      sign: line?.sign ?? -1,
      sourceNo: line?.sourceNo ?? null,
      workedPaise: line?.amountPaise ?? 0,
      clientPaise: d.amountPaise,
      reason: d.reason,
      note: textOf(d.note, "Say it in words", { needed: true, most: 500 }),
    });
  };
  for (const l of worked) {
    const key = deductionKey(l),
      d = asked.get(key);
    asked.delete(key);
    if (d) differ(d, l);
  }
  for (const [key, d] of asked) {
    check(Object.hasOwn(deductionKinds, key ?? "") && !["GST", "SECURED_PAID", "WITHHELD_REFUND"].includes(key), 422, "Check the deductions");
    differ(d, null);
  }
  return out;
}
// What a difference does to the net of the client.
export const netEffect = (d) => d.sign * (d.clientPaise - d.workedPaise);
// The penalties and recoveries that may come with this bill: expected on it, or on no bill.
export const expectedFor = (g, bill) =>
  g.s.all(
    `SELECT d.*,b.reference bill_no,p.state penalty_state FROM bill_client_deductions d LEFT JOIN bill_bills b ON b.id=d.expected_bill_id LEFT JOIN hse_client_penalties p ON p.id=d.penalty_id
     WHERE d.company_id=? AND d.project_id=? AND d.certification_id IS NULL AND d.state IN ('EXPECTED','DISPUTED') AND (b.reference=? OR d.expected_bill_id IS NULL) AND d.deleted_at IS NULL
      AND coalesce(p.state,'')<>'WAIVED' ORDER BY d.notice_on,d.reference`,
    g.s.c,
    g.projectId,
    bill.reference,
  );
const shown = (d, word, amountPaise) => ({
  deductionId: d.id ?? null,
  reference: d.reference ?? null,
  sourceNo: d.source_no ?? d.sourceNo ?? null,
  kind: d.kind,
  description: d.description,
  expectedPaise: d.id ? d.amount_paise : 0,
  amountPaise,
  word,
});
// given: [{ deductionId, amountPaise }] for one that we expected, or { kind, description,
// amountPaise, sourceNo } for a new one. Undefined: the paper names none.
export function matchPenalties(g, bill, given) {
  const named = listOf(given, "Check the deductions", 30),
    expected = expectedFor(g, bill),
    used = new Map();
  const rows = named.map((d) => {
    check(whole(d?.amountPaise, 1), 422, "Enter the amount");
    if (!d.deductionId) {
      check(Object.hasOwn(clientDeductionKinds, d.kind ?? "") && !["SAFETY_PENALTY", "COMPENSATION_FOR_DELAY"].includes(d.kind), 422, "Enter a safety penalty or a compensation for delay in the list of the client's deductions first");
      const description = textOf(d.description, "Say what it is for", { needed: true, most: 500 });
      return shown({ kind: d.kind, description, sourceNo: textOf(d.sourceNo, "Check the number", { most: 60 }) }, "NOT_EXPECTED", d.amountPaise);
    }
    const row = expected.find((x) => x.id === d.deductionId);
    check(row && !used.has(row.id), 422, "Choose an expected deduction of this bill");
    used.set(row.id, d.amountPaise);
    // Another amount than the one we knew is not what we expected.
    return shown(row, d.amountPaise === row.amount_paise ? "AS_EXPECTED" : "NOT_EXPECTED", d.amountPaise);
  });
  return [...rows, ...expected.filter((x) => !used.has(x.id)).map((x) => shown(x, "EXPECTED_NOT_DEDUCTED", 0))];
}
export const taken = (penalties) => sum(penalties);
// A deduction that nobody expected goes into the list with the certificate as its paper,
// and from there to the Project Manager.
export const enterNew = (g, bill, penalties, fileId, on, key) =>
  penalties.map((p, i) => {
    if (p.word !== "NOT_EXPECTED" || p.deductionId) return p;
    const made = recordClientDeduction(
      g.deps,
      {
        actor: g.actor,
        body: {
          projectId: g.projectId,
          kind: p.kind,
          description: p.description,
          sourceNo: p.sourceNo ?? undefined,
          noticeOn: on,
          amountPaise: p.amountPaise,
          expectedBillId: bill.id,
          fileId,
        },
      },
      key + "-deduction-" + i,
      { attach: false },
    );
    return { ...p, deductionId: made.id, reference: made.reference };
  });
// The certification is accepted: what was taken names its certificate, and what was not
// waits for a later bill.
export function settlePenalties(g, certificationId, penalties) {
  for (const p of penalties.filter((x) => x.deductionId)) {
    const row = g.s.find("bill_client_deductions", p.deductionId);
    if (!row || row.certification_id || row.state === "CLOSED") continue;
    const took = p.word !== "EXPECTED_NOT_DEDUCTED";
    g.s.save(
      "bill_client_deductions",
      took
        ? {
            certification_id: certificationId,
            // One that waits for its decision keeps its state until it is decided.
            ...(row.state === "EXPECTED" && (row.decision || row.penalty_id) && { state: "DEDUCTED" }),
          }
        : { expected_bill_id: null },
      row,
    );
  }
}
