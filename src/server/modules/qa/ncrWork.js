// An NCR from its source to its closure: raised by a rejected request, a failed
// test or a person, repaired with its cost and the one who pays, checked again by
// a request of its own, and closed through the approval steps. An open NCR holds
// the bill lines of its work in Subcontracts.
import {
  clearedStates,
  closureType,
  concessionType,
  consultantWitness,
  costOwners,
  dispositions,
  ncrCostView,
  ncrCreate,
  ncrDecide,
  ncrFlag,
  ncrKinds,
  ncrView,
  portalFlag,
  requestApprove,
  serious,
  severities,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { dayOf, textOf } from "../engg/service.js";
import { may, nameOf, orderItemOf, photosOf, sameVersion } from "../site/service.js";
import { atomic, instant, today } from "../updates/store.js";
import { nothingOpen } from "./capa.js";
import { post, tell } from "./events.js";
import { chargeBack, priceOpen, tellCharge } from "./ncrCost.js";
import { optionOf } from "./options.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { linkPhotos, money, nextNumber, oneOf, onlineOnly, qaRecord, qaScope } from "./service.js";
export const ncrs = "qa_ncrs";
// Called inside the save of its source. x holds the columns that the source knows;
// whose work it is comes from the item of the work order.
export function raiseNcr(g, x, key) {
  const { subcontractor_id, work_order_item_id, photoIds = [], ...fields } = x,
    order = work_order_item_id ? orderItemOf(g, work_order_item_id).order : null,
    firm = g.s.find("ctr_subcontractors", order?.subcontractor_id ?? subcontractor_id ?? "");
  oneOf(fields.severity, severities, "Choose the severity");
  oneOf(fields.kind, ncrKinds, "Choose what went wrong");
  const plant = !firm && fields.responsible_plant_id,
    id = g.s.save(ncrs, {
      project_id: g.projectId,
      reference: nextNumber(g, "NCR", key),
      status: "OPEN",
      found_on: today(g.deps),
      responsible_type: firm ? "SUBCONTRACTOR" : plant ? "PLANT" : "OURS",
      responsible_id: firm?.partner_id ?? (plant || g.projectId),
      ...fields,
      defect: textOf(fields.defect, "Write what is wrong", { needed: true, most: 1000 }),
      location: textOf(fields.location, "Name the place", { needed: true }),
      photo_ids_json: JSON.stringify(photoIds),
      work_order_id: order?.id ?? null,
      ctr_wo_item_id: order ? work_order_item_id : null,
      cost_owner: fields.cost_owner ?? (firm ? "SUBCONTRACTOR" : "OURS"),
    });
  linkPhotos(g, ncrs, id, photoIds);
  const row = g.s.find(ncrs, id);
  tell(g, "ncr.raised", row, { id });
  return row;
}
const mine = (deps, r, right, flag = ncrFlag) => qaRecord(deps, r.actor, ncrs, r.params?.id, right, flag);
const page = (g, id) => ncrPage(g, g.s.find(ncrs, id));
// What is done about it, by whom and until when, and who pays. "Use as it is" is a
// concession and goes to the Project Manager. The amount comes from the lines of the cost
// (ncrCost.js) and is never typed.
export function planRepair(deps, r, key) {
  const { row, ...g } = mine(deps, r, ncrDecide),
    b = r.body;
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(["OPEN", "RECTIFIED"].includes(row.status), 409, "This NCR is being closed");
  check(row.backcharge_status !== "POSTED", 409, "This NCR is already recovered");
  check(b.costPaise === undefined, 422, "Enter the cost by its lines");
  const code = b.costCode ?? row.cost_code ?? null;
  check(
    !code ||
      g.s.one(
        "SELECT 1 FROM fin_cost_codes WHERE company_id=? AND code=? AND state='ACTIVE' AND deleted_at IS NULL",
        g.s.c,
        String(code),
      ),
    422,
    "Choose an active cost code",
  );
  const disposition = oneOf(b.disposition ?? row.disposition, dispositions, "Choose what is done"),
    asItIs = disposition === "USE_AS_IS",
    owner = oneOf(b.costOwner ?? row.cost_owner, costOwners, "Choose who pays"),
    plan = textOf(b.plan, "The text is too long", { most: 1000 }),
    reason = textOf(b.reason, "Give the reason in 10 letters or more", { needed: asItIs, most: 1000 }),
    rate = money(b.reducedRatePaise);
  check(!asItIs || reason.length >= 10, 422, "Give the reason in 10 letters or more");
  check(rate === null || (asItIs && rate > 0), 422, "A lower rate goes with a concession only");
  return atomic(deps.db, () => {
    const fields = chargeBack(g, row, {
      disposition,
      cost_owner: owner,
      cost_code: code,
      rectification_paise: row.rectification_paise,
      plan: plan ?? row.plan,
      plan_by: textOf(b.planBy, "Check the name", { most: 120 }) ?? row.plan_by,
      plan_due_on: dayOf(b.dueOn, "Check the date") ?? row.plan_due_on,
      sent_back: null,
      concession_reason: asItIs ? reason : null,
      structural: Number(asItIs && b.structural === true),
      reduced_rate_paise: rate,
      consultant_state: null,
    });
    g.s.save(ncrs, fields, row);
    tellCharge(g, row, g.s.find(ncrs, row.id));
    return asItIs ? askConcession(g, row.id, key) : page(g, row.id);
  });
}
// Before the last decisions: every line has its rate, and our own cost has its place in
// the budget.
function costReady(g, found) {
  const row = priceOpen(g, found);
  check(
    row.cost_owner !== "OURS" ||
      !row.rectification_paise ||
      (row.wbs_code && codeOf(g, row)),
    422,
    "Choose the WBS code and the cost code of the repair",
  );
  return row;
}
function askConcession(g, id, key) {
  const row = costReady(g, g.s.find(ncrs, id));
  g.s.save(ncrs, { status: "CONCESSION_REVIEW", sent_back: null }, row);
  sendForApproval(g, { type: concessionType, id, number: row.reference }, key + "-concession");
  return page(g, id);
}
// The maker sends a concession again that came back.
export function sendConcession(deps, r, key) {
  const { row, ...g } = mine(deps, r, ncrDecide);
  onlineOnly(r.body ?? {});
  check(
    ["OPEN", "RECTIFIED"].includes(row.status) && row.disposition === "USE_AS_IS",
    409,
    "This NCR asks for no concession",
  );
  return atomic(deps.db, () => askConcession(g, row.id, key));
}
export function rectify(deps, r) {
  const { row, ...g } = mine(deps, r, ncrCreate),
    b = r.body;
  sameVersion(row, b, () => page(g, row.id));
  // Where the check of the repair failed the site repairs again. Only a request that is
  // approved after the last repair counts for the closure.
  check(["OPEN", "RECTIFIED"].includes(row.status), 409, "This NCR is being closed");
  check(row.disposition, 409, "The Quality Manager first decides what is done");
  const words = textOf(b.words, "Write what was done", { needed: true, most: 1000 }),
    photos = photosOf(g, b.photoIds);
  check(photos.length, 422, "Add a photo of the repaired work");
  return atomic(deps.db, () => {
    linkPhotos(g, ncrs, row.id, photos);
    g.s.save(
      ncrs,
      {
        status: "RECTIFIED",
        rectified_at: instant(deps),
        resolution: words,
        repair_photo_ids_json: JSON.stringify([...JSON.parse(row.repair_photo_ids_json), ...photos]),
        reinspection_id: null,
      },
      row,
    );
    tell(g, "ncr.rectified", row, { id: row.id });
    return page(g, row.id);
  });
}
// The requests that can show that the repair is right: approved after the repair, for the
// same work or asked for again because of this NCR.
export const rechecks = (g, row) =>
  row.rectified_at
    ? g.s.all(
        `SELECT id,reference,title,location,finalized_at FROM qa_inspection_requests
         WHERE company_id=?1 AND project_id=?2 AND state IN (SELECT value FROM json_each(?3)) AND finalized_at>=?4 AND deleted_at IS NULL
          AND (?5 IS NULL OR wbs_code=?5 OR reinspection_of_id=?6) ORDER BY reinspection_of_id IS NOT ?6,finalized_at DESC LIMIT 50`,
        g.s.c,
        g.projectId,
        JSON.stringify(clearedStates),
        row.rectified_at,
        row.wbs_code,
        row.origin_id,
      )
    : [];
// The Quality Engineer verifies the repair with an approved request, and sends the
// NCR for its closure.
export function sendClosure(deps, r, key) {
  const { row: found, ...g } = mine(deps, r, requestApprove),
    b = r.body ?? {};
  onlineOnly(b);
  check(found.status === "RECTIFIED", 409, "Repair the NCR first");
  const id = String(b.reinspectionId ?? found.reinspection_id ?? "");
  check(
    rechecks(g, found).some((x) => x.id === id),
    422,
    "Choose the approved request that checked the repair",
  );
  nothingOpen(g, found);
  return atomic(deps.db, () => {
    const row = costReady(g, found);
    g.s.save(
      ncrs,
      { status: "CLOSURE_REVIEW", reinspection_id: id, sent_back: null },
      row,
    );
    sendForApproval(g, { type: closureType, id: row.id, number: row.reference }, key);
    return page(g, row.id);
  });
}
// One step of the closure or of the concession, from the page of the NCR.
export const paperOf = (row) =>
  row.status === "CONCESSION_REVIEW" ? concessionType : closureType;
export function decideNcr(deps, r, key) {
  const { row, ...g } = mine(deps, r, ncrView);
  onlineOnly(r.body);
  check(["CONCESSION_REVIEW", "CLOSURE_REVIEW"].includes(row.status), 409, "This paper waits for nobody");
  act(g, paperOf(row), row.id, { action: r.body?.action, comment: r.body?.comment }, key);
  return page(g, row.id);
}
// The client's consultant signs that a structural element stays as it is. The portal shows
// the consultant this and nothing else of the NCR.
export function signConcession(deps, r) {
  const { row, ...g } = mine(deps, r, consultantWitness, portalFlag);
  onlineOnly(r.body ?? {});
  check(
    row.status === "CONCESSION_REVIEW" && row.consultant_state === "INVITED",
    409,
    "This NCR does not wait for the client",
  );
  return atomic(deps.db, () => {
    g.s.save(
      ncrs,
      { consultant_state: "SIGNED", consultant_by: r.actor.userId, consultant_at: instant(deps) },
      row,
    );
    conceded(g, g.s.find(ncrs, row.id));
    const now = g.s.find(ncrs, row.id);
    return { id: now.id, reference: now.reference, status: now.status, version: now.version };
  });
}
const codeOf = (g, row) =>
  row.cost_code ?? g.s.find("bud_lines", row.budget_line_id ?? "")?.cost_code ?? null;
// The Project Manager agreed. Where the project has the client's consultant sign, a
// structural element waits for that signature too.
function agreed(g, row) {
  if (row.structural && optionOf(g.s, g.projectId, "qa.opt.consultant_witness"))
    g.s.save(ncrs, { consultant_state: "INVITED" }, row);
  else conceded(g, row);
}
function conceded(g, row) {
  g.s.save(
    ncrs,
    {
      status: "CONCESSION_APPROVED",
      verified_by: g.actor.userId,
      closed_at: instant(g.deps),
      ...(row.cost_owner === "OURS" && { posted_cost_paise: row.rectification_paise ?? 0 }),
    },
    row,
  );
  tell(g, "ncr.concession_approved", row, { id: row.id });
  settle(g, row);
}
function closed(g, row) {
  g.s.save(
    ncrs,
    {
      status: "CLOSED",
      verified_by: g.actor.userId,
      closed_at: instant(g.deps),
      ...(row.cost_owner === "OURS" && { posted_cost_paise: row.rectification_paise ?? 0 }),
    },
    row,
  );
  tell(g, "ncr.closed", row, { id: row.id });
  settle(g, row);
}
// The cost goes where it belongs, once: our own to the budget line of the repair, the one
// of our batching plant to the loss of the plant. What a subcontractor or a supplier owes
// is posted by their debit note, and here it is only a memo.
function settle(g, row) {
  const amount = row.rectification_paise ?? 0,
    paper = { type: "QA_NCR", id: row.id, number: row.reference };
  if (!amount) return;
  if (row.cost_owner === "OURS")
    post(g, "ncr_rework_cost", {
      ...paper,
      amountPaise: amount,
      wbsCode: row.wbs_code,
      costCode: codeOf(g, row),
      budgetLine: row.budget_line_id,
      costHead: "LABOUR",
      poorQuality: true,
    });
  if (row.cost_owner === "SUBCONTRACTOR")
    post(g, "ncr_backcharge", {
      ...paper,
      amountPaise: amount,
      wbsCode: row.wbs_code,
      party: row.responsible_id,
      debitNote: row.debit_note_id,
      memo: true,
    });
  if (row.cost_owner === "PLANT") post(g, "plant_concrete_rejection", { ...paper, amountPaise: amount });
  if (row.cost_owner === "SUPPLIER")
    post(g, "supplier_rejection", {
      ...paper,
      amountPaise: amount,
      wbsCode: row.wbs_code,
      party: row.responsible_id,
      memo: true,
    });
}
export function ncrPage(g, row) {
  const cost = may(g, ncrCostView);
  return {
    id: row.id,
    version: row.version,
    projectId: row.project_id,
    reference: row.reference,
    status: row.status,
    severity: row.severity,
    kind: row.kind,
    defect: row.defect,
    location: row.location,
    wbsCode: row.wbs_code,
    foundOn: row.found_on,
    originKind: row.origin_kind,
    originId: row.origin_id,
    responsibleType: row.responsible_type,
    workOrderId: row.work_order_id,
    disposition: row.disposition,
    costOwner: row.cost_owner,
    costCode: row.cost_code,
    ...(cost && { costPaise: row.rectification_paise, postedPaise: row.posted_cost_paise }),
    resolution: row.resolution,
    rectifiedAt: row.rectified_at,
    reinspectionId: row.reinspection_id,
    plan: row.plan,
    planBy: row.plan_by,
    planDueOn: row.plan_due_on,
    waitingWith: waitingWith(g, paperOf(row), row.id),
    sentBack: row.sent_back,
    closedAt: row.closed_at,
    raisedBy: nameOf(g.s, row.created_by),
  };
}
const link = (x) => "/qa/ncrs?id=" + x.doc_id + "&project=" + x.project_id,
  scope = (d, actor, projectId) => qaScope(d, actor, projectId, ncrView, ncrFlag),
  paper = (deps, more) =>
    qaPaper(deps, { table: ncrs, stateKey: "status", scope, right: ncrView, flag: ncrFlag, link, ...more });
export const ncrResolvers = (deps) => ({
  [closureType]: paper(deps, {
    type: closureType,
    waiting: "CLOSURE_REVIEW",
    // The Project Manager is asked for a Major or Critical one, by the option.
    context(actor, projectId, id) {
      const g = scope(deps, actor, projectId);
      return {
        pmClosure:
          serious(g.s.find(ncrs, id).severity) &&
          optionOf(g.s, projectId, "qa.opt.ncr_pm_closure"),
      };
    },
    // An action may have been added while the closure was being approved.
    before: (g, row, { action }) => action === "approve" && nothingOpen(g, row),
    approved: closed,
    returned: (g, row, words) =>
      g.s.save(ncrs, { status: "RECTIFIED", sent_back: words }, row),
    send: sendClosure,
  }),
  [concessionType]: paper(deps, {
    type: concessionType,
    waiting: "CONCESSION_REVIEW",
    approved: agreed,
    returned: (g, row, words) =>
      g.s.save(ncrs, { status: row.rectified_at ? "RECTIFIED" : "OPEN", sent_back: words }, row),
    send: sendConcession,
  }),
});
export const routes = [
  ["post", "/qa/ncrs/:id/repair", ncrDecide, planRepair],
  ["post", "/qa/ncrs/:id/rectify", ncrCreate, rectify],
  ["post", "/qa/ncrs/:id/submit", requestApprove, sendClosure],
  ["post", "/qa/ncrs/:id/decide", ncrView, decideNcr],
  ["post", "/qa/ncrs/:id/witness", consultantWitness, signConcession],
];
