import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  openingFlag as flag,
  openingMax,
  openingPath,
  openingRight,
  openingType,
  orderStates,
  orderView,
} from "../../../shared/procurement.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, store, today } from "../updates/store.js";
import { cardLink, cardScope } from "./cards.js";
import {
  budgetInForce,
  budgetLine,
  chooseProject,
  nextNumber,
  procScope,
  protocolOf,
} from "./service.js";
import { onHold, vendorByCode } from "./vendors.js";
const cell = (v) => String(v ?? "").trim();
// "2,118.000" as a whole number of thousandths. No rounding: a figure with
// more decimals is refused.
function whole(v, decimals) {
  const m = /^(\d{1,12})(?:\.(\d+))?$/.exec(cell(v).replaceAll(",", ""));
  const rest = m?.[2]?.replace(/0+$/, "") ?? "";
  if (!m || rest.length > decimals) return null;
  const n = Number(m[1] + rest.padEnd(decimals, "0"));
  return Number.isSafeInteger(n) ? n : null;
}
export const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
class RowError extends Error {}
const must = (ok, word) => {
  if (!ok) throw new RowError(word);
};
function reader(g) {
  const { s, projectId } = g,
    { budget, lines } = budgetInForce(g),
    day = today(g.deps),
    holds = new Map();
  const known = s.all(
    `SELECT l.wbs_code,l.item_id,l.quantity_milli,l.rate_paise,o.vendor_id,o.ordered_on FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id
 WHERE o.company_id=? AND o.project_id=? AND o.type='OPENING' AND o.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED') AND o.deleted_at IS NULL AND l.deleted_at IS NULL`,
    s.c,
    projectId,
  );
  return (r) => {
    const vendor = vendorByCode(s, cell(r.vendor));
    must(vendor, "Unknown vendor");
    if (!holds.has(vendor.id)) holds.set(vendor.id, onHold(s, vendor));
    must(!holds.get(vendor.id), "Vendor on hold");
    const item = s.one(
      "SELECT * FROM mdm_items WHERE company_id=? AND code=? COLLATE NOCASE AND in_use=1 AND deleted_at IS NULL",
      s.c,
      cell(r.item),
    );
    must(item, "Unknown item");
    const wbs = s.one(
      "SELECT code FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
      cell(r.wbs),
    );
    must(wbs, "Unknown WBS code");
    const line = budgetLine(lines, wbs.code, item);
    must(line, "Not in the budget");
    must(
      cell(r.unit).toLowerCase() === line.unit.toLowerCase(),
      "The budget uses the unit " + line.unit,
    );
    const milli = whole(r.quantity, 3),
      open = cell(r.open) ? whole(r.open, 3) : 0,
      rate = whole(r.rate, 2);
    must(milli > 0, "Check the quantity");
    must(open !== null && open <= milli, "Check the quantity still to come");
    must(rate > 0, "Check the rate");
    const orderedOn = cell(r.orderedOn),
      dueOn = cell(r.dueOn) || null;
    must(date(orderedOn) && orderedOn <= day, "Check the order date");
    must(
      dueOn ? date(dueOn) && dueOn >= orderedOn : !open,
      "Check the due date",
    );
    const amount = Math.round((milli * rate) / 1000);
    must(Number.isSafeInteger(milli * rate), "The amount is outside the range");
    const same = (k) =>
      k.wbs_code === wbs.code &&
      k.item_id === item.id &&
      k.quantity_milli === milli &&
      k.rate_paise === rate &&
      k.vendor_id === vendor.id &&
      k.ordered_on === orderedOn;
    must(!known.some(same), "Already imported");
    known.push({
      wbs_code: wbs.code,
      item_id: item.id,
      quantity_milli: milli,
      rate_paise: rate,
      vendor_id: vendor.id,
      ordered_on: orderedOn,
    });
    return {
      vendor,
      item,
      line,
      milli,
      open,
      rate,
      amount,
      orderedOn,
      dueOn,
      uses:
        "Uses " +
        quantity(milli) +
        " " +
        line.unit +
        " of " +
        quantity(line.quantity_milli) +
        " " +
        line.unit +
        " in Rev " +
        budget.revision,
    };
  };
}
// Reads the rows. A row with an error is left out, the others become one order
// for each vendor and order date.
export function importOpening(deps, actor, b, key) {
  const g = procScope(deps, actor, b?.projectId, openingRight, flag);
  check(
    Array.isArray(b.rows) &&
      b.rows.length > 0 &&
      b.rows.length <= openingMax &&
      b.rows.every((r) => r && typeof r === "object" && !Array.isArray(r)) &&
      typeof b.dryRun === "boolean",
    422,
    "Use a file with 1 to " + openingMax + " orders",
  );
  return atomic(deps.db, () => {
    const read = reader(g),
      groups = new Map();
    const rows = b.rows.map((r, i) => {
      const row = {
        line: i + 1,
        vendor: cell(r.vendor).slice(0, 60),
        item: cell(r.item).slice(0, 60),
        wbs: cell(r.wbs).slice(0, 60),
      };
      try {
        const found = read(r),
          group = found.vendor.id + "|" + found.orderedOn;
        groups.set(group, [...(groups.get(group) ?? []), found]);
        return {
          ...row,
          ok: true,
          word: "OK",
          vendorName: found.vendor.name,
          itemName: found.item.name,
          amountPaise: found.amount,
          uses: found.uses,
        };
      } catch (error) {
        if (!(error instanceof RowError)) throw error;
        return { ...row, ok: false, word: error.message };
      }
    });
    const answer = {
      rows,
      ready: rows.filter((r) => r.ok).length,
      totalPaise: rows.reduce((n, r) => n + (r.amountPaise ?? 0), 0),
      orders: [],
    };
    if (b.dryRun) return answer;
    check(answer.ready, 422, "No row can be imported");
    let n = 0;
    for (const list of groups.values())
      answer.orders.push(create(g, list, key + ":" + n++));
    return answer;
  });
}
function create(g, list, key) {
  const [{ vendor, orderedOn }] = list,
    amount = list.reduce((n, r) => n + r.amount, 0);
  check(Number.isSafeInteger(amount), 422, "Amount outside supported range");
  const reference = nextNumber(g, "OPN", key),
    project_id = g.projectId;
  const id = g.s.save("proc_orders", {
    project_id,
    reference,
    type: "OPENING",
    vendor_id: vendor.id,
    ordered_on: orderedOn,
    route: openingType,
    amount_paise: amount,
    state: "SUBMITTED",
  });
  for (const [position, r] of list.entries()) {
    const received_milli = r.milli - r.open;
    const line = g.s.save("proc_order_lines", {
      project_id,
      order_id: id,
      position,
      wbs_code: r.line.wbs_code,
      budget_line_id: r.line.id,
      item_id: r.item.id,
      cost_code: r.line.cost_code,
      quantity_milli: r.milli,
      unit: r.line.unit,
      rate_paise: r.rate,
      taxable_paise: r.amount,
      received_milli,
    });
    if (r.dueOn)
      g.s.save("proc_order_schedules", {
        project_id,
        order_line_id: line,
        due_on: r.dueOn,
        quantity_milli: r.open || r.milli,
        received_milli: r.open ? 0 : r.milli,
        state: r.open ? "OPEN" : "RECEIVED",
      });
  }
  workflow(g.deps).submit(
    g.actor,
    {
      docType: openingType,
      docId: id,
      docNo: reference,
      projectId: project_id,
      amount,
    },
    key + ":submit",
  );
  return { id, reference, vendor: vendor.name, amountPaise: amount };
}
const linesOf = (s, id) =>
  s.all(
    "SELECT l.*,i.code AS item_code,i.name AS item_name FROM proc_order_lines l JOIN mdm_items i ON i.id=l.item_id WHERE l.company_id=? AND l.order_id=? AND l.deleted_at IS NULL ORDER BY l.position",
    s.c,
    id,
  );
export function listOpening(deps, actor, asked) {
  const { projects, project: projectId } = chooseProject(
    deps,
    actor,
    asked,
    orderView,
  );
  check(actor?.userId, 401, "Sign in required");
  check(projectId, 403, "Procurement access denied");
  const g = procScope(deps, actor, projectId, orderView, flag),
    { s } = g;
  const orders = s.all(
    "SELECT o.*,p.name AS vendor,p.code AS vendor_code FROM proc_orders o JOIN mdm_catalog p ON p.id=o.vendor_id WHERE o.company_id=? AND o.project_id=? AND o.type='OPENING' AND o.deleted_at IS NULL ORDER BY o.reference DESC",
    s.c,
    projectId,
  );
  return {
    project: projectId,
    projects,
    canImport: can(actor, openingRight, { projectId }),
    rows: orders.map((o) => ({
      id: o.id,
      reference: o.reference,
      vendor: o.vendor,
      vendorCode: o.vendor_code,
      orderedOn: o.ordered_on,
      amountPaise: o.amount_paise,
      revision: o.revision,
      state: o.state,
      label: orderStates[o.state],
      waitingWith:
        o.state === "SUBMITTED"
          ? (protocolOf(g, openingType, o)?.waitingWith?.names ?? [])
          : [],
      lines: linesOf(s, o.id).map((l) => ({
        item: l.item_code,
        name: l.item_name,
        wbs: l.wbs_code,
        costCode: l.cost_code,
        quantityMilli: l.quantity_milli,
        openMilli: l.quantity_milli - l.received_milli,
        unit: l.unit,
        ratePaise: l.rate_paise,
        amountPaise: l.taxable_paise,
      })),
    })),
  };
}
export const openingResolver = (deps) => ({
  chain: openingType,
  card(d) {
    const { s } = cardScope(deps, d),
      o = s.find("proc_orders", d.doc_id);
    return {
      vendor: s.find("mdm_catalog", o.vendor_id).name,
      amountPaise: o.amount_paise,
      link: cardLink(openingPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) => {
    const o = store(deps, a).find("proc_orders", id);
    return (
      o?.type === "OPENING" &&
      o.project_id === projectId &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      can(a, orderView, { projectId })
    );
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      o = s.find("proc_orders", d.doc_id);
    return {
      order: [
        s.find("mdm_catalog", o.vendor_id).name,
        o.ordered_on,
        o.amount_paise,
      ],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      o = s.find("proc_orders", d.doc_id);
    if (o.state === d.status) return;
    const approved = d.status === "APPROVED";
    s.save(
      "proc_orders",
      {
        state: d.status,
        ...(approved && {
          approved_on: today(deps),
          approved_paise: o.amount_paise,
        }),
      },
      o,
    );
    if (!approved) return;
    const g = { deps, actor, s, projectId: o.project_id },
      { lines } = budgetInForce(g),
      vendor = s.find("mdm_catalog", o.vendor_id).name;
    for (const l of linesOf(s, o.id)) {
      // A newer revision may have come into force since the import.
      const now = budgetLine(lines, l.wbs_code, {
        id: l.item_id,
        name: l.item_name,
      });
      check(now, 409, l.item_code + " is not in the budget in force");
      s.save(
        "proc_order_lines",
        { budget_line_id: now.id, cost_code: now.cost_code, event_id: l.id },
        s.find("proc_order_lines", l.id),
      );
      emit(deps, actor, "proc.po.approved", {
        source: "OPENING",
        eventId: l.id,
        projectId: o.project_id,
        docNo: o.reference,
        wbsCode: l.wbs_code,
        costCode: now.cost_code,
        budgetLine: now.id,
        item: now.resource,
        vendor,
        quantityMilli: l.quantity_milli,
        amountPaise: l.taxable_paise,
      });
    }
  },
});
