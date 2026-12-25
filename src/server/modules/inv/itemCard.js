import { createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import {
  adjustmentsPath,
  ageingFlag,
  adjustType,
  countCreate,
  countFlag,
  damagedBin,
  grnType,
  issuesPath,
  issueType,
  openingPath,
  openingType,
  receiptsPath,
  returnsPath,
  returnType,
  storesReport,
  transfersPath,
  transferType,
  writeOffSources,
} from "../../../shared/stores.js";
import { fullDate } from "../../../shared/longDate.js";
import { cash as rupees } from "../../../shared/rupees.js";
import { isEnabled } from "../core/flags.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { offset, today } from "../updates/store.js";
import { writeOffRest } from "./adjustments.js";
import { ageOf } from "./ageing.js";
import { averageRate, stockOf } from "./posting.js";
import { placeFacts, projectFacts } from "./reorder.js";
import { quantity } from "./service.js";
import { cardPlace } from "./stock.js";
// The item card: every move of one item in one store, from the stock ledger.
const pages = {
  [openingType]: openingPath,
  [grnType]: receiptsPath,
  [issueType]: issuesPath,
  [returnType]: returnsPath,
  [transferType]: transfersPath,
  [adjustType]: adjustmentsPath,
};
// The band of the stock and its value after what Finance took off.
function ageingIn(g, storeId, itemId, day) {
  const { s, deps, actor, projectId } = g,
    cell = stockOf(s, storeId, itemId);
  if (
    !cell?.quantity_milli ||
    !isEnabled(deps.db, ageingFlag, deps.config.mode, s.c)
  )
    return null;
  const r = ageOf(g, cell, day),
    values = can(actor, storesReport, { projectId });
  return {
    band: r.band,
    days: r.days,
    reducedPaise: values ? r.reducedPaise : null,
    currentPaise: values ? r.currentPaise : null,
  };
}
// What the Storekeeper may ask to write off here, by its source.
function writeOffs(g, storeId, itemId, day) {
  const { s, deps, actor, projectId } = g;
  if (
    !isEnabled(deps.db, countFlag, deps.config.mode, s.c) ||
    !can(actor, countCreate, { projectId })
  )
    return [];
  const slow = ["SLOW", "NON_MOVING"].includes(
    ageingIn(g, storeId, itemId, day)?.band,
  );
  return Object.keys(writeOffSources)
    .filter((source) => source !== "UNUSED" || slow)
    .map((source) => ({
      source,
      milli: writeOffRest(s, storeId, itemId, source, day),
    }))
    .filter((r) => r.milli > 0);
}
export function itemCard(deps, actor, q = {}) {
  const { g, place, item } = cardPlace(deps, actor, q),
    { s } = g,
    day = today(deps),
    { from = day.slice(0, 8) + "01", to = day } = q;
  check(date(from) && date(to) && from <= to, 422, "Check the period");
  check(offset(from, 366) >= to, 422, "Choose a year or less");
  const moves = s.all(
      // Damaged material stands in a bin of its own and is not in the stock.
      "SELECT * FROM inv_stock_moves WHERE company_id=? AND store_id=? AND item_id=? AND moved_on<=? AND coalesce(bin,'')<>? ORDER BY moved_on,seq",
      s.c,
      place.id,
      item.id,
      to,
      damagedBin,
    ),
    // The stock counted before the ERP opens the day it was counted for.
    before = (m) =>
      m.moved_on < from || (m.moved_on === from && m.doc_type === openingType),
    // A corrected rate has a value and no quantity.
    worth = (m) => (m.out_milli ? -m.value_paise : m.value_paise),
    values = can(actor, storesReport, { projectId: g.projectId }),
    seen = (paise) => (values ? paise : null);
  let milli = 0,
    paise = 0;
  const totals = { inMilli: 0, outMilli: 0, inPaise: 0, outPaise: 0 },
    rows = [];
  for (const m of moves.filter(before)) {
    milli += m.in_milli - m.out_milli;
    paise += worth(m);
  }
  const opening = {
    quantityMilli: milli,
    valuePaise: seen(paise),
    averagePaise: seen(averageRate(paise, milli)),
  };
  for (const m of moves.filter((x) => !before(x))) {
    milli += m.in_milli - m.out_milli;
    paise += worth(m);
    totals.inMilli += m.in_milli;
    totals.outMilli += m.out_milli;
    totals[m.out_milli ? "outPaise" : "inPaise"] += m.value_paise;
    rows.push({
      id: m.id,
      on: m.moved_on,
      reference: m.doc_no,
      path: pages[m.doc_type] ?? null,
      docId: m.doc_id,
      inMilli: m.in_milli,
      outMilli: m.out_milli,
      ratePaise: seen(m.rate_paise),
      valuePaise: seen(m.value_paise),
      balanceMilli: milli,
      balancePaise: seen(paise),
      averagePaise: seen(averageRate(paise, milli)),
    });
  }
  // The balance at the end of each day, for the line above the table.
  const days = [];
  for (let d = from; d <= to; d = offset(d, 1))
    days.push({
      on: d,
      milli:
        rows.findLast((r) => r.on <= d)?.balanceMilli ?? opening.quantityMilli,
    });
  const {
    draftBy: _,
    draftAt: __,
    suggested: ___,
    ...now
  } = placeFacts(g, projectFacts(g), place.id, item.id);
  return {
    project: g.projectId,
    store: place.name,
    storeCode: place.code,
    from,
    to,
    now: {
      ...now,
      valuePaise: seen(now.valuePaise),
      ratePaise: seen(now.ratePaise),
    },
    opening,
    rows,
    totals: {
      ...totals,
      inPaise: seen(totals.inPaise),
      outPaise: seen(totals.outPaise),
    },
    closing: {
      quantityMilli: milli,
      valuePaise: seen(paise),
      averagePaise: seen(averageRate(paise, milli)),
    },
    days,
    values,
    ageing: ageingIn(g, place.id, item.id, day),
    writeOff: writeOffs(g, place.id, item.id, day),
  };
}
const text = (key, label, width) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 18) => ({ key, label, width, type: "money" });
export async function itemCardFile(deps, actor, q) {
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  const card = itemCard(deps, actor, q),
    { unit, item, code } = card.now,
    qty = (milli) => (milli ? quantity(milli) : ""),
    line = (label, x) => ({
      on: "",
      reference: label,
      in: "",
      out: "",
      rate: null,
      value: null,
      balance: quantity(x.quantityMilli),
      worth: x.valuePaise,
      average: x.averagePaise,
    });
  const result = {
    projectId: card.project,
    name: `${item} (${code}) · ${card.store}`,
    columns: [
      text("on", "Date", 13),
      text("reference", "Document", 16),
      text("in", "In, " + unit, 14),
      text("out", "Out, " + unit, 14),
      text("balance", "Balance, " + unit, 16),
      ...(card.values
        ? [
            money("rate", "Rate", 14),
            money("value", "Value"),
            money("worth", "Balance value"),
            money("average", "Average rate", 14),
          ]
        : []),
    ],
    rows: [
      line("Opening balance", card.opening),
      ...card.rows.map((r) => ({
        on: fullDate(r.on),
        reference: r.reference,
        in: qty(r.inMilli),
        out: qty(r.outMilli),
        rate: r.ratePaise,
        value: r.valuePaise,
        balance: quantity(r.balanceMilli),
        worth: r.balancePaise,
        average: r.averagePaise,
      })),
    ],
    totals: {
      reference: "Closing balance",
      in: quantity(card.totals.inMilli),
      out: quantity(card.totals.outMilli),
      balance: quantity(card.closing.quantityMilli),
      worth: card.closing.valuePaise,
    },
    notes: card.values
      ? `Value in ${rupees(card.totals.inPaise)}, value out ${rupees(card.totals.outPaise)}`
      : "",
    single: null,
  };
  return reportPaper(
    deps,
    actor,
    {
      key: "item-card",
      logKey: "inv-item-card",
      title: "Item card",
      asOf: today(deps),
      ...result,
      digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
    },
    { ...q, from: card.from, to: card.to },
  );
}
