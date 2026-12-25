import { emit } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  ctrFlag as flag,
  gstStates,
  openingMax,
  openingPath,
  openingRight,
  openingType,
  orderStates,
  orderTypes,
  workOrderView,
} from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { cardLink, cardScope } from "../proc/cards.js";
import { budgetInForce } from "../proc/service.js";
import { atomic, store, today } from "../updates/store.js";
import { chooseProject, ctrScope, nextNumber } from "./service.js";
import { eligibility } from "./registrationLife.js";
import { subcontractorByCode } from "./subcontractors.js";
import { settingOf } from "./values.js";
const cell = (v) => String(v ?? "").trim();
// "2,140.000" as a whole number of thousandths. A figure with more decimals is
// refused, not rounded.
function whole(v, decimals) {
  const m = /^(\d{1,12})(?:\.(\d+))?$/.exec(cell(v).replaceAll(",", ""));
  const rest = m?.[2]?.replace(/0+$/, "") ?? "";
  if (!m || rest.length > decimals) return null;
  const n = Number(m[1] + rest.padEnd(decimals, "0"));
  return Number.isSafeInteger(n) ? n : null;
}
class RowError extends Error {}
const must = (ok, word) => {
  if (!ok) throw new RowError(word);
};
const words = (map) =>
  new Map(Object.entries(map).map(([k, v]) => [v.toLowerCase(), k]));
const types = words(orderTypes),
  // The line of the budget that pays a subcontractor.
  heads = ["SUBCONTRACT", "LABOUR"];
// The budget line of a work order item: the one that is named, else the largest
// subcontract line of the WBS code, else its largest labour line.
export function subcontractLine(lines, wbsCode, name = "") {
  const at = lines.filter(
    (l) => l.wbs_code === wbsCode && heads.includes(l.category),
  );
  return name
    ? at.find((l) => l.resource.toLowerCase() === name.toLowerCase())
    : at.sort(
        (a, b) =>
          heads.indexOf(a.category) - heads.indexOf(b.category) ||
          b.amount_paise - a.amount_paise,
      )[0];
}
const money = (v) => (cell(v) ? whole(v, 2) : 0),
  percent = (v) => (cell(v) ? whole(v, 2) : null);
// What a row says about the whole work order. The rows of one work order must
// not say two things.
function headOf(r, day) {
  const type = types.get(cell(r.type).toLowerCase()),
    orderedOn = cell(r.orderedOn),
    closed = /^closed$/i.test(cell(r.status)),
    days = Object.fromEntries(
      [
        "lastBillOn",
        "endsOn",
        "retentionDueOn",
        "advancePaidOn",
        "guaranteeTo",
      ].map((k) => [k, cell(r[k]) || null]),
    ),
    paid = Object.fromEntries(
      ["retentionHeld", "securityHeld", "advancePaid", "advanceRecovered"].map(
        (k) => [k, money(r[k])],
      ),
    ),
    rates = Object.fromEntries(
      ["retention", "recovery"].map((k) => [k, percent(r[k])]),
    );
  must(type, "Check the type: item rate, labour rate or lump sum");
  must(date(orderedOn) && orderedOn <= day, "Check the work order date");
  must(
    !cell(r.status) || closed || /^(live|open)$/i.test(cell(r.status)),
    "Check the status: live or closed",
  );
  for (const v of Object.values(days)) must(!v || date(v), "Check the dates");
  must(
    (!days.lastBillOn || days.lastBillOn <= day) &&
      (!days.advancePaidOn || days.advancePaidOn <= day) &&
      (!days.endsOn || days.endsOn >= orderedOn),
    "Check the dates",
  );
  for (const v of Object.values(paid))
    must(v !== null, "Check the amounts held, paid and recovered");
  for (const k of ["retention", "recovery"])
    must(
      !cell(r[k]) || (rates[k] !== null && rates[k] <= 10000),
      "Check the percentages",
    );
  must(
    paid.advanceRecovered <= paid.advancePaid,
    "More advance recovered than paid",
  );
  return {
    type,
    orderedOn,
    closed,
    lastBillNo: cell(r.lastBillNo).slice(0, 40) || null,
    ...days,
    ...paid,
    ...rates,
  };
}
const filled = (v) => v !== null && v !== 0 && v !== false;
function join(head, own) {
  for (const [k, v] of Object.entries(own)) {
    if (!filled(v)) continue;
    must(
      !filled(head[k] ?? null) || head[k] === v,
      "The rows of one work order differ",
    );
    head[k] = v;
  }
}
function reader(g) {
  const { s, projectId } = g,
    { lines } = budgetInForce(g),
    day = today(g.deps),
    orders = new Map(),
    heads = new Map();
  const known = new Set(
    s
      .all(
        "SELECT subcontractor_id,paper_no FROM ctr_work_orders WHERE company_id=? AND project_id=? AND source='OPENING' AND state NOT IN ('REJECTED','WITHDRAWN') AND deleted_at IS NULL",
        s.c,
        projectId,
      )
      .map((o) => o.subcontractor_id + "|" + o.paper_no.toLowerCase()),
  );
  function free(r) {
    const name = cell(r.freeItem);
    if (!name) return null;
    const item = s.one(
        `SELECT i.id,i.name,coalesce(p.stock_unit,p.unit) AS unit FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id
         WHERE i.company_id=? AND i.project_id=? AND (i.code=? COLLATE NOCASE OR i.name=? COLLATE NOCASE) AND i.deleted_at IS NULL`,
        s.c,
        projectId,
        name,
        name,
      ),
      issued = cell(r.issued) ? whole(r.issued, 3) : 0,
      accounted = cell(r.accounted) ? whole(r.accounted, 3) : 0,
      allowance = percent(r.allowance),
      markup = percent(r.markup);
    must(item, "Unknown free issue item");
    must(
      issued !== null && accounted !== null && accounted <= issued,
      "Check the free issue: more accounted than given",
    );
    must(
      (!cell(r.allowance) || allowance !== null) &&
        (!cell(r.markup) || markup !== null),
      "Check the percentages",
    );
    return { item, issued, accounted, allowance, markup };
  }
  // A work order that is closed may come with its retention only.
  function item(r, closed) {
    if (closed && !cell(r.quantity) && !cell(r.rate)) return null;
    const wbs = s.one(
      "SELECT code FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
      cell(r.wbs),
    );
    must(wbs, "Unknown WBS code");
    must(cell(r.description), "Describe the work");
    must(cell(r.unit), "Enter the unit");
    const milli = whole(r.quantity, 3),
      rate = whole(r.rate, 2),
      certified = cell(r.certified) ? whole(r.certified, 3) : 0;
    must(milli > 0, "Check the quantity");
    must(rate !== 0, "The rate is 0");
    must(rate > 0, "Check the rate");
    must(certified !== null, "Check the certified quantity");
    must(certified <= milli, "Certified more than ordered");
    must(Number.isSafeInteger(milli * rate), "The amount is outside the range");
    const line = subcontractLine(lines, wbs.code, cell(r.budgetLine));
    must(line, "Not in the approved budget");
    return {
      line,
      description: cell(r.description).slice(0, 300),
      unit: cell(r.unit).slice(0, 20),
      milli,
      rate,
      certified,
      amount: Math.round((milli * rate) / 1000),
      certifiedPaise: Math.round((certified * rate) / 1000),
    };
  }
  function row(r) {
    const code = cell(r.subcontractor),
      found = code ? subcontractorByCode(s, code) : null,
      paper = cell(r.orderNo).slice(0, 40);
    must(found, "Unknown subcontractor");
    must(found.row?.state === "APPROVED", "The subcontractor is not approved");
    const restriction = eligibility(s, found.row, projectId, day, "order");
    must(!restriction, restriction);
    must(paper, "Enter the work order number");
    const key = found.row.id + "|" + paper.toLowerCase();
    must(!known.has(key), "Already imported");
    // The figures of the work order count even when the item of this row is wrong.
    const own = headOf(r, day),
      head = { ...heads.get(key) };
    must(
      !heads.has(key) || head.closed || !own.closed,
      "The rows of one work order differ",
    );
    join(head, own);
    heads.set(key, head);
    const made = item(r, head.closed),
      given = free(r),
      next = orders.get(key) ?? {
        key,
        paper,
        subcontractor: found.row,
        name: found.partner.name,
        items: [],
        free: [],
      };
    if (made) next.items.push(made);
    if (given) {
      must(
        !next.free.some((f) => f.item.id === given.item.id),
        "This free issue item is there twice",
      );
      next.free.push(given);
    }
    orders.set(key, next);
    return { order: next, made };
  }
  const list = () =>
    [...orders.values()].map((o) => ({ ...o, head: heads.get(o.key) }));
  return { row, list };
}
const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
const figures = (o) => {
  const amount = sum(o.items, "amount"),
    certified = sum(o.items, "certifiedPaise");
  return {
    amountPaise: amount,
    certifiedPaise: certified,
    openPaise: o.head.closed ? 0 : amount - certified,
    retentionPaise: o.head.retentionHeld ?? 0,
    advanceLeftPaise:
      (o.head.advancePaid ?? 0) - (o.head.advanceRecovered ?? 0),
  };
};
// Reads the rows. A row with an error is left out, the others become one work
// order for each subcontractor and number of the paper.
export function importOpening(deps, actor, b, key) {
  const g = ctrScope(deps, actor, b?.projectId, openingRight, flag);
  check(
    Array.isArray(b.rows) &&
      b.rows.length > 0 &&
      b.rows.length <= openingMax &&
      b.rows.every((r) => r && typeof r === "object" && !Array.isArray(r)) &&
      typeof b.dryRun === "boolean",
    422,
    "Use a file with 1 to " + openingMax + " rows",
  );
  return atomic(deps.db, () => {
    const read = reader(g),
      left = new Map();
    const rows = b.rows.map((r, i) => {
      const paper = cell(r.orderNo).slice(0, 40),
        row = {
          line: i + 1,
          orderNo: paper,
          subcontractor: cell(r.subcontractor).slice(0, 60),
          description: cell(r.description).slice(0, 80),
        };
      try {
        const { order, made } = read.row(r);
        return {
          ...row,
          ok: true,
          word: "OK",
          name: order.name,
          amountPaise: made?.amount ?? 0,
          certifiedPaise: made?.certifiedPaise ?? 0,
        };
      } catch (error) {
        if (!(error instanceof RowError)) throw error;
        left.set(paper, (left.get(paper) ?? 0) + 1);
        return { ...row, ok: false, word: error.message };
      }
    });
    const list = read.list(),
      orders = list.map((o) => ({
        orderNo: o.paper,
        name: o.name,
        type: orderTypes[o.head.type],
        closed: !!o.head.closed,
        items: o.items.length,
        leftOut: left.get(o.paper) ?? 0,
        ...figures(o),
      }));
    const answer = {
      rows,
      orders,
      ready: rows.filter((r) => r.ok).length,
      totalPaise: sum(orders, "openPaise"),
      documents: [],
    };
    if (b.dryRun) return answer;
    check(answer.ready, 422, "No row can be imported");
    answer.documents = list.map((o, i) => create(g, o, key + ":" + i));
    return answer;
  });
}
function create(g, o, key) {
  const { s, projectId: project_id } = g,
    { head, subcontractor } = o,
    f = figures(o),
    setting = (k) => settingOf(s, project_id, k),
    reference = nextNumber(g, "WOP", key);
  check(
    Number.isSafeInteger(f.amountPaise),
    422,
    "Amount outside supported range",
  );
  const id = s.save("ctr_work_orders", {
    project_id,
    reference,
    source: "OPENING",
    subcontractor_id: subcontractor.id,
    type: head.type,
    paper_no: o.paper,
    ordered_on: head.orderedOn,
    starts_on: head.orderedOn,
    ends_on: head.endsOn ?? null,
    amount_paise: f.amountPaise,
    route: openingType,
    retention_bp: head.retention ?? setting("ctr.retention_pct"),
    retention_due_on: head.retentionDueOn ?? null,
    advance_bp: f.amountPaise
      ? Math.round(((head.advancePaid ?? 0) * 10000) / f.amountPaise)
      : 0,
    advance_recovery_bp: head.recovery ?? setting("ctr.advance_recovery_pct"),
    tds_section: setting("ctr.tax.tds_section"),
    gst_mode: subcontractor.gst_status === "REGISTERED" ? "FORWARD" : "NONE",
    payment_days: setting("ctr.payment_days"),
    tolerance_bp: setting("ctr.measure_tolerance_pct"),
    guarantee_to: head.guaranteeTo ?? null,
    last_bill_no: head.lastBillNo ?? null,
    last_bill_on: head.lastBillOn ?? null,
    retention_held_paise: head.retentionHeld ?? 0,
    security_held_paise: head.securityHeld ?? 0,
    advance_paid_paise: head.advancePaid ?? 0,
    advance_paid_on: head.advancePaidOn ?? null,
    advance_recovered_paise: head.advanceRecovered ?? 0,
    closed_before: +!!head.closed,
    state: "SUBMITTED",
  });
  for (const [position, r] of o.items.entries())
    s.save("ctr_work_order_items", {
      project_id,
      work_order_id: id,
      position,
      description: r.description,
      wbs_code: r.line.wbs_code,
      budget_line_id: r.line.id,
      cost_code: r.line.cost_code,
      unit: r.unit,
      quantity_milli: r.milli,
      rate_paise: r.rate,
      amount_paise: r.amount,
      certified_milli: r.certified,
      certified_paise: r.certifiedPaise,
    });
  for (const r of o.free)
    s.save("ctr_wo_free_issue", {
      project_id,
      work_order_id: id,
      item_id: r.item.id,
      name: r.item.name,
      unit: r.item.unit ?? "",
      allowance_bp: r.allowance ?? 0,
      basis: r.markup ? "ISSUE_RATE_PLUS_PCT" : "ISSUE_RATE",
      markup_bp: r.markup ?? 0,
      issued_milli: r.issued,
      accounted_milli: r.accounted,
    });
  workflow(g.deps).submit(
    g.actor,
    {
      docType: openingType,
      docId: id,
      docNo: reference,
      projectId: project_id,
      amount: f.amountPaise,
    },
    key + ":submit",
  );
  return { id, reference, name: o.name, ...f };
}
export const itemsOf = (s, id) =>
  s.all(
    "SELECT * FROM ctr_work_order_items WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY position",
    s.c,
    id,
  );
const partnerOf = (s, order) =>
  s.one(
    "SELECT p.name,p.code,r.reference,r.gst_status FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id WHERE r.company_id=? AND r.id=?",
    s.c,
    order.subcontractor_id,
  );
export function listOpening(deps, actor, asked) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      asked,
      workOrderView,
    ),
    { s } = ctrScope(deps, actor, project, workOrderView, flag);
  return {
    project,
    projects,
    canImport: can(actor, openingRight, { projectId: project }),
    rows: s
      .all(
        "SELECT * FROM ctr_work_orders WHERE company_id=? AND project_id=? AND source='OPENING' AND deleted_at IS NULL ORDER BY reference DESC",
        s.c,
        project,
      )
      .map((o) => {
        const partner = partnerOf(s, o),
          items = itemsOf(s, o.id),
          certified = sum(items, "certified_paise");
        return {
          id: o.id,
          reference: o.reference,
          paperNo: o.paper_no,
          subcontractor: partner.name,
          registration: partner.reference,
          subcontractorId: o.subcontractor_id,
          gst: gstStates[partner.gst_status],
          type: orderTypes[o.type],
          orderedOn: o.ordered_on,
          endsOn: o.ends_on,
          approvedOn: o.approved_on,
          state: o.state,
          label: orderStates[o.state],
          closedBefore: !!o.closed_before,
          waitingWith:
            o.state === "SUBMITTED"
              ? (workflow(deps).protocol(actor, {
                  docType: openingType,
                  docId: o.id,
                }).waitingWith?.names ?? [])
              : [],
          amountPaise: o.amount_paise,
          certifiedPaise: certified,
          openPaise: o.closed_before ? 0 : o.amount_paise - certified,
          retentionBp: o.retention_bp,
          retentionPaise: o.retention_held_paise,
          retentionDueOn: o.retention_due_on,
          securityPaise: o.security_held_paise,
          advancePaidPaise: o.advance_paid_paise,
          advancePaidOn: o.advance_paid_on,
          advanceRecoveredPaise: o.advance_recovered_paise,
          advanceLeftPaise: o.advance_paid_paise - o.advance_recovered_paise,
          recoveryBp: o.advance_recovery_bp,
          guaranteeTo: o.guarantee_to,
          lastBillNo: o.last_bill_no,
          lastBillOn: o.last_bill_on,
          items: items.map((l) => ({
            description: l.description,
            wbs: l.wbs_code,
            costCode: l.cost_code,
            unit: l.unit,
            quantityMilli: l.quantity_milli,
            ratePaise: l.rate_paise,
            amountPaise: l.amount_paise,
            certifiedMilli: l.certified_milli,
            certifiedPaise: l.certified_paise,
          })),
          freeIssue: s
            .all(
              "SELECT * FROM ctr_wo_free_issue WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL ORDER BY created_at,id",
              s.c,
              o.id,
            )
            .map((f) => ({
              name: f.name,
              unit: f.unit,
              allowanceBp: f.allowance_bp,
              markupBp: f.markup_bp,
              issuedMilli: f.issued_milli,
              accountedMilli: f.accounted_milli,
              leftMilli: f.issued_milli - f.accounted_milli,
            })),
        };
      }),
  };
}
export const openingResolver = (deps) => ({
  chain: openingType,
  card(d) {
    const { s } = cardScope(deps, d),
      o = s.find("ctr_work_orders", d.doc_id);
    return {
      vendor: partnerOf(s, o).name,
      amountPaise: o.amount_paise,
      link: cardLink(openingPath, d),
    };
  },
  withdrawReturned: true,
  canView(a, id, projectId) {
    const o = store(deps, a).find("ctr_work_orders", id);
    return (
      o?.source === "OPENING" &&
      o.project_id === projectId &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      can(a, workOrderView, { projectId })
    );
  },
  details(d) {
    const s = store(deps, { companyId: d.company_id }),
      o = s.find("ctr_work_orders", d.doc_id);
    return {
      order: [partnerOf(s, o).name, o.ordered_on, o.amount_paise],
    };
  },
  onDecision(actor, d) {
    const s = store(deps, actor),
      o = s.find("ctr_work_orders", d.doc_id);
    if ([d.status, "CLOSED"].includes(o.state)) return;
    const approved = d.status === "APPROVED",
      day = today(deps);
    s.save(
      "ctr_work_orders",
      {
        state: approved && o.closed_before ? "CLOSED" : d.status,
        ...(approved && {
          approved_on: day,
          closed_on: o.closed_before ? (o.ends_on ?? day) : null,
        }),
      },
      o,
    );
    // The retention of a closed work order is all that is left of it. Nothing
    // that was certified before the ERP is cost on the ledger: Finance has it
    // in the opening balances.
    if (!approved || o.closed_before) return;
    const g = { deps, actor, s, projectId: o.project_id },
      { lines } = budgetInForce(g),
      vendor = partnerOf(s, o).name;
    for (const l of itemsOf(s, o.id)) {
      const open = l.amount_paise - l.certified_paise;
      if (!open) continue;
      // A newer revision may have come into force since the import.
      const asked = s.find("bud_lines", l.budget_line_id),
        now = subcontractLine(lines, l.wbs_code, asked.resource);
      check(now, 409, asked.resource + " is not in the budget in force");
      s.save(
        "ctr_work_order_items",
        { budget_line_id: now.id, cost_code: now.cost_code, event_id: l.id },
        l,
      );
      emit(deps, actor, "ctr.workorder.approved", {
        source: "OPENING",
        eventId: l.id,
        projectId: o.project_id,
        docNo: o.reference,
        wbsCode: l.wbs_code,
        costCode: now.cost_code,
        budgetLine: now.id,
        item: now.resource,
        vendor,
        // The quantity counts only in the unit of the budget.
        quantityMilli:
          l.unit.toLowerCase() === now.unit.toLowerCase()
            ? l.quantity_milli - l.certified_milli
            : 0,
        amountPaise: open,
      });
    }
  },
});
