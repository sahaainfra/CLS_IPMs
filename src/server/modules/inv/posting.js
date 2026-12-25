import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { quantity } from "./service.js";
// The only code that writes inv_stock and inv_stock_moves. Stock is valued at
// the weighted average of each store and item. A posted move is never changed:
// a mistake is put right with a move of its own.
const share = (paise, part, all) => {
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
// goes out at the average of that moment. Answers each line's value and rate.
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
      have = old?.quantity_milli ?? 0,
      worth = old?.value_paise ?? 0,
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
    // The last issue takes what is left, so no paise stay without stock.
    const value = l.inMilli
        ? l.valuePaise
        : out === have
          ? worth
          : share(worth, out, have),
      milli = have + (l.inMilli ?? 0) - out,
      paise = worth + (l.inMilli ? value : -value),
      moved = l.inMilli ?? out;
    s.save(
      "inv_stock",
      {
        quantity_milli: milli,
        value_paise: paise,
        ...(!old && {
          project_id: store.project_id,
          store_id: store.id,
          item_id: item.id,
        }),
      },
      old,
    );
    const { seq } = s.one(
      "SELECT coalesce(max(seq),0)+1 AS seq FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=?",
      s.c,
      store.id,
      item.id,
    );
    const rate_paise = averageRate(value, moved);
    s.save("inv_stock_moves", {
      project_id: store.project_id,
      store_id: store.id,
      item_id: item.id,
      seq,
      moved_on: movedOn,
      doc_type: docType,
      doc_id: docId,
      doc_no: docNo,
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
    return { lineId: l.lineId, valuePaise: value, ratePaise: rate_paise };
  });
}
export const unitOf = (s, itemId) =>
  s.one(
    "SELECT coalesce(stock_unit,unit) AS unit FROM mdm_item_profiles WHERE company_id=? AND id=?",
    s.c,
    itemId,
  )?.unit ?? "";
