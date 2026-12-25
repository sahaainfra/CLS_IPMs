import {
  damagedBin,
  grnType,
  issueType,
  openingType,
  returnType,
  transferType,
} from "../../../shared/stores.js";
import { averageRate, returnMove } from "./posting.js";
// The stock ledger of a period, item by item, the way the item card adds it up.
const parts = [
  "opening",
  "received",
  "transferIn",
  "transferOut",
  "issued",
  "returned",
  "adjusted",
];
// What a move is in the book. What went back to its vendor takes from what was
// received; everything without a kind of its own is an adjustment.
const partOf = (m) =>
  m.doc_type === grnType || m.doc_type === returnMove
    ? ["received", 1]
    : m.doc_type === transferType
      ? m.out_milli
        ? ["transferOut", -1]
        : ["transferIn", 1]
      : m.doc_type === issueType
        ? ["issued", -1]
        : m.doc_type === returnType
          ? ["returned", 1]
          : ["adjusted", 1];
// Paise that a move brings into the book. A corrected rate has no quantity.
export const worthOfMove = (m) =>
  m.out_milli ? -m.value_paise : m.value_paise;
// The stock counted before the ERP opens the day it was counted for.
export const beforePeriod = (m, from) =>
  m.moved_on < from || (m.moved_on === from && m.doc_type === openingType);
export function periodBook(s, { storeIds, itemIds = null, from, to }) {
  const moves = s.all(
      `SELECT * FROM inv_stock_moves WHERE company_id=? AND store_id IN (SELECT value FROM json_each(?)) AND moved_on<=? AND coalesce(bin,'')<>?
       ${itemIds ? "AND item_id IN (SELECT value FROM json_each(?))" : ""} ORDER BY moved_on,seq`,
      s.c,
      JSON.stringify(storeIds),
      to,
      damagedBin,
      ...(itemIds ? [JSON.stringify(itemIds)] : []),
    ),
    books = new Map();
  for (const m of moves) {
    const key = m.store_id + "~" + m.item_id;
    let b = books.get(key);
    if (!b) {
      b = { storeId: m.store_id, itemId: m.item_id, moves: 0 };
      for (const p of [...parts, "in", "out", "closing"])
        b[p] = { milli: 0, paise: 0 };
      books.set(key, b);
    }
    const milli = m.in_milli - m.out_milli,
      paise = worthOfMove(m),
      add = (part, sign = 1) => {
        part.milli += sign * milli;
        part.paise += sign * paise;
      };
    add(b.closing);
    if (beforePeriod(m, from)) {
      add(b.opening);
      continue;
    }
    const [part, sign] = partOf(m);
    add(b[part], sign);
    add(m.out_milli ? b.out : b.in, m.out_milli ? -1 : 1);
    b.moves++;
  }
  return [...books.values()];
}
// The same item in several stores as one line.
export function joined(books) {
  return [...Map.groupBy(books, (b) => b.itemId)].map(([itemId, list]) => {
    const one = { itemId, moves: list.reduce((n, b) => n + b.moves, 0) };
    for (const p of [...parts, "in", "out", "closing"])
      one[p] = {
        milli: list.reduce((n, b) => n + b[p].milli, 0),
        paise: list.reduce((n, b) => n + b[p].paise, 0),
      };
    return one;
  });
}
// The average rate of the store at the end, or of what was there before.
export const rateOf = (b) => {
  for (const x of [b.closing, b.issued, b.opening, b.received])
    if (x.milli > 0) return averageRate(Math.max(0, x.paise), x.milli);
  return 0;
};
