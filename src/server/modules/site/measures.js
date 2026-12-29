// The daily measurement of a site: what each gang did, by activity and place. The
// head of the sheet is here; its rows are in site_daily_measures, which the joint
// measurement of Subcontracts compares with its own figures.
import {
  measureCreate,
  measureFlag as flag,
  measureType,
  measureView,
} from "../../../shared/site.js";
import { emit, on } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { checkDrawingRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { randomUUID } from "node:crypto";
import { workHolds } from "../core/workHolds.js";
import { optionOf } from "./options.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  activityOf,
  entryDay,
  hasRole,
  nextNumber,
  offlineFacts,
  orderItemOf,
  photosOf,
  sameVersion,
  siteOf,
  siteRecord,
  siteScope,
  wbsOf,
  wholeOf,
} from "./service.js";
import { items as workItems } from "./workItems.js";
import "../ctr/events.js";
export const sheets = "site_daily_measure_sheets",
  rowsTable = "site_daily_measures";
export const rowsOf = (g, sheetId) =>
  g.s.all(
    "SELECT * FROM site_daily_measures WHERE company_id=? AND sheet_id=? AND deleted_at IS NULL ORDER BY rowid",
    g.s.c,
    sheetId,
  );
// The BOQ line of a WBS code in the approved contract: the same choice as in the
// joint measurement, so that both name the same line.
const boqOf = (g, wbsCode, wanted) =>
  g.s.one(
    `SELECT b.id FROM proj_boq_lines b JOIN proj_records r ON r.id=b.record_id AND r.company_id=b.company_id AND r.project_id=b.project_id AND r.state='APPROVED' AND r.deleted_at IS NULL JOIN proj_wbs w ON w.id=b.wbs_id AND w.deleted_at IS NULL
     WHERE b.company_id=? AND b.project_id=? AND w.code=? AND b.deleted_at IS NULL AND (? IS NULL OR b.id=?) ORDER BY b.created_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    wbsCode,
    wanted ?? null,
    wanted ?? null,
  )?.id;
export function rowOf(g, b, day, source, kept) {
  check(b && typeof b === "object", 422, "Check the measurement");
  const work = orderItemOf(g, b.workOrderItemId),
    item = b.workItemId ? g.s.find(workItems, String(b.workItemId)) : null;
  check(
    !b.workItemId || item?.project_id === g.projectId,
    422,
    "Check the work item",
  );
  const activity = activityOf(g, b.activityId ?? item?.activity_id);
  check(activity, 422, "Choose the activity");
  const wbs = wbsOf(g, work?.item.wbs_code ?? b.wbsCode ?? activity.wbs_code);
  check(wbs, 422, "Choose the WBS code of the work");
  const boq = boqOf(g, wbs, b.boqLineId ?? work?.item.boq_line_id);
  check(boq, 422, "This work has no line in the approved BOQ");
  const quantity = wholeOf(b.quantityMilli, "Write the quantity", {
      needed: true,
    }),
    planned = wholeOf(b.plannedMilli, "Check the planned quantity"),
    reason = textOf(b.reason, "The text is too long", { most: 300 }),
    over = optionOf(g.s, g.projectId, "site.opt.daily_measure_over_plan_pct");
  check(
    !work || !b.unit || b.unit === work.item.unit,
    422,
    "Use the unit of the work order",
  );
  check(
    !planned || quantity * 100 <= planned * (100 + over) || reason,
    422,
    `Give a reason: more than ${over} % above the plan`,
  );
  const crew = (v) => wholeOf(v, "Check the crew", { most: 10000 });
  return {
    day,
    activity_id: activity.id,
    location: textOf(b.location, "Write the place", { needed: true }),
    boq_line_id: boq,
    wbs_code: wbs,
    unit:
      work?.item.unit ??
      textOf(b.unit, "Choose the unit", { needed: true, most: 20 }),
    quantity_milli: quantity,
    planned_qty: planned ?? 0,
    done_by: work ? "SUBCONTRACTOR" : "OWN",
    subcontractor_id: work?.order.subcontractor_id ?? null,
    work_order_item_id: work?.item.id ?? null,
    owner_id: item?.owner_id ?? g.actor.userId,
    reviewer_id: item?.reviewer_id ?? null,
    supervisor_id: item?.supervisor_id ?? null,
    foreman_name: textOf(
      b.foreman ?? item?.foreman_name ?? undefined,
      "Check the name",
    ),
    crew: crew(b.crew ?? item?.crew),
    crew_needed: crew(b.crewNeeded ?? item?.crew_needed),
    proof_files: JSON.stringify(photosOf(g, b.photoIds, kept)),
    proof_note: textOf(b.proof, "Check the number of the proof"),
    reason,
    work_item_id: item?.id ?? null,
    drawing_refs_json: JSON.stringify(
      checkDrawingRefs({
        deps: g.deps,
        actor: g.actor,
        projectId: g.projectId,
        refs: b.drawingRefs ?? [],
        source,
      }),
    ),
    state: "DRAFT",
  };
}
// Two rows for the same work, place and gang would count it twice.
export const sameWork = (r) =>
  [r.activity_id, r.location, r.wbs_code, r.unit, r.work_order_item_id].join(
    "|",
  );
// Makes the sheet of a day, or changes it while it is a draft. The rows of the
// request replace the rows that are there.
export function saveSheet(deps, { actor, params, body: b }, key) {
  const old = params?.id
      ? siteRecord(deps, actor, sheets, params.id, measureCreate, flag)
      : null,
    g = old ?? siteScope(deps, actor, b?.projectId, measureCreate, flag),
    { s } = g;
  if (old) {
    check(old.row.state === "DRAFT", 409, "Only a draft can be changed");
    sameVersion(old.row, b, () => sheetPaper(g, s.find(sheets, old.row.id)));
  }
  return atomic(deps.db, () => {
    const day = old?.row.day ?? entryDay(g, b.day),
      siteId = old ? old.row.site_id : siteOf(g, b.siteId),
      id = old?.row.id ?? randomUUID(),
      facts = offlineFacts(g, b.offline);
    check(
      old ||
        !s.one(
          "SELECT 1 FROM site_daily_measure_sheets WHERE company_id=? AND project_id=? AND coalesce(site_id,'')=? AND day=? AND deleted_at IS NULL",
          s.c,
          g.projectId,
          siteId ?? "",
          day,
        ),
      409,
      "The measurement of this day is entered already",
    );
    const reference = old?.row.reference ?? nextNumber(g, "DMS", key),
      before = rowsOf(g, id),
      kept = before.flatMap((r) => JSON.parse(r.proof_files)),
      source = {
        module: "site",
        docType: measureType,
        docId: id,
        docNo: reference,
      },
      made = listOf(b.rows, "Check the measurement", 200).map((x) =>
        rowOf(g, x, day, source, kept),
      );
    check(
      new Set(made.map(sameWork)).size === made.length,
      422,
      "The same work stands on two rows",
    );
    s.save(
      sheets,
      {
        ...(!old && {
          project_id: g.projectId,
          reference,
          site_id: siteId,
          day,
        }),
        ...facts,
      },
      old?.row,
      id,
    );
    for (const r of before) s.save(rowsTable, { deleted_at: instant(deps) }, r);
    for (const r of made)
      s.save(rowsTable, { project_id: g.projectId, sheet_id: id, ...r });
    return sheetPaper(g, s.find(sheets, id));
  });
}
export function sendSheet(deps, { actor, params }, key) {
  const { row, ...g } = siteRecord(
    deps,
    actor,
    sheets,
    params?.id,
    measureCreate,
    flag,
  );
  check(row.state === "DRAFT", 409, "Only a draft can be sent");
  check(row.created_by === actor.userId, 403, "Only the maker can do this");
  const rows = rowsOf(g, row.id);
  check(rows.length, 422, "Enter the measurement first");
  return atomic(deps.db, () => {
    g.s.save(
      sheets,
      { state: "SUBMITTED", sent_at: instant(deps), sent_back: null },
      row,
    );
    for (const r of rows) g.s.save(rowsTable, { state: "SUBMITTED" }, r);
    return sendPaper(
      g,
      { type: measureType, id: row.id, number: row.reference },
      key,
    );
  });
}
const isEngineer = (s, id, projectId) => {
  const person = s.person(id);
  return !!person && hasRole(person, "SE", projectId);
};
const accrual = (deps, actor, { row, reference, amountPaise, ...more }) =>
  emit(deps, actor, "site.post.work_done_accrual", {
    projectId: row.project_id,
    docType: measureType,
    docId: row.sheet_id,
    docNo: reference,
    docOn: row.day,
    postingDate: today(deps),
    wbsCode: row.wbs_code,
    workOrderItemId: row.work_order_item_id,
    subcontractorId: row.subcontractor_id,
    quantityMilli: row.quantity_milli,
    amountPaise,
    memo: true,
    ...more,
  });
function approved(g, sheet) {
  const { s } = g;
  s.save(sheets, { state: "APPROVED", approved_at: instant(g.deps) }, sheet);
  const rows = rowsOf(g, sheet.id);
  for (const row of rows) {
    const item =
        row.work_order_item_id &&
        s.find("ctr_work_order_items", row.work_order_item_id),
      // Work that is on an approved bill already has its cost there. A memo for
      // it would never be taken back.
      amountPaise =
        item && !onBill(s, row)
          ? Math.round((item.rate_paise * row.quantity_milli) / 1000)
          : 0;
    s.save(rowsTable, { state: "APPROVED", accrued_paise: amountPaise }, row);
    if (amountPaise)
      accrual(g.deps, g.actor, {
        row,
        reference: sheet.reference,
        amountPaise,
        costCode: item.cost_code,
      });
  }
  emit(g.deps, g.actor, "site.dailymeasure.approved", {
    projectId: g.projectId,
    docId: sheet.id,
    docNo: sheet.reference,
    day: sheet.day,
    rowIds: rows.map((r) => r.id),
  });
}
// The daily rows that the measurements of a bill cover: the same item, activity,
// place and days as the daily match of Subcontracts.
const covers = `JOIN ctr_bill_lines l ON l.work_order_item_id=r.work_order_item_id AND l.deleted_at IS NULL
     JOIN ctr_measurements m ON m.id=l.measurement_id AND r.day BETWEEN m.measured_from AND m.measured_to
     JOIN ctr_measurement_lines x ON x.measurement_id=m.id AND x.work_order_item_id=r.work_order_item_id AND x.activity_id=r.activity_id AND x.location=r.location AND x.deleted_at IS NULL`;
const onBill = (s, row) =>
  !!s.one(
    `SELECT 1 FROM site_daily_measures r ${covers} JOIN ctr_bills b ON b.id=l.bill_id AND b.state='APPROVED' AND b.deleted_at IS NULL WHERE r.id=? AND r.company_id=? LIMIT 1`,
    row.id,
    s.c,
  );
// A bill of the work takes the memo back.
function billed(p, actor, deps) {
  const s = store(deps, actor);
  for (const row of s.all(
    `SELECT DISTINCT r.*,h.reference sheet_no,i.cost_code FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id
     JOIN ctr_work_order_items i ON i.id=r.work_order_item_id
     ${covers} AND l.bill_id=?
     WHERE r.company_id=? AND r.project_id=? AND r.accrued_paise>0 AND r.accrual_bill_id IS NULL AND r.deleted_at IS NULL`,
    p.docId,
    s.c,
    p.projectId,
  )) {
    s.save(rowsTable, { accrual_bill_id: p.docId }, row);
    accrual(deps, actor, {
      row,
      reference: row.sheet_no,
      amountPaise: -row.accrued_paise,
      costCode: row.cost_code,
      billId: p.docId,
      billNo: p.docNo,
    });
  }
}
on("ctr.post.bill_approved", billed);
on("ctr.post.final_bill", billed);
export const measureResolver = (deps) =>
  sitePaper(deps, {
    type: measureType,
    table: sheets,
    right: measureView,
    flag,
    link: (x) => "/site/measure?id=" + x.doc_id + "&project=" + x.project_id,
    context(actor, projectId, id) {
      const s = store(deps, actor);
      return {
        pmApproval: optionOf(
          s,
          projectId,
          "site.opt.daily_measure_pm_approval",
        ),
        // A Site Engineer who corrected the draft of the supervisor wrote the
        // figures, so the check goes to the Construction Manager.
        ...(rowsOf({ s }, id).some((r) =>
          isEngineer(s, r.created_by, projectId),
        ) && { makerRole: "SE" }),
      };
    },
    approved,
    returned(g, row, words) {
      g.s.save(sheets, { state: "DRAFT", sent_back: words }, row);
      for (const r of rowsOf(g, row.id))
        g.s.save(rowsTable, { state: "DRAFT" }, r);
    },
    send: sendSheet,
  });
// The sheet as a page reads it. It has no money: the rate is the work order's. A
// row whose hold point is open says so in `waiting` and does not count: the pages of
// the progress add up countedRows() only.
export function sheetPaper(g, sheet) {
  const rows = rowsOf(g, sheet.id),
    waits = rowHolds(g, rows);
  return {
    ...sheet,
    rows: rows.map(({ accrued_paise, ...r }) => ({
      ...r,
      waiting: waits.get(r.id) ?? null,
      photoIds: JSON.parse(r.proof_files),
      drawingRefs: JSON.parse(r.drawing_refs_json),
    })),
  };
}
const rowHolds = (g, rows) =>
  workHolds(
    g,
    rows.map((r) => ({
      id: r.id,
      wbsCode: r.wbs_code,
      activityId: r.activity_id,
      location: r.location,
    })),
  );
export function countedRows(g, rows) {
  const waits = rowHolds(g, rows);
  return rows.filter((r) => !waits.has(r.id));
}
// ERP-095 adds the page of the daily measurement and its routes here.
export const routes = [];
