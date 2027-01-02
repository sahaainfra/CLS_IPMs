// The Project Manager does not agree with a cut of the client (ERP-138). The certificate is
// taken as the client made it, so that its money is booked and paid; the cut that we do not
// accept stays open as a dispute under the clause of the contract until the client's
// authority decides it on paper.
import { certificationAccept, certificationFlag as flag, certificationType, deductionDecide } from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { act } from "../qa/papers.js";
import { atomic } from "../updates/store.js";
import { sum } from "./calc.js";
import { readCertification, waitsForManager } from "./certifications.js";
import { decideClientDeduction } from "./clientDeductions.js";
import { netEffect } from "./clientMatch.js";
import { tell } from "./events.js";
import { clientPaper, dayOf, linkPaper, listOf, may, nextNumber, online, recordScope, textOf } from "./service.js";
const table = "bill_disputes",
  parse = JSON.parse;
// Everything on a certificate that can be disputed, each with its key.
export const cutsOf = (c) => [
  ...parse(c.differences_json).map((d) => ({ key: d.itemId, itemId: d.itemId, code: d.code, words: d.description, reason: d.reason, amountPaise: d.claimedPaise - d.certifiedPaise })),
  ...parse(c.deduction_differences_json)
    .filter((d) => netEffect(d) < 0)
    .map((d) => ({ key: "deduction:" + d.key, kind: d.kind, reason: d.reason, amountPaise: -netEffect(d) })),
  ...parse(c.penalties_json)
    .filter((p) => p.amountPaise)
    .map((p) => ({ key: "client:" + p.deductionId, deductionId: p.deductionId, clientKind: p.kind, code: p.reference, words: p.description, amountPaise: p.amountPaise })),
];
// What the contract says of disputes: a clause of its own register, or none.
export const disputeClause = (g, contractId) => {
  const c = g.s.one(
    `SELECT c.clause_no,c.rule FROM bill_term_clauses c JOIN bill_contract_terms t ON t.id=c.terms_id
     WHERE c.company_id=? AND t.contract_id=? AND t.state='APPROVED' AND (c.rule LIKE '%dispute%' OR c.title LIKE '%dispute%') AND c.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.revision DESC,c.position LIMIT 1`,
    g.s.c,
    contractId,
  );
  return c ? { clause: c.clause_no || null, rule: c.rule } : null;
};
export function disputeCertification(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, "bill_certifications", r.params.id, certificationAccept, flag),
    { body: b = {} } = r,
    all = cutsOf(row),
    keys = new Set(listOf(b.keys, "Choose what we dispute", 200)),
    lines = all.filter((l) => keys.has(l.key));
  waitsForManager(g, row);
  check(keys.size && lines.length === keys.size, 422, "Choose what we dispute");
  const clause = textOf(b.clause, "Enter the clause of the contract", { needed: true, most: 120 }),
    authority = textOf(b.authority, "Name who decides the dispute", { needed: true }),
    reason = textOf(b.reason, "Give a reason", { needed: true, most: 1000 });
  check(reason.length >= 10, 422, "Give a reason");
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_DSP", key),
      amount = sum(lines),
      id = g.s.save(table, {
        project_id: g.projectId,
        bill_id: row.bill_id,
        certification_id: row.id,
        reference,
        opened_on: g.day,
        clause,
        authority,
        reason,
        lines_json: JSON.stringify(lines),
        amount_paise: amount,
      });
    act(g, certificationType, row.id, { action: "approve", comment: `${reference} · ${clause}: ${reason}`.slice(0, 500) }, key);
    // A penalty that nobody decided yet is decided with it.
    for (const l of lines.filter((x) => x.deductionId)) {
      const d = g.s.find("bill_client_deductions", l.deductionId);
      if (d.penalty_id || d.decision || d.state !== "EXPECTED") continue;
      check(may(g, deductionDecide), 403, "Client billing access denied");
      decideClientDeduction(deps, { actor: r.actor, params: { id: d.id }, body: { decision: "DISPUTE", reason: reference + " · " + reason.slice(0, 400), version: d.version } }, key + "-" + d.id);
    }
    tell(g, "certification.disputed", { docId: id, docNo: reference, billId: row.bill_id, amountPaise: amount });
    return { ...readCertification(g, row.id), dispute: readDispute(g, g.s.find(table, id)) };
  });
}
export const readDispute = (g, d) => ({
  id: d.id,
  version: d.version,
  billId: d.bill_id,
  certificationId: d.certification_id,
  reference: d.reference,
  openedOn: d.opened_on,
  clause: d.clause,
  authority: d.authority,
  reason: d.reason,
  lines: parse(d.lines_json),
  amountPaise: d.amount_paise,
  state: d.state,
  decidedOn: d.decided_on,
  decidedRef: d.decided_ref,
  wonPaise: d.won_paise,
  by: g.s.person(d.created_by)?.name ?? null,
});
// The decision of the authority, from its paper: which cuts come back to us. A line of work
// that comes back can be billed again; one that is lost is over.
export function decideDispute(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, certificationAccept, flag),
    { body: b = {} } = r,
    lines = parse(row.lines_json),
    won = new Set(listOf(b.wonKeys, "Choose what was decided for us", 200));
  check(row.state === "OPEN", 409, "This dispute is decided already");
  check(b.version === row.version, 409, "Record changed");
  check([...won].every((k) => lines.some((l) => l.key === k)), 422, "Choose what was decided for us");
  const file = clientPaper(g, b.fileId, "Attach the decision"),
    on = dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
    back = lines.filter((l) => won.has(l.key));
  check(on >= row.opened_on, 422, "Check the day");
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        state: !back.length ? "LOST" : back.length === lines.length ? "WON" : "PART",
        decided_on: on,
        decided_ref: textOf(b.ref, "Check the number of the document", { most: 80 }),
        decided_file_id: file,
        won_paise: sum(back),
        lines_json: JSON.stringify(lines.map((l) => ({ ...l, won: won.has(l.key) }))),
      },
      row,
    );
    linkPaper(g, table, row.id, file, row.reference, key);
    for (const l of lines.filter((x) => x.itemId))
      for (const c of g.s.all("SELECT * FROM bill_carried_lines WHERE company_id=? AND certification_id=? AND item_id=? AND state='WAITING' AND deleted_at IS NULL", g.s.c, row.certification_id, l.itemId))
        g.s.save(
          "bill_carried_lines",
          won.has(l.key) ? { state: "CLEARED", cleared_on: on, cleared_note: row.reference, cleared_file_id: file } : { state: "CLOSED", cleared_note: row.reference },
          c,
        );
    tell(g, "dispute.decided", { docId: row.id, docNo: row.reference, billId: row.bill_id, amountPaise: sum(back) });
    return readDispute(g, g.s.find(table, row.id));
  });
}
export const routes = [
  ["post", "/bill/certifications/:id/dispute", certificationAccept, disputeCertification],
  ["post", "/bill/disputes/:id/decide", certificationAccept, decideDispute],
];
