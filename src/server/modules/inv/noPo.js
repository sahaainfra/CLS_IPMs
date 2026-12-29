import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  billStates,
  closeType,
  exceptionType,
  grnFlag as flag,
  grnLink,
  grnType,
  grnView,
  receiptsPath,
  storesReport,
} from "../../../shared/stores.js";
import { entries } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardLink } from "../proc/cards.js";
import { convert } from "../mdm/units.js";
import { mostOf } from "../proc/followUps.js";
import { vendorByCode } from "../proc/vendors.js";
import { atomic, instant, store, today } from "../updates/store.js";
import {
  book,
  checkWork,
  giveCode,
  grnScope,
  itemOf,
  linesOf,
  choices,
  oneGrn,
  photoCount,
  placeOf,
  sameUnit,
  unitProblem,
  vendorName,
} from "./grns.js";
import { post, returnMove, revalue, share, valueOf } from "./posting.js";
import { stepOf, tell } from "./reminders.js";
import { chooseProject, invScope, nextNumber } from "./service.js";
import { leftOf } from "./uses.js";
// Material that came before its order: its provisional value, the link to the
// order, the ways out, and what the supplier's bill waits for.
export const linksOf = (s, lineId) =>
  s.all(
    "SELECT * FROM inv_grn_order_links WHERE company_id=? AND grn_line_id=? AND state<>'DROPPED' AND deleted_at IS NULL ORDER BY created_at,rowid",
    s.c,
    lineId,
  );
// What of a received line has no order yet.
export const openMilli = (l) =>
  l.accepted_milli - l.linked_milli - l.returned_milli - l.closed_milli;
// Who wants to know that an order now covers a received line, or that it was
// closed without one: called at the end of that step, in its transaction.
export const linkWatchers = new Set();
const waitingOrder = ["DRAFT", "RETURNED", "SUBMITTED"],
  approvedOrder = ["APPROVED", "ISSUED"];
const holds = (g, ...codes) =>
  g.actor.roles.some(
    (r) =>
      codes.includes(r.code) && (!r.projectId || r.projectId === g.projectId),
  );
const reasonOf = (b) => {
  const reason = String(b?.reason ?? "").trim();
  check(
    reason.length >= 10 && reason.length <= 500,
    422,
    "Give the reason in 10 letters or more",
  );
  return reason;
};
export const apart = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export function awaitedOf(g, grn, lines) {
  const { s } = g,
    open = lines.reduce((n, l) => n + openMilli(l), 0),
    posted = grn.state === "POSTED",
    step = posted && !grn.settled_on ? stepOf(g, grn, lines) : null;
  return {
    settled: !!grn.settled_on,
    day: apart(grn.received_on, today(g.deps)),
    openMilli: open,
    usedMilli: lines.reduce((n, l) => n + l.used_milli, 0),
    unit: lines[0]?.unit ?? "",
    useState: grn.use_state,
    useReason: grn.use_reason,
    where: step?.words ?? null,
    whose: step?.people.map((id) => s.person(id)?.name) ?? [],
    canStop: posted && !grn.settled_on && holds(g, "PM"),
    canGive: posted
      ? holds(g, "PROCIC", "PROCMGR", "PM")
      : holds(g, "PROCIC", "PROCMGR"),
    canReturn:
      posted &&
      open > 0 &&
      can(g.actor, "inv.gatepass.create", { projectId: g.projectId }),
    canClose: posted && open > 0 && holds(g, "PROCIC", "PROCMGR"),
    closing: s
      .all(
        "SELECT * FROM inv_grn_closes WHERE company_id=? AND grn_id=? AND state='SUBMITTED' AND deleted_at IS NULL",
        s.c,
        grn.id,
      )
      .map((c) => ({
        id: c.id,
        lineId: c.grn_line_id,
        quantityMilli: c.quantity_milli,
        reason: c.reason,
      })),
  };
}
// ---------- the order's side ----------
const orderLine = (s, id) =>
  s.one(
    `SELECT l.*,o.reference,o.state AS order_state,o.vendor_id,o.type,o.created_by AS made_by,o.ordered_on,p.name AS vendor,p.code AS vendor_code
     FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id JOIN mdm_catalog p ON p.id=o.vendor_id
     WHERE l.company_id=? AND l.id=? AND l.deleted_at IS NULL AND o.deleted_at IS NULL`,
    s.c,
    String(id),
  );
// What still fits on an order line, with the tolerance.
const roomOf = (g, l) =>
  Math.max(0, mostOf(g, l.quantity_milli) - l.received_milli);
// A quantity of the store in the order's unit.
const onOrder = (g, line, x, milli) =>
  convert(g.s, line.item_id, milli, line.unit, x.unit);
// How much of a received quantity fits on an order line: in the store's unit,
// and what the order counts for it in its own.
function fitOf(g, line, x, wanted) {
  const room = roomOf(g, x),
    asked = onOrder(g, line, x, wanted);
  if (asked === null) return { milli: 0, orderMilli: 0 };
  if (asked <= room) return { milli: wanted, orderMilli: asked };
  return {
    milli: convert(g.s, line.item_id, room, x.unit, line.unit),
    orderMilli: room,
  };
}
// What keeps a receipt from an order, in words.
function differs(g, grn, line, x) {
  const { s } = g,
    item = itemOf(s, line.item_id),
    vendor = grn.vendor_id && s.find("mdm_catalog", grn.vendor_id);
  if (x.project_id !== grn.project_id) return "Another project";
  if (x.item_id !== line.item_id)
    return (
      "Another item: the order is for " +
      (itemOf(s, x.item_id)?.name ?? x.description) +
      ", received was " +
      item.name
    );
  if (vendor && vendor.code !== x.vendor_code)
    return (
      "Another supplier: the order is with " +
      x.vendor +
      ", the challan is of " +
      vendor.name
    );
  return (
    unitProblem(s, item, x.unit) ||
    (onOrder(g, line, x, 1000) === null
      ? "Another unit: the order is in " + x.unit + ", received in " + line.unit
      : "")
  );
}
export function candidates(deps, actor, id) {
  const { g, grn } = grnScope(deps, actor, id),
    { s } = g,
    values = can(actor, storesReport, { projectId: g.projectId });
  return {
    id: grn.id,
    reference: grn.reference,
    lines: linesOf(s, grn.id)
      .filter((l) => openMilli(l) > 0)
      .map((l) => ({
        lineId: l.id,
        item: itemOf(s, l.item_id).name,
        itemCode: itemOf(s, l.item_id).code,
        unit: l.unit,
        openMilli: openMilli(l),
        ratePaise: values ? l.provisional_rate : null,
        orders: s
          .all(
            `SELECT l.id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id
             WHERE l.company_id=? AND l.project_id=? AND l.item_id=? AND o.type IN ('PO','OPENING')
             AND o.state IN ('DRAFT','RETURNED','SUBMITTED','APPROVED','ISSUED') AND l.deleted_at IS NULL AND o.deleted_at IS NULL ORDER BY o.reference DESC`,
            s.c,
            g.projectId,
            l.item_id,
          )
          .map((r) => orderLine(s, r.id))
          .map((x) => ({
            orderId: x.order_id,
            orderLineId: x.id,
            reference: x.reference,
            orderedOn: x.ordered_on,
            approved: approvedOrder.includes(x.order_state),
            vendor: x.vendor,
            sameVendor: x.vendor_id === grn.vendor_id,
            unit: x.unit,
            quantityMilli: x.quantity_milli,
            openMilli: Math.max(0, x.quantity_milli - x.received_milli),
            fitsMilli: fitOf(g, l, x, openMilli(l)).milli,
            fitsOrderMilli: fitOf(g, l, x, openMilli(l)).orderMilli,
            ratePaise: values ? x.rate_paise + x.freight_paise : null,
            // What the link will change, so that the sheet need not count.
            preview: values
              ? previewOf(g, l, x, fitOf(g, l, x, openMilli(l)))
              : null,
            differs:
              x.made_by === grn.created_by
                ? "The receiver cannot make the order"
                : differs(g, grn, l, x),
          }))
          .sort((a, b) => Number(b.sameVendor) - Number(a.sameVendor)),
      })),
  };
}
const partOf = (line, milli) =>
  milli === openMilli(line)
    ? line.open_paise
    : share(line.open_paise, milli, openMilli(line));
function previewOf(g, line, x, { milli, orderMilli }) {
  if (!milli) return null;
  const from = partOf(line, milli),
    to = valueOf(orderMilli, x.rate_paise + x.freight_paise);
  let split = null;
  // The same replay as the link itself, taken back again.
  g.deps.db.exec("SAVEPOINT grn_preview");
  try {
    split = correct(g, line, "preview:" + line.id, "preview", to - from);
  } catch {
    split = null;
  } finally {
    g.deps.db.exec("ROLLBACK TO grn_preview");
    g.deps.db.exec("RELEASE grn_preview");
  }
  return {
    fromPaise: from,
    toPaise: to,
    differencePaise: to - from,
    stockPaise: split?.stockPaise ?? null,
    usedPaise: split?.usedPaise ?? null,
  };
}
const correct = (g, line, correctionId, docNo, paise) => {
  const run = () =>
    revalue(g, {
      lineId: line.id,
      correctionId,
      docId: line.grn_id,
      docNo,
      movedOn: today(g.deps),
      paise,
    });
  return g.deps.db.isTransaction ? run() : atomic(g.deps.db, run);
};
function plan(g, line, x, quantityMilli) {
  return g.s.save("inv_grn_order_links", {
    project_id: g.projectId,
    grn_line_id: line.id,
    order_id: x.order_id,
    order_line_id: x.id,
    quantity_milli: quantityMilli,
    ...(!sameUnit(line.unit, x.unit) && {
      order_unit: x.unit,
      linked_order_milli: onOrder(g, line, x, quantityMilli),
    }),
    state: "PLANNED",
  });
}
// The Storekeeper named the order that is still on its way.
export function linkOnArrival(g, grn, lineId, orderLineId) {
  const x = orderLine(g.s, orderLineId),
    line = g.s.find("inv_grn_lines", lineId);
  check(
    x && waitingOrder.includes(x.order_state),
    422,
    "Choose an order that waits for its approval",
  );
  const word = differs(g, grn, line, x);
  check(!word, 422, word);
  check(
    x.made_by !== grn.created_by,
    403,
    "The person who received the material cannot make its order",
  );
  if (line.accepted_milli) plan(g, line, x, line.accepted_milli);
}
// Received lines of an order that is being made: planned until its approval.
export function planReceipts(g, order, lineIds) {
  const { s } = g,
    lines = s.all(
      "SELECT id FROM proc_order_lines WHERE company_id=? AND order_id=? AND deleted_at IS NULL ORDER BY position",
      s.c,
      order.id,
    );
  for (const id of lineIds) {
    const line = s.find("inv_grn_lines", String(id)),
      grn = line && s.find("inv_grns", line.grn_id);
    check(
      grn?.kind === "AWAITED" &&
        grn.project_id === order.project_id &&
        grn.state === "POSTED" &&
        openMilli(line) > 0,
      422,
      "Choose material that waits for its order",
    );
    check(
      grn.created_by !== order.created_by,
      403,
      "The person who received the material cannot make its order",
    );
    const words = lines.map((l) => [l, orderLine(s, l.id)]),
      fit = words.find(([, x]) => !differs(g, grn, line, x));
    check(fit, 422, differs(g, grn, line, words[0][1]));
    dropPlans(g, line.id);
    plan(g, line, fit[1], openMilli(line));
  }
}
function dropPlans(g, lineId) {
  for (const k of linksOf(g.s, lineId))
    if (k.state === "PLANNED")
      g.s.save("inv_grn_order_links", { state: "DROPPED" }, k);
}
const plannedOf = (s, orderId) =>
  s.all(
    "SELECT * FROM inv_grn_order_links WHERE company_id=? AND order_id=? AND state='PLANNED' AND deleted_at IS NULL ORDER BY created_at,rowid",
    s.c,
    orderId,
  );
// Open receipts of the same supplier and item that nobody linked: the page of
// the order asks "Is this for GRN-nnnn?".
export function receiptsFor(g, order) {
  return g.s
    .all(
      `SELECT l.*,d.reference,d.created_by AS receiver,i.name AS item,i.code AS item_code FROM inv_grn_lines l JOIN inv_grns d ON d.id=l.grn_id JOIN mdm_items i ON i.id=l.item_id
       WHERE l.company_id=? AND d.project_id=? AND d.vendor_id=? AND d.kind='AWAITED' AND d.state='POSTED' AND d.settled_on IS NULL AND l.deleted_at IS NULL AND d.deleted_at IS NULL
       AND EXISTS (SELECT 1 FROM proc_order_lines x WHERE x.order_id=? AND x.item_id=l.item_id AND x.deleted_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM inv_grn_order_links k WHERE k.grn_line_id=l.id AND k.state='PLANNED' AND k.deleted_at IS NULL) ORDER BY d.reference`,
      g.s.c,
      order.project_id,
      order.vendor_id,
      order.id,
    )
    .filter((l) => openMilli(l) > 0 && l.receiver !== order.created_by)
    .map((l) => ({
      grnId: l.grn_id,
      lineId: l.id,
      reference: l.reference,
      item: l.item,
      itemCode: l.item_code,
      unit: l.unit,
      openMilli: openMilli(l),
    }));
}
export function dropOrder(g, orderId) {
  for (const k of plannedOf(g.s, orderId))
    g.s.save("inv_grn_order_links", { state: "DROPPED" }, k);
}
export const receiptsOf = (g, order) =>
  g.s
    .all(
      `SELECT k.id,k.state,k.quantity_milli,l.unit,d.id AS grn_id,d.reference FROM inv_grn_order_links k
       JOIN inv_grn_lines l ON l.id=k.grn_line_id JOIN inv_grns d ON d.id=l.grn_id
       WHERE k.company_id=? AND k.order_id=? AND k.state IN ('PLANNED','ACTIVE') AND k.deleted_at IS NULL ORDER BY d.reference`,
      g.s.c,
      order.id,
    )
    .map((k) => ({
      id: k.id,
      grnId: k.grn_id,
      reference: k.reference,
      quantityMilli: k.quantity_milli,
      unit: k.unit,
      linked: k.state === "ACTIVE",
    }));
// The final approval of an order, in its transaction: the provisional value is
// taken out, the order is committed, and the material is booked on the order.
export function takeOut(g, order) {
  const { s } = g;
  return plannedOf(s, order.id).flatMap((k) => {
    const line = s.find("inv_grn_lines", k.grn_line_id),
      grn = s.find("inv_grns", line.grn_id);
    // What is not in stock yet is linked when it is posted.
    if (grn.state !== "POSTED") return [];
    const x = orderLine(s, k.order_line_id),
      { milli, orderMilli } = fitOf(
        g,
        line,
        x,
        Math.min(k.quantity_milli, openMilli(line)),
      );
    if (!milli) {
      s.save("inv_grn_order_links", { state: "DROPPED" }, k);
      return [];
    }
    // From here on the order holds it, so the budget is not asked for less.
    s.save("inv_grn_order_links", { state: "ACTIVE" }, k);
    return [
      { k, orderMilli, ...replaceValue(g, grn, line, milli, k.id + ":out") },
    ];
  });
}
// Takes the provisional value of a quantity out of the actual cost.
function replaceValue(g, grn, line, milli, eventId, more = {}) {
  const paise = partOf(line, milli),
    entry = entries(g).find((r) => r.event_id === line.event_id);
  const sent = emit(g.deps, g.actor, "inv.grn.value_replaced", {
    projectId: g.projectId,
    docNo: grn.reference,
    eventId,
    consumes: line.event_id,
    amountPaise: paise,
    quantityMilli: entry?.openQty ? milli : 0,
    ...more,
  });
  g.s.save(
    "inv_grn_lines",
    { open_paise: line.open_paise - paise },
    g.s.find("inv_grn_lines", line.id),
  );
  return { lineId: line.id, milli, paise, sent };
}
export function putOnOrder(g, taken) {
  for (const t of taken) activate(g, t);
}
function activate(g, { k, lineId, milli, orderMilli, paise }) {
  const { s, deps } = g,
    line = s.find("inv_grn_lines", lineId),
    grn = s.find("inv_grns", line.grn_id),
    x = orderLine(s, k.order_line_id),
    order_rate = x.rate_paise + x.freight_paise,
    // The order's own quantity by the order's rate, as on a receipt against it.
    value = valueOf(orderMilli, order_rate),
    other = !sameUnit(line.unit, x.unit),
    parent = entries(g).find((r) => r.event_id === x.event_id);
  check(parent, 409, "The order has no commitment");
  const sent = book(g, {
    name: "inv.grn.order_linked",
    eventId: k.id + ":in",
    docNo: grn.reference,
    vendor: x.vendor,
    parent,
    unit: x.unit,
    quantityMilli: orderMilli,
    amountPaise: value,
    more: {
      linkId: k.id,
      orderId: x.order_id,
      orderLineId: x.id,
      ...(other && { stockMilli: milli, stockUnit: line.unit }),
    },
  });
  const split = correct(g, line, k.id, grn.reference, value - paise);
  effectsOf(g, line, k.id, k.id, split);
  difference(g, grn, sent, "inv.grn.order_linked", value - paise, x.vendor);
  s.save(
    "inv_grn_order_links",
    {
      state: "ACTIVE",
      quantity_milli: milli,
      ...(other && { order_unit: x.unit, linked_order_milli: orderMilli }),
      order_milli: x.quantity_milli,
      order_rate,
      provisional_rate: line.provisional_rate ?? 0,
      provisional_paise: paise,
      value_paise: value,
      stock_paise: split.stockPaise,
      used_paise: split.usedPaise,
      event_id: k.id + ":in",
      linked_on: today(deps),
    },
    s.find("inv_grn_order_links", k.id),
  );
  const now = s.find("inv_grn_lines", line.id);
  s.save(
    "inv_grn_lines",
    {
      linked_milli: now.linked_milli + milli,
      value_paise: now.value_paise + value - paise,
    },
    now,
  );
  if (!grn.vendor_id)
    s.save("inv_grns", { vendor_id: x.vendor_id }, s.find("inv_grns", grn.id));
  settle(g, grn.id, value - paise);
  for (const tell of linkWatchers) tell(g, grn.id);
}
function effectsOf(g, line, linkId, correctionId, split) {
  for (const { move, paise } of split.effects)
    g.s.save("inv_rate_effects", {
      project_id: g.projectId,
      grn_line_id: line.id,
      link_id: linkId,
      correction_id: correctionId,
      doc_type: move.doc_type,
      doc_id: move.doc_id,
      doc_no: move.doc_no,
      line_id: move.line_id,
      wbs_code: move.wbs_code,
      cost_code: move.cost_code,
      value_paise: paise,
    });
}
// One posting for the difference, in the open month.
function difference(g, grn, eventId, eventName, amountPaise, party) {
  if (!amountPaise) return;
  queuePosting(g.deps, g.actor, {
    eventId,
    module: "inv",
    eventName,
    docType: grnType,
    docId: grn.id,
    docNo: grn.reference,
    projectId: g.projectId,
    amountPaise,
    postingDate: today(g.deps),
    party,
  });
}
// A receipt is settled when every quantity is linked, returned or closed.
function settle(g, grnId, more = 0) {
  const { s } = g,
    grn = s.find("inv_grns", grnId),
    done = linesOf(s, grnId).every((l) => openMilli(l) <= 0);
  s.save(
    "inv_grns",
    {
      amount_paise: Math.max(0, grn.amount_paise + more),
      settled_on: done ? (grn.settled_on ?? today(g.deps)) : null,
      ...(done && grn.use_state === "WAITING" && { use_state: "OPEN" }),
    },
    grn,
  );
}
// ---------- linking by hand ----------
export function linkOrder(deps, actor, id, b) {
  const { g, grn } = grnScope(deps, actor, id, grnLink),
    { s } = g,
    line = s.find("inv_grn_lines", String(b?.lineId ?? ""));
  check(
    line?.grn_id === grn.id && grn.kind === "AWAITED",
    422,
    "Choose material that waits for its order",
  );
  const x = orderLine(s, b.orderLineId);
  check(
    x && [...waitingOrder, ...approvedOrder].includes(x.order_state),
    422,
    "Choose an open order",
  );
  // A second press finds the work done.
  if (
    linksOf(s, line.id).some(
      (k) => k.order_line_id === x.id && k.state === "ACTIVE",
    ) &&
    !openMilli(line)
  )
    return oneGrn(deps, actor, grn.id);
  check(openMilli(line) > 0, 409, "Everything received has its order");
  const word = differs(g, grn, line, x);
  check(!word, 422, word);
  check(
    x.made_by !== grn.created_by,
    403,
    "The person who received the material cannot make its order",
  );
  return atomic(deps.db, () => {
    dropPlans(g, line.id);
    const { milli, orderMilli } = fitOf(g, line, x, openMilli(line));
    check(milli > 0 && orderMilli > 0, 409, "Nothing is open on " + x.reference);
    const linkId = plan(
      g,
      line,
      x,
      approvedOrder.includes(x.order_state) ? milli : openMilli(line),
    );
    if (approvedOrder.includes(x.order_state) && grn.state === "POSTED")
      activate(g, {
        k: s.find("inv_grn_order_links", linkId),
        orderMilli,
        ...replaceValue(g, grn, line, milli, linkId + ":out"),
      });
    return oneGrn(deps, actor, grn.id);
  });
}
// The provisional value of a line, booked again: another rate, another work, or
// what a wrong link had taken.
function bookAgain(g, grn, line, milli, paise) {
  const { s } = g,
    item = itemOf(s, line.item_id),
    n = s.one(
      "SELECT count(*) AS n FROM bud_cost_entries WHERE company_id=? AND (event_id=? OR event_id LIKE ?)",
      s.c,
      line.id,
      line.id + ":r%",
    ).n,
    event_id = line.id + ":r" + n;
  book(g, {
    name: "inv.grn.posted",
    eventId: event_id,
    docNo: grn.reference,
    vendor: vendorName(s, grn),
    place: placeOf(g, item, line.wbs_code),
    unit: line.unit,
    quantityMilli: milli,
    amountPaise: paise,
  });
  const now = s.find("inv_grn_lines", line.id);
  s.save("inv_grn_lines", { event_id, open_paise: paise }, now);
}
export function reverseLink(deps, actor, id, b) {
  check(actor?.userId, 401, "Sign in required");
  const k = store(deps, actor).find("inv_grn_order_links", String(id));
  check(k, 404, "Link unavailable");
  const g = invScope(deps, actor, k.project_id, grnLink, flag),
    { s } = g,
    reason = reasonOf(b);
  check(
    holds(g, "PROCMGR"),
    403,
    "Only the Procurement Manager can undo a link",
  );
  check(k.state === "ACTIVE", 409, "This link is not active");
  const line = s.find("inv_grn_lines", k.grn_line_id),
    grn = s.find("inv_grns", line.grn_id),
    x = orderLine(s, k.order_line_id);
  check(!x.billed_milli, 409, "The supplier's bill has passed. The link stays");
  return atomic(deps.db, () => {
    const all = entries(g);
    // The part that still waits for an order joins the part that comes back.
    let milli = k.quantity_milli,
      paise = k.provisional_paise;
    if (openMilli(line) > 0) {
      milli += openMilli(line);
      paise += line.open_paise;
      replaceValue(g, grn, line, openMilli(line), k.id + ":join");
    }
    let sent = null;
    for (const [eventId, linkId] of [
      [k.event_id, k.id],
      [k.event_id + ":over", k.id + ":over"],
    ]) {
      const e = all.find((r) => r.event_id === eventId);
      if (!e) continue;
      const out = emit(deps, actor, "inv.grn.value_replaced", {
        projectId: g.projectId,
        docNo: grn.reference,
        eventId: eventId + ":undone",
        consumes: eventId,
        order: e.consumes,
        linkId,
        amountPaise: e.open,
        quantityMilli: e.openQty,
      });
      sent ??= out;
    }
    const back = k.provisional_paise - k.value_paise,
      split = correct(g, line, k.id + ":undone", grn.reference, back);
    effectsOf(g, line, k.id, k.id + ":undone", split);
    difference(g, grn, sent, "inv.grn.value_replaced", back, x.vendor);
    s.save(
      "inv_grn_order_links",
      { state: "REVERSED", reverse_reason: reason },
      k,
    );
    const now = s.find("inv_grn_lines", line.id);
    s.save(
      "inv_grn_lines",
      {
        linked_milli: now.linked_milli - k.quantity_milli,
        value_paise: now.value_paise + back,
      },
      now,
    );
    bookAgain(g, grn, s.find("inv_grn_lines", line.id), milli, paise);
    settle(g, grn.id, back);
    return oneGrn(deps, actor, grn.id);
  });
}
// ---------- what is still to be given ----------
// The supplier, the item code, the work, who ordered it and a better expected
// rate. None of them changes a quantity.
// What the person whose step it is can still give, with the lists to choose from.
export function missingFacts(deps, actor, id) {
  const { g, grn } = grnScope(deps, actor, id),
    buyer = can(actor, grnLink, { projectId: g.projectId }),
    pm = holds(g, "PM");
  check(buyer || pm, 403, "Stores access denied");
  const { vendors, items, works, people } = choices(g);
  return {
    works,
    ...(pm && { people }),
    ...(buyer && {
      rates: true,
      ...(!grn.vendor_id && { vendors }),
      ...(grn.state !== "POSTED" && {
        items: items.map(({ code, name }) => ({ code, name })),
      }),
    }),
  };
}
export function giveFacts(deps, actor, id, b) {
  const { g, grn } = grnScope(deps, actor, id),
    { s } = g,
    buyer = can(actor, grnLink, { projectId: g.projectId }),
    pm = holds(g, "PM");
  check(buyer || pm, 403, "Stores access denied");
  check(
    grn.kind === "AWAITED" && !grn.settled_on,
    409,
    "This receipt does not wait for an order",
  );
  return atomic(deps.db, () => {
    const next = {};
    if (b?.vendorId) {
      check(buyer, 403, "Procurement gives the supplier");
      const row = s.find("mdm_catalog", b.vendorId),
        vendor = row?.page === "partners" && vendorByCode(s, row.code);
      check(vendor, 422, "Choose a supplier of the list");
      check(!grn.vendor_id, 409, "The supplier is known");
      next.vendor_id = row.id;
    }
    if (b?.orderedBy) {
      check(pm, 403, "The Project Manager says who ordered it");
      check(s.find("iam_users", b.orderedBy), 422, "Choose a person");
      next.ordered_by = b.orderedBy;
    }
    if (b?.promisedOn) {
      check(buyer, 403, "Procurement gives the date");
      check(
        date(b.promisedOn) && b.promisedOn >= today(deps),
        422,
        "Check the date",
      );
      next.promised_on = b.promisedOn;
    }
    if (Object.keys(next).length) s.save("inv_grns", next, grn);
    for (const t of b?.items ?? []) {
      check(buyer, 403, "Procurement gives the item code");
      check(grn.state !== "POSTED", 409, "The receipt is posted");
      giveCode(g, grn, t?.id, t?.itemCode);
    }
    for (const w of b?.work ?? []) {
      const line = s.find("inv_grn_lines", String(w?.lineId ?? ""));
      check(line?.grn_id === grn.id, 422, "Line unavailable");
      const wbs_code = checkWork(g, w.wbsCode);
      check(wbs_code, 422, "Choose a work of the approved budget");
      if (wbs_code === line.wbs_code) continue;
      const place = placeOf(g, itemOf(s, line.item_id), wbs_code),
        fields = {
          wbs_code,
          budget_line_id: place.budget_line_id,
          cost_code: place.cost_code,
        };
      if (grn.state === "POSTED" && openMilli(line) > 0) {
        const milli = openMilli(line),
          { paise } = replaceValue(
            g,
            grn,
            line,
            milli,
            line.event_id + ":moved",
          );
        s.save("inv_grn_lines", fields, s.find("inv_grn_lines", line.id));
        bookAgain(g, grn, s.find("inv_grn_lines", line.id), milli, paise);
      } else s.save("inv_grn_lines", fields, line);
    }
    for (const r of b?.rates ?? []) {
      check(buyer, 403, "Procurement gives the expected rate");
      const line = s.find("inv_grn_lines", String(r?.lineId ?? ""));
      check(
        line?.grn_id === grn.id && grn.state === "POSTED",
        422,
        "Line unavailable",
      );
      check(
        Number.isSafeInteger(r.ratePaise) && r.ratePaise > 0,
        422,
        "Enter the rate",
      );
      setRate(g, line.id, r.ratePaise, line.event_id + ":rate");
      s.save(
        "inv_grn_lines",
        { rate_source: "GIVEN" },
        s.find("inv_grn_lines", line.id),
      );
    }
    return oneGrn(deps, actor, grn.id);
  });
}
// Another provisional rate for what still waits for its order.
function setRate(g, lineId, ratePaise, correctionId) {
  const { s } = g,
    line = s.find("inv_grn_lines", lineId),
    grn = s.find("inv_grns", line.grn_id),
    milli = openMilli(line);
  check(milli > 0, 409, "Everything received has its order");
  const { paise, sent } = replaceValue(g, grn, line, milli, correctionId),
    value = valueOf(milli, ratePaise),
    split = correct(g, line, correctionId, grn.reference, value - paise);
  effectsOf(g, line, null, correctionId, split);
  difference(
    g,
    grn,
    sent,
    "inv.grn.value_replaced",
    value - paise,
    vendorName(s, grn),
  );
  const now = s.find("inv_grn_lines", line.id);
  s.save(
    "inv_grn_lines",
    {
      provisional_rate: ratePaise,
      rate_paise: ratePaise,
      value_paise: now.value_paise + value - paise,
    },
    now,
  );
  bookAgain(g, grn, s.find("inv_grn_lines", line.id), milli, value);
  settle(g, grn.id, value - paise);
}
export function stopUse(deps, actor, id, b) {
  const { g, grn } = grnScope(deps, actor, id);
  check(holds(g, "PM"), 403, "Only the Project Manager can stop the use");
  check(
    grn.kind === "AWAITED" && grn.state === "POSTED",
    409,
    "This receipt does not wait for an order",
  );
  g.s.save("inv_grns", { use_state: "STOPPED", use_reason: reasonOf(b) }, grn);
  return oneGrn(deps, actor, grn.id);
}
// "Use again" after a stop, and the first OK where the project asks for one.
export function useAgain(deps, actor, id) {
  const { g, grn } = grnScope(deps, actor, id);
  check(holds(g, "PM"), 403, "Only the Project Manager can allow the use");
  check(grn.use_state !== "OPEN", 409, "The material may be used");
  g.s.save("inv_grns", { use_state: "OPEN", use_reason: null }, grn);
  return oneGrn(deps, actor, grn.id);
}
// ---------- the ways out ----------
const lineFor = (g, grn, b, most, word) => {
  const line = g.s.find("inv_grn_lines", String(b?.lineId ?? ""));
  check(line?.grn_id === grn.id, 422, "Line unavailable");
  const milli = b.quantityMilli;
  check(
    Number.isSafeInteger(milli) && milli > 0 && milli <= most(line),
    422,
    word,
  );
  return { line, milli };
};
// What is left goes back to the supplier with a gate pass.
export function returnGrn(deps, actor, id, b, key) {
  const { g, grn } = grnScope(deps, actor, id, "inv.gatepass.create"),
    { s } = g,
    reason = reasonOf(b);
  check(
    grn.kind === "AWAITED" && grn.state === "POSTED",
    409,
    "This receipt does not wait for an order",
  );
  check(
    photoCount(s, grn.id, "GATE"),
    422,
    "Add the photo of the material going out",
  );
  return atomic(deps.db, () => {
    const { line, milli } = lineFor(
        g,
        grn,
        b,
        (l) => Math.min(openMilli(l), leftOf(l)),
        "Only what is left and has no order can go back",
      ),
      item = itemOf(s, line.item_id);
    dropPlans(g, line.id);
    const pass = s.save("inv_gate_passes", {
      project_id: g.projectId,
      reference: nextNumber(g, "GP", key),
      store_id: grn.store_id,
      party: vendorName(s, grn),
      purpose: "Returned to the supplier: " + grn.reference,
      returnable: 0,
      vehicle_no: String(b.vehicleNo ?? "").trim() || null,
      amount_paise: partOf(line, milli),
      state: "OUT",
      out_at: instant(deps),
    });
    const returnId = s.save("inv_grn_returns", {
      project_id: g.projectId,
      grn_id: grn.id,
      grn_line_id: line.id,
      gate_pass_id: pass,
      quantity_milli: milli,
      value_paise: partOf(line, milli),
      reason,
      day: today(deps),
    });
    const { paise, sent } = replaceValue(
      g,
      grn,
      line,
      milli,
      returnId + ":out",
    );
    s.save("inv_gate_pass_lines", {
      project_id: g.projectId,
      gate_pass_id: pass,
      item_id: item.id,
      description: item.name,
      unit: line.unit,
      quantity_milli: milli,
      value_paise: paise,
    });
    post(g, {
      docType: returnMove,
      docId: returnId,
      docNo: s.find("inv_gate_passes", pass).reference,
      movedOn: today(deps),
      lines: [
        {
          lineId: returnId,
          storeId: grn.store_id,
          itemId: item.id,
          outMilli: milli,
          valuePaise: paise,
          returnOf: line.id,
          wbsCode: line.wbs_code,
          budgetLineId: line.budget_line_id,
          costCode: line.cost_code,
        },
      ],
    });
    const lot = s.one(
      "SELECT * FROM inv_lots WHERE company_id=? AND source_id=? AND deleted_at IS NULL",
      s.c,
      line.id,
    );
    if (lot)
      s.save("inv_lots", { quantity_milli: lot.quantity_milli - milli }, lot);
    const now = s.find("inv_grn_lines", line.id);
    s.save(
      "inv_grn_lines",
      {
        returned_milli: now.returned_milli + milli,
        value_paise: now.value_paise - paise,
      },
      now,
    );
    difference(
      g,
      grn,
      sent,
      "inv.grn.value_replaced",
      -paise,
      vendorName(s, grn),
    );
    settle(g, grn.id, -paise);
    return oneGrn(deps, actor, grn.id);
  });
}
// No order comes: the quantity and the rate that may be paid go to the four
// approvers.
export function closeGrn(deps, actor, id, b, key) {
  const { g, grn } = grnScope(deps, actor, id, grnLink),
    { s } = g,
    reason = reasonOf(b);
  check(
    grn.kind === "AWAITED" && grn.state === "POSTED",
    409,
    "This receipt does not wait for an order",
  );
  check(
    Number.isSafeInteger(b.ratePaise) && b.ratePaise >= 0,
    422,
    "Enter the rate that may be paid",
  );
  return atomic(deps.db, () => {
    const { line, milli } = lineFor(
      g,
      grn,
      b,
      openMilli,
      "Only what has no order can be closed",
    );
    check(
      !s.one(
        "SELECT 1 FROM inv_grn_closes WHERE company_id=? AND grn_line_id=? AND state='SUBMITTED' AND deleted_at IS NULL",
        s.c,
        line.id,
      ),
      409,
      "It waits for an approval already",
    );
    dropPlans(g, line.id);
    const amount_paise = valueOf(milli, b.ratePaise),
      closeId = s.save("inv_grn_closes", {
        project_id: g.projectId,
        grn_id: grn.id,
        grn_line_id: line.id,
        quantity_milli: milli,
        rate_paise: b.ratePaise,
        amount_paise,
        reason,
      });
    workflow(deps).submit(
      actor,
      {
        docType: closeType,
        docId: closeId,
        docNo: grn.reference,
        projectId: g.projectId,
        amount: amount_paise,
      },
      key,
    );
    return oneGrn(deps, actor, grn.id);
  });
}
export const closeResolver = (deps) => ({
  chain: exceptionType,
  // Every one of the four steps, whatever the amount.
  // Finance is always asked.
  submitContext: () => ({
    financePaise: Number.MAX_SAFE_INTEGER,
    noOrder: true,
  }),
  card(d) {
    const s = store(deps, { companyId: d.company_id, userId: d.submitted_by }),
      c = s.find("inv_grn_closes", d.doc_id),
      grn = s.find("inv_grns", c.grn_id);
    return {
      vendor: vendorName(s, grn),
      amountPaise: c.amount_paise,
      note: "Close without a PO: " + c.reason,
      link: cardLink(receiptsPath, { ...d, doc_id: grn.id }),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_grn_closes", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, grnView, { projectId }),
  onDecision(actor, d) {
    const s = store(deps, actor),
      c = s.find("inv_grn_closes", d.doc_id);
    if (c.state === d.status) return;
    s.save("inv_grn_closes", { state: d.status }, c);
    if (d.status !== "APPROVED") return;
    const g = { deps, actor, s, projectId: d.project_id },
      line = s.find("inv_grn_lines", c.grn_line_id),
      grn = s.find("inv_grns", c.grn_id);
    check(
      openMilli(line) >= c.quantity_milli,
      409,
      "The quantity has changed since it was sent",
    );
    const { paise, sent } = replaceValue(
      g,
      grn,
      line,
      c.quantity_milli,
      c.id + ":out",
    );
    book(g, {
      name: "inv.grn.posted",
      eventId: c.id + ":in",
      docNo: grn.reference,
      vendor: vendorName(s, grn),
      place: placeOf(g, itemOf(s, line.item_id), line.wbs_code),
      unit: line.unit,
      quantityMilli: c.quantity_milli,
      amountPaise: c.amount_paise,
    });
    const more = c.amount_paise - paise,
      split = correct(g, line, c.id, grn.reference, more);
    effectsOf(g, line, null, c.id, split);
    difference(
      g,
      grn,
      sent,
      "inv.grn.value_replaced",
      more,
      vendorName(s, grn),
    );
    const now = s.find("inv_grn_lines", line.id);
    s.save(
      "inv_grn_lines",
      {
        closed_milli: now.closed_milli + c.quantity_milli,
        value_paise: now.value_paise + more,
      },
      now,
    );
    settle(g, grn.id, more);
    for (const tell of linkWatchers) tell(g, grn.id);
  },
});
// What the bill of the supplier waits for, line by line.
export function billState(deps, actor, id) {
  const { g, grn } = grnScope(deps, actor, id),
    { s } = g;
  return {
    id: grn.id,
    reference: grn.reference,
    vendor: vendorName(s, grn),
    held:
      grn.kind === "AWAITED" &&
      linesOf(s, grn.id).some((l) => openMilli(l) > 0),
    lines: linesOf(s, grn.id).flatMap((l) => {
      const rows =
        grn.kind === "AWAITED"
          ? [
              ["AWAITED", openMilli(l)],
              ["LINKED", l.linked_milli],
              ["CLOSED", l.closed_milli],
            ]
          : [["LINKED", l.accepted_milli]];
      return rows
        .filter(([, milli]) => milli > 0)
        .map(([state, quantityMilli]) => ({
          lineId: l.id,
          item: itemOf(s, l.item_id).name,
          unit: l.unit,
          state,
          word: billStates[state],
          quantityMilli,
        }));
    }),
  };
}
// Every receipt that waits for its order.
export function listNoPo(deps, actor, { projectId = "all" } = {}) {
  const { projects } = chooseProject(deps, actor, projectId, grnView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  return {
    projects,
    rows: chosen.flatMap(({ code }) => {
      const g = invScope(deps, actor, code, grnView, flag);
      return openReceipts(g).map((grn) => {
        const lines = linesOf(g.s, grn.id);
        return {
          id: grn.id,
          reference: grn.reference,
          project: code,
          vendor: vendorName(g.s, grn),
          receivedOn: grn.received_on,
          items: lines.map((l) => itemOf(g.s, l.item_id).name),
          rateToGive: lines.some((l) => l.rate_source === "NONE"),
          workToGive: lines.some((l) => !l.wbs_code),
          amountPaise: can(actor, storesReport, { projectId: code })
            ? grn.amount_paise
            : null,
          ...awaitedOf(g, grn, lines),
        };
      });
    }),
  };
}
export const openReceipts = (g) =>
  g.s.all(
    "SELECT * FROM inv_grns WHERE company_id=? AND project_id=? AND kind='AWAITED' AND state='POSTED' AND settled_on IS NULL AND deleted_at IS NULL ORDER BY received_on,reference",
    g.s.c,
    g.projectId,
  );
export const tellOnArrival = (g, id) => {
  // An order that was approved while the receipt waited takes it at once.
  const { s } = g;
  for (const l of linesOf(s, id))
    for (const k of linksOf(s, l.id).filter((x) => x.state === "PLANNED")) {
      const x = orderLine(s, k.order_line_id);
      if (!approvedOrder.includes(x.order_state)) continue;
      const line = s.find("inv_grn_lines", l.id),
        milli = Math.min(openMilli(line), roomOf(g, x));
      if (milli)
        activate(g, {
          k,
          ...replaceValue(
            g,
            s.find("inv_grns", id),
            line,
            milli,
            k.id + ":out",
          ),
        });
    }
  const grn = s.find("inv_grns", id);
  if (!grn.settled_on) tell(g, grn);
};
