// The checklist of a bill (ERP-134): what has to be there before the bill leaves. A line
// says DONE, MISSING, NOT_NEEDED, OVERRIDDEN or NOT_CHECKED, who answers for it and what
// proves it. A missing line stops the bill on the server. Another module answers a line
// through registerGate (gates.js); the sources at the end of this file answer what the
// ERP knows today, and a later source takes their place.
import { checkLines, registerPapers } from "../../../shared/billRa.js";
import { holdersOf } from "../plant/serviceVisits.js";
import { hasAgency, heldBy } from "../qa/tpqa.js";
import { rows } from "../proj/provision.js";
import { checksOf, sharesOf } from "./clientChecks.js";
import { ask, registerGate } from "./gates.js";
import { may } from "./service.js";
const parse = JSON.parse;
// A plan brings its lines along; of a bill that is not there nothing is known.
const linesOf = (g, bill) =>
  bill.lines ??
  (bill.id
    ? g.s.all(
        "SELECT * FROM bill_client_bill_items WHERE company_id=? AND bill_id=? AND deleted_at IS NULL",
        g.s.c,
        bill.id,
      )
    : []);
const entriesIn = (g, bill) =>
  bill.entries ??
  (!bill.id ? [] : g.s.all(
    "SELECT e.* FROM bill_mb_entries e JOIN bill_client_bill_items i ON i.id=e.item_id WHERE e.company_id=? AND i.bill_id=? AND i.held=0 AND i.deleted_at IS NULL AND e.deleted_at IS NULL",
    g.s.c,
    bill.id,
  ));
// The papers of a bill. A revision goes on with the registers of the one that it replaces,
// until a newer one is attached; the covering letter is written again.
export function papersOf(g, billId) {
  if (!billId) return [];
  const found = new Map();
  for (const p of g.s.all(
    `WITH RECURSIVE line(id,depth) AS (SELECT ?,0 UNION ALL SELECT b.supersedes_id,line.depth+1 FROM line JOIN bill_bills b ON b.id=line.id WHERE b.supersedes_id IS NOT NULL)
     SELECT p.*,line.depth FROM line JOIN bill_papers p ON p.bill_id=line.id WHERE p.company_id=? AND p.deleted_at IS NULL AND (line.depth=0 OR p.kind<>'COVERING_LETTER') ORDER BY line.depth,p.created_at`,
    billId,
    g.s.c,
  )) {
    const key = p.kind + "|" + p.line_key;
    if (!found.has(key)) found.set(key, p);
  }
  return [...found.values()];
}
// The lines that the Project Director released for this bill, by the key of the line.
export const releasedLines = (g, billId) =>
  new Map(
    (billId
      ? g.s.all(
          "SELECT * FROM bill_gate_log WHERE company_id=? AND bill_id=? AND item_id IS NULL AND action='OVERRIDDEN' AND deleted_at IS NULL ORDER BY created_at",
          g.s.c,
          billId,
        )
      : []
    ).map((r) => [r.line_key, r]),
  );
// ---------- the lines of a contract ----------
// The changes that the Project Manager approved. A bill follows the ones that were in
// force when its draft was made, so a change reaches the next bill only.
export function changesFor(g, contractId, at) {
  const state = new Map(),
    own = new Map();
  for (const c of g.s.all(
    "SELECT * FROM bill_checklist_changes WHERE company_id=? AND contract_id=? AND state='APPROVED' AND deleted_at IS NULL AND (? IS NULL OR in_force_from<=?) ORDER BY in_force_from,reference",
    g.s.c,
    contractId,
    at ?? null,
    at ?? null,
  )) {
    if (c.action === "ADD") own.set(c.line_key, c);
    else if (c.action === "REMOVE") own.delete(c.line_key);
    else state.set(c.line_key, c);
  }
  return {
    off: new Map([...state].filter(([, c]) => c.action === "OFF")),
    own,
  };
}
// ---------- the checklist ----------
// One of the lines that another source answers.
function outside(g, key, bill, needed) {
  if (!needed) return { word: "NOT_NEEDED" };
  const { known, found } = ask(g, key, bill);
  if (!known) return { word: "MISSING", reason: "This register is not in the ERP yet" };
  if (!found) return { word: "DONE" };
  const { id: _, word, ...more } = found;
  return { word: { ELIGIBLE: "DONE", HELD: "MISSING" }[word] ?? word ?? "MISSING", ...more };
}
const answers = {
  MEASURED: (g, _, bill, { live }) => ({
    word: bill.gross_paise ? "DONE" : "MISSING",
    evidence: [["Lines", live.length]],
  }),
  CLIENT_CHECK(g, { opt }, bill) {
    if (!opt("client_check_pct")) return { word: "NOT_NEEDED" };
    const list = entriesIn(g, bill);
    if (!list.length) return { word: "NOT_NEEDED" };
    const shares = sharesOf(g, opt, list, checksOf(g, list.map((e) => e.id))).filter((x) => x.needBp),
      short = shares.filter((x) => x.word === "SHORT");
    return {
      word: short.length ? "MISSING" : "DONE",
      reason: short.length ? "The client has checked less than the contract asks" : undefined,
      evidence: shares.map((x) => [x.label, (x.shareBp / 100).toFixed(2) + " %"]),
    };
  },
  STAGE_PROOF(g, { opt }, bill, { live }) {
    const stages = live.filter((i) => ["STAGE", "MILESTONE"].includes(i.item_kind));
    return stages.length && opt("proof_gate")
      ? {
          // What has no proof is held, or the Project Director released it.
          word: stages.every((i) => parse(i.photo_ids_json).length) ? "DONE" : "OVERRIDDEN",
          evidence: [["Photos", new Set(stages.flatMap((i) => parse(i.photo_ids_json))).size]],
        }
      : { word: "NOT_NEEDED" };
  },
  GATES(g, _, bill, { live, held }) {
    const gates = live.map((i) => parse(i.gates_json ?? "[]")),
      unseen = gates.filter((l) => l.some((x) => ["RFI", "NCR"].includes(x.gate) && x.word === "NOT_CHECKED")).length,
      released = gates.filter((l) => l.some((x) => x.word === "HELD")).length;
    return {
      word: released ? "OVERRIDDEN" : unseen ? "NOT_CHECKED" : live.length ? "DONE" : "NOT_NEEDED",
      reason: unseen ? "A line names no place, so nobody can say what Quality knows of it" : undefined,
      evidence: [
        ["Lines", live.length],
        ...(unseen ? [["Not checked", unseen]] : []),
        ...(released ? [["Released", released]] : []),
        ...(held.length ? [["Held out of the bill", held.length]] : []),
      ],
    };
  },
  MIN_INTERIM_BILL(g, { terms, opt }, bill) {
    const least = terms.partMinimum[bill.billing_part_id] ?? terms.minimumPaise;
    if (!opt("min_interim_bill") || !least || ["FINAL", "ESCALATION"].includes(bill.bill_kind_detail))
      return { word: "NOT_NEEDED" };
    return {
      word: bill.gross_paise >= least ? "DONE" : "MISSING",
      minimumPaise: least,
      amountPaise: bill.gross_paise,
    };
  },
  LABOUR_DOCUMENTS: (g, { terms, opt }, bill) =>
    outside(g, "LABOUR_DOCUMENTS", bill, terms.labourDocuments && opt("labour_documents_gate")),
  REGISTERS: (g, { opt }, bill) => outside(g, "REGISTERS", bill, registersAsked(opt, bill)),
  // The client may hold the payment while a serious finding of its agency is open past
  // its day (ERP-109). That is the word of the client, so the bill itself is not stopped.
  AGENCY(g) {
    if (!hasAgency(g)) return { word: "NOT_NEEDED" };
    const late = heldBy(g);
    return late.length
      ? { word: "AT_RISK", no: late.map((f) => f.reference).join(", "), reason: "A serious finding of the agency is open past its day" }
      : { word: "DONE" };
  },
  MATERIAL_BILLS: (g, { opt, terms }, bill) =>
    outside(g, "MATERIAL_BILLS", bill, registersAsked(opt, bill) && namesMaterialBills(g, terms.contractId ?? null)),
  DEVIATION: (g, _, bill, { live }) =>
    outside(g, "DEVIATION", bill, live.some((i) => ["BOQ", "EXTRA"].includes(i.item_kind))),
  CONSUMPTION: (g, { opt }, bill) => outside(g, "CONSUMPTION", bill, opt("consumption_check")),
  PRICE_VARIATION: (g, { opt }, bill) => outside(g, "PRICE_VARIATION", bill, opt("price_variation")),
  GUARANTEES: (g, _, bill) => outside(g, "GUARANTEES", bill, true),
  DEDUCTIONS: (g, _, bill) => ({
    word: bill.gross_paise ? "DONE" : "NOT_NEEDED",
    evidence: [["Lines", parse(bill.deductions_json ?? "[]").length]],
  }),
};
const registersAsked = (opt, bill) =>
  opt("registers_with_bill") &&
  (!!bill.alternate_registers_due || bill.bill_kind_detail === "FINAL");
// The clause of the contract about the registers and the tax-paid bills (ERP-132).
const namesMaterialBills = (g, contractId) =>
  !!g.s.one(
    "SELECT 1 FROM bill_term_clauses c JOIN bill_contract_terms t ON t.id=c.terms_id AND t.state='APPROVED' AND t.deleted_at IS NULL WHERE c.company_id=? AND c.contract_id=? AND c.control_key='REGISTERS' AND c.state<>'NOT_IN_CONTRACT' AND c.deleted_at IS NULL",
    g.s.c,
    contractId,
  );
// Every line of one bill, as it stands now. `bill` is a row of bill_bills, or the plan of
// a bill that is not saved yet with its `lines` and `entries`.
export function checklist(g, rules, bill) {
  const all = linesOf(g, bill),
    seen = { live: all.filter((i) => !i.held), held: all.filter((i) => i.held) },
    { off, own } = changesFor(g, rules.terms.contractId ?? null, bill.created_at),
    released = releasedLines(g, bill.id),
    papers = papersOf(g, bill.id),
    custom = rules.opt("checklist_custom"),
    finish = (line, answer) => {
      const release = answer.word === "MISSING" && released.get(line.key);
      return {
        ...line,
        ...answer,
        ...(release && {
          word: "OVERRIDDEN",
          reason: release.reason,
          by: g.s.person(release.closed_by)?.name ?? null,
        }),
      };
    };
  return [
    ...checkLines.map((line) => {
      const change = custom && !line.locked && off.get(line.key);
      return finish(
        line,
        change
          ? { word: "NOT_NEEDED", reason: "Switched off for this contract", evidence: [["Change", change.reference]] }
          : answers[line.key](g, rules, bill, seen),
      );
    }),
    ...(custom ? [...own.values()] : []).map((c) => {
      const paper = papers.find((p) => p.line_key === c.line_key);
      return finish(
        { key: c.line_key, label: c.label, owner: c.owner_role ?? "QS", own: true },
        paper
          ? { word: "DONE", evidence: paper.note ? [[null, paper.note]] : [], paperId: paper.id }
          : { word: "MISSING", reason: "Nobody has confirmed this line yet" },
      );
    }),
  ];
}
export const missingOf = (lines) => lines.filter((l) => l.word === "MISSING");
export function refuseMissing(lines) {
  const missing = missingOf(lines);
  if (missing.length)
    throw Object.assign(Error("The bill checklist is not complete"), {
      status: 422,
      iamDetails: { missing },
    });
}
// The lines with the names of the people who answer for them, for a page.
export function withOwners(g, lines) {
  const names = new Map();
  return lines.map((l) => {
    if (!names.has(l.owner)) names.set(l.owner, holdersOf(g.s, l.owner, g.projectId).map((p) => p.name));
    return { ...l, ownerNames: names.get(l.owner) };
  });
}
// ---------- what the ERP knows today ----------
// The registers are printed and attached to the bill (test register ERP-113, hindrance
// register of Site work). All three have to be there.
registerGate("REGISTERS", (g, bill) => {
  const there = new Set(papersOf(g, bill.id).map((p) => p.kind)),
    missing = registerPapers.filter((k) => !there.has(k));
  return missing.length
    ? { reason: "Attach the registers of the period", missing, evidence: [["Attached", registerPapers.length - missing.length + " / " + registerPapers.length]] }
    : { word: "ELIGIBLE", evidence: [["Attached", "3 / 3"]] };
});
registerGate("MATERIAL_BILLS", (g, bill) =>
  papersOf(g, bill.id).some((p) => p.kind === "MATERIAL_BILLS")
    ? { word: "ELIGIBLE", evidence: [["Attached", 1]] }
    : { reason: "Attach the self-attested bills", missing: ["MATERIAL_BILLS"] },
);
// An item past the deviation limit needs its statement with the client (ERP-137).
registerGate("DEVIATION", (g, bill) => {
  const codes = new Set(linesOf(g, bill).filter((i) => !i.held).map((i) => i.item_code)),
    past = g.s
      .all(
        "SELECT reference,item_code,state,deviation_bp,limit_bp FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY reference",
        g.s.c,
        g.projectId,
      )
      .filter((d) => codes.has(d.item_code) && d.limit_bp != null && d.deviation_bp > d.limit_bp),
    waits = past.filter((d) => !["WITH_CLIENT", "CLOSED"].includes(d.state));
  return waits.length
    ? { no: waits.map((d) => d.reference).join(", "), reason: "The deviation statement is not with the client yet" }
    : { word: "ELIGIBLE", evidence: past.length ? [["Statement", past.map((d) => d.reference).join(", ")]] : [] };
});
// The check of ERP-136 for this bill. Until its page is there nobody is told that the
// use was compared, and the bill does not wait for it.
registerGate("CONSUMPTION", (g, bill) => {
  const done = bill.id && g.s.one(
    "SELECT reference FROM bill_consumption_checks WHERE company_id=? AND bill_id=? AND deleted_at IS NULL LIMIT 1",
    g.s.c,
    bill.id,
  );
  return done ? { word: "ELIGIBLE", evidence: [["Check", done.reference]] } : { word: "NOT_CHECKED" };
});
// The price variation bill of the same days, where the contract has the clause.
registerGate("PRICE_VARIATION", (g, bill) => {
  const esc = g.s.one(
    "SELECT reference,state,note FROM bill_bills WHERE company_id=? AND project_id=? AND bill_kind_detail='ESCALATION' AND period_from<=? AND period_to>=? AND state NOT IN ('WITHDRAWN','SUPERSEDED') AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT 1",
    g.s.c,
    g.projectId,
    bill.period_to ?? g.day,
    bill.period_from ?? g.day,
  );
  if (!esc) return { word: "NOT_NEEDED" };
  return {
    word: ["SUBMITTED", "CERTIFIED"].includes(esc.state) ? "ELIGIBLE" : "NOT_NEEDED",
    reason: ["SUBMITTED", "CERTIFIED"].includes(esc.state) ? undefined : "It goes as its own bill",
    evidence: [["Bill", esc.reference]],
  };
});
// A guarantee that has ended stops the bill. What ends later is followed by ERP-140.
registerGate("GUARANTEES", (g) => {
  const list = rows(g.s, "proj_guarantees", g.projectId).filter((x) => x.valid_to),
    ended = list.filter((x) => x.valid_to < g.day);
  if (!list.length) return { word: "NOT_NEEDED" };
  return ended.length
    ? { no: ended.map((x) => x.number).join(", "), reason: "A guarantee has ended" }
    : { word: "ELIGIBLE", evidence: [["Guarantees", list.length]] };
});
export const canRelease = (g, line, right) => line.word === "MISSING" && !line.never && may(g, right);
