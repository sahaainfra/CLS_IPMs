// The two gates that Client billing answers itself: the drawing that the work was
// measured on, and the quantity of the contract. A line is { entries } of the
// measurement book, or { stage }.
import { refStates } from "../engg/drawingRefs.js";
import { beyondGate, mostOf } from "./beyond.js";
import { sum } from "./calc.js";
const json = JSON.stringify,
  figure = (milli) =>
    (milli / 1000).toLocaleString("en-IN", {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    });
// The rows of the site behind the entries, the first day first. They stay as they
// were approved; the entry only names them.
export const sourcesOf = (g, entryIds) =>
  entryIds.length
    ? g.s.all(
        `SELECT m.*,x.entry_id,h.reference sheet_no,h.approved_at FROM bill_mb_sources x JOIN site_daily_measures m ON m.id=x.source_id LEFT JOIN site_daily_measure_sheets h ON h.id=m.sheet_id
         WHERE x.company_id=? AND x.entry_id IN (SELECT value FROM json_each(?)) AND x.deleted_at IS NULL ORDER BY m.day,h.reference,m.rowid`,
        g.s.c,
        json(entryIds),
      )
    : [];
// The record of a stage in the measurement book, for its place and its photos.
export const stageRecord = (g, stageId) =>
  g.s.one(
    "SELECT * FROM bill_mb_entries WHERE company_id=? AND stage_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY measured_on DESC,created_at DESC LIMIT 1",
    g.s.c,
    stageId,
  );
export const entriesOfLine = (g, line) =>
  line.entries?.length ? line.entries : [line.stage && stageRecord(g, line.stage.id)].filter(Boolean);
// ---------- the drawing ----------
// The revision that the work was measured on must be the one in force.
export function drawingOf(g, line) {
  const entries = entriesOfLine(g, line),
    refs = [
      ...entries.flatMap((e) => JSON.parse(e.drawing_refs_json ?? "[]")),
      ...sourcesOf(g, entries.map((e) => e.id)).flatMap((r) => JSON.parse(r.drawing_refs_json)),
      ...(line.rows ?? []).flatMap((r) => JSON.parse(r.drawing_refs_json)),
    ];
  if (!refs.length) return { word: "NOT_CHECKED", reason: "No drawing is named" };
  const states = [...refStates(g.s, g.projectId, refs).values()],
    gone = states.find((r) => r.withdrawnAt),
    old = gone ?? states.find((r) => r.supersededAt);
  return old
    ? {
        id: old.drawingId,
        no: old.drawingNo + " Rev " + old.revision,
        reason: gone
          ? "Withdrawn"
          : "Superseded by Rev " + (old.inForce ?? old.supersededBy ?? "?"),
      }
    : {
        word: "ELIGIBLE",
        id: states[0]?.drawingId ?? null,
        no: states[0] ? states[0].drawingNo + " Rev " + states[0].revision : null,
      };
}
// ---------- the quantity of the contract ----------
// What the book has of this item up to and with these entries, against the quantity
// of the BOQ and the deviation that the contract allows.
export function limitOf(g, line) {
  const entries = line.entries ?? [],
    boqId = entries[0]?.boq_line_id ?? line.boqLineId;
  if (line.stage || line.milestone) return { word: "NOT_NEEDED" };
  if (!boqId) return { word: "NOT_CHECKED", reason: "The item is not in the BOQ of the ERP" };
  const boq = g.s.find("proj_boq_lines", boqId),
    all = g.s.all(
      "SELECT id,quantity_milli FROM bill_mb_entries WHERE company_id=? AND boq_line_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY measured_on,reference",
      g.s.c,
      boqId,
    ),
    mine = new Set(entries.map((e) => e.id)),
    last = entries.length ? all.findLastIndex((e) => mine.has(e.id)) : all.length - 1,
    done = sum(all.slice(0, last + 1), "quantity_milli") + (line.rows ? sum(line.rows, "quantity_milli") : 0),
    most = mostOf(g, boq.quantity_milli),
    words = `${figure(done)} of ${figure(boq.quantity_milli)} ${boq.unit}`;
  // A line of a bill is on one side of the limit (ERP-137): what is past it follows its
  // statement. A row that stands in no bill yet is only compared.
  if (line.beyond === true) return beyondGate(g, { ...line, boqLineId: boqId }, words + " in the contract");
  if (line.beyond === false) return { word: "ELIGIBLE", reason: words };
  return done > most
    ? { id: boq.id, no: null, reason: words + " in the contract" }
    : { word: "ELIGIBLE", reason: words };
}
