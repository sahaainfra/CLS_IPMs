// Milestone: a part, or the contract, pays an amount when a contractual milestone of
// Step 11 is achieved and has its proof.
import { check } from "../../../eng/validators.js";
import { shareOf } from "../../calc.js";
import { jsonList, partsOf, taken, twice, withGates } from "../../planning.js";
import { contractOf, listOf } from "../../service.js";
import { billTerms } from "../../terms.js";
const takenOf = (g, recordId, exceptId) =>
  g.s.one(
    `SELECT coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.milestone_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken}`,
    g.s.c,
    recordId,
    exceptId ?? "",
  ).n;
// The milestones of the contract that pay something by themselves (Step 11). The ones
// that only show progress, or whose money a payment stage has, are not billed.
const paidMilestones = (g, billedToo = false) =>
  g.s.all(
    `SELECT r.id,r.reference code,r.title name,m.actual,p.amount_paise,p.share_bp,
      (SELECT f.file_id FROM core_record_files f WHERE f.company_id=m.company_id AND f.entity_type='proj_milestones' AND f.entity_id=r.id AND f.kind='MILESTONE' AND f.deleted_at IS NULL ORDER BY f.created_at DESC LIMIT 1) proof
     FROM proj_milestones m JOIN proj_records r ON r.id=m.record_id AND r.kind='MILESTONE' AND r.deleted_at IS NULL JOIN proj_milestone_payments p ON p.record_id=r.id AND p.deleted_at IS NULL
     LEFT JOIN proj_milestone_tracking t ON t.record_id=r.id AND t.deleted_at IS NULL LEFT JOIN ctr_milestones c ON c.id=t.ctr_milestone_id AND c.deleted_at IS NULL
     WHERE m.company_id=? AND m.project_id=? AND m.contractual=1 AND m.payment_linked=1 AND m.deleted_at IS NULL AND t.stage_code IS NULL AND (? OR c.billed_on IS NULL) ORDER BY r.due_on,r.reference`,
    g.s.c,
    g.projectId,
    +billedToo,
  );
const valueOf = (m, terms) => m.amount_paise ?? shareOf(terms.valuePaise, m.share_bp);
// The one part that is paid by milestones. With none or several nobody can say whose
// milestone it is, so the line names no part.
const ownerOf = (g) => {
  const owners = partsOf(g).filter((p) => p.basis === milestone.basis);
  return owners.length === 1 ? owners[0] : null;
};
function collect({ g, rules, to, part, parts, exceptId, off, leave }) {
  return paidMilestones(g)
    .filter((m) => m.actual && m.actual <= to)
    .filter((m) => takenOf(g, m.id, exceptId) < valueOf(m, rules.terms))
    .filter(() => !part || parts.find((p) => p.id === part.id)?.basis === milestone.basis)
    .filter((m) => !off.has(m.id) || leave("Left out of this bill", { id: m.id, code: m.code, name: m.name, amountPaise: m.amount_paise }))
    .map((m) => m.id);
}
const chosen = ({ body }) => listOf(body.milestoneIds, "Choose the milestones", 100);
function lines(ctx, ids) {
  const { g, rules, exceptId } = ctx,
    all = paidMilestones(g),
    owner = ownerOf(g);
  check(!twice(ids), 409, "This milestone is in a bill already");
  return ids.map((id) => {
    const m = all.find((x) => x.id === id);
    check(m, 422, "Choose a milestone that is paid");
    check(m.actual, 422, "Only an achieved milestone is billed");
    const whole = valueOf(m, rules.terms),
      before = takenOf(g, id, exceptId);
    check(before < whole, 409, "This milestone is in a bill already");
    return withGates(ctx, "MILESTONE", {
      milestone: m,
      code: m.code,
      wbsCode: null,
      deferred: ctx.carried.hold(id),
      fields: {
        item_kind: "MILESTONE",
        part_id: owner?.id ?? null,
        milestone_id: id,
        item_code: m.code,
        description: m.name,
        previous_paise: before,
        amount_paise: whole - before,
        photo_ids_json: jsonList([m.proof]),
      },
    });
  });
}
const mine = (g, part) => (ownerOf(g)?.id === part.id ? paidMilestones(g, true) : []);
const termsOf = (g) => billTerms(g, contractOf(g));
function masterOf(g, part) {
  const terms = termsOf(g),
    all = mine(g, part);
  return {
    kind: "MILESTONES",
    name: all.length ? all[0].code + (all.length > 1 ? " – " + all.at(-1).code : "") : null,
    valuePaise: part.amount_paise,
    count: all.length,
    lines: all.map((m) => ({
      code: m.code,
      description: m.name,
      uom: "%",
      rateX4: null,
      qtyTh: null,
      valuePaise: valueOf(m, terms),
      weightBp: m.share_bp,
    })),
  };
}
const progressOf = (g, part, date) => {
  const terms = termsOf(g);
  return mine(g, part)
    .filter((m) => m.actual && m.actual <= date)
    .map((m) => ({ code: m.code, uom: "%", qtyTh: null, pctDoneBp: 10000, valuePaise: valueOf(m, terms) }));
};
export const milestone = {
  key: "MILESTONE",
  label: "Milestone",
  basis: "Milestone payment",
  word: "Milestone",
  flag: "ff.bill.p2214",
  prompts: ["ERP-130", "ERP-134", "ERP-146"],
  kinds: ["MILESTONE"],
  billKind: "MILESTONE",
  picks: "milestoneIds",
  again: (_, items) => items.map((i) => i.milestone_id),
  masterOf,
  progressOf,
  collect,
  chosen,
  lines,
  // The amount of a milestone is fixed, so nothing of it is read again.
  refresh: () => null,
  recordOf(_, item) {
    const proof = item.milestone_id && JSON.parse(item.photo_ids_json)[0];
    return { milestone: item.milestone_id && { id: item.milestone_id, proof: proof ?? null } };
  },
  worthOf: (_, { fields: f }) => ({
    contractValuePaise: f.previous_paise + f.amount_paise,
    pctDoneBp: 10000,
  }),
  ledgerLine: (i) => ({
    kind: "MILESTONE",
    boqLineId: i.boq_line_id,
    certifiedMilli: i.certified_milli,
    amountPaise: i.certified_paise,
  }),
};
