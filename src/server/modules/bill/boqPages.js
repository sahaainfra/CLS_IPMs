// The page BOQ billing (ERP-147): every item of the client's BOQ with what is done,
// measured, billed, certified, paid and left, and the card of one item with the records
// that make its figures. It reads; an item changes only by what the client approves. The
// one thing that is said here is the part of the contract that an item belongs to.
import { homeView } from "../../../shared/bill.js";
import { boqFlag as flag } from "../../../shared/billBoq.js";
import { termsEdit } from "../../../shared/billTerms.js";
import { shownRefs } from "../engg/drawingRefs.js";
import { check, valid } from "../eng/validators.js";
import { outsideKind } from "../proj/outsideBoq.js";
import { own } from "../proj/provision.js";
import { atomic, offset, store } from "../updates/store.js";
import { partsOf, typeOfPart } from "./billLines.js";
import { mulDiv, priced, sum } from "./calc.js";
import { itemsAgainstLimit } from "./deviations.js";
import { billProjects, billScope, contractOf, may, online } from "./service.js";
import { dailyOf } from "./types/boq/daily.js";
import { sameItem } from "./types/boq/identity.js";
import { approvedExtras, extraLine, versionsOf } from "./types/boq/items.js";
const known = "bill_qty_forecasts",
  parse = JSON.parse;
// The ids under which the records of an item stand: its line in every version of the BOQ,
// the extra item, or its code in the paper book.
const namesOf = (g, i) => (i.extraItemId ? ["x:" + i.extraItemId] : i.boqLineId ? sameItem(g, i.boqLineId) : ["c:" + i.code]);
const nameOf = (r) => (r.extra_item_id ? "x:" + r.extra_item_id : (r.boq_line_id ?? "c:" + r.item_code));
const grouped = (rows) => Map.groupBy(rows, nameOf);
// ---------- the figures ----------
function figuresOf(g) {
  const all = (sql, ...args) => grouped(g.s.all(sql, g.s.c, g.projectId, ...args)),
    book = all(
      "SELECT boq_line_id,extra_item_id,item_code,state,sum(quantity_milli) milli FROM bill_mb_entries WHERE company_id=? AND project_id=? AND stage_id IS NULL AND state<>'WITHDRAWN' AND deleted_at IS NULL GROUP BY 1,2,3,4",
    ),
    // What the site measured and no entry of the book has yet.
    site = all(
      `SELECT m.boq_line_id,NULL extra_item_id,NULL item_code,sum(m.quantity_milli) milli FROM site_daily_measures m JOIN site_daily_measure_sheets h ON h.id=m.sheet_id AND h.deleted_at IS NULL JOIN proj_boq_lines b ON b.id=m.boq_line_id AND b.unit=m.unit
       JOIN proj_records r ON r.id=b.record_id WHERE m.company_id=? AND m.project_id=? AND r.kind<>? AND m.state IN ('SUBMITTED','APPROVED') AND m.quantity_milli>0 AND m.deleted_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM bill_mb_sources x WHERE x.source_id=m.id AND x.source_type='SITE_MEASUREMENT' AND x.deleted_at IS NULL) GROUP BY 1`,
      outsideKind,
    ),
    // The balance of a rate brings money and no quantity.
    bills = all(
      `SELECT i.boq_line_id,i.extra_item_id,i.item_code,b.state,b.client_state,sum(CASE WHEN i.rate_rule='BALANCE' THEN 0 ELSE i.this_milli END) milli,sum(i.amount_paise) paise,
        sum(CASE WHEN i.rate_rule='BALANCE' THEN 0 ELSE i.certified_milli END) certified,sum(i.certified_paise) certifiedPaise
       FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.company_id=? AND i.project_id=? AND i.item_kind IN ('BOQ','EXTRA') AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') GROUP BY 1,2,3,4,5`,
    );
  return (i) => {
    const names = namesOf(g, i),
      from = (map) => names.flatMap((n) => map.get(n) ?? []),
      entries = from(book),
      lines = from(bills),
      sent = lines.filter((l) => ["SUBMITTED", "CERTIFIED"].includes(l.state)),
      certified = lines.filter((l) => l.state === "CERTIFIED"),
      paid = certified.filter((l) => l.client_state === "PAID"),
      milli = (list, key = "milli") => sum(list, key),
      approvedMilli = i.earlierMilli + milli(entries.filter((e) => e.state === "APPROVED")),
      waitingMilli = milli(entries.filter((e) => e.state !== "APPROVED")) + milli(from(site)),
      executedMilli = approvedMilli + waitingMilli,
      before = { billed: i.known?.billed_milli ?? 0, certified: i.known?.certified_milli ?? 0 },
      atRate = (n) => (i.ratePaise ? priced(n, i.ratePaise) : 0);
    return {
      approvedMilli,
      waitingMilli,
      executedMilli,
      draftMilli: milli(lines) - milli(sent),
      draftPaise: milli(lines, "paise") - milli(sent, "paise"),
      billedMilli: before.billed + milli(sent),
      billedPaise: atRate(before.billed) + milli(sent, "paise"),
      certifiedMilli: before.certified + milli(certified, "certified"),
      certifiedPaise: atRate(before.certified) + milli(certified, "certifiedPaise"),
      // Which item a payment before the ERP was for is not written down.
      paidMilli: before.certified ? null : milli(paid, "certified"),
      paidPaise: before.certified ? null : milli(paid, "certifiedPaise"),
      earlierMilli: i.earlierMilli,
      beforeErp: before,
      balanceMilli: i.contractMilli - executedMilli,
      balancePaise: signed(i.contractMilli - executedMilli, i.ratePaise),
    };
  };
}
const signed = (milli, rate) => (rate ? Math.sign(milli) * priced(Math.abs(milli), rate) : null);
const wordOf = (i, f) =>
  !f.executedMilli && !i.forecastMilli
    ? "NOT_STARTED"
    : i.source === "EXTRA"
      ? f.executedMilli > i.contractMilli
        ? "BEYOND"
        : f.executedMilli === i.contractMilli
          ? "COMPLETE"
          : "WITHIN"
      : ["NEAR", "BEYOND"].includes(i.word)
        ? i.word
        : f.approvedMilli >= i.contractMilli || (i.forecastMilli === 0 && f.approvedMilli > 0 && !f.waitingMilli)
          ? "COMPLETE"
          : "WITHIN";
// Every item with its figures. The words of the limit are those of the page Deviations.
function itemsOf(g) {
  const figures = figuresOf(g),
    parts = partsOf(g),
    replaced = new Map(approvedExtras(g).filter((x) => x.replaces_line_id).flatMap((x) => sameItem(g, x.replaces_line_id).map((id) => [id, x.reference]))),
    place = (i) => (i.partId ? parts.findIndex((p) => p.id === i.partId) : parts.length),
    // Part by part in the order of their codes, the approved extras last.
    order = itemsAgainstLimit(g).sort((a, b) => place(a) - place(b) || a.code.localeCompare(b.code, "en", { numeric: true }));
  return [...order, ...approvedExtras(g).map((x) => ({ ...extraLine(g, x), word: null, usedBp: null, deviationBp: 0, limitBp: null, forecastMilli: null }))].map((i) => {
    const row = { ...i, known: knownRow(g, i) },
      f = figures(row);
    return {
      id: i.boqLineId ?? i.extraItemId ?? i.forecastId,
      key: i.key,
      source: i.source,
      code: i.code,
      name: i.name,
      unit: i.unit,
      wbsCode: i.wbsCode,
      partId: i.partId,
      partName: parts.find((p) => p.id === i.partId)?.name ?? null,
      partSaid: i.partSaid,
      contractMilli: i.contractMilli,
      ratePaise: i.ratePaise,
      contractPaise: i.ratePaise ? priced(i.contractMilli, i.ratePaise) : null,
      ...f,
      doneBp: mulDiv(f.executedMilli, 10000, i.contractMilli),
      limitBp: i.limitBp,
      deviationBp: i.deviationBp,
      usedBp: i.usedBp,
      forecastMilli: i.forecastMilli,
      word: wordOf(i, f),
      replacedBy: i.boqLineId ? (replaced.get(i.boqLineId) ?? null) : null,
      version: i.forecastVersion ?? null,
    };
  });
}
const knownRow = (g, i) => (i.forecastId ? g.s.find(known, i.forecastId) : null);
// The last bill that went to the client and the draft, by part.
function billsOf(g) {
  const rows = g.s.all(
    `SELECT b.id,b.reference,b.state,b.period_to,i.part_id part,sum(i.amount_paise) paise FROM bill_bills b JOIN bill_client_bill_items i ON i.bill_id=b.id AND i.held=0 AND i.item_kind IN ('BOQ','EXTRA') AND i.deleted_at IS NULL
     WHERE b.company_id=? AND b.project_id=? AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') AND b.deleted_at IS NULL GROUP BY 1,5 ORDER BY b.period_to DESC,b.reference DESC`,
      g.s.c,
      g.projectId,
    ),
    parts = partsOf(g),
    bills = [...Map.groupBy(rows, (r) => r.id).values()],
    sent = (b) => ["SUBMITTED", "CERTIFIED"].includes(b[0].state);
  return [bills.find(sent), bills.find((b) => !sent(b))].filter(Boolean).map((b) => ({
    id: b[0].id,
    reference: b[0].reference,
    sent: sent(b),
    amountPaise: sum(b, "paise"),
    parts: b.map((r) => ({ name: parts.find((p) => p.id === r.part)?.name ?? null, amountPaise: r.paise })).sort((x, y) => parts.findIndex((p) => p.name === x.name) - parts.findIndex((p) => p.name === y.name)),
  }));
}
function contractView(g, partId) {
  const contract = contractOf(g),
    parts = partsOf(g).filter((p) => typeOfPart(g, p)?.key === "BOQ"),
    ids = new Set(parts.map((p) => p.id)),
    // An item whose part nobody named is shown until somebody does.
    all = parts.length ? itemsOf(g).filter((i) => !i.partId || ids.has(i.partId)) : [],
    versions = versionsOf(g);
  check(!partId || ids.has(partId), 422, "Choose a part of this contract");
  return {
    projectId: g.projectId,
    project: g.projects[0].name,
    contractId: contract.id,
    contractNo: contract.contract_no,
    version: { number: versions.length, reference: versions[0].reference },
    versions,
    parts: parts.map((p) => ({ id: p.id, name: p.name, valuePaise: p.amount_paise, count: all.filter((i) => i.partId === p.id).length })),
    unnamed: all.filter((i) => !i.partId).length,
    items: all.filter((i) => !partId || i.partId === partId),
    bills: parts.length ? billsOf(g) : [],
    can: { part: may(g, termsEdit) },
  };
}
export function listBoq(deps, { actor, query: q = {} }) {
  const row = q.contractId ? (valid(q.contractId) ? store(deps, actor).find("proj_contracts", q.contractId) : null) : undefined;
  check(row !== null, 404, "Record not found");
  const projects = billProjects(deps, actor, row ? row.project_id : q.projectId, homeView, flag);
  return {
    contracts: projects
      .map((p) => billScope(deps, actor, p.code, homeView, flag))
      .filter((g) => g.s.one("SELECT 1 FROM proj_contracts WHERE company_id=? AND project_id=? AND approval='APPROVED' AND deleted_at IS NULL", g.s.c, g.projectId))
      .map((g) => contractView(g, row || projects.length === 1 ? q.partId : null)),
  };
}
// ---------- one item ----------
// Its id is the line of the BOQ, the extra item, or the row of the paper book.
function itemScope(deps, actor, id, right) {
  const s = store(deps, actor),
    row = valid(id) ? ["proj_boq_lines", "bill_extra_items", known].map((t) => s.find(t, id)).find((r) => r && !r.deleted_at) : null;
  check(row, 404, "Record not found");
  const g = billScope(deps, actor, row.project_id, right, flag),
    item = itemsOf(g).find((i) => i.id === id || (i.source === "BOQ" && sameItem(g, i.id).includes(id)));
  check(item, 404, "Record not found");
  return { g, item };
}
const recent = 31;
export function getItem(deps, { actor, params }) {
  const { g, item } = itemScope(deps, actor, params.id, homeView),
    names = new Set(namesOf(g, { boqLineId: item.source === "BOQ" ? item.id : null, extraItemId: item.source === "EXTRA" ? item.id : null, code: item.code })),
    mine = (list) => list.filter((r) => names.has(nameOf(r))),
    entries = mine(
      g.s.all(
        `SELECT e.*,b.reference bill FROM bill_mb_entries e LEFT JOIN bill_client_bill_items i ON i.id=e.item_id LEFT JOIN bill_bills b ON b.id=i.bill_id
         WHERE e.company_id=? AND e.project_id=? AND e.stage_id IS NULL AND e.state<>'WITHDRAWN' AND e.deleted_at IS NULL ORDER BY e.measured_on DESC,e.reference DESC`,
        g.s.c,
        g.projectId,
      ),
    ),
    bills = mine(
      g.s.all(
        `SELECT i.*,b.reference bill,b.id billId,b.state billState,b.client_state FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
         WHERE i.company_id=? AND i.project_id=? AND i.item_kind IN ('BOQ','EXTRA') AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state NOT IN ('WITHDRAWN','SUPERSEDED') ORDER BY b.period_to DESC,b.reference DESC,i.position`,
        g.s.c,
        g.projectId,
      ),
    ),
    daily = dailyOf(g, { from: offset(g.day, -recent), to: g.day }).filter((r) => names.has(r.extraItemId ? "x:" + r.extraItemId : (r.boqLineId ?? "c:" + r.code))),
    refs = [...new Map(entries.flatMap((e) => parse(e.drawing_refs_json ?? "[]")).map((r) => [r.revisionId, r])).values()],
    statement = g.s.all(
      "SELECT id,reference,state,answer,sent_on,boq_line_id,NULL extra_item_id,item_code FROM bill_deviation_statements WHERE company_id=? AND project_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL ORDER BY statement_on DESC",
      g.s.c,
      g.projectId,
    );
  return {
    ...item,
    projectId: g.projectId,
    project: g.projects[0].name,
    day: g.day,
    entries: entries.slice(0, 50).map((e) => ({ id: e.id, reference: e.reference, on: e.measured_on, place: e.place, quantityMilli: e.quantity_milli, state: e.state, bill: e.bill })),
    entryCount: entries.length,
    bills: bills.slice(0, 50).map((b) => ({
      id: b.billId,
      reference: b.bill,
      state: b.billState,
      clientState: b.client_state,
      held: !!b.held,
      rateRule: b.rate_rule,
      quantityMilli: b.this_milli,
      amountPaise: b.amount_paise,
      certifiedMilli: b.billState === "CERTIFIED" ? b.certified_milli : null,
      certifiedPaise: b.billState === "CERTIFIED" ? b.certified_paise : null,
    })),
    daily: [...Map.groupBy(daily, (r) => r.day).entries()]
      .map(([day, list]) => ({
        day,
        quantityMilli: sum(list, "milli"),
        valuePaise: sum(list, "valuePaise"),
        waiting: list.some((r) => !r.approved),
      }))
      .reverse(),
    drawings: refs.length ? shownRefs({ deps, actor, projectId: g.projectId, refs }) : [],
    statements: mine(statement).map((d) => ({ id: d.id, reference: d.reference, state: d.state, answer: d.answer, sentOn: d.sent_on })),
    parts: partsOf(g).map((p) => ({ id: p.id, name: p.name })),
    can: { part: item.source !== "EXTRA" && may(g, termsEdit) },
  };
}
// The part of the contract that an item belongs to, where the schedule does not say it. An
// item that a bill has keeps its part; what is measured and not billed goes with it.
export function saveItemPart(deps, { actor, params, body: b = {} }) {
  online(b);
  const { g, item } = itemScope(deps, actor, params.id, termsEdit),
    part = partsOf(g).find((p) => p.id === b.partId);
  check(item.source !== "EXTRA", 422, "The part of an extra item stands on the item itself");
  check(part && typeOfPart(g, part)?.key === "BOQ", 422, "Choose a part of this contract that is billed by its items");
  check((item.version ?? undefined) === (b.version ?? undefined), 409, "Record changed");
  const ids = item.source === "BOQ" ? sameItem(g, item.id) : [],
    other = g.s.one(
      `SELECT 1 FROM bill_client_bill_items i JOIN bill_bills x ON x.id=i.bill_id WHERE i.company_id=? AND i.project_id=? AND (i.boq_line_id IN (SELECT value FROM json_each(?)) OR ?='PAPER' AND i.boq_line_id IS NULL AND i.item_kind='BOQ' AND i.item_code=?)
        AND i.part_id IS NOT NULL AND i.part_id<>? AND i.deleted_at IS NULL AND x.deleted_at IS NULL AND x.state NOT IN ('WITHDRAWN','SUPERSEDED') LIMIT 1`,
      g.s.c,
      g.projectId,
      JSON.stringify(ids),
      item.source,
      item.code,
      part.id,
    );
  check(!other, 422, "This item stands in a bill under another part");
  return atomic(deps.db, () => {
    const row = item.source === "PAPER" ? g.s.find(known, item.id) : ids.map((id) => g.s.one("SELECT * FROM bill_qty_forecasts WHERE company_id=? AND boq_line_id=? AND deleted_at IS NULL", g.s.c, id)).find(Boolean);
    g.s.save(
      known,
      row
        ? { part_id: part.id }
        : { project_id: g.projectId, contract_id: contractOf(g).id, boq_line_id: own(g, "proj_boq_lines", item.id).id, item_code: item.code, description: item.name, unit: item.unit, part_id: part.id },
      row,
    );
    for (const e of g.s.all(
      "SELECT * FROM bill_mb_entries WHERE company_id=? AND boq_line_id IN (SELECT value FROM json_each(?)) AND item_id IS NULL AND (part_id IS NULL OR part_id<>?) AND state<>'WITHDRAWN' AND deleted_at IS NULL",
      g.s.c,
      JSON.stringify(ids),
      part.id,
    ))
      g.s.save("bill_mb_entries", { part_id: part.id }, e);
    return itemsOf(billScope(deps, actor, g.projectId, homeView, flag)).find((i) => i.id === item.id);
  });
}
export const routes = [
  ["get", "/bill/boq", homeView, listBoq],
  ["get", "/bill/boq/items/:id", homeView, getItem],
  ["put", "/bill/boq/items/:id/part", termsEdit, saveItemPart],
];
