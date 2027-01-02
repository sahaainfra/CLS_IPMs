// Stage payment: a part is paid by the share of its stages that is achieved (Step 11),
// in the style of a tender.
import { building, bridge } from "../../../../../client/modules/proj/billingBasis.js";
import { stageTemplates } from "./templates.js";
import { check } from "../../../eng/validators.js";
import { own, rows } from "../../../proj/provision.js";
import { shareOf } from "../../calc.js";
import { jsonList, partsOf, photosIn, readHold, twice, withGates } from "../../planning.js";
import { listOf } from "../../service.js";
const parse = JSON.parse;
// How much of a stage the ledger and the bills on their way have.
export function claimedOf(g, stageId, exceptId) {
  return (
    g.s.one(
      "SELECT coalesce(sum(claimed_bp),0) n FROM bill_client_lines WHERE company_id=? AND stage_id=? AND deleted_at IS NULL",
      g.s.c,
      stageId,
    ).n +
    g.s.one(
      `SELECT coalesce(sum(i.stage_pct_claimed_bp),0) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       WHERE i.company_id=? AND i.stage_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>?
        AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED')`,
      g.s.c,
      stageId,
      exceptId ?? "",
    ).n
  );
}
// The same for every stage of the project at once, for a page that shows them all.
export const claimedStages = (g) =>
  new Map(
    g.s
      .all(
        `SELECT stage_id,sum(bp) bp FROM (
          SELECT stage_id,claimed_bp bp FROM bill_client_lines WHERE company_id=? AND project_id=? AND stage_id IS NOT NULL AND deleted_at IS NULL
          UNION ALL SELECT i.stage_id,i.stage_pct_claimed_bp FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
           WHERE i.company_id=? AND i.project_id=? AND i.stage_id IS NOT NULL AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL
            AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED')) GROUP BY stage_id`,
        g.s.c,
        g.projectId,
        g.s.c,
        g.projectId,
      )
      .map((r) => [r.stage_id, r.bp]),
  );
// A line of a bill that is with the client and that the client recommended at less: it
// is named in the next bill, held, until the certification says what is left of it.
function deferredStages(g) {
  const out = new Map();
  for (const c of g.s.all(
    `SELECT c.id,c.differences_json,b.reference FROM bill_certifications c JOIN bill_bills b ON b.id=c.bill_id
     WHERE c.company_id=? AND c.project_id=? AND b.state='SUBMITTED' AND c.state IN ('RECORDED','SUBMITTED') AND c.stage IN ('RECOMMENDED','CERTIFIED') AND c.deleted_at IS NULL ORDER BY c.created_at`,
    g.s.c,
    g.projectId,
  ))
    for (const d of parse(c.differences_json)) {
      const item = g.s.find("bill_client_bill_items", d.itemId);
      if (item?.stage_id)
        d.certifiedPaise
          ? out.delete(item.stage_id)
          : out.set(item.stage_id, { id: c.id, no: c.reference, reason: "The client has deferred it in an earlier bill" });
    }
  return out;
}
// The stages of the project, and the ones that are paid: a stage without a stage below it.
const stagesOf = (g) => {
  const all = rows(g.s, "proj_payment_stages", g.projectId).sort((p, q) => p.ordinal - q.ordinal),
    parents = new Set(all.map((x) => x.parent_code).filter(Boolean));
  return { all, leaf: (x) => x.amount_paise > 0 && !parents.has(x.code) };
};
// A share of a stage is claimed where the contract allows it and its schedule does not say no.
const partly = (rules, row) => rules.opt("stage_part_claim") && row.pro_rata_allowed !== 0;
const byItems = "This part is billed by its measured items, not by its stages",
  whole = "The contract pays a stage only when it is complete";
// Every achieved stage up to the last day that no bill has.
function collect({ g, rules, body, to, exceptId, parts, off, mine, leave, ways }) {
  const { all, leaf } = stagesOf(g),
    deferred = deferredStages(g),
    claims = [],
    byQuantity = new Map(),
    shares = new Map(listOf(body.claims ?? [], "Check the share of the stage", 200).map((c) => [c?.stageId, c?.claimedBp]));
  for (const x of all) {
    const of = parts.find((p) => p.name === x.part);
    if (!leaf(x) || !x.achieved_bp || (x.achieved_on ?? to) > to || !mine(of?.id)) continue;
    const before = claimedOf(g, x.id, exceptId),
      row = { id: x.id, code: x.code, name: x.name, amountPaise: shareOf(x.amount_paise, x.achieved_bp - Math.min(before, x.achieved_bp)) };
    if (of && ways.get(of.id) !== "STAGE") {
      if (before < x.achieved_bp) byQuantity.set(of.name, (byQuantity.get(of.name) ?? 0) + 1);
      continue;
    }
    if (before >= x.achieved_bp) {
      if (deferred.has(x.id)) claims.push({ stageId: x.id, all: true, deferred: deferred.get(x.id) });
      continue;
    }
    if (off.has(x.id)) leave("Left out of this bill", row);
    else if (x.achieved_bp < 10000 && !partly(rules, x)) leave(whole, row);
    else claims.push({ stageId: x.id, all: true, claimedBp: shares.get(x.id) });
  }
  for (const [name, count] of byQuantity) leave(byItems, { code: null, name, count, amountPaise: null });
  return claims;
}
const chosen = ({ body }) =>
  listOf(body.stages, "Choose the stages", 200).map((c) => ({ stageId: c?.stageId, claimedBp: c?.claimedBp, hold: c?.hold }));
function lines(ctx, claims) {
  const { g, rules, parts, exceptId } = ctx,
    { leaf } = stagesOf(g);
  check(!twice(claims.map((c) => c?.stageId)), 409, "This stage is in a bill already");
  return claims.map((c) => {
    const row = own(g, "proj_payment_stages", c?.stageId);
    check(leaf(row), 422, "Choose a stage that is paid");
    // A held line may name a stage that is still with the client in another bill.
    const before = c.hold || c.deferred ? 0 : claimedOf(g, row.id, exceptId),
      claimed = c.claimedBp ?? (c.all ? row.achieved_bp : 10000) - before,
      part = parts.find((p) => p.name === row.part);
    check(before < 10000, 409, "This stage is in a bill already");
    check(
      Number.isSafeInteger(claimed) && claimed > 0 && before + claimed <= 10000,
      422,
      "Check the share of the stage",
    );
    check(row.achieved_bp >= before + claimed, 422, "Only an achieved stage is billed");
    check(before + claimed === 10000 || partly(rules, row), 422, whole);
    const paid = shareOf(row.amount_paise, before),
      photos = g.s.all(
        "SELECT photo_ids_json FROM bill_mb_entries WHERE company_id=? AND stage_id=? AND state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL",
        g.s.c,
        row.id,
      );
    return withGates(ctx, "STAGE", {
      stage: row,
      code: row.code,
      wbsCode: row.wbs,
      hold: c.hold && readHold(c.hold),
      deferred: c.deferred ? { gate: "CLIENT_DEFERRED", ...c.deferred } : ctx.carried.hold(row.id),
      fields: {
        item_kind: "STAGE",
        part_id: part?.id ?? null,
        stage_id: row.id,
        item_code: row.code,
        description: row.name,
        previous_bp: before,
        stage_pct_claimed_bp: claimed,
        previous_paise: paid,
        amount_paise: shareOf(row.amount_paise, before + claimed) - paid,
        wbs_code: row.wbs || null,
        photo_ids_json: jsonList([row.proof_file_id, ...photos.flatMap(photosIn)]),
      },
    });
  });
}
function refresh(g, i, { at }) {
  const before = i.held ? i.previous_bp : claimedOf(g, i.stage_id, at.id);
  if (before === i.previous_bp) return null;
  const { amount_paise: value } = g.s.find("proj_payment_stages", i.stage_id),
    paid = shareOf(value, before),
    done = shareOf(value, before + i.stage_pct_claimed_bp);
  return { previous_bp: before, previous_paise: paid, amount_paise: done - paid, cumulative_paise: done };
}
// A share of the whole part, for the table of the schedule.
const weightOf = (amount, part) => (part?.amount_paise ? Math.round((amount * 10000) / part.amount_paise) : null);
// The stage schedule of the part, in its own order, the groups too.
function masterOf(g, part) {
  const { all, leaf } = stagesOf(g),
    mine = all.filter((x) => x.part === part.name);
  return {
    kind: "SCHEDULE",
    name: part.template || null,
    valuePaise: part.amount_paise,
    count: mine.filter(leaf).length,
    lines: mine.map((x) => ({
      code: x.code,
      parent: x.parent_code,
      description: x.name,
      uom: "%",
      rateX4: null,
      qtyTh: null,
      valuePaise: x.amount_paise,
      weightBp: x.weight_bp,
      paid: leaf(x),
    })),
  };
}
// The achieved share of every paid stage up to a day. Step 11 keeps the last share and
// its day, so a day before it reads nothing of that stage.
function progressOf(g, part, date) {
  const { all, leaf } = stagesOf(g);
  return all
    .filter((x) => x.part === part.name && leaf(x) && x.achieved_bp && x.achieved_on && x.achieved_on <= date)
    .map((x) => ({
      code: x.code,
      uom: "%",
      qtyTh: null,
      pctDoneBp: x.achieved_bp,
      valuePaise: shareOf(x.amount_paise, x.achieved_bp),
    }));
}
// The schedules of Step 11 and the ones of a tender (ERP-148). A template is only read here;
// it becomes the schedule of a part through the stage master or the contract terms.
const templates = { Building: building, Bridge: bridge, ...Object.fromEntries(Object.entries(stageTemplates).map(([key, t]) => [key, t.lines])) };
function loadTemplate(g, part, key) {
  check(Object.hasOwn(templates, key ?? ""), 422, "Choose a template");
  return templates[key]();
}
export const stage = {
  key: "STAGE",
  label: "Stage payment",
  basis: "Stage-wise % of work",
  word: "Stage payment",
  flag: "ff.bill.p2214",
  prompts: ["ERP-130", "ERP-134", "ERP-146", "ERP-148"],
  kinds: ["STAGE"],
  billKind: "STAGE",
  picks: "stages",
  again: (_, items) => items.map((i) => ({ stageId: i.stage_id, claimedBp: i.stage_pct_claimed_bp })),
  ownsPart: "This part is paid by its stages",
  // A stage chosen by hand is refused in a part that is billed another way.
  otherWay: byItems,
  masterOf,
  loadTemplate,
  progressOf,
  collect,
  chosen,
  lines,
  refresh,
  recordOf: (g, item) => ({ stage: item.stage_id && g.s.find("proj_payment_stages", item.stage_id) }),
  worthOf: (g, { stage: x, fields: f }) => ({
    contractValuePaise: x.amount_paise,
    weightBp: weightOf(x.amount_paise, partsOf(g).find((p) => p.id === f.part_id)),
    pctDoneBp: f.previous_bp + f.stage_pct_claimed_bp,
  }),
  ledgerLine: (i) => ({ kind: "STAGE", stageId: i.stage_id, claimedBp: i.certified_bp }),
};
