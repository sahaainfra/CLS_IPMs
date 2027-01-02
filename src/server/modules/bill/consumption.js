// The use of cement, steel and bitumen against the theory, before each bill (ERP-136). The
// theory is the billed quantity of each item times what the item takes of the material: the
// figure of the contract where it gives one (billing terms), else the norm of the estimate
// (Step 9). The use is what Stores gave out for the work less what came back (Step 16). The
// count goes on from the last check. An item without a norm is named and nothing is guessed.
// A check records; it deducts nothing.
import { billPrepare, homeView, variationFlag as flag } from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import { create as openRecon } from "../ctr/materialRecons.js";
import { make as reconMake } from "../ctr/materialIssues.js";
import { check } from "../eng/validators.js";
import { categoryOf } from "../inv/holds.js";
import { own } from "../proj/provision.js";
import { atomic, instant, offset } from "../updates/store.js";
import { noteTyped } from "./bills.js";
import { priced, sum } from "./calc.js";
import { tell } from "./events.js";
import { registerGate } from "./gates.js";
import { contractRules } from "./options.js";
import { billProjects, billScope, contractNumber, may, online, recordScope, textOf } from "./service.js";
import { useAgainstTheory } from "./registers.js";
const table = "bill_consumption_checks",
  parse = JSON.parse;
// ---------- which stock items are the material ----------
// The terms name them. Where they do not, the category of Stores does: cement, steel.
const categories = { cement: "CEM", steel: "STL", bitumen: "BIT" };
function itemsFor(g, terms, material) {
  const named = terms.normItems.filter((r) => r.material === material).map((r) => r.itemId),
    code = categories[material.toLowerCase()];
  return g.s
    .all(
      "SELECT i.*,p.stock_unit unit FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.project_id=? AND p.stock_unit IS NOT NULL AND i.deleted_at IS NULL",
      g.s.c,
      g.projectId,
    )
    .filter((i) => (named.length ? named.includes(i.id) : code && categoryOf(g, i)?.code === code));
}
// The label of a resource of the estimate that is this material.
const words = { steel: /steel|tmt|rebar|reinforc/i, cement: /cement/i, bitumen: /bitumen|vg ?\d/i };
const sameMaterial = (label, material) => (words[material.toLowerCase()] ?? RegExp(material.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")).test(label);
const tonnes = { t: 1000, mt: 1000, kg: 1 };
// From one unit of weight to another; the same unit is itself.
const inUnit = (milli, from, to) => {
  const a = String(from ?? "").toLowerCase(),
    b = String(to ?? "").toLowerCase();
  if (a === b) return milli;
  return tonnes[a] && tonnes[b] ? Math.round((milli * tonnes[a]) / tonnes[b]) : null;
};
// What one unit of a billed item takes, in thousandths of the unit of the material. null:
// nobody has said it.
function normOf(g, terms, item, material, unit) {
  const given = terms.norms.find((n) => n.code === item.item_code && n.material === material);
  if (given) return { milli: given.milli, from: "CONTRACT" };
  // An item that the contract lists for another material takes none of this one.
  if (terms.norms.some((n) => n.code === item.item_code)) return { milli: 0, from: "CONTRACT" };
  if (!item.boq_line_id) return null;
  const rows = g.s.all(
    `SELECT n.label,n.unit,n.quantity_milli,n.waste_pct_milli FROM proj_boq_line_norms n JOIN proj_boq_items b ON b.id=n.item_id WHERE n.company_id=? AND b.line_id=? AND n.deleted_at IS NULL AND b.deleted_at IS NULL`,
    g.s.c,
    item.boq_line_id,
  );
  if (!rows.length) return null;
  const mine = rows.filter((r) => sameMaterial(r.label, material)).map((r) => inUnit(r.quantity_milli, r.unit, unit));
  return mine.includes(null) ? null : { milli: mine.reduce((n, x) => n + x, 0), from: "NORM" };
}
// ---------- the figures ----------
const lastCheck = (g, material, before, billId) =>
  g.s.one(
    `SELECT c.*,b.period_to bill_to,b.reference bill_no FROM bill_consumption_checks c LEFT JOIN bill_bills b ON b.id=c.bill_id
     WHERE c.company_id=? AND c.project_id=? AND c.material=? AND c.checked_on<=? AND (? IS NULL OR c.bill_id IS NOT ?) AND c.deleted_at IS NULL ORDER BY c.checked_on DESC,c.created_at DESC LIMIT 1`,
    g.s.c,
    g.projectId,
    material,
    before,
    billId ?? null,
    billId ?? null,
  );
// What stands in the bills after the one of the last check, up to and with this one.
const billedItems = (g, after, upto, billId) =>
  g.s.all(
    `SELECT i.item_code,i.description,i.unit,i.boq_line_id,b.period_to,b.reference bill,CASE WHEN b.state='CERTIFIED' THEN coalesce(i.certified_milli,i.this_milli) ELSE i.this_milli END milli
     FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.item_kind IN ('BOQ','EXTRA') AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.bill_kind_detail<>'ESCALATION'
      AND (b.state IN ('IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED') OR b.id=?) AND b.period_to>? AND b.period_to<=? ORDER BY b.period_to,i.position`,
    g.s.c,
    g.projectId,
    billId ?? "",
    after ?? "",
    upto,
  );
// Given out to the work less what came back, by month. Only slips for work count, no stock
// that another store has and no transfer.
const usedByMonth = (g, itemIds, from, to) =>
  g.s.all(
    `SELECT substr(m.moved_on,1,7) month,m.item_id,sum(m.out_milli-m.in_milli) milli FROM inv_stock_moves m
     WHERE m.company_id=? AND m.project_id=? AND m.doc_type IN ('INV_ISSUE','INV_RETURN') AND m.item_id IN (SELECT value FROM json_each(?)) AND m.moved_on>=? AND m.moved_on<=? AND m.deleted_at IS NULL GROUP BY 1,2 ORDER BY 1`,
    g.s.c,
    g.projectId,
    JSON.stringify(itemIds),
    from,
    to,
  );
const newestRate = (g, itemIds) =>
  g.s.one(
    "SELECT average_paise n FROM inv_stock_moves WHERE company_id=? AND project_id=? AND item_id IN (SELECT value FROM json_each(?)) AND average_paise>0 AND deleted_at IS NULL ORDER BY moved_on DESC,created_at DESC,seq DESC LIMIT 1",
    g.s.c,
    g.projectId,
    JSON.stringify(itemIds),
  )?.n ?? null;
/** The use of every material that the contract lists, up to the end of a bill or a day. */
export function consumptionNow(g, { terms }, { bill = null, upto = null } = {}) {
  const on = [bill?.period_to ?? upto ?? g.day, g.day].sort()[0],
    to = bill?.period_to ?? upto ?? g.day;
  return terms.consumption.map((limit) => {
    const last = lastCheck(g, limit.material, on, bill?.id),
      stock = itemsFor(g, terms, limit.material),
      unit = last?.unit ?? stock[0]?.unit ?? null,
      from = last ? offset(last.checked_on, 1) : null,
      byItem = new Map(),
      missing = new Map(),
      months = new Map(),
      month = (m) => months.set(m, months.get(m) ?? { month: m, theoreticalMilli: 0, actualMilli: 0 }).get(m);
    for (const i of billedItems(g, last?.bill_to, to, bill?.id)) {
      const norm = normOf(g, terms, i, limit.material, unit);
      if (!norm) missing.set(i.item_code, { code: i.item_code, description: i.description });
      else if (norm.milli) {
        const milli = priced(i.milli, norm.milli),
          row = byItem.get(i.item_code) ?? { code: i.item_code, description: i.description, unit: i.unit, doneMilli: 0, normMilli: norm.milli, from: norm.from, theoreticalMilli: 0 };
        row.doneMilli += i.milli;
        row.theoreticalMilli += milli;
        byItem.set(i.item_code, row);
        month(i.period_to.slice(0, 7)).theoreticalMilli += milli;
      }
    }
    let odd = false;
    const used = usedByMonth(g, stock.map((i) => i.id), from ?? "", on).map((r) => {
      const milli = inUnit(r.milli, stock.find((i) => i.id === r.item_id).unit, unit);
      if (milli === null) odd = true;
      else month(r.month).actualMilli += milli;
      return { milli };
    });
    const theoreticalMilli = (last?.theoretical_milli ?? 0) + [...byItem.values()].reduce((n, r) => n + r.theoreticalMilli, 0),
      actualMilli = (last?.actual_milli ?? 0) + sum(used, "milli"),
      why = !stock.length
        ? "Stores has no item for this material"
        : odd
          ? "The units of the stock items do not fit together"
          : missing.size
            ? "An item has no norm for this material"
            : !theoreticalMilli
              ? "No item that takes this material is billed yet"
              : null,
      judged = why ? { bp: null, word: "NOT_KNOWN", beyondMilli: 0 } : useAgainstTheory({ theoreticalMilli, actualMilli, ...limit }),
      ratePaise = newestRate(g, stock.map((i) => i.id));
    return {
      material: limit.material,
      unit,
      plusBp: limit.plusBp ?? 0,
      minusBp: limit.minusBp,
      after: last ? { reference: last.reference, on: last.checked_on, theoreticalMilli: last.theoretical_milli, actualMilli: last.actual_milli } : null,
      from,
      on,
      theoreticalMilli,
      actualMilli,
      differenceMilli: actualMilli - theoreticalMilli,
      ...judged,
      why,
      missing: [...missing.values()],
      items: [...byItem.values()],
      months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)),
      itemIds: stock.map((i) => i.id),
      ratePaise,
      beyondPaise: judged.word === "ABOVE" && ratePaise ? priced(judged.beyondMilli, ratePaise) : null,
    };
  });
}
// ---------- the saved checks ----------
// The subcontractors who get the material free: their part is a reconciliation of
// Subcontracts. One that covers the days of the check is named, and no second one is made.
function freeIssue(g, c, itemIds) {
  return g.s
    .all(
      `SELECT DISTINCT o.id,o.reference,m.name firm FROM ctr_wo_free_issue f JOIN ctr_work_orders o ON o.id=f.work_order_id LEFT JOIN ctr_subcontractors x ON x.id=o.subcontractor_id LEFT JOIN mdm_catalog m ON m.id=x.partner_id
       WHERE f.company_id=? AND f.project_id=? AND f.item_id IN (SELECT value FROM json_each(?)) AND f.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state IN ('APPROVED','ISSUED') ORDER BY o.reference`,
      g.s.c,
      g.projectId,
      JSON.stringify(itemIds),
    )
    .map((o) => ({
      workOrderId: o.id,
      workOrder: o.reference,
      firm: o.firm,
      recon:
        g.s.one(
          "SELECT reference n FROM ctr_material_accounts WHERE company_id=? AND work_order_id=? AND period_from<=? AND period_to>=? AND state NOT IN ('WITHDRAWN','CANCELLED') AND deleted_at IS NULL ORDER BY reference LIMIT 1",
          g.s.c,
          o.id,
          c.checked_on,
          c.from_on ?? "0001-01-01",
        )?.n ?? null,
    }));
}
const savedView = (g, terms, c) => {
  const above = c.word === "ABOVE",
    itemIds = above ? itemsFor(g, terms, c.material).map((i) => i.id) : [];
  return {
    id: c.id,
    version: c.version,
    reference: c.reference,
    billId: c.bill_id,
    bill: c.bill,
    on: c.checked_on,
    material: c.material,
    unit: c.unit,
    theoreticalMilli: c.theoretical_milli,
    actualMilli: c.actual_milli,
    differenceMilli: c.actual_milli - c.theoretical_milli,
    bp: c.difference_bp,
    plusBp: c.plus_bp,
    minusBp: c.minus_bp,
    beyondMilli: c.beyond_milli,
    word: c.word,
    ratePaise: c.rate_paise,
    beyondPaise: above && c.rate_paise ? priced(c.beyond_milli, c.rate_paise) : null,
    explanation: c.explanation,
    explainedBy: c.explained_by ? (g.s.person(c.explained_by)?.name ?? null) : null,
    items: parse(c.working_json).items ?? [],
    months: parse(c.working_json).months ?? [],
    subcontractors: above ? freeIssue(g, c, itemIds) : [],
  };
};
export function getConsumption(deps, { actor, query: q = {} }) {
  const projects = billProjects(deps, actor, q.projectId, homeView, flag),
    scopes = projects.map((p) => billScope(deps, actor, p.code, homeView, flag)),
    asked = q.contractId
      ? scopes.filter((g) => g.s.one("SELECT 1 FROM proj_contracts WHERE company_id=? AND project_id=? AND id=? AND deleted_at IS NULL", g.s.c, g.projectId, String(q.contractId)))
      : scopes;
  check(asked.length, 403, "Client billing access denied");
  check(!q.upto || /^\d{4}-\d{2}-\d{2}$/.test(q.upto), 422, "Check the day");
  return {
    today: scopes[0].day,
    projects: asked.map((g) => {
      const rules = contractRules(g),
        on = rules.opt("consumption_check") === true,
        draft = g.s.one(
          "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND state='DRAFT' AND source='ERP' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL ORDER BY period_to DESC LIMIT 1",
          g.s.c,
          g.projectId,
        ),
        bill = q.upto ? null : draft;
      return {
        projectId: g.projectId,
        projectName: g.projects[0].name,
        contractId: rules.contract.id,
        contractNo: rules.contract.contract_no,
        on,
        rule: rules.terms.consumptionRule,
        bill: bill && { id: bill.id, reference: bill.reference, checked: !!checkOf(g, bill.id) },
        now: on ? consumptionNow(g, rules, { bill, upto: q.upto }) : [],
        checks: g.s
          .all(
            `SELECT c.*,b.reference bill FROM bill_consumption_checks c LEFT JOIN bill_bills b ON b.id=c.bill_id WHERE c.company_id=? AND c.project_id=? AND c.deleted_at IS NULL ORDER BY c.checked_on DESC,c.reference DESC,c.difference_bp DESC LIMIT 120`,
            g.s.c,
            g.projectId,
          )
          .map((c) => savedView(g, rules.terms, c)),
        can: { check: on && may(g, billPrepare), recon: can(actor, reconMake, { projectId: g.projectId }) },
      };
    }),
  };
}
const checkOf = (g, billId) =>
  g.s.one("SELECT * FROM bill_consumption_checks WHERE company_id=? AND bill_id=? AND deleted_at IS NULL LIMIT 1", g.s.c, billId);
// The check of a draft, from the records as they stand. Made again, it takes the place of
// the one before; a figure in the request is not read.
export function makeCheck(deps, r) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    rules = contractRules(g),
    bill = own(g, "bill_bills", b.billId);
  check(rules.opt("consumption_check"), 409, "This check is off for the contract");
  check(bill.state === "DRAFT" && bill.bill_kind_detail !== "ESCALATION", 409, "Choose the draft of a bill");
  const now = consumptionNow(g, rules, { bill }),
    unknown = now.filter((m) => m.word === "NOT_KNOWN");
  check(!unknown.length, 422, unknown[0]?.why ?? "");
  return atomic(deps.db, () => {
    const old = checkOf(g, bill.id),
      reference = old?.reference ?? contractNumber(g, table, "MCC");
    for (const m of now) {
      const before = g.s.one(
          "SELECT * FROM bill_consumption_checks WHERE company_id=? AND bill_id=? AND material=? AND deleted_at IS NULL",
          g.s.c,
          bill.id,
          m.material,
        ),
        // The explanation belongs to the figures that it explains.
        moved = before && (before.theoretical_milli !== m.theoreticalMilli || before.actual_milli !== m.actualMilli);
      const id = g.s.save(table, {
        ...(moved && { explanation: null, explained_by: null, explained_at: null }),
        project_id: g.projectId,
        contract_id: rules.contract.id,
        bill_id: bill.id,
        reference,
        material: m.material,
        unit: m.unit,
        from_on: m.from,
        checked_on: m.on,
        theoretical_milli: m.theoreticalMilli,
        actual_milli: m.actualMilli,
        plus_bp: m.plusBp,
        minus_bp: m.minusBp,
        difference_bp: m.bp,
        beyond_milli: m.beyondMilli,
        word: m.word,
        rate_paise: m.ratePaise,
        working_json: JSON.stringify({ items: m.items, months: m.months, after: m.after }),
      }, before);
      // Stores explains what is above the limit in its own reconciliation (Step 16).
      if (m.word === "ABOVE" && (!before || moved))
        tell(g, "consumption.above", { docId: id, docNo: reference, material: m.material, beyondMilli: m.beyondMilli, amountPaise: m.beyondPaise ?? 0 });
    }
    noteTyped(g, bill.id, b);
    return { reference, billId: bill.id };
  });
}
// Our words for the client, where the use is beyond a limit.
export function explainCheck(deps, r) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billPrepare, flag),
    words_ = textOf(r.body?.explanation, "Write why the use is beyond the limit", { needed: true, most: 1000 });
  check(row.word !== "WITHIN", 409, "This use is within the limit");
  check(words_.length >= 10, 422, "Write why the use is beyond the limit");
  return atomic(deps.db, () => {
    g.s.save(table, { explanation: words_, explained_by: g.s.me, explained_at: instant(deps) }, row);
    return { id: row.id };
  });
}
// Opens the reconciliation of a subcontractor who got the material free. Subcontracts works
// out the share and recovers it (ERP-067); here it is offered once.
export function offerRecon(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, homeView, flag),
    items = itemsFor(g, contractRules(g).terms, row.material).map((i) => i.id),
    offer = freeIssue(g, row, items).find((o) => o.workOrderId === r.body?.workOrderId);
  check(can(r.actor, reconMake, { projectId: g.projectId }), 403, "Client billing access denied");
  check(row.word === "ABOVE", 409, "This use is not above the limit");
  check(offer, 422, "Choose a work order that gets this material free");
  check(!offer.recon, 409, "This is in a reconciliation already");
  const free = g.s
    .all("SELECT id,item_id FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL", g.s.c, offer.workOrderId)
    .filter((f) => items.includes(f.item_id));
  return openRecon(
    deps,
    { actor: r.actor, body: { workOrderId: offer.workOrderId, from: row.from_on ?? row.checked_on.slice(0, 7) + "-01", to: row.checked_on, itemIds: free.map((f) => f.id) } },
    key,
  );
}
// ---------- the line of the checklist ----------
registerGate("CONSUMPTION", (g, bill) => {
  if (bill.bill_kind_detail === "ESCALATION") return { word: "NOT_NEEDED" };
  const rows = bill.id
    ? g.s.all("SELECT * FROM bill_consumption_checks WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY material", g.s.c, bill.id)
    : [];
  const now = () => consumptionNow(g, contractRules(g), { bill: bill.id ? bill : null, upto: bill.period_to });
  if (rows.length) {
    // The lines of the draft changed after its check.
    if (bill.state === "DRAFT" && now().some((m) => m.theoreticalMilli !== rows.find((c) => c.material === m.material)?.theoretical_milli))
      return { reason: "The lines changed. Make the check of the material again", evidence: [["Check", rows[0].reference]] };
    const silent = rows.filter((c) => c.word === "BELOW" && !c.explanation && c.source !== "EARLIER");
    return {
      ...(silent.length ? { reason: "Explain the use below the limit for the client" } : { word: "ELIGIBLE" }),
      evidence: [["Check", rows[0].reference], ...rows.filter((c) => c.word !== "WITHIN").map((c) => [c.word === "ABOVE" ? "Above the limit" : "Below the limit", c.material])],
    };
  }
  // Without the norms nobody can compare, so the bill does not wait; with them the check is made.
  const unknown = now().find((m) => m.why);
  return unknown
    ? { word: "NOT_CHECKED", reason: unknown.why }
    : { reason: "Make the check of the material for this bill" };
});
export const routes = [
  ["get", "/bill/consumption", homeView, getConsumption],
  ["post", "/bill/consumption", billPrepare, makeCheck, 201],
  ["post", "/bill/consumption-checks/:id/explain", billPrepare, explainCheck],
  ["post", "/bill/consumption-checks/:id/reconcile", homeView, offerRecon, 201],
];
