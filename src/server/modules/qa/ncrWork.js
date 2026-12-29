// An NCR from its source to its closure: raised by a rejected request, a failed
// test or a person, repaired with its cost and the one who pays, checked again by
// a request of its own, and closed through the approval steps. An open NCR holds
// the bill lines of its work in Subcontracts.
import {
  clearedStates,
  closureType,
  costOwners,
  dispositions,
  ncrCostView,
  ncrCreate,
  ncrDecide,
  ncrFlag,
  ncrKinds,
  ncrView,
  serious,
  severities,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import {
  activityOf,
  may,
  nameOf,
  orderItemOf,
  photosOf,
  sameVersion,
  wbsOf,
} from "../site/service.js";
import { atomic, instant, today } from "../updates/store.js";
import { post, tell } from "./events.js";
import { optionOf } from "./options.js";
import { act, qaPaper, sendForApproval, waitingWith } from "./papers.js";
import { budgetLineOf, linkPhotos, money, nextNumber, oneOf, onlineOnly, qaRecord, qaScope } from "./service.js";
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
      work_order_id: order?.id ?? null,
      cost_owner: fields.cost_owner ?? (firm ? "SUBCONTRACTOR" : "OURS"),
    });
  linkPhotos(g, ncrs, id, photoIds);
  const row = g.s.find(ncrs, id);
  tell(g, "ncr.raised", row, { id });
  return row;
}
// An NCR that a person raises. The register and its route come with ERP-107; until
// then Subcontracts has its own older door.
export function openNcr(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, ncrCreate, ncrFlag),
    activity = activityOf(g, b.activityId),
    wbs = wbsOf(g, b.wbsCode ?? activity?.wbs_code),
    photoIds = photosOf(g, b.photoIds);
  return atomic(deps.db, () =>
    ncrPage(
      g,
      raiseNcr(
        g,
        {
          origin_kind: "OTHER",
          kind: b.kind,
          severity: b.severity,
          defect: b.defect,
          location: b.location,
          activity_id: activity?.id ?? null,
          wbs_code: wbs,
          budget_line_id: budgetLineOf(g, wbs),
          work_order_item_id: b.workOrderItemId,
          photoIds,
        },
        key,
      ),
    ),
  );
}
const mine = (deps, r, right) => qaRecord(deps, r.actor, ncrs, r.params?.id, right, ncrFlag);
const page = (g, id) => ncrPage(g, g.s.find(ncrs, id));
// What is done about it, its cost and who pays. The back-charge itself is a debit
// note of Subcontracts and is not made here.
export function planRepair(deps, r) {
  const { row, ...g } = mine(deps, r, ncrDecide),
    b = r.body;
  onlineOnly(b);
  sameVersion(row, b, () => page(g, row.id));
  check(["OPEN", "RECTIFIED"].includes(row.status), 409, "This NCR is being closed");
  check(row.backcharge_status !== "POSTED", 409, "This NCR is already recovered");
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
  const owner = oneOf(b.costOwner ?? row.cost_owner, costOwners, "Choose who pays"),
    cost = money(b.costPaise);
  return atomic(deps.db, () => {
    g.s.save(
      ncrs,
      {
        disposition: oneOf(b.disposition ?? row.disposition, dispositions, "Choose what is done"),
        cost_owner: owner,
        cost_code: code,
        ...(cost !== null && { rectification_paise: cost }),
        resolution: textOf(b.plan, "The text is too long", { most: 1000 }) ?? row.resolution,
      },
      row,
    );
    return page(g, row.id);
  });
}
export function rectify(deps, r) {
  const { row, ...g } = mine(deps, r, ncrCreate),
    b = r.body;
  sameVersion(row, b, () => page(g, row.id));
  check(row.status === "OPEN", 409, "This NCR is repaired already");
  const words = textOf(b.words, "Write what was done", { needed: true, most: 1000 });
  return atomic(deps.db, () => {
    g.s.save(ncrs, { status: "RECTIFIED", rectified_at: instant(deps), resolution: words }, row);
    tell(g, "ncr.rectified", row, { id: row.id });
    return page(g, row.id);
  });
}
// The Quality Engineer verifies the repair with an approved request, and sends the
// NCR for its closure.
export function sendClosure(deps, r, key) {
  const { row, ...g } = mine(deps, r, ncrCreate),
    b = r.body ?? {};
  onlineOnly(b);
  check(row.status === "RECTIFIED", 409, "Repair the NCR first");
  const recheck = g.s.find("qa_inspection_requests", String(b.reinspectionId ?? row.reinspection_id ?? ""));
  check(
    recheck?.project_id === g.projectId &&
      clearedStates.includes(recheck.state) &&
      recheck.finalized_at >= row.rectified_at,
    422,
    "Choose the approved request that checked the repair",
  );
  // Our own cost goes to the budget with the closure, so it needs its place there.
  check(
    row.cost_owner !== "OURS" ||
      !row.rectification_paise ||
      (row.wbs_code && codeOf(g, row)),
    422,
    "Choose the WBS code and the cost code of the repair",
  );
  return atomic(deps.db, () => {
    g.s.save(
      ncrs,
      { status: "CLOSURE_REVIEW", reinspection_id: recheck.id, sent_back: null },
      row,
    );
    sendForApproval(g, { type: closureType, id: row.id, number: row.reference }, key);
    return page(g, row.id);
  });
}
export function decideClosure(deps, r, key) {
  const { row, ...g } = mine(deps, r, ncrView);
  onlineOnly(r.body);
  act(g, closureType, row.id, { action: r.body?.action, comment: r.body?.comment }, key);
  return page(g, row.id);
}
const codeOf = (g, row) =>
  row.cost_code ?? g.s.find("bud_lines", row.budget_line_id ?? "")?.cost_code ?? null;
// Closed: the cost goes where it belongs, once.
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
    waitingWith: waitingWith(g, closureType, row.id),
    sentBack: row.sent_back,
    closedAt: row.closed_at,
    raisedBy: nameOf(g.s, row.created_by),
  };
}
export const closureResolver = (deps) =>
  qaPaper(deps, {
    type: closureType,
    table: ncrs,
    stateKey: "status",
    scope: (d, actor, projectId) => qaScope(d, actor, projectId, ncrView, ncrFlag),
    right: ncrView,
    flag: ncrFlag,
    waiting: "CLOSURE_REVIEW",
    link: (x) => "/qa/ncrs?id=" + x.doc_id + "&project=" + x.project_id,
    // The Project Manager is asked for a Major or Critical one, by the option.
    context(actor, projectId, id) {
      const g = qaScope(deps, actor, projectId, ncrView, ncrFlag);
      return {
        pmClosure:
          serious(g.s.find(ncrs, id).severity) &&
          optionOf(g.s, projectId, "qa.opt.ncr_pm_closure"),
      };
    },
    approved: closed,
    returned: (g, row, words) =>
      g.s.save(ncrs, { status: "RECTIFIED", sent_back: words }, row),
    send: sendClosure,
  });
export const routes = [
  ["post", "/qa/ncrs/:id/repair", ncrDecide, planRepair],
  ["post", "/qa/ncrs/:id/rectify", ncrCreate, rectify],
  ["post", "/qa/ncrs/:id/closure", ncrCreate, sendClosure],
  ["post", "/qa/ncrs/:id/closure/decide", ncrView, decideClosure],
];
