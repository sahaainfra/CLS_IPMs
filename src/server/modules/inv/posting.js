import { damagedBin } from "../../../shared/stores.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { mustBeDecided } from "./protocol.js";
import { quantity } from "./service.js";
import { releaseReduction } from "./reductionBook.js";
import { take } from "./uses.js";
// The only code that writes inv_stock and inv_stock_moves. Stock is valued at
// the weighted average of each store and item. A posted move is never changed:
// a mistake is put right with a move of its own.
export const share = (paise, part, all) => {
  // Paise times thousandths is more than a plain number holds.
  const top = BigInt(paise) * BigInt(part),
    under = BigInt(all);
  return Number((2n * top + under) / (2n * under));
};
export const valueOf = (milli, ratePaise) => share(milli, ratePaise, 1000);
export const averageRate = (valuePaise, milli) =>
  milli ? share(valuePaise, 1000, milli) : 0;
const whole = (n) => Number.isSafeInteger(n) && n > 0;
export const stockOf = (s, storeId, itemId) =>
  s.one(
    "SELECT * FROM inv_stock WHERE company_id=? AND store_id=? AND item_id=? AND deleted_at IS NULL",
    s.c,
    storeId,
    itemId,
  );
// Posts all lines of one document, or none. A line comes in with its value, or
// goes out at the average of that moment. What goes back to its vendor goes out
// at the value it came in with (`returnOf` is its received line). Answers each
// line's value, its rate and the receipts it came from. A `damaged` line comes
// into the Damaged bin, or goes out of it, and leaves the stock and its average
// alone.
export function post(g, { docType, docId, docNo, movedOn, lines }) {
  const { s } = g;
  check(
    g.deps.db.isTransaction &&
      [docType, docId, docNo].every(valid) &&
      date(movedOn) &&
      lines?.length,
    422,
    "Check the stock document",
  );
  // Whatever calls it: no stock moves while the paper waits for a decision.
  mustBeDecided(g, docType, docId);
  return lines.map((l) => {
    const store = s.find("inv_stores", l.storeId),
      item = s.find("mdm_items", l.itemId);
    check(
      store && item && item.project_id === store.project_id && valid(l.lineId),
      422,
      "Check store and item",
    );
    check(store.state === "ACTIVE", 422, store.name + " is closed");
    check(
      whole(l.inMilli) !== whole(l.outMilli) &&
        (!l.inMilli ||
          (Number.isSafeInteger(l.valuePaise) && l.valuePaise >= 0)),
      422,
      "Check the quantity",
    );
    check(
      !s.one(
        "SELECT 1 FROM inv_stock_moves WHERE company_id=? AND store_id=? AND doc_type=? AND line_id=?",
        s.c,
        store.id,
        docType,
        l.lineId,
      ),
      409,
      docNo + " is posted already",
    );
    const old = stockOf(s, store.id, item.id),
      bin = l.damaged ? "damaged" : null,
      have = old?.[bin ? "damaged_milli" : "quantity_milli"] ?? 0,
      worth = old?.[bin ? "damaged_paise" : "value_paise"] ?? 0,
      out = l.outMilli ?? 0;
    check(
      out <= have,
      422,
      "Only " +
        quantity(have) +
        " " +
        unitOf(s, item.id) +
        " in stock at " +
        store.name,
    );
    const uses =
      out && !l.returnOf && !bin
        ? take(
            g,
            { docType, docId, docNo, movedOn },
            l,
            { unit: unitOf(s, item.id), project_id: store.project_id },
            have,
          )
        : [];
    const releasedPaise =
      out && !bin
        ? releaseReduction(g, { docType, docId, docNo }, l, out, have, movedOn)
        : 0;
    // The last issue takes what is left, so no paise stay without stock.
    const value = l.inMilli
        ? l.valuePaise
        : out === have
          ? worth
          : l.returnOf
            ? Math.min(worth, l.valuePaise)
            : share(worth, out, have),
      left = have + (l.inMilli ?? 0) - out,
      rest = worth + (l.inMilli ? value : -value),
      milli = bin ? (old?.quantity_milli ?? 0) : left,
      paise = bin ? (old?.value_paise ?? 0) : rest,
      moved = l.inMilli ?? out;
    s.save(
      "inv_stock",
      {
        quantity_milli: milli,
        value_paise: paise,
        ...(bin && { damaged_milli: left, damaged_paise: rest }),
        ...(!old && {
          project_id: store.project_id,
          store_id: store.id,
          item_id: item.id,
        }),
      },
      old,
    );
    const rate_paise = averageRate(value, moved);
    s.save("inv_stock_moves", {
      project_id: store.project_id,
      store_id: store.id,
      item_id: item.id,
      seq: nextSeq(s, store.id, item.id),
      moved_on: movedOn,
      doc_type: docType,
      doc_id: docId,
      doc_no: docNo,
      bin: l.damaged ? damagedBin : null,
      line_id: l.lineId,
      in_milli: l.inMilli ?? 0,
      out_milli: out,
      rate_paise,
      value_paise: value,
      balance_milli: milli,
      balance_paise: paise,
      average_paise: averageRate(paise, milli),
      wbs_code: l.wbsCode ?? null,
      budget_line_id: l.budgetLineId ?? null,
      cost_code: l.costCode ?? null,
    });
    return {
      lineId: l.lineId,
      valuePaise: value,
      ratePaise: rate_paise,
      releasedPaise,
      uses,
    };
  });
}
const nextSeq = (s, storeId, itemId) =>
  s.one(
    "SELECT coalesce(max(seq),0)+1 AS seq FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=?",
    s.c,
    storeId,
    itemId,
  ).seq;
export const rateMove = "GRN_RATE",
  returnMove = "GRN_RETURN",
  costMove = "TRANSFER_COST";
// Corrects the value a received line came in with. Every move after it took its
// share of the difference with it; what is left belongs to the stock. Posted
// moves stay as they are: the item card gets one row without a quantity.
export function revalue(
  g,
  {
    lineId,
    correctionId,
    docId,
    docNo,
    movedOn,
    paise,
    docType = "INV_GRN",
    moveType = rateMove,
  },
) {
  const { s } = g,
    receipt = s.one(
      "SELECT * FROM inv_stock_moves WHERE company_id=? AND line_id=? AND doc_type=? AND in_milli>0",
      s.c,
      lineId,
      docType,
    ),
    effects = [];
  check(
    g.deps.db.isTransaction && receipt && Number.isSafeInteger(paise),
    422,
    "Check the correction",
  );
  if (!paise) return { stockPaise: 0, usedPaise: 0, effects };
  let left = paise,
    have = receipt.balance_milli,
    last = null;
  for (const m of s.all(
    "SELECT * FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND seq>? ORDER BY seq",
    s.c,
    receipt.store_id,
    receipt.item_id,
    receipt.seq,
  )) {
    // What went back to its vendor was taken out at its own value.
    if (m.out_milli && m.doc_type !== returnMove) {
      const part = Math.sign(left) * share(Math.abs(left), m.out_milli, have);
      last = { move: m, paise: part };
      left -= part;
      effects.push(last);
    }
    have = m.balance_milli;
  }
  const old = stockOf(s, receipt.store_id, receipt.item_id),
    // Without stock, or without so much value, the rest belongs to what was used.
    stock = old.quantity_milli ? Math.max(left, -old.value_paise) : 0;
  if (left !== stock) {
    check(last, 409, "The value of the stock is less than the correction");
    last.paise += left - stock;
  }
  if (stock) {
    const balance = old.value_paise + stock;
    s.save("inv_stock", { value_paise: balance }, old);
    s.save("inv_stock_moves", {
      project_id: receipt.project_id,
      store_id: receipt.store_id,
      item_id: receipt.item_id,
      seq: nextSeq(s, receipt.store_id, receipt.item_id),
      moved_on: movedOn,
      doc_type: moveType,
      doc_id: docId,
      doc_no: docNo,
      line_id: correctionId,
      value_paise: stock,
      balance_milli: old.quantity_milli,
      balance_paise: balance,
      average_paise: averageRate(balance, old.quantity_milli),
      wbs_code: receipt.wbs_code,
      budget_line_id: receipt.budget_line_id,
      cost_code: receipt.cost_code,
    });
  }
  return {
    stockPaise: stock,
    usedPaise: paise - stock,
    effects: effects.filter((e) => e.paise),
  };
}
// Adds a cost to what lies in the Damaged bin.
export function raiseDamaged(
  g,
  { storeId, itemId, correctionId, docId, docNo, movedOn, paise },
) {
  const { s } = g,
    old = stockOf(s, storeId, itemId);
  check(
    g.deps.db.isTransaction && old && Number.isSafeInteger(paise) && paise > 0,
    422,
    "Check the correction",
  );
  s.save("inv_stock", { damaged_paise: old.damaged_paise + paise }, old);
  s.save("inv_stock_moves", {
    project_id: old.project_id,
    store_id: storeId,
    item_id: itemId,
    seq: nextSeq(s, storeId, itemId),
    moved_on: movedOn,
    doc_type: costMove,
    doc_id: docId,
    doc_no: docNo,
    bin: damagedBin,
    line_id: correctionId,
    value_paise: paise,
    balance_milli: old.quantity_milli,
    balance_paise: old.value_paise,
    average_paise: averageRate(old.value_paise, old.quantity_milli),
  });
}
export const unitOf = (s, itemId) =>
  s.one(
    "SELECT coalesce(stock_unit,unit) AS unit FROM mdm_item_profiles WHERE company_id=? AND id=?",
    s.c,
    itemId,
  )?.unit ?? "";
