// Rented shuttering against its hirer: what came, what went back and in which
// condition, what is lost, what is still with us, and what the hirer claimed.
import {
  areaOf,
  moveEntity,
  outcomes,
  pieceStates,
  shutView,
  units,
} from "../../../shared/shuttering.js";
import { check, valid } from "../eng/validators.js";
import { partnerName } from "../engg/service.js";
import { hirersOf } from "./rent.js";
import { hireOn, inList, shutProjects } from "./service.js";
import { layersOf, sumOf } from "./stock.js";
// The lines of the papers with a hirer: receipts, returns and approved losses.
const linesOf = (s, codes, vendorId) =>
  s.all(
    `SELECT l.item_id,l.quantity_milli AS milli,l.from_state,l.outcome,m.id,m.reference,m.day,m.kind,m.reason,m.challan_no,m.project_id,
       (SELECT count(*) FROM core_record_files f WHERE f.company_id=m.company_id AND f.entity_type='${moveEntity}' AND f.entity_id=m.id AND f.deleted_at IS NULL) AS photos
     FROM shut_move_lines l JOIN shut_moves m ON m.id=l.move_id JOIN shut_items i ON i.id=l.item_id AND i.ownership='RENTED'
     WHERE l.company_id=? AND m.project_id IN (${inList(codes)}) AND (?='' OR i.vendor_id=?) AND l.deleted_at IS NULL AND m.deleted_at IS NULL
       AND (m.kind IN ('RECEIVE','RETURN') AND m.state='POSTED' OR m.kind='LOSS' AND m.state='APPROVED') ORDER BY m.day DESC,m.reference DESC,l.position`,
    s.c,
    ...codes,
    vendorId,
    vendorId,
  );
// What our own approved papers say about a damage or a loss of an item, less what
// other claims of the hirer have taken already.
export function recordedOf(s, item, outcome, exceptBill = "") {
  const said = s.one(
      `SELECT coalesce(sum(l.quantity_milli),0) AS n FROM shut_move_lines l JOIN shut_moves m ON m.id=l.move_id AND m.kind='LOSS' AND m.state='APPROVED' AND m.deleted_at IS NULL
       WHERE l.company_id=? AND l.item_id=? AND l.outcome=? AND l.deleted_at IS NULL`,
      s.c,
      item.id,
      outcome,
    ).n,
    taken = s.one(
      `SELECT coalesce(sum(l.held_milli),0) AS n FROM shut_hire_bill_lines l JOIN shut_hire_bills b ON b.id=l.bill_id AND b.kind='CLAIM' AND b.deleted_at IS NULL AND b.id<>?
       WHERE l.company_id=? AND l.item_id=? AND l.outcome=? AND l.deleted_at IS NULL`,
      exceptBill,
      s.c,
      item.id,
      outcome,
    ).n;
  return Math.max(0, said - taken);
}
// The papers that show it: our photos and the words about the condition.
export const proofOf = (s, item) =>
  linesOf(s, [item.hire_project], item.vendor_id)
    .filter((l) => l.item_id === item.id && l.kind !== "RECEIVE")
    .map(paperView);
const paperView = (l) => ({
  id: l.id,
  reference: l.reference,
  day: l.day,
  kind: l.kind,
  milli: l.milli,
  condition: l.outcome ? outcomes[l.outcome] : pieceStates[l.from_state],
  note: l.reason,
  photos: l.photos,
});
// Rented items of a project whose papers and pieces do not agree.
export const unexplained = (s, projectId) => {
  const papers = Map.groupBy(linesOf(s, [projectId], ""), (l) => l.item_id),
    here = Map.groupBy(layersOf(s, [projectId]), (l) => l.item_id);
  return [...papers].flatMap(([id, lines]) => {
    const left = sumOf(
      lines.map((l) => ({
        milli:
          l.kind === "RECEIVE"
            ? l.milli
            : l.kind === "RETURN" || l.outcome === "LOST"
              ? -l.milli
              : 0,
      })),
    );
    return left === sumOf(here.get(id) ?? [])
      ? []
      : [s.find("shut_items", id).name + " · The pieces and the papers differ"];
  });
};
export function returnsView(deps, { actor, query = {} }) {
  const x = shutProjects(deps, actor, query.projectId),
    { s } = x,
    open = x.chosen.filter((p) => hireOn(s, p.code)),
    codes = open.map((p) => p.code),
    hirers = codes.length ? hirersOf(s, codes) : [],
    vendorId = query.vendorId ?? "";
  check(
    !vendorId || (valid(vendorId) && hirers.some((h) => h.vendorId === vendorId)),
    422,
    "Choose the hirer",
  );
  if (!codes.length)
    return { off: true, projects: x.projects, hirers, rows: [] };
  const lines = Map.groupBy(linesOf(s, codes, vendorId), (l) => l.item_id),
    layers = Map.groupBy(
      layersOf(s, codes).filter((l) => l.ownership === "RENTED"),
      (l) => l.item_id,
    ),
    claims = Map.groupBy(
      s.all(
        `SELECT l.item_id,l.outcome,l.billed_milli AS milli,l.held_milli AS held,b.state FROM shut_hire_bill_lines l JOIN shut_hire_bills b ON b.id=l.bill_id AND b.kind='CLAIM' AND b.deleted_at IS NULL
         WHERE l.company_id=? AND l.project_id IN (${inList(codes)}) AND l.deleted_at IS NULL`,
        s.c,
        ...codes,
      ),
      (l) => l.item_id,
    ),
    items = s.all(
      `SELECT * FROM shut_items WHERE company_id=? AND ownership='RENTED' AND hire_project IN (${inList(codes)}) AND (?='' OR vendor_id=?) AND deleted_at IS NULL ORDER BY name,code`,
      s.c,
      ...codes,
      vendorId,
      vendorId,
    );
  return {
    projects: x.projects,
    hirers: hirers.map((h) => ({ id: h.vendorId, name: h.name })),
    rows: items.flatMap((i) => {
      const mine = lines.get(i.id) ?? [],
        here = layers.get(i.id) ?? [],
        sum = (test) => sumOf(mine.filter(test)),
        receivedMilli = sum((l) => l.kind === "RECEIVE"),
        returnedMilli = sum((l) => l.kind === "RETURN"),
        damagedMilli = sum((l) => l.kind === "RETURN" && l.from_state === "SCRAP"),
        repairMilli = sum((l) => l.kind === "RETURN" && l.from_state === "REPAIR"),
        lostMilli = sum((l) => l.kind === "LOSS" && l.outcome === "LOST"),
        withUsMilli = sumOf(here);
      if (!mine.length) return [];
      return [
        {
          id: i.id,
          item: i.name,
          code: i.code,
          unitLabel: units[i.unit],
          project: i.hire_project,
          vendor: partnerName(s, i.vendor_id),
          receivedMilli,
          returnedMilli,
          goodMilli: returnedMilli - damagedMilli - repairMilli,
          repairMilli,
          damagedMilli,
          lostMilli,
          withUsMilli,
          scrapHereMilli: sumOf(here.filter((l) => l.state === "SCRAP")),
          squareMilli: areaOf(withUsMilli, i.area_milli),
          // Nothing is left over when every piece has its paper.
          differenceMilli: receivedMilli - returnedMilli - lostMilli - withUsMilli,
          claimedMilli: sumOf(claims.get(i.id) ?? []),
          agreedMilli: sumOf(
            (claims.get(i.id) ?? []).filter((c) => c.state === "APPROVED"),
            "held",
          ),
          papers: mine.filter((l) => l.kind !== "RECEIVE").map(paperView),
        },
      ];
    }),
  };
}
export const routes = [["get", "/shut/returns", shutView, returnsView]];
