import { check } from "../eng/validators.js";
import { qualityStates, stoppedQuality } from "../../../shared/stores.js";
import { offset, today } from "../updates/store.js";
import { quantity } from "./service.js";
// Which receipt the stock that goes out came from. A receipt whose material may
// not be used yet keeps its quantity in the store.
export const leftOf = (l) => l.accepted_milli - l.returned_milli - l.used_milli;
const linesIn = (s, storeId, itemId) =>
  s.all(
    `SELECT l.*,d.reference,d.kind,d.use_state,d.use_reason FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id
     WHERE l.company_id=? AND d.store_id=? AND l.item_id=? AND d.state='POSTED' AND l.deleted_at IS NULL AND d.deleted_at IS NULL
     AND l.accepted_milli>l.returned_milli+l.used_milli ORDER BY d.received_on DESC,d.reference DESC,l.position DESC`,
    s.c,
    storeId,
    itemId,
  );
// The week of the year a date is in, as the bags are marked.
export function weekOf(day) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return Math.ceil(
    ((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7,
  );
}
// Lots older than the item lasts. Quality may test one again and let it go out.
export function expiredLots(s, storeId, itemId, day) {
  const item = s.one(
    "SELECT i.name,coalesce(p.stock_unit,p.unit) AS unit,p.shelf_life_days AS days FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.id=?",
    s.c,
    itemId,
  );
  if (!item?.days) return [];
  return s
    .all(
      "SELECT * FROM inv_lots WHERE company_id=? AND store_id=? AND item_id=? AND quantity_milli>0 AND made_on<? AND deleted_at IS NULL ORDER BY made_on",
      s.c,
      storeId,
      itemId,
      offset(day, -item.days),
    )
    .filter(
      (t) => !(t.released_on && t.released_on > offset(t.made_on, item.days)),
    )
    .map((t) => ({
      ...t,
      words: `${item.name} from week ${weekOf(t.made_on)} is past ${item.days} days: ask Quality to test or write it off. ${quantity(t.quantity_milli)} ${item.unit}`,
    }));
}
// What the Damaged bin holds of an item. It has a value but may not go out.
export const damagedStock = (s, storeId, itemId) =>
  s.one(
    "SELECT damaged_milli AS n FROM inv_stock WHERE company_id=? AND store_id=? AND item_id=? AND deleted_at IS NULL",
    s.c,
    storeId,
    itemId,
  )?.n ?? 0;
// Why the rest of a received line may not be used, or an empty text.
export const stopWord = (l) =>
  stoppedQuality.includes(l.quality_state)
    ? qualityStates[l.quality_state]
    : l.use_state === "STOPPED"
      ? "use stopped by the Project Manager: " + l.use_reason
      : l.use_state === "WAITING"
        ? "PO awaited, waits for the Project Manager's OK"
        : "";
// What of the stock of a store may not go out, with the reasons.
export function stoppedStock(s, storeId, itemId, day) {
  const rows = linesIn(s, storeId, itemId).filter(stopWord),
    old = expiredLots(s, storeId, itemId, day).filter(
      (t) => !rows.some((l) => l.id === t.source_id),
    ),
    damaged = damagedStock(s, storeId, itemId);
  return {
    milli:
      rows.reduce((n, l) => n + leftOf(l), 0) +
      old.reduce((n, t) => n + t.quantity_milli, 0) +
      damaged,
    lots: old.map((t) => t.id),
    words: [
      ...rows.map(
        (l) =>
          l.reference +
          ": " +
          quantity(leftOf(l)) +
          " " +
          l.unit +
          ", " +
          stopWord(l),
      ),
      ...old.map((t) => t.words),
      ...(damaged ? ["Damaged bin: " + quantity(damaged)] : []),
    ],
  };
}
// Takes a quantity from the receipts: the oldest lot first, then the newest
// receipt. What is left over is stock from before the receipts.
export function take(g, { docType, docId, docNo, movedOn }, line, item, have) {
  const { s } = g,
    { storeId, itemId, outMilli, lineId, wbsCode = null } = line,
    rows = linesIn(s, storeId, itemId),
    stop = stoppedStock(s, storeId, itemId, today(g.deps)),
    old = stop.lots.map((id) => s.find("inv_lots", id).source_id),
    shut = (l) => stopWord(l) || old.includes(l.id);
  // A count can lose stock that may not be used.
  if (!line.anyState)
    check(
      outMilli <= have - stop.milli,
      422,
      "Only " +
        quantity(Math.max(0, have - stop.milli)) +
        " " +
        item.unit +
        " can be used. " +
        stop.words.join(". "),
    );
  const free = line.anyState ? rows : rows.filter((l) => !shut(l)),
    lots = s
      .all(
        "SELECT * FROM inv_lots WHERE company_id=? AND store_id=? AND item_id=? AND quantity_milli>0 AND deleted_at IS NULL ORDER BY made_on,created_at",
        s.c,
        storeId,
        itemId,
      )
      .filter(
        (t) =>
          line.anyState ||
          (!stop.lots.includes(t.id) &&
            !rows.some((l) => l.id === t.source_id && stopWord(l))),
      );
  let left = outMilli;
  const used = [];
  const from = (l, t, milli) => {
    if (!milli) return;
    left -= milli;
    if (l) {
      l.used_milli += milli;
      s.save(
        "inv_grn_lines",
        { used_milli: l.used_milli },
        s.find("inv_grn_lines", l.id),
      );
    }
    if (t)
      s.save(
        "inv_lots",
        { quantity_milli: t.quantity_milli - milli },
        s.find("inv_lots", t.id),
      );
    s.save("inv_stock_uses", {
      project_id: g.projectId ?? item.project_id,
      grn_line_id: l?.id ?? null,
      lot_id: t?.id ?? null,
      doc_type: docType,
      doc_id: docId,
      doc_no: docNo,
      line_id: lineId,
      wbs_code: wbsCode,
      moved_on: movedOn,
      quantity_milli: milli,
    });
    if (l)
      used.push({
        grnLineId: l.id,
        reference: l.reference,
        quantityMilli: milli,
        qualityState: l.quality_state,
        awaited: l.kind === "AWAITED" && l.linked_milli < l.accepted_milli,
      });
  };
  for (const t of lots) {
    const l = free.find((x) => x.id === t.source_id);
    from(l, t, Math.min(left, t.quantity_milli, l ? leftOf(l) : left));
  }
  const inLots = new Set(lots.map((t) => t.source_id));
  for (const l of free)
    if (!inLots.has(l.id)) from(l, null, Math.min(left, leftOf(l)));
  return used;
}
// Gives a quantity back to the receipts and lots an issue took it from, the last
// one first. Only what is good can be used again. Answers what went back where.
export function giveBackUses(g, lineId, milli, good) {
  const { s } = g;
  let left = milli;
  const back = [];
  for (const u of s.all(
    "SELECT * FROM inv_stock_uses WHERE company_id=? AND line_id=? AND quantity_milli>returned_milli AND deleted_at IS NULL ORDER BY rowid DESC",
    s.c,
    lineId,
  )) {
    const part = Math.min(left, u.quantity_milli - u.returned_milli);
    if (!part) break;
    left -= part;
    s.save("inv_stock_uses", { returned_milli: u.returned_milli + part }, u);
    if (u.grn_line_id)
      back.push({ grnLineId: u.grn_line_id, quantityMilli: part });
    if (!good) continue;
    const l = u.grn_line_id && s.find("inv_grn_lines", u.grn_line_id),
      t = u.lot_id && s.find("inv_lots", u.lot_id);
    if (l) s.save("inv_grn_lines", { used_milli: l.used_milli - part }, l);
    if (t) s.save("inv_lots", { quantity_milli: t.quantity_milli + part }, t);
  }
  return back;
}
// The papers that already used some of a received line.
export const usedBy = (s, lineId) =>
  s
    .all(
      "SELECT doc_type,doc_no,wbs_code,moved_on,quantity_milli FROM inv_stock_uses WHERE company_id=? AND grn_line_id=? AND deleted_at IS NULL ORDER BY moved_on,doc_no",
      s.c,
      lineId,
    )
    .map((u) => ({
      docType: u.doc_type,
      docNo: u.doc_no,
      wbsCode: u.wbs_code,
      on: u.moved_on,
      quantityMilli: u.quantity_milli,
    }));
