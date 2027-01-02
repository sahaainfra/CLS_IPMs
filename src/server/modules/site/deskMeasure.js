// The day's actual of a planned work goes into the draft of the daily
// measurement, so that the quantity is typed once. The draft belongs to the
// measurement (ERP-095): here one row of it is written for the work item, and
// written over when the same day gets a later figure. Where the measurement
// cannot take the row the progress stays and the answer says why.
import {
  measureCreate,
  measureFlag,
  measureType,
} from "../../../shared/site.js";
import { randomUUID } from "node:crypto";
import { isEnabled } from "../core/flags.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { instant } from "../updates/store.js";
import { checkedRows } from "./measureChecks.js";
import { rowOf, rowsOf, rowsTable, sameWork, sheets } from "./measures.js";
import { entryDay, may, nextNumber } from "./service.js";
const indiaDay = (at) =>
  new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const skipped = (reason) => ({ written: false, reason });
export function writeActual(g, item, b, key) {
  const { deps, s } = g;
  if (
    !may(g, measureCreate) ||
    !isEnabled(deps.db, measureFlag, deps.config.mode, s.c)
  )
    return skipped("You do not enter the daily measurement");
  if (!item.activity_id)
    return skipped("The work has no activity. Enter it in the measurement");
  const refs = JSON.parse(item.drawing_refs_json);
  if (shownRefs({ ...g, refs }).some((r) => r.statusWord !== "In use"))
    return skipped("The drawing changed. Enter it in the measurement");
  // What the measurement refuses is undone alone. The progress stays.
  deps.db.exec("SAVEPOINT site_actual");
  try {
    const answer = write(g, item, refs, b, key);
    deps.db.exec("RELEASE site_actual");
    return answer;
  } catch (e) {
    deps.db.exec("ROLLBACK TO site_actual");
    deps.db.exec("RELEASE site_actual");
    if (![409, 422].includes(e.status)) throw e;
    // A refusal of a hard gate stays in its log.
    e.logged?.();
    return skipped(e.message);
  }
}
function write(g, item, refs, b, key) {
  const { s } = g,
    day = entryDay(g, indiaDay(b.offline?.madeAt ?? instant(g.deps))),
    old = s.one(
      "SELECT * FROM site_daily_measure_sheets WHERE company_id=? AND project_id=? AND coalesce(site_id,'')=? AND day=? AND deleted_at IS NULL",
      s.c,
      g.projectId,
      item.site_id ?? "",
      day,
    );
  if (old && old.state !== "DRAFT")
    return skipped("The measurement of this day is sent already");
  const id = old?.id ?? randomUUID(),
    reference = old?.reference ?? nextNumber(g, "DMS", key && key + "-dms"),
    rows = rowsOf(g, id),
    mine = rows.find((r) => r.work_item_id === item.id),
    kept = mine ? JSON.parse(mine.proof_files) : [],
    rowId = mine?.id ?? randomUUID(),
    row = rowOf(
      g,
      {
        workItemId: item.id,
        workOrderItemId: item.work_order_item_id,
        activityId: item.activity_id,
        wbsCode: item.wbs_code,
        location: item.location,
        unit: item.unit,
        quantityMilli: b.actualMilli,
        reason: b.note?.slice(0, 300),
        proof: b.proof,
        photoIds: [...kept, ...(b.photoIds ?? [])],
        drawingRefs: refs,
      },
      day,
      { module: "site", docType: measureType, docId: id, docNo: reference },
      { old: mine, id: rowId },
    );
  if (rows.some((r) => r !== mine && sameWork(r) === sameWork(row)))
    return skipped("The same work stands in the measurement already");
  // The draft takes the figure. A missing reason is asked for when it is sent.
  row.checks_json = JSON.stringify(checkedRows(g, id, [row])[0]);
  if (!old)
    s.save(
      sheets,
      { project_id: g.projectId, reference, site_id: item.site_id, day },
      null,
      id,
    );
  s.save(
    rowsTable,
    mine ? row : { project_id: g.projectId, sheet_id: id, ...row },
    mine,
    rowId,
  );
  return { written: true, reference, day };
}
