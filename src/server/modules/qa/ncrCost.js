// What the repair of an NCR costs, line by line: labour, material, machines and tests. A
// person enters who, what and how much. The rate comes from a master that is approved
// already: the wage rates of the project, the average of its stores or its last order, the
// hire agreement or the rate library of a machine, the order of a laboratory. Where there
// is none the line has no amount, and the NCR cannot be closed before there is one.
import {
  costKinds,
  costSources,
  ncrCostView,
  ncrCreate,
  ncrDone,
  ncrFlag,
} from "../../../shared/qa.js";
import { emit } from "../../platform/events/index.js";
import { statusOf } from "../ctr/debitNotes.js";
import { openCost, liveNote } from "../ctr/debitSources.js";
import { debitView } from "../../../shared/debitNotes.js";
import { baseUnit, convertRate } from "../mdm/units.js";
import { averageRate } from "../inv/posting.js";
import { lastRates } from "../proc/rates.js";
import { check, valid } from "../eng/validators.js";
import { textOf } from "../engg/service.js";
import { dayRate, idleChoices } from "../site/hindranceIdle.js";
import { may, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant } from "../updates/store.js";
import { indiaDay, onlineOnly, qaRecord } from "./service.js";
export const costs = "qa_ncr_costs";
const ncrs = "qa_ncrs",
  parts = { labour: "LABOUR", material: "MATERIAL", machine: "MACHINE", test: "TEST" };
// ---------- the rates ----------
// The stores of the project hold an item at its average. Without stock the last approved
// order of the project says what it costs at the site.
function materialRate(g, item, unit) {
  const stock = g.s.one(
      "SELECT sum(quantity_milli) milli,sum(value_paise) paise FROM inv_stock WHERE company_id=? AND project_id=? AND item_id=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      item.id,
    ),
    average = stock.milli ? averageRate(stock.paise, stock.milli) : 0;
  if (average) return { id: item.id, source: "STORE_AVERAGE", paise: average };
  for (const r of lastRates(g, item.id, 5)) {
    const paise = convertRate(g.s, item.id, r.landedPaise, r.unit, unit);
    if (paise) return { id: r.id, source: "LAST_ORDER", paise };
  }
  return null;
}
const rateOf = (g, x, day) =>
  x.kind === "MATERIAL"
    ? materialRate(g, { id: x.item_id }, x.unit)
    : x.kind === "TEST"
      ? labOrder(g, x.test_request_id)
      : dayRate(g, { ...x, kind: x.kind === "MACHINE" ? "PLANT" : "LABOUR" }, day);
function labOrder(g, id) {
  const r = g.s.find("qa_test_requests", id);
  return r?.amount_paise ? { id: r.id, source: "LAB_ORDER", paise: r.amount_paise } : null;
}
function priced(g, x, day) {
  const rate = rateOf(g, x, day);
  return {
    rate_paise: rate?.paise || null,
    rate_source: rate?.paise ? rate.source : null,
    rate_id: rate?.paise ? rate.id : null,
    rate_on: rate?.paise ? day : null,
    amount_paise: rate?.paise ? Math.round((rate.paise * x.quantity_milli) / 1000) : null,
  };
}
// ---------- the lines ----------
const quantity = (value) => {
  const n = wholeOf(value, "Enter the quantity", { needed: true, most: 1e9 });
  check(n > 0, 422, "Enter the quantity");
  return n;
};
const readers = {
  labour(g, x) {
    const trade = textOf(x?.trade, "Choose the trade", { needed: true, most: 80 }),
      skill = textOf(x.skill, "Choose the trade", { most: 80 }),
      contractor = textOf(x.contractor, "Check the name", { most: 120 });
    return {
      trade,
      skill,
      contractor,
      label: [trade, skill, contractor].filter(Boolean).join(" · "),
      unit: "man-day",
      quantity_milli: quantity(x.daysMilli),
    };
  },
  material(g, x) {
    const item = valid(x?.itemId) && g.s.find("mdm_items", x.itemId),
      unit = item && baseUnit(g.s, item.id);
    check(item, 422, "Choose an item of the Item Master");
    check(unit, 422, "This item has no unit in the Item Master");
    return { item_id: item.id, label: item.name, unit, quantity_milli: quantity(x.quantityMilli) };
  },
  machine(g, x) {
    const m =
      valid(x?.machineId) &&
      g.s.one(
        "SELECT * FROM plant_machines WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        x.machineId,
      );
    check(m, 422, "Choose a machine of this project");
    return {
      machine_id: m.id,
      hired: m.hired,
      label: [m.name, m.site_tag].filter(Boolean).join(" · "),
      unit: "day",
      quantity_milli: quantity(x.daysMilli),
    };
  },
  test(g, x, row) {
    const r = valid(x?.testRequestId) && g.s.find("qa_test_requests", x.testRequestId);
    check(
      r && r.ncr_id === row.id && r.state !== "CANCELLED",
      422,
      "Choose a test that was ordered for this NCR",
    );
    return { test_request_id: r.id, label: r.reference + " · " + r.title, unit: "order", quantity_milli: 1000 };
  },
};
const sameLine = (x) =>
  x.item_id ?? x.machine_id ?? x.test_request_id ?? [x.trade, x.skill, x.contractor].join("|").toLowerCase();
function linesFrom(g, row, b) {
  const out = [];
  for (const [part, kind] of Object.entries(parts)) {
    const list = b[part] ?? [];
    check(Array.isArray(list) && list.length <= 40, 422, "Check the lines of the cost");
    for (const x of list) out.push({ kind, ...readers[part](g, x, row) });
  }
  check(
    new Set(out.map((x) => x.kind + sameLine(x))).size === out.length,
    422,
    "Enter each one in one line only",
  );
  return out;
}
export const costLines = (g, id) =>
  g.s.all(
    `SELECT c.*,m.hired FROM ${costs} c LEFT JOIN plant_machines m ON m.id=c.machine_id WHERE c.company_id=? AND c.ncr_id=? AND c.deleted_at IS NULL ORDER BY c.position`,
    g.s.c,
    id,
  );
const total = (lines) => lines.reduce((n, x) => n + (x.amount_paise ?? 0), 0);
// The day of the rates: when the repair was done, or today while it goes on.
const rateDay = (g, row) => (row.rectified_at ? indiaDay(row.rectified_at) : g.day);
export const costOpen = (row) =>
  ["OPEN", "RECTIFIED"].includes(row.status) && row.backcharge_status !== "POSTED";
function mayChange(row) {
  check(!ncrDone.includes(row.status), 409, "This NCR is closed");
  check(["OPEN", "RECTIFIED"].includes(row.status), 409, "This NCR is being closed");
  check(row.backcharge_status !== "POSTED", 409, "This NCR is already recovered");
}
// ---------- the back-charge ----------
// Called in the save of the cost and of the one who pays. Subcontracts makes the one draft
// debit note and keeps it at the amount of the NCR; once it is sent, the cost stands.
export function chargeBack(g, old, next) {
  const owed = next.cost_owner === "SUBCONTRACTOR" ? (next.rectification_paise ?? 0) : 0,
    had = old.cost_owner === "SUBCONTRACTOR" ? (old.rectification_paise ?? 0) : 0;
  if (owed !== had) openCost(g.s, "NCR", old.id);
  check(owed || !liveNote(g.s, "NCR", old.id), 409, "Cancel the draft debit note first");
  check(
    !owed || ["SUBCONTRACTOR", "WORK_ORDER"].includes(old.responsible_type),
    422,
    "This work has no subcontractor. Choose another one who pays",
  );
  return {
    ...next,
    backcharge_paise: owed || null,
    backcharge_status: owed ? "PENDING" : null,
  };
}
export const tellCharge = (g, old, row) =>
  row.backcharge_status === "PENDING" &&
  (row.backcharge_paise !== old.backcharge_paise || old.backcharge_status !== "PENDING") &&
  emit(g.deps, g.actor, "qa.ncr.backcharge", { projectId: g.projectId, docNo: row.reference, id: row.id });
function saveTotal(g, row) {
  const sum = total(costLines(g, row.id)),
    id = g.s.save(ncrs, chargeBack(g, row, { cost_owner: row.cost_owner, rectification_paise: sum }), row);
  tellCharge(g, row, g.s.find(ncrs, id));
  return g.s.find(ncrs, id);
}
// PUT qa/ncrs/:id/cost : the whole list. The server prices it.
export function saveCost(deps, { actor, params, body: b = {} }) {
  const { row, ...g } = qaRecord(deps, actor, ncrs, params?.id, ncrCreate, ncrFlag);
  onlineOnly(b);
  sameVersion(row, b, () => costPage(g, row));
  mayChange(row);
  const lines = linesFrom(g, row, b),
    day = rateDay(g, row);
  return atomic(deps.db, () => {
    for (const { hired, ...x } of costLines(g, row.id))
      g.s.save(costs, { deleted_at: instant(deps) }, x);
    lines.forEach(({ hired, ...x }, position) =>
      g.s.save(costs, {
        project_id: g.projectId,
        ncr_id: row.id,
        position,
        ...x,
        ...priced(g, { ...x, hired }, day),
      }),
    );
    return costPage(g, saveTotal(g, row));
  });
}
// A rate that was approved after the line was written is taken when the NCR goes for its
// closure. What has a rate keeps it.
export function priceOpen(g, row) {
  const open = costLines(g, row.id).filter((x) => x.rate_paise === null);
  if (!open.length) return row;
  const day = rateDay(g, row);
  for (const { hired, ...x } of open) {
    const now = priced(g, { ...x, hired }, day);
    check(now.rate_paise, 422, `No approved rate: ${x.label}`);
    g.s.save(costs, now, x);
  }
  return saveTotal(g, row);
}
// ---------- what the page shows ----------
// Who may not see money reads what was used, and no rate and no amount.
export function costPage(g, row) {
  const sees = may(g, ncrCostView),
    lines = costLines(g, row.id),
    note = liveNote(g.s, "NCR", row.id);
  return {
    version: row.version,
    lines: lines.map((x) => ({
      id: x.id,
      kind: x.kind,
      kindWord: costKinds[x.kind],
      label: x.label,
      unit: x.unit,
      quantityMilli: x.quantity_milli,
      trade: x.trade,
      skill: x.skill,
      contractor: x.contractor,
      itemId: x.item_id,
      machineId: x.machine_id,
      testRequestId: x.test_request_id,
      noRate: x.rate_paise === null,
      ...(sees && {
        ratePaise: x.rate_paise,
        rateSource: costSources[x.rate_source] ?? null,
        rateOn: x.rate_on,
        amountPaise: x.amount_paise,
      }),
    })),
    missing: lines.filter((x) => x.rate_paise === null).length,
    ...(sees && { totalPaise: row.rectification_paise }),
    debitNote: note && {
      id: note.id,
      reference: note.reference,
      status: statusOf({ deps: g.deps, actor: g.actor, s: g.s, projectId: g.projectId, note }),
      answer: note.answer_words,
      ...(sees && { amountPaise: note.amount_paise }),
      open: may(g, debitView),
    },
    canChange: costOpen(row) && may(g, ncrCreate) && (!note || note.state === "DRAFT"),
  };
}
// GET qa/ncrs/:id/cost-choices : the trades, machines and tests that a line can name.
export function costChoices(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, ncrs, params?.id, ncrCreate, ncrFlag);
  return {
    ...idleChoices(g),
    items: g.s.all(
      `SELECT i.id,i.code,i.name,coalesce(sum(x.quantity_milli),0)>0 stocked FROM mdm_items i JOIN inv_stock x ON x.item_id=i.id AND x.project_id=? AND x.deleted_at IS NULL
       WHERE i.company_id=? AND i.deleted_at IS NULL GROUP BY i.id ORDER BY i.name`,
      g.projectId,
      g.s.c,
    ),
    tests: g.s.all(
      "SELECT id,reference,title FROM qa_test_requests WHERE company_id=? AND ncr_id=? AND state<>'CANCELLED' AND deleted_at IS NULL ORDER BY reference",
      g.s.c,
      row.id,
    ),
  };
}
export const routes = [
  ["get", "/qa/ncrs/:id/cost-choices", ncrCreate, costChoices],
  ["put", "/qa/ncrs/:id/cost", ncrCreate, saveCost],
];
