// What the client did not certify and that can be claimed again (ERP-138). Each cut line
// waits until its reason is gone: the NCR that it names is closed, its dispute is decided
// for us, or a person clears it with a paper. Then the next bill takes it in.
//  - a stage or a milestone: the next bill finds it by itself, and this row holds it;
//  - a measured item of which the client took nothing: its measurements went back to the
//    book, and this row holds them;
//  - what is left of any other line: this row is the line of the next bill.
import { billFlag, billPrepare } from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { clientPaper, dayOf, linkPaper, online, recordScope, textOf } from "./service.js";
const table = "bill_carried_lines",
  json = JSON.stringify,
  parse = JSON.parse;
// An NCR of this project by its number.
export function ncrOf(g, no) {
  if (!no) return null;
  const row = g.s.one(
    "SELECT id,reference FROM qa_ncrs WHERE company_id=? AND project_id=? AND reference=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    String(no).trim(),
  );
  check(row, 422, "This NCR is not in this project");
  return row;
}
// left: { item, reason, note, ncr, paise, milli, entryIds } of one cut line.
export const carry = (g, bill, certificationId, left) =>
  g.s.save(table, {
    project_id: g.projectId,
    bill_id: bill.id,
    certification_id: certificationId,
    item_id: left.item.id ?? null,
    part_id: left.item.part_id ?? null,
    stage_id: left.item.stage_id ?? null,
    milestone_id: left.item.milestone_id ?? null,
    boq_line_id: left.item.boq_line_id ?? null,
    extra_item_id: left.item.extra_item_id ?? null,
    item_code: left.item.item_code ?? null,
    description: left.item.description,
    unit: left.item.unit ?? null,
    rate_paise: left.item.rate_paise ?? null,
    left_milli: left.milli ?? 0,
    amount_paise: left.paise,
    entry_ids_json: json(left.entryIds ?? []),
    reason: left.reason,
    note: left.note ?? null,
    ncr_id: left.ncr?.id ?? null,
    ncr_no: left.ncr?.no ?? null,
  });
const select = `SELECT c.*,n.status ncr_status,n.updated_at ncr_at,x.reference certification,b.reference bill,d.reference dispute,d.state dispute_state,d.id dispute_id
  FROM bill_carried_lines c JOIN bill_certifications x ON x.id=c.certification_id JOIN bill_bills b ON b.id=c.bill_id LEFT JOIN qa_ncrs n ON n.id=c.ncr_id
  LEFT JOIN bill_disputes d ON d.certification_id=c.certification_id AND d.deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(d.lines_json) l WHERE json_extract(l.value,'$.itemId')=c.item_id)
  WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL`;
const ncrGone = (r) => ["CLOSED", "CONCESSION_APPROVED"].includes(r.ncr_status);
// The state of this moment: an NCR that is closed clears its line by itself, a dispute
// that is open keeps it.
const stateOf = (r) =>
  r.state !== "WAITING" ? r.state : r.dispute_state === "OPEN" ? "WAITING" : ncrGone(r) ? "CLEARED" : "WAITING";
export const carriedView = (r) => ({
  id: r.id,
  version: r.version,
  billId: r.bill_id,
  bill: r.bill,
  certification: r.certification,
  itemId: r.item_id,
  code: r.item_code,
  description: r.description,
  amountPaise: r.amount_paise,
  leftMilli: r.left_milli,
  unit: r.unit,
  reason: r.reason,
  note: r.note,
  ncrNo: r.ncr_no,
  dispute: r.dispute ? { reference: r.dispute, state: r.dispute_state } : null,
  state: stateOf(r),
  byNcr: r.state === "WAITING" && stateOf(r) === "CLEARED",
  clearedOn: r.cleared_on,
  clearedNote: r.cleared_note,
});
export const carriedOf = (g, billId = null) =>
  g.s
    .all(select + " AND (? IS NULL OR c.bill_id=?) ORDER BY c.created_at,c.rowid", g.s.c, g.projectId, billId, billId)
    .map((r) => ({ ...carriedView(r), raw: r }));
const holdOf = (r) => {
  if (r.state !== "CLOSED" && r.dispute_state !== "OPEN" && r.ncr_no) return { gate: "NCR", id: r.ncr_id, no: r.ncr_no, reason: "The client did not certify it: the NCR is open" };
  const hold = (no, reason) => ({ gate: "CLIENT_DEFERRED", id: r.id, no, reason });
  if (r.state === "CLOSED") return hold(r.dispute, "The dispute was decided against us");
  if (r.dispute_state === "OPEN") return hold(r.dispute, "In dispute with the client");
  return hold(r.certification, r.note ?? "The client has deferred it in an earlier bill");
};
// Everything that waits or may be billed, read once for a plan. A cut whose dispute is lost
// never comes back by itself; only a later paper of the client clears it.
// hold(key) for a stage, a milestone or an entry, and the lines that stand for themselves.
export function carriedForward(g, exceptId) {
  const rows = g.s.all(select + " AND c.state IN ('WAITING','CLEARED','CLOSED') ORDER BY c.created_at,c.rowid", g.s.c, g.projectId),
    holds = new Map(),
    own = [];
  for (const r of rows) {
    const keys = [r.stage_id, r.milestone_id, ...parse(r.entry_ids_json)].filter(Boolean),
      hold = stateOf(r) === "CLEARED" ? null : holdOf(r);
    if (!keys.length) own.push({ ...r, hold });
    else if (hold) for (const k of keys) holds.set(k, hold);
  }
  const taken = new Set(
    own.length
      ? g.s
          .all(
            `SELECT DISTINCT i.carried_id id FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.company_id=? AND i.project_id=? AND i.carried_id IS NOT NULL AND i.held=0 AND i.deleted_at IS NULL
             AND b.id<>? AND b.deleted_at IS NULL AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED')`,
            g.s.c,
            g.projectId,
            exceptId ?? "",
          )
          .map((x) => x.id)
      : [],
  );
  return { hold: (key) => holds.get(key) ?? null, own: own.filter((r) => !taken.has(r.id)) };
}
// The client certified a later bill: what stood in it is no longer carried.
export function carriedBilled(g, items) {
  const rows = g.s.all("SELECT * FROM bill_carried_lines WHERE company_id=? AND project_id=? AND state IN ('WAITING','CLEARED','CLOSED') AND deleted_at IS NULL", g.s.c, g.projectId);
  if (!rows.length) return;
  const keys = new Set(items.flatMap((i) => [i.carried_id, i.stage_id, i.milestone_id, ...(i.entryIds ?? [])]).filter(Boolean));
  for (const r of rows)
    if ([r.id, r.stage_id, r.milestone_id, ...parse(r.entry_ids_json)].some((k) => keys.has(k))) g.s.save(table, { state: "BILLED" }, r);
}
// A paper says that the reason is gone: a test report, the client's letter.
export function clearCarried(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billPrepare, billFlag),
    { body: b = {} } = r,
    now = g.s.one(select + " AND c.id=?", g.s.c, g.projectId, row.id);
  check(now.dispute_state !== "OPEN", 409, "The dispute is not decided yet");
  check(!row.ncr_id || row.state === "CLOSED", 409, "The NCR clears it when Quality closes it");
  check(["WAITING", "CLOSED"].includes(row.state), 409, "This line is cleared already");
  const file = clientPaper(g, b.fileId, "Attach the paper that clears it");
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        state: "CLEARED",
        cleared_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
        cleared_note: textOf(b.note, "Say why it can be claimed now", { needed: true, most: 300 }),
        cleared_file_id: file,
      },
      row,
    );
    linkPaper(g, table, row.id, file, row.item_code ?? now.bill, key);
    return carriedView(g.s.one(select + " AND c.id=?", g.s.c, g.projectId, row.id));
  });
}
export const routes = [["post", "/bill/carried-lines/:id/clear", billPrepare, clearCarried]];
