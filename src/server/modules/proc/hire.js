import {
  carrier,
  fuelBy,
  hireBases,
  lumpSum,
  orderPrefix,
} from "../../../shared/procurement.js";
import { machineTypes } from "../../../shared/machineTypes.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { today } from "../updates/store.js";
// Hire orders and service orders: the lines that are not goods. What an order
// says beyond quantity and rate is kept in `hire_terms` of its line.
const heads = {
  HIRE: ["EQUIPMENT"],
  SERVICE: ["SUBCONTRACT", "OTHER"],
};
export const workOf = (line) => JSON.parse(line.hire_terms ?? "{}");
// Charges beside the rate: bringing the machine and taking it back.
export const extraOf = (line) => {
  const w = workOf(line);
  return (w.mobilisationPaise ?? 0) + (w.demobilisationPaise ?? 0);
};
export const workLines = (type, lines) =>
  lines.filter((l) => heads[type].includes(l.category));
const words = (v, max, word, min = 0) => {
  const t = typeof v === "string" ? v.trim() : v == null ? "" : null;
  check(t !== null && t.length >= min && t.length <= max, 422, word);
  return t;
};
const amount = (v, word, min = 0) => {
  check(Number.isSafeInteger(v) && v >= min, 422, word);
  return v;
};
// The last day of the minimum period of a hire by whole months or days.
function lastDay(from, basis, milli) {
  const n = milli / 1000;
  if (!["MONTH", "DAY"].includes(basis) || !Number.isInteger(n)) return null;
  const [y, m, d] = from.split("-").map(Number),
    end = new Date(Date.UTC(y, m - 1, d));
  if (basis === "DAY") end.setUTCDate(d + n);
  else {
    const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
    end.setUTCFullYear(y, m - 1 + n, Math.min(d, last));
  }
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}
function hire(g, l, budget) {
  const basis = hireBases[l?.basis];
  check(basis, 422, "Choose the hire basis");
  const quantity_milli = amount(l.quantityMilli, "Enter the minimum period", 1),
    rate_paise = amount(l.ratePaise, "Enter the rate", 1),
    item = budget.item_id && g.s.find("mdm_items", budget.item_id),
    // The item master knows its machines. Another line of the budget is told.
    machineType = item?.machine_type ?? l.machineType;
  check(
    Object.hasOwn(machineTypes, machineType ?? ""),
    422,
    "Choose the kind of machine",
  );
  check(date(l.startDate), 422, "Choose the start date");
  check(
    l.startDate >= today(g.deps),
    422,
    "The start date is before the order date",
  );
  check(typeof l.operator === "boolean", 422, "Say who brings the operator");
  check(
    Object.hasOwn(fuelBy, l.fuelBy ?? ""),
    422,
    "Choose who gives the fuel",
  );
  const terms = {
    detail: words(l.detail, 200, "Name the machine", 3),
    basis: l.basis,
    machineType,
    operator: l.operator,
    fuelBy: l.fuelBy,
    idleRule: words(l.idleRule, 500, "The text is too long"),
    mobilisationPaise: amount(l.mobilisationPaise ?? 0, "Check the charges"),
    demobilisationPaise: amount(
      l.demobilisationPaise ?? 0,
      "Check the charges",
    ),
  };
  if (l.basis === "M3") {
    check(
      machineType === carrier,
      422,
      "Only a tipper or a dumper is hired by the m³ it carries",
    );
    Object.assign(terms, {
      bodyMilli: amount(
        l.bodyMilli,
        "Enter the measured body volume of the vehicle in m³",
        1,
      ),
      vehicle: words(l.vehicle, 20, "Enter the vehicle number", 4),
      measuredBy: words(l.measuredBy, 100, "Say who measured the body", 3),
      measuredOn: l.measuredOn,
    });
    check(
      date(l.measuredOn) && l.measuredOn <= today(g.deps),
      422,
      "Enter the day the body was measured",
    );
  }
  return {
    item_id: item?.id ?? null,
    quantity_milli,
    unit: basis.unit,
    rate_paise,
    hire_from: l.startDate,
    hire_to: lastDay(l.startDate, l.basis, quantity_milli),
    hire_unit: l.basis,
    hire_terms: JSON.stringify(terms),
  };
}
function service(g, l) {
  const detail = words(l?.detail, 500, "Describe the service", 3);
  check(
    ["LUMP", "RATE"].includes(l.basis),
    422,
    "Choose a lump sum or a rate for a quantity",
  );
  const lump = l.basis === "LUMP",
    unit = lump ? lumpSum : words(l.unit, 20, "Enter the unit", 1);
  check(
    lump || !/^(lot|ls|l\.s\.?|lump ?sum|job)$/i.test(unit),
    422,
    "A rate needs a unit that can be measured",
  );
  return {
    item_id: null,
    quantity_milli: lump
      ? 1000
      : amount(l.quantityMilli, "Enter a quantity", 1),
    unit,
    rate_paise: amount(
      l.ratePaise,
      lump ? "Enter the lump sum" : "Enter the rate",
      1,
    ),
    hire_terms: JSON.stringify({ detail, basis: l.basis }),
  };
}
// One line of a hire or service order, on its line of the budget in force.
export function workLine(g, type, l, budget) {
  check(valid(l?.wbsCode) && valid(l?.resource), 422, "Choose the budget line");
  const now = workLines(type, budget).find(
    (b) =>
      b.wbs_code === l.wbsCode &&
      b.resource.toLowerCase() === l.resource.toLowerCase(),
  );
  check(
    now,
    422,
    l.resource + " is not in the approved budget at this WBS code",
  );
  return {
    wbs_code: now.wbs_code,
    budget_line_id: now.id,
    description: now.resource,
    cost_code: now.cost_code,
    ...(type === "HIRE" ? hire(g, l, now) : service(g, l)),
  };
}
// The open plant constraints of the look-ahead that no other order answers.
export const openConstraints = (g, orderId = "") =>
  g.s.all(
    `SELECT c.id,c.title,c.due FROM plan_constraints c WHERE c.company_id=? AND c.project_id=? AND c.kind='Plant' AND c.state='OPEN' AND c.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM proc_orders o WHERE o.constraint_id=c.id AND o.id<>? AND o.deleted_at IS NULL AND o.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED'))
     ORDER BY c.due,c.title`,
    g.s.c,
    g.projectId,
    orderId,
  );
export function constraintFor(g, type, id, orderId) {
  if (!id) return null;
  check(
    type === "HIRE" && openConstraints(g, orderId).some((c) => c.id === id),
    422,
    "Choose an open plant constraint of this project",
  );
  return id;
}
// What Machinery and Stores read in the event of an approved hire order: the
// machine is on site from this day, and who gives its fuel.
export function hireFacts(order, line) {
  const w = workOf(line);
  return {
    orderId: order.id,
    machine: w.detail,
    machineType: w.machineType,
    vehicle: w.vehicle ?? null,
    itemId: line.item_id,
    onSiteFrom: line.hire_from,
    until: line.hire_to,
    operator: w.operator,
    fuelBy: w.fuelBy,
    constraintId: order.constraint_id,
  };
}
export const prefixOf = (type) => orderPrefix[type];
