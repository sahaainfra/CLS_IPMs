import { identity } from "../../platform/authz/index.js";
import { can } from "../../platform/authz/index.js";
import { emit, queuePosting } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  beforeOrderOption,
  exceptionType,
  grnCreate,
  grnEntity,
  grnFlag as flag,
  grnLink,
  grnPhotos,
  grnStates,
  grnType,
  grnView,
  measuredUnits,
  noOrderOption,
  qualityStates,
  rateSources,
  receiptKinds,
  receiptsPath,
  rejectReasons,
  storesReport,
  workNotGiven,
} from "../../../shared/stores.js";
import { entries, gate } from "../bud/ledger.js";
import { isEnabled } from "../core/flags.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardLink, cardScope } from "../proc/cards.js";
import {
  deliveryState,
  deliveryWord,
  mostOf,
  tolerance,
} from "../proc/followUps.js";
import { lastRates } from "../proc/rates.js";
import {
  baseUnit,
  convertRate,
  factorOf,
  rateToBase,
  toBase,
} from "../mdm/units.js";
import { budgetInForce, budgetLine } from "../proc/service.js";
import { vendorByCode, vendorRows } from "../proc/vendors.js";
import { atomic, instant, offset, store, today } from "../updates/store.js";
import { mustBeDecided } from "./protocol.js";
import { categoryOf, receiptHooks, wordOnArrival } from "./holds.js";
import { awaitedOf, linkOnArrival, linksOf, tellOnArrival } from "./noPo.js";
import { averageRate, post, stockOf, valueOf } from "./posting.js";
import { guardCash } from "../fin/cashLimit.js";
import { chooseProject, invScope, nextNumber, quantity } from "./service.js";
import { storesOf } from "./stores.js";
import { leftOf, stopWord, usedBy } from "./uses.js";
const text = (v, max) => {
  const t = typeof v === "string" ? v.trim() : "";
  check(t.length <= max, 422, "The text is too long");
  return t || null;
};
const whole = (v, word, least = 0) => {
  check(Number.isSafeInteger(v) && v >= least, 422, word);
  return v;
};
const days = (from, to) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
export const linesOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_grn_lines WHERE company_id=? AND grn_id=? AND deleted_at IS NULL ORDER BY position,rowid",
    s.c,
    id,
  );
export const newItemsOf = (s, id) =>
  s.all(
    "SELECT * FROM inv_grn_new_items WHERE company_id=? AND grn_id=? AND line_id IS NULL AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
// The photos of a receipt, by what they show.
export const photoCount = (s, id, purpose) =>
  s.one(
    "SELECT count(*) AS n FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.company_id=f.company_id WHERE f.company_id=? AND m.entity_type=? AND m.entity_id=? AND m.purpose=? AND f.deleted_at IS NULL",
    s.c,
    grnEntity,
    id,
    purpose,
  ).n;
export const itemOf = (s, id) => s.find("mdm_items", id);
export const vendorName = (s, grn) =>
  (grn.vendor_id && s.find("mdm_catalog", grn.vendor_id)?.name) ||
  grn.supplier_name ||
  "";
// Why nothing may be taken from a vendor now, or an empty text.
const heldVendor = (g, vendorId) =>
  vendorRows(g.s, today(g.deps)).find(
    (v) => v.id === vendorId && v.state === "ON_HOLD",
  )?.hold ?? "";
// A receipt with the right asked for. Another project's answers 403.
export function grnScope(deps, actor, id, right = grnView) {
  check(actor?.userId, 401, "Sign in required");
  const grn = store(deps, actor).one(
    "SELECT * FROM inv_grns WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(grn, 404, "Receipt unavailable");
  return { g: invScope(deps, actor, grn.project_id, right, flag), grn };
}
const unitOfStock = (s, item) => s.find("mdm_item_profiles", item.id);
export const sameUnit = (a, b) =>
  String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
// Stores keeps an item in one unit. An order in another unit cannot be received
// before the item master holds the item's own conversion.
export function unitProblem(s, item, unit) {
  const kept = baseUnit(s, item.id);
  return kept && !factorOf(s, item.id, unit)
    ? item.name +
        ": the order is in " +
        unit +
        ", Stores keeps it in " +
        kept +
        ". The item has no conversion"
    : "";
}
// What a line counts in its order: the order's unit, its quantities and its
// rate. They are the line's own when both units are the same.
export const orderSide = (l) =>
  l.order_unit
    ? {
        unit: l.order_unit,
        delivered: l.order_delivered_milli,
        accepted: l.order_accepted_milli,
        rejected: l.order_rejected_milli,
        short: l.order_short_milli,
        rate: l.order_rate_paise,
      }
    : {
        unit: l.unit,
        delivered: l.delivered_milli,
        accepted: l.accepted_milli,
        rejected: l.rejected_milli,
        short: l.short_milli,
        rate: l.rate_paise,
      };
// Never a rounded stock rate: the order's quantity by the order's rate.
export const worthOf = (l) => {
  const side = orderSide(l);
  return valueOf(side.accepted, side.rate);
};
// The parts of what came, in the stock unit. They add up to what was delivered.
function inStock(q, factor) {
  const delivered = toBase(q.delivered_milli, factor),
    accepted = toBase(q.accepted_milli, factor),
    rejected = q.short_milli
      ? Math.min(toBase(q.rejected_milli, factor), delivered - accepted)
      : delivered - accepted;
  check(
    delivered > 0 && (accepted > 0 || !q.accepted_milli),
    422,
    "The quantity is too small for the stock unit",
  );
  return {
    delivered_milli: delivered,
    accepted_milli: accepted,
    rejected_milli: rejected,
    short_milli: delivered - accepted - rejected,
  };
}
// What was counted in the order's unit, written in both units. What the
// weighbridge says is in the stock unit.
const bothUnits = (q, unit, factor) => ({
  ...q,
  ...inStock(q, factor),
  order_unit: unit,
  order_factor_micro: factor,
  order_delivered_milli: q.delivered_milli,
  order_accepted_milli: q.accepted_milli,
  order_rejected_milli: q.rejected_milli,
  order_short_milli: q.short_milli,
});
const orderFacts = (g, scheduleId) =>
  g.s.one(
    `SELECT x.*,l.order_id,l.item_id,l.unit,l.id AS order_line_id,l.rate_paise,l.freight_paise,l.wbs_code,l.budget_line_id,l.cost_code,l.event_id,o.reference,o.state AS order_state,o.type,o.vendor_id,o.project_id AS place
     FROM proc_order_schedules x JOIN proc_order_lines l ON l.id=x.order_line_id JOIN proc_orders o ON o.id=l.order_id
     WHERE x.company_id=? AND x.id=? AND x.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL`,
    g.s.c,
    String(scheduleId),
  );
const approvedOrder = ["APPROVED", "ISSUED"];
// ---------- what is expected ----------
// The open deliveries of approved orders: late, today and the next seven days.
export function expected(
  deps,
  actor,
  { projectId, storeId = "", date: asked },
) {
  const chosen =
      storeId && store(deps, actor ?? {}).find("inv_stores", storeId),
    { projects, project } = chooseProject(
      deps,
      actor,
      chosen?.project_id ?? projectId,
      grnView,
    ),
    g = invScope(deps, actor, project, grnView, flag),
    { s } = g,
    day = asked || today(deps);
  check(!storeId || chosen, 422, "Choose a store");
  check(date(day), 422, "Check the date");
  const homes = new Map();
  for (const r of s.all(
    "SELECT store_id,item_id FROM inv_stock WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
    s.c,
    project,
  ))
    homes.set(r.item_id, [...(homes.get(r.item_id) ?? []), r.store_id]);
  const rows = s
    .all(
      `SELECT x.*,l.unit,l.item_id,l.id AS order_line_id,i.name AS item,i.code AS item_code,o.id AS order_id,o.reference,o.vendor_id,p.name AS vendor
       FROM proc_order_schedules x JOIN proc_order_lines l ON l.id=x.order_line_id JOIN proc_orders o ON o.id=l.order_id
       JOIN mdm_catalog p ON p.id=o.vendor_id JOIN mdm_items i ON i.id=l.item_id
       WHERE x.company_id=? AND x.project_id=? AND x.deleted_at IS NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL
       AND o.type IN ('PO','OPENING') AND o.state IN ('APPROVED','ISSUED') AND x.state IN ('OPEN','PART') AND x.quantity_milli>x.received_milli AND x.due_on<=?
       ORDER BY x.due_on,o.reference`,
      s.c,
      project,
      offset(day, 7),
    )
    .filter(
      (r) =>
        !storeId ||
        !homes.has(r.item_id) ||
        homes.get(r.item_id).includes(storeId),
    )
    .map((r) => {
      // The vendor saying that he brought it does not make it received.
      const word = deliveryState({ ...r, vendor_milli: 0 }, day),
        stockUnit = baseUnit(s, r.item_id) ?? r.unit,
        problem = unitProblem(s, itemOf(s, r.item_id), r.unit);
      return {
        scheduleId: r.id,
        orderLineId: r.order_line_id,
        orderId: r.order_id,
        reference: r.reference,
        vendorId: r.vendor_id,
        vendor: r.vendor,
        itemId: r.item_id,
        itemCode: r.item_code,
        item: r.item,
        unit: r.unit,
        // Counted in the order's unit, kept in this one.
        stockUnit,
        factorMicro: sameUnit(stockUnit, r.unit)
          ? null
          : factorOf(s, r.item_id, r.unit),
        dueOn: r.due_on,
        state: word.state,
        label: word.state === "LATE" ? "Late" : deliveryWord(word, r.unit),
        lateDays: word.lateDays ?? 0,
        quantityMilli: r.quantity_milli,
        receivedMilli: r.received_milli,
        openMilli: r.quantity_milli - r.received_milli,
        mostMilli: Math.max(0, mostOf(g, r.quantity_milli) - r.received_milli),
        shelfLifeDays:
          s.find("mdm_item_profiles", r.item_id)?.shelf_life_days ?? null,
        measured: [r.unit, stockUnit].some((u) =>
          measuredUnits.includes(u.toLowerCase()),
        ),
        storeId: homes.get(r.item_id)?.[0] ?? null,
        problem,
      };
    });
  return {
    projects,
    project,
    asOf: day,
    tolerancePercent: tolerance(g),
    canReceive: can(actor, grnCreate, { projectId: project }),
    noOrder: s.option(noOrderOption),
    approvers: exceptionPeople(g),
    stores: storesOf(g)
      .filter((x) => x.state === "ACTIVE")
      .map((x) => ({
        id: x.id,
        code: x.code,
        name: x.name,
        bins: s.all(
          "SELECT id,code,name FROM inv_bins WHERE company_id=? AND store_id=? AND deleted_at IS NULL ORDER BY code",
          s.c,
          x.id,
        ),
      })),
    // What came short does not wait at the gate any more. It is still open.
    rows: rows.filter((r) => r.state !== "SHORT"),
    short: rows.filter((r) => r.state === "SHORT"),
  };
}
const exceptionPeople = (g) =>
  ["PM", "PROCMGR"].map((r) => g.s.role(r, g.projectId)?.name).filter(Boolean);
// What the page of a receipt without an order can choose from, and the orders
// of the supplier or the item that are still open: "Is it one of these?"
export function noOrderStart(
  deps,
  actor,
  { projectId, item = "", vendorId = "" },
) {
  const { project } = chooseProject(deps, actor, projectId, grnCreate),
    g = invScope(deps, actor, project, grnCreate, flag),
    { s } = g;
  const orders = s
    .all(
      `SELECT o.id,o.reference,o.state,o.vendor_id,p.name AS vendor,l.id AS line_id,l.item_id,l.unit,i.code,i.name AS item,l.quantity_milli-l.received_milli AS open_milli,
       (SELECT min(x.id) FROM proc_order_schedules x WHERE x.order_line_id=l.id AND x.deleted_at IS NULL AND x.state IN ('OPEN','PART')
        AND x.due_on=(SELECT min(y.due_on) FROM proc_order_schedules y WHERE y.order_line_id=l.id AND y.deleted_at IS NULL AND y.state IN ('OPEN','PART') AND y.quantity_milli>y.received_milli+y.short_milli)) AS schedule_id
       FROM proc_orders o JOIN proc_order_lines l ON l.order_id=o.id JOIN mdm_items i ON i.id=l.item_id JOIN mdm_catalog p ON p.id=o.vendor_id
       WHERE o.company_id=? AND o.project_id=? AND o.type IN ('PO','OPENING') AND o.state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','ISSUED')
       AND o.deleted_at IS NULL AND l.deleted_at IS NULL AND l.quantity_milli>l.received_milli ORDER BY o.reference`,
      s.c,
      project,
    )
    .filter(
      (o) =>
        (item && o.code === item) || (vendorId && o.vendor_id === vendorId),
    )
    .sort(
      (a, b) =>
        Number(b.code === item) - Number(a.code === item) ||
        Number(b.vendor_id === vendorId) - Number(a.vendor_id === vendorId),
    )
    .map((o) => ({
      orderId: o.id,
      orderLineId: o.line_id,
      reference: o.reference,
      approved: approvedOrder.includes(o.state),
      vendor: o.vendor,
      vendorId: o.vendor_id,
      item: o.item,
      itemCode: o.code,
      unit: o.unit,
      openMilli: o.open_milli,
      scheduleId: o.schedule_id,
    }));
  return { project, orders, ...choices(g) };
}
// The suppliers, items, works and people a receipt can name.
export function choices(g) {
  const { s, projectId: project } = g,
    { lines } = budgetInForce(g);
  return {
    vendors: [
      ...new Map(
        vendorRows(s, today(g.deps)).map((v) => [
          v.id,
          { id: v.id, name: v.name, hold: v.hold },
        ]),
      ).values(),
    ],
    items: s
      .all(
        `SELECT i.id,i.code,i.name,p.stock_unit,p.shelf_life_days FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id
         WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND p.stock_unit IS NOT NULL AND i.deleted_at IS NULL ORDER BY i.name`,
        s.c,
        project,
      )
      .map((i) => ({
        code: i.code,
        name: i.name,
        unit: i.stock_unit,
        shelfLifeDays: i.shelf_life_days,
        works: lines
          .filter(
            (l) =>
              l.item_id === i.id ||
              l.resource.toLowerCase() === i.name.toLowerCase(),
          )
          .map((l) => l.wbs_code),
      })),
    works: [...new Set(lines.map((l) => l.wbs_code))].sort(),
    // Whoever may have rung the vendor.
    people: s.all(
      `SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments r ON r.user_id=u.id AND r.company_id=u.company_id
       WHERE u.company_id=? AND u.deleted_at IS NULL AND r.deleted_at IS NULL AND r.project_id=? AND r.role_code IN ('PM','CM','SE','SK','PROCIC','PROCMGR','PMSUP','BPIC') ORDER BY u.name`,
      s.c,
      project,
    ),
  };
}
// ---------- writing down what came ----------
function quantities(l) {
  const delivered = whole(l?.deliveredMilli, "Enter the delivered quantity", 1),
    accepted = whole(
      l.acceptedMilli ?? delivered,
      "Check the accepted quantity",
    ),
    rejected = whole(l.rejectedMilli ?? 0, "Check the rejected quantity"),
    reason = text(l.rejectReason, 200);
  check(
    accepted + rejected <= delivered,
    422,
    "Accepted and rejected are more than delivered",
  );
  check(!rejected || reason, 422, "Give the reason of what was rejected");
  return {
    delivered_milli: delivered,
    accepted_milli: accepted,
    rejected_milli: rejected,
    short_milli: delivered - accepted - rejected,
    reject_reason: rejected ? reason : null,
    weighed_milli:
      l.weighedMilli == null
        ? null
        : whole(l.weighedMilli, "Check the weighbridge quantity", 1),
  };
}
function binOf(g, storeId, binId) {
  if (!binId) return null;
  check(
    g.s.find("inv_bins", binId)?.store_id === storeId,
    422,
    "Choose a bin of this store",
  );
  return binId;
}
function madeOf(g, item, madeOn, receivedOn) {
  const { shelf_life_days } = unitOfStock(g.s, item) ?? {};
  check(
    !shelf_life_days || madeOn,
    422,
    "Enter the manufacture date of " + item.name,
  );
  check(
    !madeOn || (date(madeOn) && madeOn <= receivedOn),
    422,
    "Check the manufacture date",
  );
  return madeOn || null;
}
function activeItem(g, code) {
  const item = g.s.one(
    "SELECT * FROM mdm_items WHERE company_id=? AND project_id=? AND code=? COLLATE NOCASE AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    String(code ?? ""),
  );
  check(item, 422, "Choose an item of the Item Master");
  check(item.in_use, 422, item.code + " is not Active in the Item Master");
  return item;
}
// The place of a work in the budget in force. Work that is not given yet has a
// row of its own, with the cost code of the item's category.
export function placeOf(g, item, wbsCode) {
  const { lines } = budgetInForce(g),
    now = wbsCode && budgetLine(lines, wbsCode, item),
    any = lines.find(
      (l) =>
        l.item_id === item.id ||
        l.resource.toLowerCase() === item.name.toLowerCase(),
    );
  return {
    now: now || null,
    wbs_code: wbsCode || null,
    budget_line_id: now?.id ?? null,
    cost_code:
      now?.cost_code ??
      codeOfCategory(g, categoryOf(g, item)?.code) ??
      any?.cost_code ??
      workNotGiven,
    resource: now?.resource ?? item.name,
  };
}
const codeOfCategory = (g, category) =>
  category &&
  g.s.one(
    `SELECT c.code FROM fin_category_mappings m JOIN fin_cost_codes c ON c.id=m.cost_code_id, json_each(m.item_categories) j
     WHERE m.company_id=? AND m.deleted_at IS NULL AND j.value=?`,
    g.s.c,
    category,
  )?.code;
export function checkWork(g, wbsCode) {
  if (!wbsCode) return null;
  check(
    budgetInForce(g).lines.some((l) => l.wbs_code === wbsCode),
    422,
    "Choose a work of the approved budget",
  );
  return wbsCode;
}
function orderLinesOf(g, b, receivedOn, storeId) {
  const found = b.lines.map((l) => {
    const x = orderFacts(g, l?.scheduleId);
    check(
      x && x.place === g.projectId && (!b.orderId || x.order_id === b.orderId),
      422,
      "Choose a delivery of this order",
    );
    return x;
  });
  const [first] = found;
  check(
    found.every((x) => x.order_id === first.order_id) &&
      new Set(found.map((x) => x.id)).size === found.length,
    422,
    "Choose each delivery of one order once",
  );
  check(
    approvedOrder.includes(first.order_state),
    422,
    first.reference + " is not approved. Receive the material as PO to come",
  );
  const hold = heldVendor(g, first.vendor_id);
  check(!hold, 422, "Vendor on hold: " + hold);
  return {
    order: first,
    lines: b.lines.map((l, i) => {
      const x = found[i],
        item = itemOf(g.s, x.item_id);
      check(item.in_use, 422, item.code + " is not Active in the Item Master");
      const problem = unitProblem(g.s, item, x.unit);
      check(!problem, 422, problem);
      const kept = baseUnit(g.s, item.id) ?? x.unit,
        rate = x.rate_paise + x.freight_paise,
        factor = sameUnit(kept, x.unit)
          ? null
          : factorOf(g.s, item.id, x.unit);
      return {
        order_line_id: x.order_line_id,
        schedule_id: x.id,
        item_id: item.id,
        unit: factor ? kept : x.unit,
        ...(factor
          ? {
              ...bothUnits(quantities(l), x.unit, factor),
              order_rate_paise: rate,
            }
          : quantities(l)),
        bin_id: binOf(g, storeId, l.binId),
        made_on: madeOf(g, item, l.madeOn, receivedOn),
        rate_paise: factor ? rateToBase(rate, factor) : rate,
        wbs_code: x.wbs_code,
        budget_line_id: x.budget_line_id,
        cost_code: x.cost_code,
      };
    }),
  };
}
// The first of: the expected order, the last approved order of 90 days, the
// budget line, the average of the store.
export function provisionalRate(
  g,
  item,
  unit,
  { orderLineId, place, storeId },
) {
  const { s } = g,
    line = orderLineId && s.find("proc_order_lines", orderLineId),
    // A rate for a bag is the rate of a tonne only by the item's own factor.
    here = (paise, from) => convertRate(s, item.id, paise, from, unit);
  const expected =
    line?.rate_paise && here(line.rate_paise + line.freight_paise, line.unit);
  if (expected) return [expected, "EXPECTED_ORDER"];
  const last = lastRates(g, item.id, 5).find(
    (r) => here(r.landedPaise, r.unit) !== null,
  );
  if (last && last.on >= offset(today(g.deps), -90))
    return [here(last.landedPaise, last.unit), "LAST_ORDER"];
  const budgeted =
    place.now?.rate_paise && here(place.now.rate_paise, place.now.unit);
  if (budgeted) return [budgeted, "BUDGET"];
  const stock = stockOf(s, storeId, item.id);
  if (stock?.quantity_milli && stock.value_paise)
    return [
      averageRate(stock.value_paise, stock.quantity_milli),
      "STORE_AVERAGE",
    ];
  return [0, "NONE"];
}
function freeLines(g, b, cash, receivedOn, storeId) {
  const known = [],
    typed = [];
  for (const l of b.lines) {
    if (l?.itemName && !l.itemCode) {
      check(!cash, 422, "A cash purchase needs an item of the Item Master");
      const name = text(l.itemName, 120),
        unit = text(l.unit, 20);
      check(name && unit, 422, "Enter the item and its unit");
      typed.push({
        name,
        unit,
        ...quantities(l),
        madeOn: l.madeOn || null,
        wbsCode: checkWork(g, l.wbsCode),
      });
      continue;
    }
    const item = activeItem(g, l?.itemCode),
      unit = baseUnit(g.s, item.id) ?? text(l.unit, 20);
    check(unit, 422, "Enter the unit of " + item.name);
    const place = placeOf(g, item, checkWork(g, l.wbsCode));
    check(
      !cash || place.now,
      422,
      item.name + " is not in the approved budget at this WBS code",
    );
    known.push({
      item_id: item.id,
      unit,
      ...quantities(l),
      bin_id: binOf(g, storeId, l.binId),
      made_on: madeOf(g, item, l.madeOn, receivedOn),
      rate_paise: cash
        ? whole(l.ratePaise, "Enter the rate of the bill", 1)
        : 0,
      wbs_code: place.wbs_code,
      budget_line_id: place.budget_line_id,
      cost_code: place.cost_code,
      expected: l.orderLineId ?? null,
    });
  }
  return { known, typed };
}
function headOf(g, b) {
  const receivedAt = b.receivedAt ? new Date(b.receivedAt) : null;
  check(
    !receivedAt ||
      (Number.isFinite(+receivedAt) &&
        +receivedAt <= Date.parse(instant(g.deps)) + 300000),
    422,
    "Check the time of the receipt",
  );
  const at = receivedAt?.toISOString() ?? instant(g.deps),
    received_on = new Date(Date.parse(at) + 19800000)
      .toISOString()
      .slice(0, 10);
  check(
    !b.challanDate || (date(b.challanDate) && b.challanDate <= received_on),
    422,
    "Check the challan date",
  );
  return {
    received_at: at,
    received_on,
    challan_no: text(b.challanNo, 40),
    challan_on: b.challanDate || null,
    vehicle_no: text(b.vehicleNo, 20)?.toUpperCase() ?? null,
  };
}
// The same paper of the same supplier is received once.
function onceOnly(g, { challan_no, vendor_id, supplier_name }, self = "") {
  if (!challan_no || (!vendor_id && !supplier_name)) return;
  const name = supplier_name ?? g.s.find("mdm_catalog", vendor_id)?.name ?? "",
    first = g.s.one(
      `SELECT d.reference FROM inv_grns d LEFT JOIN mdm_catalog p ON p.id=d.vendor_id
       WHERE d.company_id=? AND d.id<>? AND d.challan_no=? COLLATE NOCASE AND d.deleted_at IS NULL AND d.state NOT IN ('REJECTED','WITHDRAWN')
       AND (d.vendor_id=? OR lower(coalesce(p.name,d.supplier_name))=lower(?)) ORDER BY d.reference LIMIT 1`,
      g.s.c,
      self,
      challan_no,
      vendor_id,
      name,
    );
  check(
    !first,
    422,
    "Challan " + challan_no + " is received already: " + first?.reference,
  );
}
export function createGrn(deps, actor, b, key) {
  check(actor?.userId, 401, "Sign in required");
  const place = store(deps, actor).find("inv_stores", String(b?.storeId ?? ""));
  check(place, 422, "Choose a store");
  const g = invScope(deps, actor, place.project_id, grnCreate, flag),
    { s } = g,
    without = b.withoutOrder === true,
    kind = without ? { PO_TO_COME: "AWAITED", CASH: "CASH" }[b.kind] : "ORDER";
  check(place.state === "ACTIVE", 422, place.name + " is closed");
  check(kind, 422, "Choose PO to come or Cash purchase");
  check(
    Array.isArray(b.lines) && b.lines.length > 0 && b.lines.length <= 50,
    422,
    "Add what came",
  );
  return atomic(deps.db, () => {
    const head = headOf(g, b),
      facts = {};
    let lines,
      typed = [];
    if (kind === "ORDER") {
      const from = orderLinesOf(g, b, head.received_on, place.id);
      lines = from.lines;
      Object.assign(facts, {
        order_id: from.order.order_id,
        vendor_id: from.order.vendor_id,
      });
    } else {
      const vendor = b.vendorId && s.find("mdm_catalog", b.vendorId),
        chosen =
          vendor?.page === "partners" ? vendorByCode(s, vendor.code) : null;
      check(!b.vendorId || chosen, 422, "Choose a supplier of the list");
      const name = text(b.supplierName, 120);
      check(chosen || name, 422, "Enter the supplier on the challan");
      check(
        !b.orderedBy || s.find("iam_users", b.orderedBy),
        422,
        "Choose the person who ordered it",
      );
      const reason = text(b.reason, 500);
      check(
        kind !== "CASH" || reason?.length >= 10,
        422,
        "Give the reason of the cash purchase in 10 letters or more",
      );
      Object.assign(facts, {
        vendor_id: b.vendorId || null,
        supplier_name: chosen ? null : name,
        supplier_phone: chosen ? null : text(b.supplierPhone, 20),
        ordered_by: b.orderedBy || null,
        reason,
      });
      const read = freeLines(g, b, kind === "CASH", head.received_on, place.id);
      lines = read.known;
      typed = read.typed;
    }
    onceOnly(g, { ...head, ...facts });
    const id = s.save("inv_grns", {
      project_id: g.projectId,
      reference: nextNumber(g, "GRN", key),
      store_id: place.id,
      kind,
      ...head,
      ...facts,
      state: "DRAFT",
    });
    for (const [position, { expected, ...l }] of lines.entries()) {
      const lineId = s.save("inv_grn_lines", {
        project_id: g.projectId,
        grn_id: id,
        position,
        ...l,
      });
      if (expected) linkOnArrival(g, s.find("inv_grns", id), lineId, expected);
    }
    for (const [i, { name, unit, madeOn, wbsCode, ...q }] of typed.entries())
      s.save("inv_grn_new_items", {
        project_id: g.projectId,
        grn_id: id,
        position: lines.length + i,
        name,
        unit,
        delivered_milli: q.delivered_milli,
        accepted_milli: q.accepted_milli,
        facts: JSON.stringify({ ...q, madeOn, wbsCode }),
      });
    return oneGrn(deps, actor, id);
  });
}
// A typed item got its code: it becomes a line like the others.
export function giveCode(g, grn, newItemId, itemCode) {
  const { s } = g,
    row = newItemsOf(s, grn.id).find((r) => r.id === newItemId);
  check(row, 422, "Choose the item without a code");
  const item = activeItem(g, itemCode),
    problem = unitProblem(s, item, row.unit);
  check(!problem, 422, problem);
  const { madeOn, wbsCode, ...q } = JSON.parse(row.facts),
    unit = baseUnit(s, item.id) ?? row.unit,
    factor = sameUnit(unit, row.unit)
      ? null
      : factorOf(s, item.id, row.unit),
    place = placeOf(g, item, wbsCode);
  const line_id = s.save("inv_grn_lines", {
    project_id: g.projectId,
    grn_id: grn.id,
    position: row.position,
    item_id: item.id,
    unit,
    ...q,
    // It has no order yet, so it is kept in the stock unit alone.
    ...(factor && {
      ...inStock(q, factor),
      weighed_milli: q.weighed_milli && toBase(q.weighed_milli, factor),
    }),
    made_on: madeOf(g, item, madeOn, grn.received_on),
    wbs_code: place.wbs_code,
    budget_line_id: place.budget_line_id,
    cost_code: place.cost_code,
  });
  s.save("inv_grn_new_items", { line_id }, row);
}
const editable = ["DRAFT", "RETURNED"];
// The quantities and papers of a receipt that is not posted.
export function changeGrn(deps, actor, id, b) {
  const { g, grn } = grnScope(deps, actor, id, grnCreate),
    { s } = g;
  check(grn.created_by === s.me, 403, "Only the receiver can change it");
  check(editable.includes(grn.state), 409, "A posted receipt cannot be edited");
  check(b?.version === grn.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const lines = linesOf(s, grn.id),
      { received_at, received_on, ...papers } = headOf(g, {
        ...b,
        receivedAt: grn.received_at,
      });
    onceOnly(g, { ...grn, ...papers }, grn.id);
    for (const l of b.lines ?? []) {
      const old = lines.find((x) => x.id === l?.id);
      check(old, 422, "Line unavailable");
      s.save(
        "inv_grn_lines",
        {
          ...(old.order_unit
            ? bothUnits(quantities(l), old.order_unit, old.order_factor_micro)
            : quantities(l)),
          made_on: madeOf(
            g,
            itemOf(s, old.item_id),
            l.madeOn ?? old.made_on,
            grn.received_on,
          ),
        },
        old,
      );
    }
    s.save("inv_grns", { ...papers, checked_by: null, checked_on: null }, grn);
    return oneGrn(deps, actor, grn.id);
  });
}
export function addPhoto(deps, actor, id, b, key) {
  const { g, grn } = grnScope(deps, actor, id);
  check(
    Object.hasOwn(grnPhotos, b?.purpose) ||
      (b?.purpose === "GATE" && grn.state === "POSTED"),
    422,
    "Choose what the photo shows",
  );
  files(deps).attach(
    actor,
    {
      entityType: grnEntity,
      entityId: grn.id,
      fileId: b.fileId,
      kind: "PHOTO",
      purpose: b.purpose,
      caption: grnPhotos[b.purpose] ?? "Going out",
    },
    key,
  );
  return { id: grn.id, photos: photosOf(g, grn.id) };
}
const photosOf = (g, id) =>
  isEnabled(g.deps.db, "ff.core.files", g.deps.config.mode, g.s.c)
    ? files(g.deps)
        .listFiles(g.actor, grnEntity, id)
        .map((f) => ({
          id: f.id,
          purpose: g.s.one(
            "SELECT purpose FROM core_file_meta WHERE company_id=? AND file_id=?",
            g.s.c,
            f.id,
          )?.purpose,
          by: f.uploadedBy,
          at: f.received_at,
          previewUrl: f.previewUrl,
          downloadUrl: f.downloadUrl,
        }))
    : [];
export const grnFiles = (deps) => (actor, id) => {
  const s = store(deps, actor),
    grn = valid(id) && s.find("inv_grns", id);
  if (!grn) return null;
  const { project_id: projectId } = grn;
  return {
    projectId,
    canView: can(actor, grnView, { projectId }),
    canAttach:
      can(actor, grnCreate, { projectId }) &&
      (editable.includes(grn.state)
        ? grn.created_by === actor.userId
        : grn.state === "POSTED"),
  };
};
// ---------- posting ----------
const apart = (l) =>
  l.weighed_milli != null &&
  Math.abs(l.weighed_milli - l.delivered_milli) * 200 > l.delivered_milli;
const needsCheck = (lines) =>
  lines.some(
    (l) =>
      [l.unit, l.order_unit ?? l.unit].some((u) =>
        measuredUnits.includes(u.toLowerCase()),
      ) || apart(l),
  );
// What was accepted beyond the open quantity and the tolerance of a delivery.
function overLines(g, lines) {
  return lines.filter((l) => {
    if (!l.schedule_id) return false;
    const x = g.s.find("proc_order_schedules", l.schedule_id);
    return (
      orderSide(l).accepted > mostOf(g, x.quantity_milli) - x.received_milli
    );
  });
}
// The reason that keeps a receipt from being posted, or an empty text.
function notYet(g, grn, lines) {
  const { s } = g;
  if (
    !photoCount(s, grn.id, "CHALLAN") &&
    !(grn.kind === "CASH" && photoCount(s, grn.id, "INVOICE"))
  )
    return "Add the challan photo";
  if (newItemsOf(s, grn.id).length)
    return "Item code to come. The receipt waits for it";
  if (!lines.length) return "Add what came";
  const old = lines.map((l) => itemOf(s, l.item_id)).find((i) => !i.in_use);
  if (old) return old.code + " is not Active in the Item Master";
  const hold =
    grn.vendor_id && !grn.vendor_ok_by && heldVendor(g, grn.vendor_id);
  if (hold)
    return grn.kind === "ORDER"
      ? "Vendor on hold: " + hold
      : "Vendor on hold: " + hold + ". It waits for the Project Manager's word";
  if (grn.kind === "ORDER") {
    const order = s.find("proc_orders", grn.order_id);
    if (!approvedOrder.includes(order.state))
      return order.reference + " is not approved";
  }
  return "";
}
const maker = (deps, s, grn) =>
  identity(deps.db, s.find("iam_users", grn.created_by));
// Sends a receipt to a chain, or again after it came back.
function send(deps, s, grn, docType, amount, key) {
  const flow = workflow(deps),
    who = maker(deps, s, grn),
    old = s.one(
      "SELECT id,status FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
      s.c,
      docType,
      grn.id,
    );
  s.save("inv_grns", { state: "SUBMITTED" }, s.find("inv_grns", grn.id));
  if (old?.status === "RETURNED")
    return flow.transition(who, old.id, "resubmit", {}, key);
  flow.submit(
    who,
    {
      docType,
      docId: grn.id,
      docNo: grn.reference,
      projectId: grn.project_id,
      amount,
    },
    key,
  );
}
export const worth = (lines) =>
  lines.reduce((n, l) => n + worthOf(l), 0);
// One press of "Post receipt". What still has to be asked is asked first; the
// last answer posts the receipt.
export function postGrn(deps, actor, id, key) {
  const { g, grn } = grnScope(deps, actor, id, grnCreate),
    { s } = g;
  check(grn.created_by === s.me, 403, "Only the receiver can post it");
  // A second press changes nothing.
  if (grn.state === "POSTED") return oneGrn(deps, actor, grn.id);
  if (!editable.includes(grn.state))
    for (const type of [grnType, exceptionType]) mustBeDecided(g, type, grn.id);
  check(editable.includes(grn.state), 409, "The receipt waits for an approval");
  const reason = notYet(g, grn, linesOf(s, grn.id));
  check(!reason, 422, reason);
  return atomic(deps.db, () => {
    if (grn.kind === "CASH") {
      const vendor = grn.vendor_id && s.find("mdm_catalog", grn.vendor_id);
      guardCash(deps, actor, {
        projectId: grn.project_id,
        kind: "STORE",
        payee: vendor?.name ?? grn.supplier_name,
        phone: grn.supplier_phone,
        purpose: grn.reason ?? "Cash purchase",
        amountPaise: worth(linesOf(s, grn.id)),
        day: grn.received_on,
        sourceType: grnType,
        sourceId: grn.id,
        sourceNo: grn.reference,
      });
    }
    go(g, grn.id, key);
    return oneGrn(deps, actor, grn.id);
  });
}
// The next step of a receipt: the check of what was measured, the exception, or
// the stock.
function go(g, id, key) {
  const { s, deps } = g,
    grn = s.find("inv_grns", id),
    lines = linesOf(s, id);
  if (!grn.checked_by && needsCheck(lines))
    return send(deps, s, grn, grnType, 0, key + ":check");
  if (!grn.exception_on) {
    const over = overLines(g, lines),
      why =
        grn.kind === "CASH"
          ? grn.reason
          : over.length
            ? "More than the order and its tolerance: " +
              over
                .map(
                  (l) =>
                    itemOf(s, l.item_id).name +
                    " " +
                    quantity(orderSide(l).accepted) +
                    " " +
                    orderSide(l).unit,
                )
                .join(", ")
            : grn.kind === "AWAITED" && !s.option(noOrderOption)
              ? "Material without a purchase order"
              : "";
    if (grn.kind === "CASH")
      for (const l of lines) {
        const item = itemOf(s, l.item_id),
          answer = gate(g, {
            stage: "OTHER",
            wbsCode: l.wbs_code,
            item: placeOf(g, item, l.wbs_code).resource,
            quantityMilli: 0,
            amountPaise: valueOf(l.accepted_milli, l.rate_paise),
          });
        check(!answer.blocked, 409, answer.result);
      }
    if (why) {
      s.save("inv_grns", { exception_reason: why }, grn);
      return send(
        deps,
        s,
        grn,
        exceptionType,
        worth(lines),
        key + ":exception",
      );
    }
  }
  receive(g, grn.id);
}
// Whether material may be used before its order, for one project.
const useBefore = (g) =>
  g.s.option(beforeOrderOption) &&
  g.s
    .one(
      "SELECT setting_value v FROM core_parameters WHERE company_id=? AND project_id=? AND code=? AND state='Live' AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      beforeOrderOption,
    )
    ?.v?.toLowerCase() !== "off";
// Writes the stock, the budget and the order of a receipt, once.
export function receive(g, id) {
  const { s, deps, actor } = g,
    grn = s.find("inv_grns", id),
    day = today(deps),
    awaited = grn.kind === "AWAITED",
    vendor = vendorName(s, grn),
    open = new Map(entries(g).map((r) => [r.event_id, r]));
  check(grn.state !== "POSTED", 409, grn.reference + " is posted already");
  let first = null,
    total = 0;
  for (const l of linesOf(s, id)) {
    const item = itemOf(s, l.item_id),
      profile = unitOfStock(s, item),
      quality_state = wordOnArrival(g, item),
      place = placeOf(g, item, l.wbs_code),
      planned = linksOf(s, l.id).find((k) => k.state === "PLANNED");
    // The line is in the item's approved unit, never in that of an order.
    if (!profile.stock_unit)
      s.save("mdm_item_profiles", { stock_unit: l.unit }, profile);
    const side = orderSide(l);
    const [rate_paise, source] = awaited
        ? provisionalRate(g, item, l.unit, {
            orderLineId: planned?.order_line_id,
            place,
            storeId: grn.store_id,
          })
        : [l.rate_paise, grn.kind === "CASH" ? "CASH" : null],
      value = l.order_unit ? worthOf(l) : valueOf(l.accepted_milli, rate_paise);
    check(Number.isSafeInteger(value), 422, "The amount is outside the range");
    total += value;
    const next = {
      quality_state,
      on_hold: +(quality_state === "HOLD"),
      rate_paise,
      rate_source: source,
      value_paise: value,
      event_id: l.accepted_milli ? l.id : null,
      ...(awaited && {
        provisional_rate: rate_paise,
        open_paise: value,
        budget_line_id: place.budget_line_id,
        cost_code: place.cost_code,
      }),
    };
    s.save("inv_grn_lines", next, l);
    if (l.rejected_milli)
      emit(deps, actor, "inv.grn.rejected", {
        projectId: g.projectId,
        docNo: grn.reference,
        eventId: l.id + ":rejected",
        orderLineId: l.order_line_id,
        itemId: l.item_id,
        quantityMilli: side.rejected,
        stockMilli: l.rejected_milli,
        amountPaise: l.order_unit
          ? valueOf(side.rejected, side.rate)
          : valueOf(l.rejected_milli, rate_paise),
        reason: l.reject_reason,
        vendor,
      });
    if (!l.accepted_milli) continue;
    post(g, {
      docType: grnType,
      docId: grn.id,
      docNo: grn.reference,
      movedOn: grn.received_on,
      lines: [
        {
          lineId: l.id,
          storeId: grn.store_id,
          itemId: l.item_id,
          inMilli: l.accepted_milli,
          valuePaise: value,
          wbsCode: l.wbs_code,
          budgetLineId: next.budget_line_id ?? l.budget_line_id,
          costCode: next.cost_code ?? l.cost_code,
        },
      ],
    });
    if (l.made_on) {
      s.save("inv_lots", {
        project_id: g.projectId,
        store_id: grn.store_id,
        item_id: l.item_id,
        made_on: l.made_on,
        source_type: grnType,
        source_id: l.id,
        received_milli: l.accepted_milli,
        quantity_milli: l.accepted_milli,
        quality_state,
      });
      oldLot(g, grn, item, l.made_on, profile.shelf_life_days);
    }
    const order = l.order_line_id
      ? s.find("proc_order_lines", l.order_line_id)
      : null;
    const sent = book(g, {
      name: "inv.grn.posted",
      eventId: l.id,
      docNo: grn.reference,
      vendor,
      parent: order && open.get(order.event_id),
      place,
      // The order and the budget count in the order's unit.
      unit: side.unit,
      quantityMilli: side.accepted,
      amountPaise: value,
      more: order && {
        orderId: grn.order_id,
        orderLineId: order.id,
        scheduleId: l.schedule_id,
        shortMilli: side.short,
        ...(l.order_unit && {
          stockMilli: l.accepted_milli,
          stockUnit: l.unit,
        }),
      },
    });
    first ??= sent;
    for (const hook of receiptHooks) hook(g, grn, s.find("inv_grn_lines", l.id));
  }
  if (first && total)
    queuePosting(deps, actor, {
      eventId: first,
      module: "inv",
      eventName: "inv.grn.posted",
      docType: grnType,
      docId: grn.id,
      docNo: grn.reference,
      projectId: g.projectId,
      amountPaise: total,
      postingDate: day,
      party: vendor,
    });
  s.save(
    "inv_grns",
    {
      state: "POSTED",
      posted_on: day,
      amount_paise: total,
      ...(awaited && !useBefore(g) && { use_state: "WAITING" }),
    },
    s.find("inv_grns", id),
  );
  if (awaited) tellOnArrival(g, id);
}
// One entry of the cost. What an order committed is taken from its commitment;
// what was accepted beyond it is a cost of its own.
export function book(
  g,
  {
    name,
    eventId,
    docNo,
    vendor,
    parent,
    place,
    unit,
    quantityMilli,
    amountPaise,
    more = null,
  },
) {
  const send = (fields) =>
    emit(g.deps, g.actor, name, {
      projectId: g.projectId,
      docNo,
      vendor: vendor || null,
      ...more,
      ...fields,
    });
  if (!parent) {
    const { now } = place;
    return send({
      eventId,
      wbsCode: place.wbs_code ?? workNotGiven,
      costCode: place.cost_code,
      costHead: now?.category ?? "MATERIAL",
      budgetLine: place.budget_line_id,
      item: place.resource,
      quantityMilli,
      // Another unit than the budget cannot be compared with its quantity.
      budgetMilli: now && !sameUnit(now.unit, unit) ? 0 : quantityMilli,
      amountPaise,
    });
  }
  const at = {
      wbsCode: parent.wbs_code,
      costCode: parent.cost_code,
      costHead: parent.cost_head,
      budgetLine: parent.line_ref,
      item: parent.item,
    },
    counted = parent.quantity_milli > 0,
    fits = counted
      ? Math.min(quantityMilli, Math.max(0, parent.openQty))
      : quantityMilli,
    paise =
      fits === quantityMilli
        ? Math.min(amountPaise, parent.open)
        : Math.min(
            parent.open,
            Math.round((amountPaise * fits) / quantityMilli),
          );
  let id = null;
  if (fits)
    id = send({
      ...at,
      eventId,
      consumes: parent.event_id,
      quantityMilli: fits,
      budgetMilli: counted ? fits : 0,
      amountPaise: paise,
    });
  if (quantityMilli > fits || amountPaise > paise) {
    const rest = send({
      ...at,
      ...(quantityMilli > fits ? { shortMilli: 0 } : { orderLineId: null }),
      ...(more?.linkId && { linkId: more.linkId + ":over" }),
      eventId: eventId + ":over",
      quantityMilli: quantityMilli - fits,
      budgetMilli: counted ? quantityMilli - fits : 0,
      amountPaise: amountPaise - paise,
    });
    id ??= rest;
  }
  return id;
}
function oldLot(g, grn, item, madeOn, shelfLife) {
  const age = days(madeOn, grn.received_on),
    pm = g.s.role("PM", g.projectId);
  if (!shelfLife || !pm || age * 2 <= shelfLife) return;
  g.s.assign(
    "inv-old-lot:" + grn.id + ":" + item.id,
    pm.id,
    g.projectId,
    "inv",
    item.name + " received " + age + " days after manufacture",
    grn.reference + " · " + vendorName(g.s, grn),
    today(g.deps),
    linkOf(grn),
    grnView,
  );
}
export const linkOf = (grn) =>
  receiptsPath +
  "?" +
  new URLSearchParams({ id: grn.id, project: grn.project_id });
// ---------- the check and the exception ----------
const holdsRole = (actor, code, projectId) =>
  actor.roles.some(
    (r) => r.code === code && (!r.projectId || r.projectId === projectId),
  );
// The Site Engineer's answer to what was measured, on the receipt itself.
export function checkGrn(deps, actor, id, b, key) {
  const { g, grn } = grnScope(deps, actor, id);
  check(
    grn.created_by !== g.s.me,
    403,
    "The Storekeeper cannot check their own receipt",
  );
  check(
    holdsRole(actor, "SE", g.projectId),
    403,
    "The Site Engineer checks the measurement",
  );
  const p = protocolOf(g, grn, grnType);
  check(p?.taskId && grn.state === "SUBMITTED", 409, "Nothing to check");
  workflow(deps).transition(
    actor,
    p.taskId,
    "act",
    {
      action: b?.agree === false ? "return" : "approve",
      comment: text(b?.comment, 500) ?? "Measured at site",
    },
    key,
  );
  return oneGrn(deps, actor, grn.id);
}
export function protocolOf(g, grn, docType) {
  const there = g.s.one(
    "SELECT id FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL",
    g.s.c,
    docType,
    grn.id,
  );
  return there
    ? workflow(g.deps).protocol(g.actor, { docType, docId: grn.id })
    : null;
}
// An approver of a cash purchase asks for an order: the material stays, its
// order follows.
export function askForOrder(deps, actor, id, b, key) {
  const { g, grn } = grnScope(deps, actor, id),
    p = protocolOf(g, grn, exceptionType);
  check(
    grn.kind === "CASH" && grn.state === "SUBMITTED" && p?.canAct?.length,
    403,
    "Only the approver of a cash purchase can ask for an order",
  );
  return atomic(deps.db, () => {
    workflow(deps).transition(
      actor,
      p.taskId,
      "act",
      { action: "reject", comment: text(b?.reason, 500) ?? "Needs a PO" },
      key,
    );
    const now = g.s.find("inv_grns", grn.id);
    g.s.save(
      "inv_grns",
      { kind: "AWAITED", state: "DRAFT", exception_on: today(deps) },
      now,
    );
    receive(g, grn.id);
    return oneGrn(deps, actor, grn.id);
  });
}
// The Project Manager's word for a supplier on hold.
export function acceptVendor(deps, actor, id) {
  const { g, grn } = grnScope(deps, actor, id);
  check(
    holdsRole(actor, "PM", g.projectId),
    403,
    "The Project Manager decides about a supplier on hold",
  );
  check(
    grn.kind !== "ORDER" && editable.includes(grn.state),
    409,
    "Nothing to decide",
  );
  g.s.save("inv_grns", { vendor_ok_by: g.s.me }, grn);
  return oneGrn(deps, actor, grn.id);
}
export const grnResolver = (deps, docType) => ({
  chain: docType,
  submitContext(actor, projectId, docId) {
    const s = store(deps, actor),
      grn = s.find("inv_grns", docId);
    return docType === grnType
      ? { measured: true, hold: false }
      : {
          financePaise: grn.kind === "CASH" ? worth(linesOf(s, grn.id)) : 0,
          noOrder: grn.kind === "AWAITED",
        };
  },
  card(d) {
    const { s } = cardScope(deps, d),
      grn = s.find("inv_grns", d.doc_id);
    return {
      vendor: vendorName(s, grn),
      amountPaise: d.amount || null,
      note:
        docType === grnType ? "Received by measurement" : grn.exception_reason,
      link: cardLink(receiptsPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    valid(id) &&
    store(deps, a).find("inv_grns", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, grnView, { projectId }),
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      grn = s.find("inv_grns", d.doc_id);
    return {
      receipt: [
        grn.reference,
        grn.challan_no,
        linesOf(s, grn.id).map((l) => [l.item_id, l.accepted_milli]),
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      grn = s.find("inv_grns", d.doc_id);
    if (d.status === "SUBMITTED" || grn.state === "POSTED") return;
    if (d.status !== "APPROVED") {
      s.save("inv_grns", { state: d.status }, grn);
      return;
    }
    const day = today(deps);
    s.save(
      "inv_grns",
      docType === grnType
        ? { checked_by: actor.userId, checked_on: day }
        : { exception_on: day },
      grn,
    );
    go(
      { deps, actor, s, projectId: grn.project_id },
      grn.id,
      "after:" + d.id + ":" + d.cycle,
    );
  },
});
// ---------- reading ----------
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
export function oneGrn(deps, actor, id) {
  const { g, grn } = grnScope(deps, actor, id),
    { s } = g,
    may = (right) => can(actor, right, { projectId: g.projectId }),
    values = may(storesReport),
    lines = linesOf(s, grn.id),
    typed = newItemsOf(s, grn.id),
    order = grn.order_id && s.find("proc_orders", grn.order_id),
    mine = grn.created_by === s.me && may(grnCreate),
    reason = editable.includes(grn.state) ? notYet(g, grn, lines) : "",
    checking = protocolOf(g, grn, grnType),
    exception = protocolOf(g, grn, exceptionType),
    live = [exception, checking].find((p) => p?.waitingWith) ?? null,
    head = { ...grn, use_state: grn.use_state };
  const place = s.find("inv_stores", grn.store_id);
  return {
    id: grn.id,
    reference: grn.reference,
    version: grn.version,
    project: grn.project_id,
    kind: grn.kind,
    kindLabel: receiptKinds[grn.kind],
    store: { id: place.id, code: place.code, name: place.name },
    vendor: vendorName(s, grn),
    vendorId: grn.vendor_id,
    supplierPhone: grn.supplier_phone,
    vendorToAdd: !grn.vendor_id,
    order: order && {
      id: order.id,
      reference: order.reference,
      orderedOn: order.ordered_on,
      open: may("proc.order.view"),
    },
    challanNo: grn.challan_no,
    challanDate: grn.challan_on,
    vehicleNo: grn.vehicle_no,
    receivedOn: grn.received_on,
    receivedAt: grn.received_at,
    receivedBy: s.person(grn.created_by)?.name ?? null,
    checkedBy: grn.checked_by ? s.person(grn.checked_by)?.name : null,
    checkedOn: grn.checked_on,
    orderedBy: grn.ordered_by ? s.person(grn.ordered_by)?.name : null,
    reason: grn.reason,
    exceptionReason: grn.exception_reason,
    promisedOn: grn.promised_on,
    state: grn.state,
    label: wordOf(s, grn, lines),
    postedOn: grn.posted_on,
    waitingWith: live?.waitingWith
      ? { step: live.waitingWith.step, names: live.waitingWith.names }
      : null,
    blocked: reason,
    seesValue: values,
    amountPaise: values ? grn.amount_paise : null,
    canPost: mine && editable.includes(grn.state),
    canCheck:
      grn.state === "SUBMITTED" &&
      !grn.checked_by &&
      grn.created_by !== s.me &&
      holdsRole(actor, "SE", g.projectId) &&
      !!checking?.canAct?.length,
    canAskOrder:
      grn.kind === "CASH" &&
      grn.state === "SUBMITTED" &&
      !!exception?.canAct?.length,
    canAcceptVendor:
      grn.kind !== "ORDER" &&
      reason.startsWith("Vendor on hold") &&
      holdsRole(actor, "PM", g.projectId),
    canRelease:
      grn.state === "POSTED" &&
      grn.created_by !== s.me &&
      ["QCE", "QCMGR", "PM"].some((r) => holdsRole(actor, r, g.projectId)),
    canTest: ["QCE", "QCMGR"].some((r) => holdsRole(actor, r, g.projectId)),
    tolerancePercent: tolerance(g),
    approvers: exceptionPeople(g),
    photos: photosOf(g, grn.id),
    typed: typed.map((t) => ({
      id: t.id,
      name: t.name,
      unit: t.unit,
      deliveredMilli: t.delivered_milli,
      acceptedMilli: t.accepted_milli,
    })),
    lines: lines.map((l) => {
      const item = itemOf(s, l.item_id),
        x = l.schedule_id && s.find("proc_order_schedules", l.schedule_id),
        stop = stopWord({ ...l, ...pick(head) });
      return {
        id: l.id,
        item: item.name,
        itemCode: item.code,
        unit: l.unit,
        deliveredMilli: l.delivered_milli,
        acceptedMilli: l.accepted_milli,
        shortMilli: l.short_milli,
        rejectedMilli: l.rejected_milli,
        rejectReason: l.reject_reason,
        weighedMilli: l.weighed_milli,
        madeOn: l.made_on,
        ageDays: l.made_on ? days(l.made_on, grn.received_on) : null,
        bin: l.bin_id ? s.find("inv_bins", l.bin_id)?.code : null,
        wbsCode: l.wbs_code,
        qualityState: l.quality_state,
        quality: qualityStates[l.quality_state] ?? null,
        testReport: l.test_report,
        qualityReason: l.quality_reason,
        qualityBy: l.quality_by ? s.person(l.quality_by)?.name : null,
        qualityOn: l.quality_on,
        stopped: grn.state === "POSTED" ? stop : "",
        // What waits for its order.
        openMilli:
          grn.kind === "AWAITED"
            ? l.accepted_milli -
              l.linked_milli -
              l.returned_milli -
              l.closed_milli
            : 0,
        usedMilli: l.used_milli,
        leftMilli: leftOf(l),
        usedIn: l.used_milli ? usedBy(s, l.id) : [],
        ratePaise: values ? l.rate_paise : null,
        valuePaise: values ? l.value_paise : null,
        // What was counted, when the order has another unit than the store.
        counted: l.order_unit
          ? {
              unit: l.order_unit,
              factorMicro: l.order_factor_micro,
              deliveredMilli: l.order_delivered_milli,
              acceptedMilli: l.order_accepted_milli,
              rejectedMilli: l.order_rejected_milli,
              shortMilli: l.order_short_milli,
              ratePaise: values ? l.order_rate_paise : null,
            }
          : null,
        rateSource: l.rate_source,
        rateWord: rateSources[l.rate_source] ?? null,
        schedule: x && {
          dueOn: x.due_on,
          quantityMilli: x.quantity_milli,
          receivedMilli: x.received_milli,
          openMilli: Math.max(0, x.quantity_milli - x.received_milli),
          mostMilli: Math.max(
            0,
            mostOf(g, x.quantity_milli) - x.received_milli,
          ),
          label: deliveryWord(
            deliveryState({ ...x, vendor_milli: 0 }, today(deps)),
            orderSide(l).unit,
          ),
          unit: orderSide(l).unit,
        },
      };
    }),
    noPo: grn.kind === "AWAITED" ? awaitedOf(g, grn, lines) : null,
    links: links(g, lines, values),
    canLink: grn.kind === "AWAITED" && may(grnLink),
  };
}
const pick = ({ use_state, use_reason }) => ({ use_state, use_reason });
const links = (g, lines, values) =>
  lines.flatMap((l) =>
    linksOf(g.s, l.id).map((k) => {
      const order = g.s.find("proc_orders", k.order_id);
      return {
        id: k.id,
        lineId: l.id,
        orderId: order.id,
        reference: order.reference,
        orderedOn: order.ordered_on,
        state: k.state,
        quantityMilli: k.quantity_milli,
        unit: l.unit,
        counted: k.order_unit
          ? { unit: k.order_unit, quantityMilli: k.linked_order_milli }
          : null,
        linkedOn: k.linked_on,
        ...(values && {
          orderRatePaise: k.order_rate,
          provisionalRatePaise: k.provisional_rate,
          differencePaise: k.value_paise - k.provisional_paise,
          stockPaise: k.stock_paise,
          usedPaise: k.used_paise,
        }),
        canReverse:
          k.state === "ACTIVE" && holdsRole(g.actor, "PROCMGR", g.projectId),
      };
    }),
  );
// One word for the list.
export function wordOf(s, grn, lines) {
  if (grn.state === "DRAFT")
    return photoCount(s, grn.id, "CHALLAN")
      ? grnStates.DRAFT
      : "Waiting for the challan photo";
  if (grn.state === "SUBMITTED")
    return grn.checked_by || !needsCheck(lines)
      ? grnStates.SUBMITTED
      : "Waiting for the Site Engineer's check";
  if (grn.state !== "POSTED") return grnStates[grn.state];
  const bad = ["FAILED", "HOLD", "NO_REPORT"].find((q) =>
    lines.some((l) => l.quality_state === q),
  );
  if (bad === "FAILED") return qualityStates.FAILED;
  if (grn.kind === "AWAITED" && !grn.settled_on) return receiptKinds.AWAITED;
  return bad ? qualityStates[bad] : grnStates.POSTED;
}
export function listGrns(
  deps,
  actor,
  { projectId = "all", status = "", from = "", to = "" } = {},
) {
  const { projects } = chooseProject(deps, actor, projectId, grnView),
    chosen = projects.filter(
      (p) => projectId === "all" || p.code === projectId,
    );
  check(chosen.length, 403, "Stores access denied");
  check(
    [from, to].every((d) => !d || date(d)) && (!from || !to || from <= to),
    422,
    "Check the dates",
  );
  const rows = chosen.flatMap(({ code }) => {
    const g = invScope(deps, actor, code, grnView, flag),
      { s } = g,
      values = can(actor, storesReport, { projectId: code });
    return s
      .all(
        "SELECT * FROM inv_grns WHERE company_id=? AND project_id=? AND received_on BETWEEN ? AND ? AND deleted_at IS NULL ORDER BY reference DESC",
        s.c,
        code,
        from || "0000",
        to || "9999",
      )
      .map((grn) => {
        const lines = linesOf(s, grn.id),
          typed = newItemsOf(s, grn.id),
          first = lines[0] && itemOf(s, lines[0].item_id).name,
          units = new Set([...lines, ...typed].map((l) => l.unit)),
          states = new Set(lines.map((l) => l.quality_state)),
          active = lines
            .flatMap((l) => linksOf(s, l.id))
            .find((k) => k.state === "ACTIVE"),
          orderId = grn.order_id ?? active?.order_id,
          photo = photoCount(s, grn.id, "CHALLAN") > 0;
        return {
          id: grn.id,
          reference: grn.reference,
          project: code,
          kind: grn.kind,
          receivedOn: grn.received_on,
          vendor: vendorName(s, grn),
          order: orderId ? s.find("proc_orders", orderId).reference : null,
          item:
            (first ?? typed[0]?.name ?? "") +
            (lines.length + typed.length > 1
              ? " + " + (lines.length + typed.length - 1)
              : ""),
          store: s.find("inv_stores", grn.store_id).name,
          acceptedMilli:
            units.size === 1
              ? sum([...lines, ...typed], "accepted_milli")
              : null,
          unit: units.size === 1 ? [...units][0] : null,
          valuePaise: values
            ? grn.state === "POSTED"
              ? grn.amount_paise
              : null
            : null,
          state: grn.state,
          label: wordOf(s, grn, lines),
          quality: [...states].filter(Boolean).map((q) => qualityStates[q]),
          chips: [
            grn.state === "DRAFT" && "Draft",
            editable.includes(grn.state) && !photo && "Waiting for photo",
            states.has("HOLD") && "On quality hold",
            grn.exception_reason && grn.state !== "POSTED" && "Exception",
            grn.state === "POSTED" && "Posted",
            grn.kind === "AWAITED" &&
              !grn.settled_on &&
              !["REJECTED", "WITHDRAWN"].includes(grn.state) &&
              "PO awaited",
            states.has("NO_REPORT") && "No test report",
          ].filter(Boolean),
        };
      });
  });
  return {
    projects,
    canReceive: chosen.some((p) =>
      can(actor, grnCreate, { projectId: p.code }),
    ),
    rows: status ? rows.filter((r) => r.chips.includes(status)) : rows,
  };
}
