// The daily measurement of a site: what each gang did, by activity and place. The
// head of the sheet is here; its rows are in site_daily_measures, which the joint
// measurement of Subcontracts compares with its own figures.
import {
  deskView,
  measureCreate,
  measureFlag as flag,
  measureType,
  measureView,
} from "../../../shared/site.js";
import { emit, on } from "../../platform/events/index.js";
import { check } from "../eng/validators.js";
import { attachDrawingRefs, checkDrawingRefs } from "../engg/drawingRefs.js";
import { listOf, textOf } from "../engg/service.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { randomUUID } from "node:crypto";
import { workHolds } from "../core/workHolds.js";
import { dimensionsOf } from "../../../shared/siteMeasure.js";
import { elementList } from "../../../shared/siteKeys.js";
import { files } from "../core/files/service.js";
import { measure } from "../ctr/quantity.js";
import { settingOf } from "../ctr/values.js";
import { stopMeasure } from "../hse/permitDays.js";
import { checkedRows, reasonsGiven } from "./measureChecks.js";
import { elementsOf } from "./needs.js";
import { getSelection } from "./selections.js";
import { optionOf } from "./options.js";
import { sendPaper, sitePaper } from "./papers.js";
import {
  activityOf,
  entryDay,
  hasRole,
  may,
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
import "../qa/events.js";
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
// The quantity worked out from the dimensions, with the bar weights of Subcontracts,
// so that both measure alike.
function workedOut(g, unit, rows) {
  check(dimensionsOf(unit), 422, "This unit is entered as a number");
  return measure(
    { unit, description: "" },
    rows,
    settingOf(g.s, g.projectId, "ctr.jms.bar_weights"),
  );
}
// The elements of the drawing that were measured. Only elements of the work of
// this row are taken, from the revision in use. A new row of a work item begins
// with what the person picked for the day in the planning: nobody picks twice.
function measuredElements(g, item, given, day, old) {
  if (given === undefined && (old || !item)) return old?.elements_json ?? "[]";
  const asked = given && elementList(listOf(given, "Check the elements", 500));
  if (asked && !asked.length) return "[]";
  check(item, 422, "Check the elements");
  if (!asked && !may(g, deskView)) return "[]";
  const { drawings, elements } = getSelection(g.deps, {
      actor: g.actor,
      query: { workItemId: item.id, day },
    }),
    known = new Map(elementsOf(g, item, drawings).map((e) => [e.id, e])),
    ids = asked ?? elements.map((e) => e.id).filter((id) => known.has(id));
  check(
    ids.every((id) => known.has(id)),
    422,
    "Check the elements",
  );
  return JSON.stringify(
    ids.map((id) => {
      const { code, wbsCode, drawingNo, revision, revisionId } = known.get(id);
      return { id, code, wbsCode, drawingNo, revision, revisionId };
    }),
  );
}
// One row as it is saved. `old` is the row that it replaces, `id` the name that
// its drawings are kept under.
export function rowOf(g, b, day, source, { old = null, id = old?.id } = {}) {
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
  check(
    !work || !b.unit || b.unit === work.item.unit,
    422,
    "Use the unit of the work order",
  );
  const unit =
      work?.item.unit ??
      textOf(b.unit ?? item?.unit ?? undefined, "Choose the unit", {
        needed: true,
        most: 20,
      }),
    working = listOf(b.working ?? undefined, "Check measurement rows", 2000),
    quantity = working.length
      ? workedOut(g, unit, working)
      : wholeOf(b.quantityMilli, "Write the quantity", { needed: true }),
    // The plan of the day is the plan of its work item. Nobody types over it.
    planned =
      item?.planned_milli != null && item.unit === unit
        ? item.planned_milli
        : wholeOf(b.plannedMilli, "Check the planned quantity");
  const crew = (v) => wholeOf(v, "Check the crew", { most: 10000 }),
    location = textOf(b.location ?? item?.location ?? undefined, "Write the place", {
      needed: true,
    });
  const row = {
    day,
    activity_id: activity.id,
    location,
    boq_line_id: boq,
    wbs_code: wbs,
    unit,
    quantity_milli: quantity,
    planned_qty: planned ?? 0,
    done_by: work ? "SUBCONTRACTOR" : "OWN",
    subcontractor_id: work?.order.subcontractor_id ?? null,
    work_order_item_id: work?.item.id ?? null,
    owner_id: item?.owner_id ?? old?.owner_id ?? g.actor.userId,
    reviewer_id: item?.reviewer_id ?? null,
    supervisor_id: item?.supervisor_id ?? null,
    foreman_name: textOf(
      b.foreman ?? item?.foreman_name ?? undefined,
      "Check the name",
    ),
    crew: crew(b.crew ?? item?.crew),
    crew_needed: crew(b.crewNeeded ?? item?.crew_needed),
    proof_files: JSON.stringify(
      photosOf(g, b.photoIds, old ? JSON.parse(old.proof_files) : []),
    ),
    proof_note: textOf(b.proof, "Check the number of the proof"),
    reason: textOf(b.reason, "The text is too long", { most: 300 }),
    work_item_id: item?.id ?? null,
    working_json: working.length ? JSON.stringify(working) : null,
    elements_json: measuredElements(g, item, b.elements, day, old),
    entered_by: g.actor.userId,
    drawing_refs_json: JSON.stringify(
      attachDrawingRefs({
        deps: g.deps,
        actor: g.actor,
        projectId: g.projectId,
        work: { wbsCode: wbs, activityId: activity.id, locationId: location },
        refs:
          b.drawingRefs ?? (old ? JSON.parse(old.drawing_refs_json) : undefined),
        removed: b.drawingsRemoved,
        source: { ...source, part: id, fresh: !old },
      }),
    ),
    state: "DRAFT",
  };
  // No quantity for a day on which no permit let the work go on (ERP-118).
  stopMeasure(g, row, day);
  return row;
}
// Two rows for the same work, place and gang would count it twice.
export const sameWork = (r) =>
  [r.activity_id, r.location, r.wbs_code, r.unit, r.work_order_item_id].join(
    "|",
  );
const figures = (r) =>
  JSON.stringify(
    [
      "activity_id",
      "location",
      "wbs_code",
      "unit",
      "quantity_milli",
      "planned_qty",
      "work_order_item_id",
      "work_item_id",
      "foreman_name",
      "crew",
      "crew_needed",
      "proof_files",
      "proof_note",
      "reason",
      "working_json",
      "elements_json",
      "drawing_refs_json",
    ].map((k) => r[k] ?? null),
  );
// Photos that a person took for this sheet belong to it from then on, so that the
// people who check it see them.
export function keepMeasurePhotos(g, sheet, ids, key) {
  for (const fileId of new Set(ids)) {
    const free = g.s.one(
      "SELECT 1 FROM core_files f JOIN core_file_meta m ON m.file_id=f.id WHERE f.company_id=? AND f.id=? AND f.created_by=? AND m.entity_type IS NULL",
      g.s.c,
      fileId,
      g.actor.userId,
    );
    if (free)
      files(g.deps).attach(
        g.actor,
        {
          entityType: sheets,
          entityId: sheet.id,
          fileId,
          kind: "PROGRESS",
          caption: sheet.reference,
        },
        [key ?? sheet.id + "-" + sheet.version, "photo", fileId].join("-"),
      );
  }
}
// Makes the sheet of a day, or changes it while it is a draft. The rows of the
// request take the place of the rows that are there: a row with an id, or of the
// same work, keeps its name and its history. With `send` it goes to the check in
// the same step, which a phone without signal needs.
export function saveSheet(deps, { actor, params, body: b }, key) {
  let old = params?.id
    ? siteRecord(deps, actor, sheets, params.id, measureCreate, flag)
    : null;
  const g = old ?? siteScope(deps, actor, b?.projectId, measureCreate, flag),
    { s } = g;
  return atomic(deps.db, () => {
    const day = old?.row.day ?? entryDay(g, b.day),
      siteId = old ? old.row.site_id : siteOf(g, b.siteId),
      facts = offlineFacts(g, b.offline);
    if (!old) {
      // Somebody began the day meanwhile: the person sees both versions.
      const row = s.one(
        "SELECT * FROM site_daily_measure_sheets WHERE company_id=? AND project_id=? AND coalesce(site_id,'')=? AND day=? AND deleted_at IS NULL",
        s.c,
        g.projectId,
        siteId ?? "",
        day,
      );
      check(
        !row || row.state === "DRAFT",
        409,
        "The measurement of this day is entered already",
      );
      old = row && { ...g, row };
    }
    if (old) {
      check(old.row.state === "DRAFT", 409, "Only a draft can be changed");
      sameVersion(old.row, b, () => sheetPaper(g, s.find(sheets, old.row.id)));
    }
    const id = old?.row.id ?? randomUUID(),
      reference = old?.row.reference ?? nextNumber(g, "DMS", key),
      before = rowsOf(g, id),
      source = {
        module: "site",
        docType: measureType,
        docId: id,
        docNo: reference,
      },
      taken = new Set(),
      made = listOf(b.rows, "Check the measurement", 200).map((x) => {
        // A row that somebody took off meanwhile comes back as a new one when the
        // person picks the version of the phone.
        const mine = x?.id ? before.find((r) => r.id === x.id) : null;
        check(!mine || !taken.has(mine.id), 422, "Check the measurement");
        if (mine) taken.add(mine.id);
        return [x, mine];
      }),
      rows = made.map(([x, mine]) => {
        const twin =
            mine ??
            before.find(
              (r) =>
                !taken.has(r.id) &&
                x &&
                (x.workItemId
                  ? r.work_item_id === x.workItemId &&
                    r.work_order_item_id === (x.workOrderItemId ?? null)
                  : !r.work_item_id &&
                    r.activity_id === x.activityId &&
                    r.location === x.location &&
                    r.work_order_item_id === (x.workOrderItemId ?? null)),
            ) ??
            null,
          rowId = twin?.id ?? randomUUID();
        if (twin) taken.add(twin.id);
        return { old: twin, id: rowId, row: rowOf(g, x, day, source, { old: twin, id: rowId }) };
      });
    check(
      new Set(rows.map((r) => sameWork(r.row))).size === rows.length,
      422,
      "The same work stands on two rows",
    );
    const checks = checkedRows(g, id, rows.map((r) => r.row));
    // An entry that waited on a phone is kept as a draft when a reason is missing:
    // the figures of the site are not lost. It cannot be sent without the reason.
    if (!facts.entered_offline)
      reasonsGiven(rows.map((r) => r.row), checks);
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
    for (const r of before.filter((x) => !taken.has(x.id)))
      s.save(rowsTable, { deleted_at: instant(deps) }, r);
    rows.forEach(({ old: was, id: rowId, row }, n) => {
      row.checks_json = JSON.stringify(checks[n]);
      if (!was)
        s.save(rowsTable, { project_id: g.projectId, sheet_id: id, ...row }, null, rowId);
      // A row that nobody touched keeps the person who wrote it.
      else if (figures(was) !== figures(row) || was.checks_json !== row.checks_json)
        s.save(
          rowsTable,
          figures(was) === figures(row) ? { checks_json: row.checks_json } : row,
          was,
        );
    });
    const sheet = s.find(sheets, id);
    keepMeasurePhotos(
      g,
      sheet,
      rows.flatMap((r) => JSON.parse(r.row.proof_files)),
      key,
    );
    // Only its maker sends a sheet. The entry of another person stays in the draft.
    if (
      b.send === true &&
      sheet.created_by === actor.userId &&
      (!facts.entered_offline || !whyNotReady(g, id))
    )
      sendSheet(deps, { actor, params: { id } }, key && key + "-send");
    return sheetPaper(g, s.find(sheets, id));
  });
}
// What still has to be done before a sheet may go to the check.
function ready(g, id) {
  const rows = rowsOf(g, id),
    checks = checkedRows(g, id, rows),
    photos = optionOf(g.s, g.projectId, "site.measure_min_photos");
  check(rows.length, 422, "Enter the measurement first");
  reasonsGiven(rows, checks);
  check(
    rows.every((r) => JSON.parse(r.proof_files).length >= photos),
    422,
    `Photos are missing. Every row needs at least ${photos}`,
  );
  return { rows, checks };
}
export function whyNotReady(g, id) {
  try {
    ready(g, id);
    return null;
  } catch (e) {
    if (e.status !== 422) throw e;
    return e.message;
  }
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
  return atomic(deps.db, () => {
    const { rows, checks } = ready(g, row.id);
    // The drawings are looked at again: a later revision may have come to the site
    // since the row was written.
    for (const r of rows)
      checkDrawingRefs({
        deps,
        actor,
        projectId: g.projectId,
        wbsCode: r.wbs_code,
        refs: JSON.parse(r.drawing_refs_json),
        source: {
          module: "site",
          docType: measureType,
          docId: row.id,
          docNo: row.reference,
          part: r.id,
        },
      });
    g.s.save(
      sheets,
      { state: "SUBMITTED", sent_at: instant(deps), sent_back: null },
      row,
    );
    rows.forEach((r, n) =>
      g.s.save(
        rowsTable,
        { state: "SUBMITTED", checks_json: JSON.stringify(checks[n]) },
        r,
      ),
    );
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
  // A row whose hold point is still open counts when Quality has cleared it.
  const counted = countedRows(g, rows);
  for (const r of rows)
    if (!counted.includes(r)) markWaiting(s, r.id, true);
  emit(g.deps, g.actor, "site.dailymeasure.approved", {
    projectId: g.projectId,
    docId: sheet.id,
    docNo: sheet.reference,
    day: sheet.day,
    rowIds: rows.map((r) => r.id),
    items: counted.map(progressItem),
  });
}
// What Planning takes into the progress of the activities.
const progressItem = (r) => ({
  rowId: r.id,
  activityId: r.activity_id,
  quantityMilli: r.quantity_milli,
  unit: r.unit,
});
function markWaiting(s, id, waits) {
  const row = s.find(rowsTable, id),
    { waits: _, ...checks } = JSON.parse(row.checks_json);
  s.save(
    rowsTable,
    { checks_json: JSON.stringify(waits ? { ...checks, waits: 1 } : checks) },
    row,
  );
}
// An inspection was decided: the approved rows that waited for it count now, each
// once, on the day of their work.
export function countCleared(p, actor, deps) {
  const s = store(deps, actor),
    g = { deps, actor, s, projectId: p.projectId, day: today(deps) },
    waited = s.all(
      "SELECT * FROM site_daily_measures WHERE company_id=? AND project_id=? AND state='APPROVED' AND json_extract(checks_json,'$.waits')=1 AND deleted_at IS NULL ORDER BY day,rowid",
      s.c,
      p.projectId,
    );
  for (const [id, rows] of Map.groupBy(countedRows(g, waited), (r) => r.sheet_id)) {
    const sheet = s.find(sheets, id);
    for (const r of rows) markWaiting(s, r.id, false);
    emit(deps, actor, "site.dailymeasure.counted", {
      projectId: p.projectId,
      docId: id,
      docNo: sheet.reference,
      day: sheet.day,
      items: rows.map(progressItem),
    });
  }
}
on("qa.rfi.decided", countCleared);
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
/** The approved work of subcontractors that no approved bill has on a day, row by
 * row, as the memo of each measurement valued it. */
export const unbilledWork = (s, projectId, day) =>
  s.all(
    `SELECT r.id,r.day,r.sheet_id,r.wbs_code,r.unit,r.quantity_milli,r.accrued_paise,h.reference,
       i.id item_id,i.description,i.cost_code,i.rate_paise,i.event_id,o.reference order_no,c.code partner_code,c.name partner_name
     FROM site_daily_measures r JOIN site_daily_measure_sheets h ON h.id=r.sheet_id JOIN ctr_work_order_items i ON i.id=r.work_order_item_id
     JOIN ctr_work_orders o ON o.id=i.work_order_id LEFT JOIN ctr_subcontractors p ON p.id=r.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=p.partner_id
     LEFT JOIN ctr_bills b ON b.id=r.accrual_bill_id
     WHERE r.company_id=? AND r.project_id=? AND r.accrued_paise>0 AND h.approved_at<? AND (r.accrual_bill_id IS NULL OR b.approved_on>?) AND r.deleted_at IS NULL
     ORDER BY r.day,h.reference,r.rowid`,
    s.c,
    projectId,
    day + "T18:30:00.000Z",
    day,
  );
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
          isEngineer(s, r.entered_by ?? r.created_by, projectId),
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
      working: JSON.parse(r.working_json ?? "[]"),
      elements: JSON.parse(r.elements_json),
      checks: JSON.parse(r.checks_json),
      waiting: waits.get(r.id) ?? null,
      photoIds: JSON.parse(r.proof_files),
      drawingRefs: JSON.parse(r.drawing_refs_json),
    })),
  };
}
// The open hold point of each row, by the id of the row.
export const rowHolds = (g, rows) =>
  workHolds(
    g,
    rows.map((r) => ({
      id: r.id,
      wbsCode: r.wbs_code,
      activityId: r.activity_id,
      location: r.location,
      unit: r.unit,
    })),
  );
export function countedRows(g, rows) {
  const waits = rowHolds(g, rows);
  return rows.filter((r) => !waits.has(r.id));
}
