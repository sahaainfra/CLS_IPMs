import { randomUUID } from "node:crypto";
import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  comparisonView,
  landedRate,
  orderCreate,
  carrier,
  fuelBy,
  hireBases,
  orderFlag as flag,
  orderFormat,
  ordersPath,
  orderStates,
  orderType,
  orderTypes,
  orderView,
  priceBases,
  releaseType,
  revisionType,
  vendorListEdit,
  followUpEdit,
} from "../../../shared/procurement.js";
import { machineTypes } from "../../../shared/machineTypes.js";
import { splitGst } from "../../../shared/gst.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { itemTaxCode, taxBook } from "../mdm/tax.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { cardLink, cardScope, gateOfLines } from "./cards.js";
import { askLine, askOrder, orderLines, releases } from "./gate.js";
import {
  dropOrder,
  planReceipts,
  putOnOrder,
  receiptsFor,
  receiptsOf,
  takeOut,
} from "../inv/noPo.js";
import {
  constraintFor,
  extraOf,
  hireFacts,
  openConstraints,
  prefixOf,
  workLine,
  workLines,
  workOf,
} from "./hire.js";
import {
  changesOf,
  changeRevision,
  keepBaseline,
  printedChange,
  submitRevision,
} from "./orderRevisions.js";
import { hasTemplates, termsOn } from "./terms.js";
import {
  cardTerms,
  mustHaveValues,
  printedTerms,
  refreshTerms,
  rowsOf,
  signedTerms,
  startTerms,
  termsContext,
  termsSummary,
} from "./orderTerms.js";
import { longDay, paper } from "./print.js";
import { freeLines, indentLinesOf, live, usualCredit } from "./rfqs.js";
import {
  budgetInForce,
  budgetLine,
  chooseProject,
  nextNumber,
  procScope,
  protocolOf,
} from "./service.js";
import { vendorRows } from "./vendors.js";
const editable = ["DRAFT", "RETURNED"],
  dead = "('REJECTED','WITHDRAWN','CANCELLED')";
export const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const text = (v, max, word = "The text is too long") => {
  check(v == null || typeof v === "string", 422, word);
  const t = (v ?? "").trim();
  check(t.length <= max, 422, word);
  return t || null;
};
export const positive = (v, word) => {
  check(Number.isSafeInteger(v) && v > 0, 422, word);
  return v;
};
const vendorOf = (g, id) => g.s.find("mdm_catalog", id);
const gstinOf = (vendor) => JSON.parse(vendor.details).gstin?.trim() || "";
// The GST registration of the company that covers the project on this day.
function siteOf(g, day) {
  return g.s
    .all(
      "SELECT * FROM fin_gst_settings WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL AND effective_from<=? ORDER BY effective_from DESC",
      g.s.c,
      day,
    )
    .find((r) => JSON.parse(r.projects).includes(g.projectId));
}
// GST is optional per party: a vendor without a GSTIN charges none.
function taxer(g, vendor, day) {
  const gstin = gstinOf(vendor),
    site = siteOf(g, day),
    { current, hsn } = taxBook(g.s, g.projectId, day);
  check(
    !gstin || site,
    422,
    "Set the GST registration of this project first (Finance setup)",
  );
  return {
    site,
    codeOf: (item) => itemTaxCode(g.s, g.projectId, item, hsn) || null,
    tax(code, taxable) {
      if (!gstin) return { gst_code: null, cgst: 0, sgst: 0, igst: 0 };
      const rate = current.get(code);
      check(rate && !rate.closed, 422, "Choose a GST code in force");
      return {
        gst_code: code,
        ...splitGst(
          taxable,
          rate.rate,
          gstin.slice(0, 2) === site.gstin.slice(0, 2),
        ),
      };
    },
  };
}
export const taxerOf = (g, vendorId, day) =>
  taxer(g, vendorOf(g, vendorId), day);
// The GST of an offer that is not ordered yet. Null while no code is in force.
export function offerGst(g, vendorId, code, taxable) {
  const vendor = vendorOf(g, vendorId),
    day = today(g.deps);
  if (gstinOf(vendor) && !siteOf(g, day)) return null;
  const { tax } = taxer(g, vendor, day),
    rate = taxBook(g.s, g.projectId, day).current.get(code);
  if (gstinOf(vendor) && (!rate || rate.closed)) return null;
  const { cgst, sgst, igst } = tax(code, taxable);
  return cgst + sgst + igst;
}
// The refusals that no approval can lift.
export function vendorReady(g, vendorId) {
  const rows = vendorRows(g.s, today(g.deps)).filter((v) => v.id === vendorId),
    held = rows.find((v) => v.state === "ON_HOLD");
  check(!held, 422, "Vendor on hold: " + held?.hold);
  check(
    rows.some((v) => v.state === "APPROVED"),
    422,
    "Choose a vendor of the approved list",
  );
}
export function itemReady(g, itemId) {
  const item = itemId && g.s.find("mdm_items", itemId);
  check(item, 422, "Choose an item of the Item Master");
  check(item.in_use, 422, item.code + " is not Active in the Item Master");
  return item;
}
function termReady(g, id) {
  check(id, 422, "Choose the payment term");
  const term = g.s.find("mdm_payment_terms", id);
  check(term, 422, "Choose the payment term");
  check(term.state === "ACTIVE", 422, "Payment term blocked: " + term.name);
  return term;
}
// Days from the goods received do not fit every hire or service, so there the
// term may stay open.
export const termOf = (g, type, id) =>
  type === "PO" || id ? termReady(g, id) : null;
const activeTerms = (g) =>
  g.s.all(
    "SELECT id,code,name,days,from_event FROM mdm_payment_terms WHERE company_id=? AND state='ACTIVE' AND deleted_at IS NULL ORDER BY days,code",
    g.s.c,
  );
// The term of the quoted days, or the one the vendor normally gives.
function termFor(g, vendorId, days) {
  const terms = activeTerms(g).filter((t) => t.from_event === "GOODS_RECEIVED"),
    usual = usualCredit(g)(vendorId);
  return (
    terms.find((t) => t.days === days) ?? terms.find((t) => t.days === usual)
  )?.id;
}
const template = (g, type) =>
  g.s.one(
    "SELECT * FROM proc_term_templates WHERE company_id=? AND type=? AND deleted_at IS NULL",
    g.s.c,
    type,
  );
export const schedulesOf = (g, lineId) =>
  g.s.all(
    "SELECT * FROM proc_order_schedules WHERE company_id=? AND order_line_id=? AND deleted_at IS NULL ORDER BY due_on,rowid",
    g.s.c,
    lineId,
  );
// The days in `past` stand in the order in force and may be over already.
export function checkSchedule(g, quantity, rows, past = []) {
  check(
    Array.isArray(rows) && rows.length > 0 && rows.length <= 60,
    422,
    "Enter the delivery dates",
  );
  for (const r of rows) {
    check(date(r?.dueOn), 422, "Choose the delivery date");
    check(
      r.dueOn >= today(g.deps) || past.includes(r.dueOn),
      422,
      "A delivery date is before the order date",
    );
    positive(r.quantityMilli, "Enter a quantity");
  }
  check(
    sum(rows, "quantityMilli") === quantity,
    422,
    "The deliveries must add up to the quantity",
  );
}
function saveSchedule(g, lineId, quantity, rows) {
  checkSchedule(g, quantity, rows);
  const old = schedulesOf(g, lineId);
  for (const [i, r] of rows.entries())
    g.s.save(
      "proc_order_schedules",
      {
        project_id: g.projectId,
        order_line_id: lineId,
        due_on: r.dueOn,
        quantity_milli: r.quantityMilli,
      },
      old[i],
    );
  for (const r of old.slice(rows.length))
    g.s.save("proc_order_schedules", { deleted_at: instant(g.deps) }, r);
}
// The whole of a delivery on one day, until the buyer splits it.
const oneDelivery = (g, day, quantityMilli) => [
  { dueOn: day > today(g.deps) ? day : today(g.deps), quantityMilli },
];
// The value of a line without GST, with the charges beside its rate.
export function extraTaxable(l) {
  const product = l.quantity_milli * (l.rate_paise + l.freight_paise),
    extra = extraOf(l);
  check(
    Number.isSafeInteger(product + extra * 1000),
    422,
    "The amount is outside the range",
  );
  return Math.round(product / 1000) + extra;
}
// Works out the value, the tax, the route and the budget's word of an order.
function settle(g, id) {
  const order = g.s.find("proc_orders", id),
    lines = orderLines(g, id),
    { site, tax } = taxer(g, vendorOf(g, order.vendor_id), order.ordered_on);
  for (const l of lines) {
    const taxable_paise = extraTaxable(l),
      t = tax(l.gst_code, taxable_paise),
      next = {
        taxable_paise,
        gst_code: t.gst_code,
        cgst_paise: t.cgst,
        sgst_paise: t.sgst,
        igst_paise: t.igst,
      };
    if (Object.entries(next).some(([k, v]) => l[k] !== v))
      g.s.save("proc_order_lines", next, l);
  }
  const now = orderLines(g, id);
  g.s.save(
    "proc_orders",
    {
      amount_paise: sum(now, "taxable_paise"),
      supply_state: site?.state_name ?? null,
      route: routeOf(g, order, now),
    },
    order,
  );
  const saved = g.s.find("proc_orders", id);
  refreshTerms(g, saved, saved, rowsOf(g, id));
  return askOrder(g, id);
}
// Inside the vendor, the rate and the quantity of an approved statement the
// order is only released. An order sent back keeps the longer way it had.
export function routeOf(g, order, lines) {
  if (order.state === "RETURNED" && order.route === orderType) return orderType;
  if (!order.comparison_id) return orderType;
  const used = new Map();
  for (const l of lines) {
    const chosen =
      l.comparison_line_id &&
      g.s.find("proc_comparison_lines", l.comparison_line_id);
    if (!chosen) return orderType;
    const quote = g.s.find("proc_quote_lines", chosen.quote_line_id),
      milli = (used.get(chosen.id) ?? 0) + l.quantity_milli;
    used.set(chosen.id, milli);
    if (
      l.rate_paise + l.freight_paise > quote.landed_paise ||
      milli > chosen.quantity_milli
    )
      return orderType;
  }
  return releaseType;
}
function head(g, { vendorId, key, type = "PO", ...fields }) {
  vendorReady(g, vendorId);
  return g.s.save("proc_orders", {
    project_id: g.projectId,
    reference: nextNumber(g, prefixOf(type), key),
    type,
    vendor_id: vendorId,
    ordered_on: today(g.deps),
    route: orderType,
    terms: template(g, type)?.terms ?? null,
    state: "DRAFT",
    ...fields,
  });
}
// Orders that already took this statement. A refused one leaves it free.
export const ordersOf = (g, comparisonId) =>
  g.s.all(
    `SELECT id,reference,state FROM proc_orders WHERE company_id=? AND comparison_id=? AND deleted_at IS NULL AND state NOT IN ${dead} ORDER BY reference`,
    g.s.c,
    comparisonId,
  );
// One order for each chosen vendor of an approved statement.
export function ordersFromComparison(deps, actor, comparisonId, key) {
  check(actor?.userId, 401, "Sign in required");
  const comparison = store(deps, actor).one(
    "SELECT * FROM proc_comparisons WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(comparisonId),
    String(comparisonId),
  );
  check(comparison, 404, "Statement unavailable");
  check(!comparison.work_choice,409,"Use a subcontract work order");
  const g = procScope(deps, actor, comparison.project_id, orderCreate, flag);
  check(
    comparison.state === "APPROVED",
    409,
    "The statement must be approved first",
  );
  check(
    !ordersOf(g, comparison.id).length,
    409,
    "This statement has its orders",
  );
  return atomic(deps.db, () => {
    const byVendor = new Map(),
      left = new Map();
    for (const chosen of live(
      g,
      "proc_comparison_lines",
      "comparison_id",
      comparison.id,
    )) {
      const quoted = g.s.find("proc_quote_lines", chosen.quote_line_id),
        quote = g.s.find("proc_quotes", quoted.quote_id);
      byVendor.set(quote.vendor_id, [
        ...(byVendor.get(quote.vendor_id) ?? []),
        { chosen, quoted, quote },
      ]);
    }
    const { lines: budget } = budgetInForce(g),
      ids = [];
    for (const [vendorId, picks] of byVendor) {
      const { codeOf } = taxer(g, vendorOf(g, vendorId), today(deps)),
        freight = picks.some((p) => p.quoted.freight_paise),
        id = head(g, {
          vendorId,
          key: key + ":" + ids.length,
          comparison_id: comparison.id,
          payment_term_id:
            termFor(g, vendorId, picks[0].quote.credit_days) ?? null,
          price_basis: freight ? "EX_WORKS" : "DELIVERED",
          delivery_term: priceBases[freight ? "EX_WORKS" : "DELIVERED"],
        });
      let position = 0;
      for (const { chosen, quoted } of picks) {
        let wanted = chosen.quantity_milli;
        for (const from of indentLinesOf(g, chosen.rfq_line_id)) {
          const free =
              left.get(from.id) ?? from.quantity_milli - from.ordered_milli,
            quantity_milli = Math.min(wanted, free);
          if (quantity_milli <= 0) continue;
          left.set(from.id, free - quantity_milli);
          wanted -= quantity_milli;
          const item = itemReady(g, from.item_id),
            now = budgetLine(budget, from.wbs_code, item),
            indent = g.s.find("proc_indents", from.indent_id);
          check(now, 422, from.description + " is not in the approved budget");
          const line = g.s.save("proc_order_lines", {
            project_id: g.projectId,
            order_id: id,
            position: position++,
            indent_line_id: from.id,
            comparison_line_id: chosen.id,
            wbs_code: from.wbs_code,
            budget_line_id: now.id,
            item_id: item.id,
            description: from.description,
            cost_code: now.cost_code,
            quantity_milli,
            unit: from.unit,
            rate_paise: quoted.rate_paise,
            freight_paise: quoted.freight_paise + quoted.other_paise,
            taxable_paise: 0,
            gst_code: codeOf(item) ?? quoted.gst_code,
          });
          saveSchedule(
            g,
            line,
            quantity_milli,
            oneDelivery(g, indent.need_by, quantity_milli),
          );
        }
        check(
          !wanted,
          409,
          "The indents of this statement are ordered already",
        );
      }
      const quoted = new Set(picks.map((p) => p.quote.id));
      startTerms(g, g.s.find("proc_orders", id), {
        rfq: g.s.find("proc_rfqs", comparison.rfq_id),
        exceptions: [...quoted].flatMap((quoteId) =>
          live(g, "proc_quote_tc_exceptions", "quote_id", quoteId),
        ),
      });
      settle(g, id);
      ids.push(id);
    }
    return { orders: ids.map((id) => oneOrder(deps, actor, id)) };
  });
}
// An order without a statement, for a one-off or urgent need.
export function createOrder(deps, actor, b, key) {
  const g = procScope(deps, actor, b?.projectId, orderCreate, flag);
  // Material that is here already: the order is planned for its receipt lines.
  check(
    b.forReceipts === undefined ||
      (Array.isArray(b.forReceipts) &&
        b.forReceipts.length > 0 &&
        b.forReceipts.every(valid) &&
        (b.type ?? "PO") === "PO"),
    422,
    "Choose material that waits for its order",
  );
  const type = b.type ?? "PO";
  check(type !== "WORK", 422, "Make work orders in Subcontracts");
  check(Object.hasOwn(orderTypes, type), 422, "Choose the kind of order");
  const reason = text(b.reason, 500);
  check(
    reason?.length >= 10,
    422,
    "Give the reason for an order without a statement in 10 letters or more",
  );
  check(valid(b.vendorId), 422, "Choose a vendor of the approved list");
  check(
    Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 200,
    422,
    "Add a line",
  );
  return atomic(deps.db, () => {
    vendorReady(g, b.vendorId);
    const term = termOf(g, type, b.paymentTermId || termFor(g, b.vendorId)),
      id = head(g, {
        vendorId: b.vendorId,
        key,
        type,
        reason,
        payment_term_id: term?.id ?? null,
        constraint_id: constraintFor(g, type, b.constraintId),
        ...termsOf(b, type),
      }),
      order = g.s.find("proc_orders", id);
    for (const { id: lineId, schedule, ...line } of newLines(
      g,
      order,
      b.lines,
    )) {
      g.s.save(
        "proc_order_lines",
        { ...line, project_id: g.projectId, order_id: id },
        null,
        lineId,
      );
      if (schedule) saveSchedule(g, lineId, line.quantity_milli, schedule);
    }
    if (b.forReceipts) planReceipts(g, order, b.forReceipts);
    startTerms(g, order);
    settle(g, id);
    return oneOrder(deps, actor, id);
  });
}
// The lines that are asked for, checked and priced. `taken` are the indent lines
// that the order has already.
export function newLines(g, order, inputs, start = 0, taken = []) {
  const { codeOf } = taxerOf(g, order.vendor_id, today(g.deps)),
    { lines: budget } = budgetInForce(g),
    free = freeLines(g),
    used = new Set(taken);
  return inputs.map((l, i) => {
    const base = { id: randomUUID(), position: start + i, taxable_paise: 0 };
    if (order.type !== "PO") {
      const fields = workLine(g, order.type, l, budget),
        item = fields.item_id && itemReady(g, fields.item_id);
      return {
        ...base,
        ...fields,
        gst_code: l.gstCode || (item && codeOf(item)) || null,
      };
    }
    const from = l?.indentLineId && free.find((x) => x.id === l.indentLineId);
    check(
      !l?.indentLineId || (from && !used.has(from.id)),
      422,
      "Choose an approved indent line that is free",
    );
    if (from) used.add(from.id);
    const item = itemReady(
        g,
        from
          ? from.item_id
          : g.s.one(
              "SELECT id FROM mdm_items WHERE company_id=? AND code=? COLLATE NOCASE AND deleted_at IS NULL",
              g.s.c,
              String(l?.itemCode ?? ""),
            )?.id,
      ),
      wbs = from?.wbs_code ?? l.wbsCode,
      now = valid(wbs) && budgetLine(budget, wbs, item);
    check(
      now,
      422,
      item.name + " is not in the approved budget at this WBS code",
    );
    const quantity_milli = positive(l.quantityMilli, "Enter a quantity");
    checkSchedule(g, quantity_milli, l.schedule);
    return {
      ...base,
      indent_line_id: from?.id ?? null,
      wbs_code: wbs,
      budget_line_id: now.id,
      item_id: item.id,
      description: now.resource,
      cost_code: now.cost_code,
      quantity_milli,
      unit: now.unit,
      ...ratesOf(l),
      gst_code: l.gstCode || codeOf(item),
      schedule: l.schedule.map(({ dueOn, quantityMilli }) => ({
        dueOn,
        quantityMilli,
      })),
    };
  });
}
export const ratesOf = (l) => {
  const freight = l.freightPaise ?? 0;
  check(Number.isSafeInteger(freight) && freight >= 0, 422, "Check the rate");
  return {
    rate_paise: positive(l.ratePaise, "Enter the rate"),
    freight_paise: freight,
  };
};
export function termsOf(b, type) {
  const terms = b.terms !== undefined && { terms: text(b.terms, 20000) };
  if (type !== "PO") return terms || {};
  const basis = b.priceBasis ?? "DELIVERED";
  check(Object.hasOwn(priceBases, basis), 422, "Choose the price basis");
  return {
    price_basis: basis,
    delivery_term: text(b.deliveryTerm, 200) ?? priceBases[basis],
    ...terms,
  };
}
// An order with the right asked for. Another project's answers 403.
export function orderScope(deps, actor, id, right, needs = flag) {
  check(actor?.userId, 401, "Sign in required");
  const order = store(deps, actor).one(
    "SELECT * FROM proc_orders WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  // An order placed before the ERP is read and followed up here. It is changed
  // on its own page.
  check(
    order &&
      ([orderView, followUpEdit].includes(right) || order.type !== "OPENING"),
    404,
    "Order unavailable",
  );
  return { g: procScope(deps, actor, order.project_id, right, needs), order };
}
function making(deps, actor, id) {
  const found = orderScope(deps, actor, id, orderCreate);
  check(
    found.order.created_by === found.g.s.me,
    403,
    "Only the person who made the order can change it",
  );
  check(
    editable.includes(found.order.state),
    409,
    "Only a draft or an order sent back can be changed",
  );
  return found;
}
// An approved order never changes in place: what is changed and sent then is
// its open revision.
const approved = (deps, actor, id) =>
  ["APPROVED", "ISSUED"].includes(
    orderScope(deps, actor, id, orderView).order.state,
  );
export function changeOrder(deps, actor, id, b, key) {
  if (approved(deps, actor, id)) return changeRevision(deps, actor, id, b, key);
  const { g, order } = making(deps, actor, id);
  check(b?.version === order.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const lines = orderLines(g, order.id);
    check(
      Array.isArray(b.lines) &&
        b.lines.length === lines.length &&
        lines.every((l) => b.lines.some((x) => x?.id === l.id)),
      422,
      "Line unavailable",
    );
    const reason = text(b.reason, 500);
    check(
      order.comparison_id || reason?.length >= 10,
      422,
      "Give the reason for an order without a statement in 10 letters or more",
    );
    const { lines: budget } = budgetInForce(g);
    for (const l of lines) {
      const next = b.lines.find((x) => x.id === l.id);
      if (order.type !== "PO") {
        g.s.save(
          "proc_order_lines",
          {
            ...workLine(
              g,
              order.type,
              { ...next, wbsCode: l.wbs_code, resource: l.description },
              budget,
            ),
            gst_code: next.gstCode || l.gst_code,
          },
          l,
        );
        continue;
      }
      const quantity_milli = positive(next.quantityMilli, "Enter a quantity");
      g.s.save(
        "proc_order_lines",
        {
          quantity_milli,
          ...ratesOf(next),
          gst_code: next.gstCode || l.gst_code,
        },
        l,
      );
      saveSchedule(g, l.id, quantity_milli, next.schedule);
    }
    g.s.save(
      "proc_orders",
      {
        payment_term_id: termOf(g, order.type, b.paymentTermId)?.id ?? null,
        ...termsOf(b, order.type),
        ...(order.type === "HIRE" && {
          constraint_id: constraintFor(g, "HIRE", b.constraintId, order.id),
        }),
        ...(order.comparison_id ? {} : { reason }),
        ordered_on: today(deps),
      },
      order,
    );
    settle(g, order.id);
    return oneOrder(deps, actor, order.id);
  });
}
// Every reason that refuses an order whatever the budget says.
function mustBeReady(g, order) {
  vendorReady(g, order.vendor_id);
  termOf(g, order.type, order.payment_term_id);
  for (const l of orderLines(g, order.id)) {
    if (order.type === "PO" || l.item_id) itemReady(g, l.item_id);
    check(
      l.budget_line_id,
      422,
      l.description + " is not in the approved budget",
    );
    if (order.type !== "PO") {
      // The body of a tipper is measured once, and a photo shows it.
      check(
        l.hire_unit !== "M3" || photosOf(g, order.id),
        422,
        "Add the signed photo of the body measurement",
      );
      continue;
    }
    check(
      sum(schedulesOf(g, l.id), "quantity_milli") === l.quantity_milli,
      422,
      "The deliveries must add up to the quantity",
    );
  }
}
const photosOf = (g, id) =>
  g.s.one(
    "SELECT count(*) AS n FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.company_id=f.company_id WHERE f.company_id=? AND m.entity_type='proc_orders' AND m.entity_id=? AND f.mime LIKE 'image/%' AND f.deleted_at IS NULL",
    g.s.c,
    id,
  ).n;
const mustPass = (lines) => {
  const stopped = lines.find((l) => l.answer.blocked);
  check(!stopped, 409, stopped?.gate_words);
};
export function submitOrder(deps, actor, id, key) {
  if (approved(deps, actor, id)) return submitRevision(deps, actor, id, key);
  const { g, order } = making(deps, actor, id),
    flow = workflow(deps);
  mustBeReady(g, order);
  return atomic(deps.db, () => {
    // The tax and the date are those of the day the order goes out for approval.
    if (order.ordered_on !== today(deps))
      g.s.save("proc_orders", { ordered_on: today(deps) }, order);
    mustPass(settle(g, order.id));
    let now = g.s.find("proc_orders", order.id);
    check(now.amount_paise > 0, 422, "Enter the rate");
    mustHaveValues(rowsOf(g, now.id));
    const before =
      now.state === "RETURNED" &&
      g.s.one(
        "SELECT id,doc_type FROM wf_instances WHERE company_id=? AND doc_id=? AND status='RETURNED' AND deleted_at IS NULL",
        g.s.c,
        now.id,
      );
    if (before?.doc_type === now.route)
      flow.transition(actor, before.id, "resubmit", {}, key);
    else {
      // The order grew beyond its statement, so it starts on the longer way.
      if (before)
        flow.transition(actor, before.id, "withdraw", {}, key + ":way");
      now = g.s.find("proc_orders", now.id);
      g.s.save("proc_orders", { state: "SUBMITTED" }, now);
      planHired(g, now);
      flow.submit(
        actor,
        {
          docType: now.route,
          docId: now.id,
          docNo: now.reference,
          projectId: now.project_id,
          amount: now.amount_paise,
        },
        key,
      );
    }
    return oneOrder(deps, actor, now.id);
  });
}
export function issueOrder(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderCreate);
  check(order.state === "APPROVED", 409, "Only an approved order is issued");
  g.s.save("proc_orders", { state: "ISSUED", issued_on: today(deps) }, order);
  return oneOrder(deps, actor, order.id);
}
// The standard terms that a new order starts with.
export function saveTerms(deps, actor, b) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  check(can(actor, vendorListEdit), 403, "Procurement access denied");
  check(Object.hasOwn(orderTypes, b?.type), 422, "Choose the kind of order");
  const terms = text(b.terms, 20000);
  check(terms, 422, "Write the terms");
  const g = { s: store(deps, actor) };
  g.s.save("proc_term_templates", { type: b.type, terms }, template(g, b.type));
  return { type: b.type, terms };
}
// The budget's answer for the whole order: the first line that stops it speaks.
function gateAnswer(g, order) {
  const open = [...editable, "SUBMITTED"].includes(order.state),
    // A page that is only opened asks the budget again and saves nothing.
    lines = open ? askOrder(g, order.id, false) : orderLines(g, order.id),
    stopped = lines.find((l) => l.gate_result === "Blocked"),
    warned = lines.find((l) => l.gate_result === "Warning"),
    told = stopped ?? warned ?? lines[0],
    given = open ? sum(releases(g, lines), "paise") : 0;
  return {
    stage: "PO",
    result: told?.gate_result ?? null,
    words: told?.gate_words ?? null,
    blocked: !!stopped,
    amountPaise: order.amount_paise,
    releasedPaise: given,
    netPaise: order.amount_paise - given,
    revision: stopped?.answer
      ? {
          reasonType: stopped.answer.reasonType,
          wbsCode: stopped.wbs_code,
          item: stopped.item,
          budgetId: stopped.answer.budgetId,
          open: stopped.answer.open && {
            id: stopped.answer.open.id,
            revision: stopped.answer.open.revision,
          },
          canAmend: stopped.answer.canAmend && !!stopped.answer.budgetId,
        }
      : null,
    lines: lines.map((l) => ({
      id: l.id,
      wbsCode: l.wbs_code,
      item: l.description,
      result: l.gate_result,
      words: l.gate_words,
      budgetPaise: l.answer?.budget ?? null,
      leftPaise: l.answer ? l.answer.leftAfter : null,
    })),
  };
}
export function orderGate(deps, actor, id) {
  const { g, order } = orderScope(deps, actor, id, orderView);
  return gateAnswer(g, order);
}
export const nameOf = (g, l) =>
  workOf(l).detail ?? l.description ?? g.s.find("mdm_items", l.item_id)?.name;
export const taxOf = (l) => l.cgst_paise + l.sgst_paise + l.igst_paise;
function summary(g, o) {
  const lines = orderLines(g, o.id),
    gst = lines.reduce((n, l) => n + taxOf(l), 0),
    told = gateAnswer(g, o);
  return {
    id: o.id,
    reference: o.reference,
    type: o.type,
    project: o.project_id,
    vendor: vendorOf(g, o.vendor_id).name,
    items: lines.map((l) => nameOf(g, l)),
    orderedOn: o.ordered_on,
    approvedOn: o.approved_on,
    amountPaise: o.amount_paise,
    gstPaise: gst,
    cgstPaise: sum(lines, "cgst_paise"),
    sgstPaise: sum(lines, "sgst_paise"),
    igstPaise: sum(lines, "igst_paise"),
    totalPaise: o.amount_paise + gst,
    revision: o.revision,
    route: o.route,
    state: o.state,
    label: orderStates[o.state],
    gateResult: told.result,
    gateWords: told.words,
    waitingWith:
      o.state === "SUBMITTED"
        ? (protocolOf(g, o.route, o)?.waitingWith?.names ?? [])
        : [],
    startsOn: lines[0]?.hire_from ?? null,
    nextDelivery:
      lines
        .flatMap((l) => schedulesOf(g, l.id))
        // A load that came short does not come again on its date.
        .filter(
          (s) =>
            ["OPEN", "PART"].includes(s.state) &&
            s.quantity_milli > s.received_milli + s.short_milli,
        )
        .map((s) => s.due_on)
        .sort()[0] ?? null,
  };
}
export function listOrders(
  deps,
  actor,
  { projectId = "all", type, status } = {},
) {
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, orderView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Procurement access denied");
  check(
    (!type || type === "OPENING" || Object.hasOwn(orderTypes, type)) &&
      (!status || Object.hasOwn(orderStates, status)),
    422,
    "Choose a kind and a status of the list",
  );
  return {
    projects,
    canCreate: chosen.some((p) =>
      can(actor, orderCreate, { projectId: p.code }),
    ),
    rows: chosen
      .flatMap(({ code }) => {
        const g = procScope(deps, actor, code, orderView, flag);
        return live(g, "proc_orders", "project_id", code)
          .filter(
            (o) =>
              (!type || o.type === type) && (!status || o.state === status),
          )
          .map((o) => summary(g, o));
      })
      .sort((a, b) => b.reference.localeCompare(a.reference)),
  };
}
export function oneOrder(deps, actor, id) {
  const { g, order: o } = orderScope(deps, actor, id, orderView),
    { s } = g,
    may = (right) => can(actor, right, { projectId: g.projectId }),
    vendor = vendorOf(g, o.vendor_id),
    comparison = o.comparison_id && s.find("proc_comparisons", o.comparison_id),
    constraint = o.constraint_id && s.find("plan_constraints", o.constraint_id),
    term = o.payment_term_id && s.find("mdm_payment_terms", o.payment_term_id),
    usual = usualCredit(g)(o.vendor_id),
    { current } = taxBook(s, g.projectId, o.ordered_on),
    lines = orderLines(g, o.id),
    opening = o.type === "OPENING",
    edit =
      !opening &&
      editable.includes(o.state) &&
      o.created_by === s.me &&
      may(orderCreate);
  const total = (key) => sum(lines, key);
  return {
    ...summary(g, o),
    version: o.version,
    issuedOn: o.issued_on,
    reason: o.reason,
    vendorId: o.vendor_id,
    gstin: gstinOf(vendor) || null,
    tds: JSON.parse(vendor.details).tds || null,
    supplyState: o.supply_state,
    interState: total("igst_paise") > 0,
    constraint: constraint && {
      id: constraint.id,
      title: constraint.title,
      cleared: constraint.state === "CLOSED",
    },
    constraints: edit && o.type === "HIRE" ? openConstraints(g, o.id) : [],
    comparison: comparison && {
      id: comparison.id,
      reference: comparison.reference,
      open: may(comparisonView),
    },
    paymentTerm: term && { id: term.id, name: term.name, days: term.days },
    shorterCredit:
      !!term && term.days !== null && usual !== null && term.days < usual,
    priceBasis: o.price_basis,
    deliveryTerm: o.delivery_term,
    terms: o.terms,
    termsState: termsSummary(g, o),
    library: termsOn(deps, s.c) && !opening,
    canEdit: edit,
    canIssue: !opening && o.state === "APPROVED" && may(orderCreate),
    canStandard: can(actor, vendorListEdit),
    sent: o.state !== "DRAFT",
    gate: gateAnswer(g, o),
    paymentTerms: edit ? activeTerms(g) : [],
    gstCodes: edit ? gstCodes(current) : [],
    lines: lines.map((l) => lineOf(g, l, current)),
    // Received before the order: planned for it, and what may belong to it.
    receipts: receiptsOf(g, o),
    maybeFor: edit && o.type === "PO" ? receiptsFor(g, o) : [],
    ...changesOf(g, o),
  };
}
// One line as the page and the paper show it. A line of a revision brings its
// own schedule.
export function lineOf(
  g,
  l,
  current = taxBook(g.s, g.projectId, today(g.deps)).current,
) {
  const { s } = g,
    item = s.find("mdm_items", l.item_id),
    indent =
      l.indent_line_id &&
      s.one(
        "SELECT i.id,i.reference FROM proc_indent_lines x JOIN proc_indents i ON i.id=x.indent_id WHERE x.company_id=? AND x.id=?",
        s.c,
        l.indent_line_id,
      );
  return {
    id: l.id,
    wbsCode: l.wbs_code,
    costCode: l.cost_code,
    itemCode: item?.code ?? null,
    item: nameOf(g, l),
    resource: l.description,
    work: l.hire_terms
      ? {
          ...workOf(l),
          startDate: l.hire_from,
          endDate: l.hire_to,
        }
      : null,
    hsn: item?.hsn ?? null,
    indent: indent || null,
    quantityMilli: l.quantity_milli,
    unit: l.unit,
    ratePaise: l.rate_paise,
    freightPaise: l.freight_paise,
    taxablePaise: l.taxable_paise,
    gstCode: l.gst_code,
    gstRate: current.get(l.gst_code)?.rate ?? null,
    gstPaise: taxOf(l),
    tax: { cgst: l.cgst_paise, sgst: l.sgst_paise, igst: l.igst_paise },
    totalPaise: l.taxable_paise + taxOf(l),
    schedule:
      l.schedule ??
      schedulesOf(g, l.id).map((x) => ({
        id: x.id,
        dueOn: x.due_on,
        quantityMilli: x.quantity_milli,
        receivedMilli: x.received_milli,
        deliveredMilli: x.vendor_milli,
        state: x.state,
      })),
  };
}
const gstCodes = (current) =>
  [...current.values()]
    .filter((r) => !r.closed)
    .map((r) => ({ code: r.code, rate: r.rate }));
// What the budget says about one line of a hire or a service before it is saved.
export function checkWork(deps, actor, b) {
  const g = procScope(deps, actor, b?.projectId, orderCreate, flag);
  check(["HIRE", "SERVICE"].includes(b.type), 422, "Choose the kind of order");
  const { lines } = budgetInForce(g),
    l = b.line ?? {},
    now = workLines(b.type, lines).find(
      (x) => x.wbs_code === l.wbsCode && x.resource === l.resource,
    );
  check(now, 422, "Choose the budget line");
  const milli = l.basis === "LUMP" ? 1000 : l.quantityMilli,
    unit = b.type === "HIRE" ? hireBases[l.basis]?.unit : l.unit,
    amountPaise =
      Math.round(
        (positive(milli, "Enter a quantity") *
          positive(l.ratePaise, "Enter the rate")) /
          1000,
      ) +
      (l.mobilisationPaise ?? 0) +
      (l.demobilisationPaise ?? 0);
  check(
    Number.isSafeInteger(amountPaise) && amountPaise > 0,
    422,
    "The amount is outside the range",
  );
  return {
    ...askLine(g, {
      wbsCode: now.wbs_code,
      item: now.resource,
      unit: now.unit,
      quantityMilli: l.basis !== "LUMP" && unit === now.unit ? milli : 0,
      amountPaise,
    }),
    amountPaise,
  };
}
// What the page of a new order without a statement can choose from.
export function orderStart(deps, actor, projectId, type = "PO") {
  check(Object.hasOwn(orderTypes, type), 422, "Choose the kind of order");
  check(actor?.userId, 401, "Sign in required");
  const { projects, project } = chooseProject(
    deps,
    actor,
    projectId,
    orderCreate,
  );
  check(project, 403, "Procurement access denied");
  const g = procScope(deps, actor, project, orderCreate, flag),
    { current, hsn } = taxBook(g.s, project, today(deps)),
    taken = new Map(
      freeLines(g).map((l) => [l.wbs_code + "\n" + l.item_id, l]),
    );
  return {
    projects,
    project,
    type,
    today: today(deps),
    constraints: type === "HIRE" ? openConstraints(g) : [],
    vendors: [
      ...new Map(
        vendorRows(g.s, today(deps)).map((v) => [
          v.id,
          {
            id: v.id,
            name: v.name,
            state: v.state,
            hold: v.hold,
            termId: termFor(g, v.id) ?? "",
          },
        ]),
      ).values(),
    ],
    paymentTerms: activeTerms(g),
    gstCodes: gstCodes(current),
    terms: template(g, type)?.terms ?? "",
    // With templates in use the clauses come from the library.
    library: hasTemplates(g, type),
    items:
      type !== "PO"
        ? workLines(type, budgetInForce(g).lines).map((l) => {
            const item = l.item_id && g.s.find("mdm_items", l.item_id);
            return {
              key: l.id,
              wbsCode: l.wbs_code,
              item: l.resource,
              unit: l.unit,
              budgetRatePaise: l.rate_paise,
              machineType: item?.machine_type ?? null,
              gstCode: (item && itemTaxCode(g.s, project, item, hsn)) || "",
            };
          })
        : budgetInForce(g).lines.flatMap((l) => {
            const item =
              ["MATERIAL", "PLANT_CONCRETE"].includes(l.category) &&
              l.item_id &&
              g.s.find("mdm_items", l.item_id);
            if (!item) return [];
            const from = taken.get(l.wbs_code + "\n" + item.id);
            return [
              {
                key: l.id,
                wbsCode: l.wbs_code,
                itemCode: item.code,
                item: l.resource,
                unit: l.unit,
                budgetRatePaise: l.rate_paise,
                gstCode: itemTaxCode(g.s, project, item, hsn) || "",
                indent: from
                  ? {
                      lineId: from.id,
                      reference: from.reference,
                      quantityMilli: from.quantity_milli,
                      needBy: from.need_by,
                    }
                  : null,
              },
            ];
          }),
  };
}
// "Heading", then one clause on each line, and an empty line before the next.
const clauses = (terms) =>
  (terms ?? "")
    .split(/\n\s*\n/)
    .map((part) =>
      part
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    )
    .filter((part) => part.length)
    .map(([title, ...rest]) =>
      rest.length
        ? { title, clauses: rest }
        : { title: "General", clauses: [title] },
    );
export async function orderPdf(deps, actor, id, q) {
  const { g, order: row } = orderScope(deps, actor, id, orderView),
    change = printedChange(g, row, q?.revision);
  check(row.type !== "OPENING", 409, "This order has a paper of its own");
  const o = {
      ...oneOrder(deps, actor, id),
      ...(change && amended(g, change)),
    },
    vendor = vendorOf(g, row.vendor_id),
    details = JSON.parse(vendor.details),
    site = siteOf(g, row.ordered_on),
    project = g.s.one(
      "SELECT * FROM proj_projects WHERE company_id=? AND code=?",
      g.s.c,
      g.projectId,
    ),
    company = g.s.one("SELECT name FROM core_companies WHERE id=?", g.s.c).name,
    bp = (l) => Math.round((l.gstRate ?? 0) * 100);
  // The clauses of the library, or the text that an older order was made with.
  const own = printedTerms(g, row, change ? change.id : undefined);
  const indents = [
    ...new Set(o.lines.map((l) => l.indent?.reference).filter(Boolean)),
  ];
  return paper(g, {
    q,
    formatNo: orderFormat[o.type],
    reportKey: "proc-order",
    filters: { id: o.id, ...(change && { revision: change.revNo }) },
    // An amendment has approvals of its own.
    docType: o.sent ? (change ? revisionType : o.route) : undefined,
    docId: o.sent ? (change?.id ?? o.id) : undefined,
    accepts: o.vendor,
    data: {
      // The copy for our own file says which clauses leave the library.
      ...(q?.copy === "office" && { office: true, copyWord: "OFFICE COPY" }),
      number: o.reference,
      interState: o.interState,
      vendor: {
        name: vendor.name,
        address: [details.address, details.city].filter(Boolean).join(", "),
        gstin: o.gstin,
      },
      details: [
        ["Number", o.reference],
        ["Date", longDay(o.orderedOn)],
        ["Revision", "R" + o.revision],
        change && [
          "Amendment",
          "Amendment " + change.title + " to " + o.reference,
        ],
        change && ["Reason", change.reason],
        ["Project", project.name + " (" + g.projectId + ")"],
        [
          "References",
          [
            indents.length && "Request " + indents.join(", "),
            o.comparison && "statement " + o.comparison.reference,
          ]
            .filter(Boolean)
            .join(", "),
        ],
        ["Place of supply", o.supplyState],
      ].filter((row) => row?.[1]),
      billTo: {
        name: company,
        address: site?.address,
        gstin: site?.gstin,
        state: site?.state_name,
      },
      shipTo: {
        name: project.name,
        address: project.place,
        state: o.supplyState,
      },
      lines: o.lines.map((l) => ({
        name: l.item,
        detail:
          [
            change?.changed.has(l.id) && changedWords(change, l),
            l.work
              ? chargesOf(l.work)
              : l.freightPaise
                ? "Rate " +
                  (l.ratePaise / 100).toFixed(2) +
                  " + freight " +
                  (l.freightPaise / 100).toFixed(2)
                : "",
          ]
            .filter(Boolean)
            .join(" · ") || undefined,
        refs: ["WBS " + l.wbsCode, l.itemCode].filter(Boolean).join(" · "),
        hsn: l.hsn ?? "",
        qty: l.quantityMilli,
        unit: l.unit,
        rate: landedRate(l),
        gstBp: bp(l),
        amount: l.taxablePaise,
        tax: l.tax,
      })),
      ...(o.type !== "PO" && workParts(o)),
      schedule: o.lines.flatMap((l) =>
        l.schedule.map((s) => ({
          date: longDay(s.dueOn),
          qty: s.quantityMilli,
          unit: l.unit,
          note: o.lines.length > 1 ? l.item : "",
        })),
      ),
      paymentTerms: [["Terms", o.paymentTerm?.name]],
      ...(o.type === "PO" && {
        deliveryTerms: [
          ["Delivery", o.deliveryTerm],
          ["Price basis", priceBases[o.priceBasis]],
        ],
      }),
      ...(own ?? { terms: clauses(o.terms) }),
    },
  });
}
// The order as an amendment prints it, whether it is approved or still waiting.
function amended(g, { head, lines, revNo, sent }) {
  const total = (key) => sum(lines, key),
    term =
      head.payment_term_id &&
      g.s.find("mdm_payment_terms", head.payment_term_id);
  return {
    revision: revNo,
    sent,
    paymentTerm: term && { name: term.name },
    priceBasis: head.price_basis,
    deliveryTerm: head.delivery_term,
    terms: head.terms,
    interState: total("igst_paise") > 0,
    lines: lines.map((l) => lineOf(g, l)),
  };
}
// "Changed in Rev 1: was 1,120.000 m³ at ₹ 1,450.00".
function changedWords({ title, changed }, l) {
  const was = changed.get(l.id);
  if (!was) return "New in " + title;
  if (was.quantityMilli === l.quantityMilli && was.ratePaise === landedRate(l))
    return "Changed in " + title;
  return (
    "Changed in " +
    title +
    ": was " +
    (was.quantityMilli / 1000).toLocaleString("en-IN", {
      minimumFractionDigits: 3,
    }) +
    " " +
    was.unit +
    " at " +
    money(was.ratePaise)
  );
}
const chargesOf = (w) =>
  [
    ["mobilisation", w.mobilisationPaise],
    ["demobilisation", w.demobilisationPaise],
  ]
    .filter(([, paise]) => paise)
    .map(([word, paise]) => "Plus " + word + " " + money(paise))
    .join(" · ") || undefined;
const money = (paise) =>
  "₹ " +
  (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
// The terms of a hire or a service, in place of the delivery schedule.
function workParts(o) {
  return {
    termsTitle: o.type === "HIRE" ? "HIRE TERMS" : "SERVICE TERMS",
    placeTitle: "PLACE OF WORK",
    deliveryTerms: o.lines.flatMap(({ work: w, ...l }) => {
      const name = o.lines.length > 1 ? [["Line", l.item]] : [];
      if (o.type === "SERVICE")
        return [
          ...name,
          ["Paid as", w.basis === "LUMP" ? "Lump sum" : "Rate for a quantity"],
        ];
      const charge = (paise) => (paise ? money(paise) : "Included");
      return [
        ...name,
        ["Machine", machineTypes[w.machineType]],
        ["Hire rate", money(l.ratePaise) + " a " + l.unit],
        ["Minimum", (l.quantityMilli / 1000).toFixed(3) + " " + l.unit],
        [
          "Period",
          "From " +
            longDay(w.startDate) +
            (w.endDate ? " to " + longDay(w.endDate) : ""),
        ],
        ["Operator", w.operator ? "By the vendor" : fuelBy.US],
        ["Fuel", fuelBy[w.fuelBy]],
        ["Idle time", w.idleRule],
        ["Mobilisation", charge(w.mobilisationPaise)],
        ["Demobilisation", charge(w.demobilisationPaise)],
        ...(w.basis === "M3"
          ? [
              ["Vehicle", w.vehicle],
              [
                "Body volume",
                (w.bodyMilli / 1000).toFixed(3) +
                  " m³, measured on " +
                  longDay(w.measuredOn) +
                  " by " +
                  w.measuredBy,
              ],
            ]
          : []),
      ].filter(([, v]) => v);
    }),
  };
}
// The photo of the measured body and other papers of an order, until it is sent.
export const orderFiles = (deps) => (actor, id) => {
  const o = store(deps, actor).find("proc_orders", id);
  if (!o || o.type === "OPENING") return null;
  return {
    projectId: o.project_id,
    purpose: "OTHER",
    canView: orderResolver(deps, o.route).canView(actor, id, o.project_id),
    canAttach: o.created_by === actor.userId && editable.includes(o.state),
  };
};
const scopeOf = (deps, actor, d) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId: d.project_id,
});
export const orderResolver = (deps, route) => ({
  chain: route,
  card(d) {
    const g = cardScope(deps, d),
      o = g.s.find("proc_orders", d.doc_id),
      lines = orderLines(g, o.id);
    return {
      vendor: vendorOf(g, o.vendor_id).name,
      amountPaise: o.amount_paise,
      totalPaise: lines.reduce((n, l) => n + taxOf(l), o.amount_paise),
      ...gateOfLines(lines),
      ...cardTerms(g, o),
      link: cardLink(ordersPath, d),
    };
  },
  withdrawReturned: true,
  formatNo: (d) =>
    orderFormat[
      store(deps, { companyId: d.company_id, userId: d.submitted_by }).find(
        "proc_orders",
        d.doc_id,
      ).type
    ],
  // What the approvers saw on the paper. The words of the budget check are not part of it.
  printed(d) {
    const s = store(deps, { companyId: d.company_id, userId: d.submitted_by }),
      o = s.find("proc_orders", d.doc_id),
      g = { s };
    return [
      [
        o.vendor_id,
        o.revision,
        o.payment_term_id,
        o.price_basis,
        o.delivery_term,
        o.terms,
      ],
      orderLines(g, o.id).map((l) => [
        l.item_id,
        l.quantity_milli,
        l.rate_paise,
        l.freight_paise,
        l.taxable_paise,
        l.gst_code,
        taxOf(l),
        schedulesOf(g, l.id).map((x) => [x.due_on, x.quantity_milli]),
        ...(l.hire_terms ? [l.hire_terms, l.hire_from, l.unit] : []),
      ]),
      ...signedTerms(g, o.id),
    ];
  },
  // The approval matrix reads whether the terms leave the library.
  submitContext: (actor, projectId, id) => {
    const g = { deps, actor, s: store(deps, actor), projectId };
    return termsContext(g, g.s.find("proc_orders", id));
  },
  resubmitContext(actor, d) {
    const g = scopeOf(deps, actor, d);
    return termsContext(g, g.s.find("proc_orders", d.doc_id));
  },
  canView(a, id, projectId) {
    const o = valid(id) && store(deps, a).find("proc_orders", id);
    return (
      !!o &&
      o.type !== "OPENING" &&
      o.project_id === projectId &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      can(a, orderView, { projectId })
    );
  },
  // The budget may have changed since the last step.
  beforeAction(actor, d, task, action) {
    // The maker is refused by the protocol itself.
    if (action !== "approve" || d.submitted_by === actor.userId) return;
    mustPass(askOrder(scopeOf(deps, actor, d), d.doc_id));
  },
  resubmitAmount: (actor, d) =>
    scopeOf(deps, actor, d).s.find("proc_orders", d.doc_id).amount_paise,
  onDecision(actor, d) {
    const g = scopeOf(deps, actor, d),
      order = g.s.find("proc_orders", d.doc_id);
    // The older, shorter way of an order that went on another one.
    if (order.route !== d.doc_type || order.state === d.status) return;
    const approved = d.status === "APPROVED";
    g.s.save(
      "proc_orders",
      {
        state: d.status,
        ...(approved && {
          approved_on: today(deps),
          approved_paise: order.amount_paise,
        }),
      },
      order,
    );
    if (approved) {
      // Material that came first changes places with the order, or nothing does.
      const taken = takeOut(g, order);
      commit(g, order);
      putOnOrder(g, taken);
      keepBaseline(g, order, d);
    }
    if (["REJECTED", "WITHDRAWN"].includes(d.status)) {
      planFree(g, order.id);
      dropOrder(g, order.id);
    }
  },
});
const approvedEvent = {
  PO: "proc.po.approved",
  HIRE: "proc.hire_order.approved",
  SERVICE: "proc.service_order.approved",
};
// The money of an approved order: the indent's commitment ends and the order's
// begins, both in the transaction of the approval.
function commit(g, order) {
  const lines = askOrder(g, order.id),
    vendor = vendorOf(g, order.vendor_id).name;
  const send = (name, l, fields) =>
    emit(g.deps, g.actor, name, {
      projectId: g.projectId,
      docNo: order.reference,
      ...fields,
    });
  for (const l of lines.filter((l) => l.release.milli))
    send("proc.pr.consumed", l, {
      eventId: l.id + "-indent",
      consumes: l.indent_line_id,
      quantityMilli: l.release.milli,
      amountPaise: l.release.paise,
    });
  for (const l of lines) {
    check(l.now, 409, l.gate_words);
    g.s.save(
      "proc_order_lines",
      { event_id: l.id },
      g.s.find("proc_order_lines", l.id),
    );
    send(approvedEvent[order.type], l, {
      eventId: l.id,
      wbsCode: l.wbs_code,
      costCode: l.cost_code,
      budgetLine: l.now.id,
      item: l.item,
      vendor,
      quantityMilli: l.milli,
      amountPaise: l.taxable_paise,
      ...(order.type === "HIRE" && hireFacts(order, l)),
    });
    const from =
      l.indent_line_id && g.s.find("proc_indent_lines", l.indent_line_id);
    if (!from) continue;
    g.s.save(
      "proc_indent_lines",
      { ordered_milli: from.ordered_milli + l.release.milli },
      from,
    );
    planOrdered(g, from.plan_line_id, order.id);
  }
}
// A machine or a service has no indent: its order takes the plan line itself.
function planHired(g, order) {
  if (order.type === "PO") return;
  for (const l of orderLines(g, order.id)) {
    const line = g.s.one(
      `SELECT * FROM proc_purchase_plan_lines WHERE company_id=? AND project_id=? AND budget_line_id=? AND indent_id IS NULL AND (order_id IS NULL OR order_id=?) AND deleted_at IS NULL ORDER BY need_by,rowid LIMIT 1`,
      g.s.c,
      g.projectId,
      l.budget_line_id,
      order.id,
    );
    if (line && line.order_id !== order.id)
      g.s.save(
        "proc_purchase_plan_lines",
        { state: "ORDERED", order_id: order.id },
        line,
      );
  }
}
// A refused order gives its plan lines back. The plan then asks the budget again.
function planFree(g, orderId) {
  for (const line of g.s.all(
    "SELECT * FROM proc_purchase_plan_lines WHERE company_id=? AND order_id=? AND indent_id IS NULL AND deleted_at IS NULL",
    g.s.c,
    orderId,
  ))
    g.s.save(
      "proc_purchase_plan_lines",
      { state: "TO_INDENT", order_id: null },
      line,
    );
}
// A line of the purchase plan is ordered when nothing of its indents is left.
export function planOrdered(g, planLineId, orderId) {
  const line = planLineId && g.s.find("proc_purchase_plan_lines", planLineId);
  if (!line) return;
  const left = g.s.one(
    `SELECT sum(l.quantity_milli-l.ordered_milli) AS n FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id
     WHERE l.company_id=? AND l.plan_line_id=? AND l.deleted_at IS NULL AND i.deleted_at IS NULL AND i.state NOT IN ('REJECTED','WITHDRAWN')`,
    g.s.c,
    planLineId,
  ).n;
  if (left === 0)
    g.s.save(
      "proc_purchase_plan_lines",
      { state: "ORDERED", order_id: orderId },
      line,
    );
}
