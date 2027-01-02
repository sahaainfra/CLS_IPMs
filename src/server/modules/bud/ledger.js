import { eventTypes, on } from "../../platform/events/index.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today, instant } from "../updates/store.js";
import { list, flag } from "../proj/commercial.js";
import {
  current,
  documents,
  effective,
  describe,
  required,
} from "./service.js";
import { level } from "../../../client/modules/bud/ledgerValues.js";
import { stages } from "../../../client/modules/bud/gate/stages.js";
import { givenToWork } from "../inv/onWork.js";
const number = (v) => Number.isSafeInteger(v) && v >= 0;
const active = (d) => ["DRAFT", "SUBMITTED", "RETURNED"].includes(d.state);
const ref = (d) => (d ? d.reference + " · Rev " + d.revision : null);
const matches = (l, q) =>
  (!q.wbsCode || l.wbs_code === q.wbsCode) &&
  (!q.costCode || l.cost_code === q.costCode) &&
  (!q.item ||
    [l.resource, l.item_id, l.item].some(
      (x) => x && x.toLowerCase() === q.item.toLowerCase(),
    ));
const sum = (rows, k) => rows.reduce((a, l) => a + (l[k] || 0), 0);
// A revision may give a budget line another cost code. What was ordered on the
// line follows it, so an order never stays behind on the old code.
function costCodes(g) {
  const all = new Map(
      g.s
        .all(
          "SELECT id,budget_id,source_line_id,cost_code FROM bud_lines WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
        )
        .map((l) => [l.id, l]),
    ),
    budget = current(g)?.id,
    codes = new Map();
  for (const line of all.values())
    if (line.budget_id === budget)
      for (let l = line; l && !codes.has(l.id); l = all.get(l.source_line_id))
        codes.set(l.id, line.cost_code);
  return codes;
}
// A released row takes from the commitment it names and is no cost of its own.
const released = "RELEASED",
  // The provisional value of material whose order came later is taken out again.
  replaced = "REPLACED",
  noCost = [released, replaced],
  // Slow stock lost this much of its value. Its cost stays what it was.
  reduced = "REDUCTION";
// `until` is a moment: with it the ledger answers as it stood then.
export function entries(g, until = null) {
  let rows = list(g, "bud_cost_entries");
  if (until) rows = rows.filter((r) => r.created_at < until);
  if (rows.some((r) => r.line_ref)) {
    const codes = costCodes(g);
    rows = rows.map((r) => ({
      ...r,
      cost_code: codes.get(r.line_ref) ?? r.cost_code,
    }));
  }
  const consumed = new Map();
  for (const r of rows)
    if (r.consumes) {
      const prev = consumed.get(r.consumes) || [0, 0];
      consumed.set(r.consumes, [
        prev[0] + r.amount_paise,
        prev[1] + r.quantity_milli,
      ]);
    }
  return rows
    .filter((r) => !noCost.includes(r.kind))
    .map((r) => {
      const [used, qty] = consumed.get(r.event_id) || [0, 0];
      return {
        ...r,
        consumed: used,
        open: r.amount_paise - used,
        openQty: r.quantity_milli - qty,
      };
    });
}
function figures(lines, rows) {
  const budget = sum(lines, "amount_paise"),
    committed = sum(
      rows.filter((r) => r.kind === "COMMITTED"),
      "open",
    ),
    actual = sum(
      rows.filter((r) => r.kind === "ACTUAL"),
      "open",
    ),
    reduction = sum(
      rows.filter((r) => r.kind === reduced),
      "amount_paise",
    ),
    used = committed + actual,
    balance = budget - used;
  return {
    budget,
    committed,
    actual,
    used,
    balance,
    available: balance,
    variance: budget - actual,
    usedPct: budget
      ? Math.round((10000 * used) / budget) / 100
      : used
        ? 100
        : 0,
    level: level(used, budget),
    quantityMilli: sum(lines, "quantity_milli"),
    quantityLeft: sum(lines, "quantity_milli") - sum(rows, "openQty"),
    ...(reduction && { stockReduction: reduction }),
  };
}
/** The entries of the payroll: only a person who may see salaries sees them one by one. */
export const payrollEntries = (g) =>
  new Set(
    g.s
      .all(
        "SELECT json_extract(payload,'$.eventId') id FROM wf_outbox WHERE company_id=? AND event='hr.payroll.posted' AND json_extract(payload,'$.projectId')=?",
        g.s.c,
        g.projectId,
      )
      .map((r) => r.id),
  );
export function ledger(g, q = {}) {
  const d = current(g),
    by = q.by || "wbs",
    fields = {
      wbs: "wbs_code",
      cost_head: "cost_head",
      cost_code: "cost_code",
      // One row for each cost code of a WBS item.
      wbs_cost_code: "",
      vendor: "vendor",
      item: "item",
    };
  check(Object.hasOwn(fields, by), 422, "Choose a grouping");
  const categories = {
    pay: ["LABOUR", "OVERHEAD"],
    mdm: ["MATERIAL"],
    plant: ["EQUIPMENT"],
    rmc: ["PLANT_CONCRETE"],
    // What Procurement buys, hires and orders as a service.
    proc: ["MATERIAL", "EQUIPMENT", "OTHER"],
    // What Stores receives and gives out.
    inv: ["MATERIAL"],
    est: null,
    proj: null,
    plan: null,
    // The finance set-up looks at every cost head of the project.
    fin: null,
  };
  if (q.module)
    check(Object.hasOwn(categories, q.module), 422, "Choose a module");
  const heads = categories[q.module],
    include = (l) => !heads || heads.includes(l.cost_head);
  const lines =
    !d || by === "vendor"
      ? []
      : effective(g, d)
          .map((l) => ({ ...l, cost_head: l.category, item: l.resource }))
          .filter(include);
  const salary = can(g.actor, "pay.salary.view", { projectId: g.projectId });
  // Keep actuals in project totals and budget enforcement. A source document,
  // employee or vendor grouping must not reveal individual payroll postings.
  const privateIds = salary ? new Set() : payrollEntries(g);
  const costs = entries(g).filter(
    (r) =>
      include(r) &&
      (!privateIds.has(r.event_id) || (!q.module && by === "wbs")),
  );
  // Recognize payroll awaiting settlement only in its own authorized dashboard.
  if (
    q.module === "pay" &&
    can(g.actor, "pay.payroll.view", { projectId: g.projectId })
  ) {
    const runs = g.s.all(
      `SELECT r.kind,w.amount,w.doc_no FROM pay_runs r JOIN wf_instances w
 ON r.id=w.doc_id AND w.company_id=r.company_id AND w.doc_type=r.kind AND w.status='APPROVED'
 WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL AND w.deleted_at IS NULL
 AND NOT EXISTS (SELECT 1 FROM pay_items i JOIN pay_periods p ON i.period_id=p.id
 WHERE i.company_id=r.company_id AND p.project_id=r.project_id AND p.period_month=r.period
 AND i.kind=CASE r.kind WHEN 'WAGE_RUN' THEN 'wages' ELSE 'salary' END AND i.state='paid' AND i.deleted_at IS NULL)`,
      g.s.c,
      g.projectId,
    );
    for (const r of runs)
      if (!costs.some((x) => x.doc_no === r.doc_no))
        costs.push({
          cost_head: r.kind === "WAGE_RUN" ? "LABOUR" : "OVERHEAD",
          kind: "COMMITTED",
          open: r.amount,
          openQty: 0,
        });
  }
  let estimate;
  if (
    q.module === "est" &&
    d &&
    can(g.actor, "est.estimate.view", { projectId: g.projectId })
  ) {
    const pack = list(g, "proj_records").find(
      (x) => x.id === JSON.parse(d.payload).packId,
    );
    estimate = JSON.parse(pack?.budget_snapshot || "{}").build;
  }

  const categoriesByItem = new Map();
  if (q.module === "mdm") {
    const profiles = g.s.all(
      `SELECT i.id,i.name,i.code,p.category FROM mdm_items i
       JOIN mdm_item_profiles p ON i.id=p.id AND i.company_id=p.company_id
       WHERE i.company_id=? AND (i.project_id IS NULL OR i.project_id=?)
       AND i.deleted_at IS NULL AND p.deleted_at IS NULL`,
      g.s.c,
      g.projectId,
    );
    for (const row of profiles) {
      for (const alias of [row.id, row.code, row.name]) {
        const previous = categoriesByItem.get(alias);
        categoriesByItem.set(
          alias,
          previous && previous !== row.category ? "Unclassified" : row.category,
        );
      }
    }
  }
  const key = (l) =>
    q.module === "mdm"
      ? categoriesByItem.get(l.item_id) ||
        categoriesByItem.get(l.item) ||
        "Unclassified · " + (l.item || "No item")
      : by === "wbs_cost_code"
        ? [l.wbs_code, l.cost_code].map((x) => x || "Unallocated").join(" · ")
        : l[fields[by]] || "Unallocated";
  return [...new Set([...lines, ...costs].map(key))].map((code) => {
    const docs = costs.filter((r) => key(r) === code);
    const f = figures(
      lines.filter((l) => key(l) === code),
      docs,
    );
    if (estimate) {
      const group = {
        MATERIAL: "Materials",
        PLANT_CONCRETE: "Plant concrete",
        LABOUR: "Labour",
        EQUIPMENT: "Machinery",
        SUBCONTRACT: "Subcontract",
        OTHER: "Other",
        OVERHEAD: "Site overheads",
        CONTINGENCY: "Contingency",
        RESERVE: "Escalation",
      }[code];
      if (group) f.estimate = estimate[group] ?? null;
    }
    return {
      code,
      projectId: g.projectId,
      reference: ref(d),
      ...f,
      status:
        !f.budget && f.used
          ? "Not in the approved budget"
          : f.balance < 0
            ? "Over budget"
            : f.level === "OK"
              ? "Within budget"
              : "Close to budget",
      ...(q.documents
        ? { documents: docs.filter((r) => !privateIds.has(r.event_id)) }
        : {}),
    };
  });
}
// The budget heads that are bought by quantity.
export const materialHeads = ["MATERIAL", "PLANT_CONCRETE"];
// What the budget in force has, has ordered and has left of every material.
export function materialQuantities(g) {
  const d = current(g),
    used = d ? entries(g) : [];
  return {
    reference: ref(d),
    revision: d?.revision ?? null,
    rows: (d ? effective(g, d) : [])
      .filter((l) => materialHeads.includes(l.category))
      .map((l) => {
        const f = figures(
          [l],
          used.filter((r) =>
            matches(r, { wbsCode: l.wbs_code, item: l.resource }),
          ),
        );
        return {
          id: l.id,
          wbsCode: l.wbs_code,
          item: l.resource,
          itemId: l.item_id,
          costCode: l.cost_code,
          unit: l.unit,
          budgetMilli: l.quantity_milli,
          committedMilli: l.quantity_milli - f.quantityLeft,
          leftMilli: f.quantityLeft,
          ratePaise: l.rate_paise,
        };
      }),
  };
}
export function availability(g, q) {
  const wbsCode = q.wbsCode || q.wbsId,
    costCode = q.costCode || q.costCodeId || null,
    item = q.item || null;
  check(
    valid(wbsCode) && [costCode, item].every((x) => !x || valid(x)),
    422,
    "Choose WBS and resource",
  );
  const d = current(g),
    scope = { wbsCode, costCode, item },
    lines = d ? effective(g, d).filter((l) => matches(l, scope)) : [];
  const rows = entries(g).filter((l) => matches(l, scope));
  return {
    ...scope,
    reference: ref(d),
    budgetId: d?.id,
    found: !!lines.length,
    head: lines[0]?.category,
    ...figures(lines, rows),
  };
}
/** @type {Set<(g:any,place:{wbsCode:string,costCode:string,item:string|null,docNo:string})=>void>} */
const watchers = new Set();
/** Hears of each cost and commitment the moment it stands in the ledger. */
export function onCost(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}
/** @type {(g:any,a:any)=>{paise:number,milli:number,number:string|null}} */
let above = () => ({ paise: 0, milli: 0, number: null });
/** What may be committed above the line of the budget in force, by the reason of
 * the Project Manager and the approval of the Project Director (ERP-182). */
export const registerRelease = (read) => {
  above = read;
};
// `release` is the commitment that the document gives back when it is approved.
// Stores gives out by quantity. What was ordered is the question of a purchase,
// so an allocation and an issue count only what the work already has.
const givingOut = ["ALLOC", "ISSUE"];
function onSite(g, a, { stage, unit }) {
  const lines = a.found
    ? effective(g, current(g)).filter((l) => matches(l, a))
    : [];
  return {
    ...a,
    quantityLeft:
      a.quantityMilli -
      givenToWork(
        g,
        {
          wbsCode: a.wbsCode,
          names: [a.item, ...lines.flatMap((l) => [l.resource, l.item_id])],
        },
        stage,
      ),
    // Stores may count an item in another unit than the budget.
    budgetUnit:
      unit && lines[0] && lines[0].unit !== unit ? lines[0].unit : null,
  };
}
export function gate(
  g,
  b,
  transfer = false,
  record = true,
  release = undefined,
) {
  const stage = b.stage,
    amount = b.amountPaise ?? 0,
    qty = b.quantityMilli ?? 0;
  check(
    stages.includes(stage) &&
      number(amount) &&
      number(qty) &&
      (amount || qty || transfer) &&
      (!qty || valid(b.item)),
    422,
    "Check stage, item, amount and quantity",
  );
  const bySite = givingOut.includes(stage),
    found = freed(availability(g, b), release),
    a = bySite ? onSite(g, found, b) : found,
    day = today(g.deps);
  const settings = documents(g, "CONFIG")
    .filter((d) => d.state === "APPROVED")
    .map((d) => ({ ...JSON.parse(d.payload), created: d.updated_at }))
    .filter(
      (r) => (!r.head || r.head === a.head) && (!r.start || r.start <= day),
    )
    .sort(
      (x, y) =>
        Number(!!y.head) - Number(!!x.head) ||
        (y.start || y.created).localeCompare(x.start || x.created),
    );
  const config = settings[0],
    mode =
      config?.[stage.toLowerCase()] || (stage === "OTHER" ? "Warn" : "Block");
  const limit = (v) => v * (1 + (config?.tolerance || 0) / 100),
    // Only a commitment is released. What Stores gives out follows the budget.
    more =
      a.found && ["PR", "PO", "WO"].includes(stage)
        ? above(g, a)
        : { paise: 0, milli: 0, number: null };
  const shortQty =
    qty > 0 &&
    !a.budgetUnit &&
    qty >
      limit(a.quantityMilli) + more.milli - (a.quantityMilli - a.quantityLeft);
  const over =
    !a.found ||
    (!bySite && amount > limit(a.budget) + more.paise - a.used) ||
    shortQty,
    released =
      !over && more.number && (amount > limit(a.budget) - a.used || qty > a.quantityLeft)
        ? more.number
        : null;
  const open = documents(g, "BUDGET").find(active);
  let waiting = null;
  if (over && open?.state === "SUBMITTED") {
    const lines = effective(g, open).filter((l) => matches(l, a));
    if (
      lines.length &&
      (bySite || sum(lines, "amount_paise") >= amount + a.used) &&
      (!qty ||
        sum(lines, "quantity_milli") >= qty + a.quantityMilli - a.quantityLeft)
    )
      waiting = {
        reference: ref(open),
        // The person who asked reads the name, and nothing else of the budget.
        name: workflow(g.deps)
          .waitingNames(g.actor, "BUD_BUDGET", open.id)
          .join(", "),
      };
  }
  const blocked = over && mode === "Block",
    decision = blocked
      ? "Blocked"
      : over && mode === "Warn"
        ? "Warning"
        : "Allowed";
  const result = !a.reference
    ? "No approved budget for this project"
    : !a.found
      ? "Not in the approved budget"
      : over
        ? "Over budget: " + decision.toLowerCase()
        : released
          ? "Above the budget, approved on " + released
          : "Within budget";
  const answer = {
    ...a,
    stage,
    amountPaise: amount,
    requestedQty: qty,
    leftAfter: a.balance - amount,
    mode,
    blocked,
    decision,
    result,
    waiting,
    reasonType: !a.found
      ? "NEW_ITEM"
      : shortQty
        ? "QUANTITY_CHANGE"
        : "RATE_CHANGE",
    open: open && { id: open.id, revision: open.revision, state: open.state },
    canAmend: can(g.actor, "bud.budget.amend", { projectId: g.projectId }),
  };
  if (record)
    answer.checkId = g.s.save("bud_checks", {
      project_id: g.projectId,
      stage,
      wbs_code: a.wbsCode,
      cost_code: a.costCode,
      item: a.item,
      quantity_milli: qty,
      amount_paise: amount,
      result,
      blocked: +blocked,
      reference: a.reference,
      detail: decision,
    });
  return answer;
}
// `received` is the part that stands in actual: material that came before its order.
const freed = (a, release) =>
  release
    ? {
        ...a,
        committed: a.committed - release.paise + (release.received ?? 0),
        actual: a.actual - (release.received ?? 0),
        used: a.used - release.paise,
        balance: a.balance + release.paise,
        available: a.available + release.paise,
        quantityLeft: a.quantityLeft + release.milli,
      }
    : a;
export function controls(g) {
  const enabled = flag(g, "ff.bud.pack69");
  return {
    enabled,
    rows: ledger(g, { by: "cost_code" }),
    alerts: enabled
      ? list(g, "bud_alerts").filter((r) => r.reference === ref(current(g)))
      : [],
  };
}
export function acknowledge(g, id) {
  required(g, "bud.check.view");
  const row = controls(g).alerts.find((r) => r.id === id);
  check(row, 404, "Alert unavailable");
  check(!row.ack_at, 409, "Already acknowledged");
  g.s.save("bud_alerts", { ack_by: g.s.me, ack_at: instant(g.deps) }, row);
  g.s.finish("bud-alert-" + id);
  return { id };
}
function raise(g) {
  if (!flag(g, "ff.bud.pack69")) return;
  const c = controls(g);
  for (const r of c.rows) {
    if (
      !r.reference ||
      r.level === "OK" ||
      c.alerts.some((a) => a.cost_code === r.code && a.level === r.level)
    )
      continue;
    const pm = g.s.role("PM", g.projectId);
    const id = g.s.save("bud_alerts", {
      project_id: g.projectId,
      reference: r.reference,
      cost_code: r.code,
      level: r.level,
      told_to: pm?.name || null,
    });
    if (pm)
      g.s.assign(
        "bud-alert-" + id,
        pm.id,
        g.projectId,
        "bud",
        "Cost alert: " + r.code + " at " + r.usedPct + " % on " + g.projectId,
        r.level,
        today(g.deps),
        "/bud/budget?q=control",
        "bud.check.view",
      );
  }
}
const events = {
  "proc.pr.approved": "PR",
  "proc.po.approved": "PO",
  "site.wo.approved": "WO",
  "bill.vendor.posted": "OTHER",
  "fin.payment.posted": "OTHER",
  "inv.grn.posted": "OTHER",
  "hr.payroll.posted": "OTHER",
  "plant.cost.posted": "OTHER",
  "bill.sub.approved": "OTHER",
  "proc.hire_order.approved": "WO",
  "proc.service_order.approved": "WO",
  "ctr.workorder.approved": "WO",
  "ap.bill.posted": "OTHER",
  // Our gangs and hired labour of an approved daily labour.
  "site.post.labour_cost": "OTHER",
  // Our own repair of an NCR, after its closure.
  "qa.post.ncr_rework_cost": "OTHER",
  // What an incident cost us, after its closure.
  "hse.post.incident_cost": "OTHER",
};
for (const [name, stage] of Object.entries(events)) {
  eventTypes.define(name, {
    module: name.split(".")[0],
    money: ["fin.payment.posted", "site.post.labour_cost", "qa.post.ncr_rework_cost", "hse.post.incident_cost"].includes(name),
  });
  on(name, (p, actor, deps) => commitment(p, actor, deps, stage, name));
}
// A negative actual must match the signed correction or price decrease
// in this approved bill. Only a quantity correction reopens commitment.
function approvedBillCredit(s, p) {
  if (p.docType !== "CTR_SUB_BILL" || !Number.isSafeInteger(p.amountPaise))
    return false;
  const b = s.one(
    "SELECT bill_json FROM ctr_bills WHERE company_id=? AND project_id=? AND id=? AND reference=? AND state='APPROVED' AND deleted_at IS NULL",
    s.c, p.projectId, p.docId, p.docNo,
  );
  if (!b?.bill_json) return false;
  const { items, variation } = JSON.parse(b.bill_json);
  const suffix = p.consumes ? "" : "-pv";
  const item = items.find((i) => p.eventId === p.docId + "-" + i.id + suffix);
  if (!item || p.budgetLine !== item.budgetLine) return false;
  return p.consumes
    ? item.commitment === p.consumes && item.amount === p.amountPaise
    : variation?.rows.some((r) => r.itemId === item.id && r.paidPaise === p.amountPaise);
}
// The correction of an approved daily labour takes back a cost that stands in
// this ledger, to the paisa, in the same place and once.
function labourReversal(s, p) {
  if (p.docType !== "SITE_DAILY_LABOUR" || !valid(p.reverses) || !Number.isSafeInteger(p.amountPaise) || p.amountPaise >= 0)
    return false;
  const b = s.one(
    "SELECT * FROM bud_cost_entries WHERE company_id=? AND event_id=? AND deleted_at IS NULL",
    s.c, p.reverses,
  );
  return !!b && p.eventId === p.reverses + ":reversed" && b.project_id === p.projectId && b.doc_no === p.docNo && b.wbs_code === p.wbsCode && b.cost_code === p.costCode && b.amount_paise === -p.amountPaise;
}
function commitment(p, actor, deps, stage, name) {
  if (name === "fin.payment.posted" && p.costCode === "OPENING" && !p.wbsCode)
    return;
  const { projectId, wbsCode, costCode, amountPaise } = p,
    // The budget may hold a line in another unit than the order.
    quantityMilli = p.budgetMilli ?? p.quantityMilli ?? 0;
  const s = store(deps, actor),
    g = { s, actor, deps, projectId };
  check(
    valid(projectId) &&
      projectId !== "all" &&
      can(actor, "ui.home.view", { projectId }),
    403,
    "Project denied",
  );
  check(
    [wbsCode, costCode, p.docNo, p.eventId].every(valid) &&
      (number(amountPaise) ||
        (name === "bill.sub.approved" && approvedBillCredit(s, p)) ||
        (name === "site.post.labour_cost" && labourReversal(s, p))) &&
      number(quantityMilli) &&
      (!quantityMilli || valid(p.item)),
    422,
    "Check cost event",
  );
  const prior = s.one(
    "SELECT * FROM bud_cost_entries WHERE company_id=? AND event_id=?",
    s.c,
    p.eventId,
  );
  if (prior) {
    check(
      prior.project_id === projectId &&
        prior.amount_paise === amountPaise &&
        prior.doc_no === p.docNo &&
        prior.wbs_code === wbsCode &&
        prior.cost_code === costCode &&
        prior.quantity_milli === quantityMilli &&
        prior.item === (p.item || null) &&
        prior.consumes === (p.consumes || null) &&
        prior.vendor === (p.vendor || null),
      409,
      "Event changed",
    );
    return;
  }
  const commitment = ["PR", "PO", "WO"].includes(stage),
    // An order placed before the ERP is a fact. It is counted, not stopped.
    placed =
      ["proc.po.approved", "ctr.workorder.approved"].includes(name) &&
      p.source === "OPENING";
  if (p.consumes) {
    const parent = entries(g).find((r) => r.event_id === p.consumes);
    check(
      parent &&
        parent.wbs_code === wbsCode &&
        parent.cost_code === costCode &&
        parent.open >= amountPaise &&
        parent.openQty >= quantityMilli &&
        (parent.item || null) === (p.item || null) &&
        (!commitment || parent.kind === "COMMITTED"),
      409,
      "Invalid consumption",
    );
  }
  const query = {
    stage,
    wbsCode,
    costCode,
    amountPaise,
    quantityMilli,
    item: p.item,
  };
  const a =
    commitment && !placed
      ? gate(
          g,
          {
            ...query,
            amountPaise: p.consumes ? 0 : amountPaise,
            quantityMilli: p.consumes ? 0 : quantityMilli,
          },
          !!p.consumes,
        )
      : availability(g, query);
  check(!a.blocked, 409, "Budget gate blocked this commitment");
  s.save("bud_cost_entries", {
    project_id: projectId,
    wbs_code: wbsCode,
    cost_code: costCode,
    cost_head: a.head || p.costHead || null,
    item: p.item || null,
    vendor: p.vendor || null,
    doc_no: p.docNo,
    line_ref: p.budgetLine || null,
    quantity_milli: quantityMilli,
    amount_paise: amountPaise,
    kind: commitment ? "COMMITTED" : "ACTUAL",
    event_id: p.eventId,
    consumes: p.consumes || null,
  });
  raise(g);
  heard(g, query, p.docNo);
}
const heard = (g, { wbsCode, costCode, item = null }, docNo) => {
  for (const fn of watchers) fn(g, { wbsCode, costCode, item, docNo });
};
// A receipt has brought the cost of the material. An issue or a transfer never
// adds it again: it moves the cost only when it goes to another budget line.
for (const name of [
  "inv.issue.posted",
  "inv.return.posted",
  "inv.transfer.received",
  "inv.adjust.posted",
]) {
  eventTypes.define(name, { module: "inv", fields: ["projectId", "docNo"] });
  on(name, moveCost);
}
function moveCost(p, actor, deps) {
  // A slip of several lines names each cost that moves. Most move none.
  if (Array.isArray(p.moves)) {
    for (const m of p.moves)
      moveCost({ projectId: p.projectId, docNo: p.docNo, ...m }, actor, deps);
    // An order that a transfer paid from gives up that much of its commitment.
    for (const r of p.releases ?? [])
      release(deps, actor, { docNo: p.docNo, ...r });
    return;
  }
  const { eventId, docNo, item = null, amountPaise, quantityMilli } = p,
    s = store(deps, actor),
    place = (x) => ({
      projectId: x.projectId ?? p.projectId,
      wbsCode: x.wbsCode,
      costCode: x.costCode,
      budgetLine: x.budgetLine ?? null,
    }),
    to = place(p.to ?? p),
    from = p.from ? place(p.from) : to;
  check(
    valid(p.projectId) &&
      p.projectId !== "all" &&
      can(actor, "ui.home.view", { projectId: p.projectId }),
    403,
    "Project denied",
  );
  check(
    [eventId, docNo].every(valid) &&
      number(amountPaise) &&
      number(quantityMilli) &&
      [to, from].every((x) => valid(x.wbsCode) && valid(x.costCode)),
    422,
    "Check cost event",
  );
  const same = ["projectId", "wbsCode", "costCode"].every(
    (k) => to[k] === from[k],
  );
  // A transfer takes one value from its sender and brings another, so its moves
  // name one side only.
  if (same && !p.side) return;
  for (const [x, sign, side] of [
    [from, -1, ":out"],
    [to, 1, ":in"],
  ]) {
    if (p.side && side !== ":" + p.side) continue;
    const prior = s.one(
      "SELECT * FROM bud_cost_entries WHERE company_id=? AND event_id=?",
      s.c,
      eventId + side,
    );
    if (prior) {
      check(
        prior.amount_paise === sign * amountPaise &&
          prior.wbs_code === x.wbsCode,
        409,
        "Event changed",
      );
      continue;
    }
    const g = { s, actor, deps, projectId: x.projectId };
    s.save("bud_cost_entries", {
      project_id: x.projectId,
      wbs_code: x.wbsCode,
      cost_code: x.costCode,
      cost_head: availability(g, { ...x, item }).head || p.costHead || null,
      item,
      vendor: null,
      doc_no: docNo,
      line_ref: x.budgetLine,
      quantity_milli: sign * quantityMilli,
      amount_paise: sign * amountPaise,
      kind: "ACTUAL",
      event_id: eventId + side,
      consumes: null,
    });
    raise(g);
    if (sign > 0) heard(g, { ...x, item }, docNo);
  }
}
// The value that Finance takes off slow stock, and the part that comes back when
// the stock leaves. It stands on its own line: the gate does not count it.
for (const name of [
  "inv.value_reduction.posted",
  "inv.value_reduction.released",
]) {
  eventTypes.define(name, { module: "inv", fields: ["projectId", "docNo"] });
  on(name, bookReduction);
}
function bookReduction(p, actor, deps) {
  // A write-off took only the rest as its loss, so the budget has it already.
  if (p.inLoss) return;
  const s = store(deps, actor),
    g = { s, actor, deps, projectId: p.projectId };
  check(
    valid(p.projectId) &&
      p.projectId !== "all" &&
      valid(p.docNo) &&
      can(actor, "ui.home.view", { projectId: p.projectId }),
    403,
    "Project denied",
  );
  for (const l of p.lines ?? []) {
    const { eventId, wbsCode, costCode, amountPaise, item } = l;
    check(
      [eventId, wbsCode, costCode].every(valid) &&
        Number.isSafeInteger(amountPaise),
      422,
      "Check cost event",
    );
    if (
      s.one(
        "SELECT 1 FROM bud_cost_entries WHERE company_id=? AND event_id=?",
        s.c,
        eventId,
      )
    )
      continue;
    s.save("bud_cost_entries", {
      project_id: p.projectId,
      wbs_code: wbsCode,
      cost_code: costCode,
      cost_head: availability(g, { wbsCode, costCode, item }).head || null,
      item,
      vendor: null,
      doc_no: p.docNo,
      line_ref: l.budgetLine ?? null,
      quantity_milli: 0,
      amount_paise: amountPaise,
      kind: reduced,
      event_id: eventId,
      consumes: null,
    });
  }
}
// An approved order took an indent, or part of it: that much of the indent's
// commitment ends, so the ledger never counts both.
eventTypes.define("proc.pr.consumed", {
  module: "proc",
  fields: ["projectId", "docNo"],
});
on("proc.pr.consumed", (p, actor, deps) => {
  const { projectId, docNo, eventId, consumes } = p;
  check(
    valid(docNo) && can(actor, "ui.home.view", { projectId }),
    403,
    "Project denied",
  );
  // Without the commitment it names, the event releases nothing.
  if (!consumes) return;
  check(
    valid(eventId) &&
      Number.isSafeInteger(p.amountPaise) &&
      Number.isSafeInteger(p.quantityMilli),
    422,
    "Check cost event",
  );
  release(deps, actor, p);
});
// Takes from an open commitment, or puts back what was taken before (below
// zero). `grow` lets an amended order go beyond its first amount.
function release(deps, actor, p, grow = false, kind = released) {
  const { projectId, docNo, eventId, consumes } = p,
    s = store(deps, actor),
    g = { s, actor, deps, projectId },
    prior = s.one(
      "SELECT * FROM bud_cost_entries WHERE company_id=? AND event_id=?",
      s.c,
      eventId,
    );
  if (prior) {
    check(
      prior.consumes === consumes &&
        prior.amount_paise === p.amountPaise &&
        prior.quantity_milli === p.quantityMilli,
      409,
      "Event changed",
    );
    return;
  }
  const parent = entries(g).find((r) => r.event_id === consumes);
  check(
    parent?.kind === (kind === released ? "COMMITTED" : "ACTUAL") &&
      parent.open >= p.amountPaise &&
      parent.openQty >= p.quantityMilli &&
      (grow ||
        (parent.open - p.amountPaise <= parent.amount_paise &&
          parent.openQty - p.quantityMilli <= parent.quantity_milli)),
    409,
    "Invalid consumption",
  );
  s.save("bud_cost_entries", {
    project_id: projectId,
    wbs_code: parent.wbs_code,
    cost_code: parent.cost_code,
    cost_head: parent.cost_head,
    item: parent.item,
    doc_no: docNo,
    line_ref: parent.line_ref,
    quantity_milli: p.quantityMilli,
    amount_paise: p.amountPaise,
    kind,
    event_id: eventId,
    consumes,
  });
}
// Material that came before its order is booked again, now on the order.
eventTypes.define("inv.grn.order_linked", {
  module: "inv",
  fields: ["projectId", "linkId", "docNo"],
});
on("inv.grn.order_linked", (p, actor, deps) => {
  if (p.eventId) commitment(p, actor, deps, "OTHER", "inv.grn.order_linked");
});
// Takes the provisional value of received material out of the actual cost. With
// `order` it also gives the commitment of the order back: a wrong link undone.
eventTypes.define("inv.grn.value_replaced", {
  module: "inv",
  fields: ["projectId", "docNo", "eventId", "consumes"],
});
on("inv.grn.value_replaced", (p, actor, deps) => {
  check(
    [p.docNo, p.eventId, p.consumes].every(valid) &&
      can(actor, "ui.home.view", { projectId: p.projectId }),
    403,
    "Project denied",
  );
  check(
    number(p.amountPaise) && number(p.quantityMilli),
    422,
    "Check cost event",
  );
  release(deps, actor, p, false, replaced);
  if (p.order)
    release(deps, actor, {
      ...p,
      eventId: p.eventId + ":order",
      consumes: p.order,
      amountPaise: -p.amountPaise,
      quantityMilli: -p.quantityMilli,
    });
});
// An amendment moves the commitment of its line by the difference, and its new
// line begins one. A short close and a cancellation end what is still open.
for (const name of ["proc.po.amended", "proc.po.closed", "proc.po.cancelled","ctr.workorder.amended","ctr.workorder.closed","ctr.workorder.cancelled"]) {
  const work=name.startsWith("ctr.");
  eventTypes.define(name, { module: work?"ctr":"proc", fields: ["projectId", "docNo"] });
  on(name, (p, actor, deps) => {
    const { projectId, amountPaise = 0, quantityMilli = 0 } = p;
    check(
      valid(p.docNo) && can(actor, "ui.home.view", { projectId }),
      403,
      "Project denied",
    );
    // Without a line of the ledger the event moves nothing.
    if (!p.eventId) return;
    const amended = name.endsWith(".amended");
    check(
      valid(p.eventId) &&
        Number.isSafeInteger(amountPaise) &&
        Number.isSafeInteger(quantityMilli) &&
        (amended || (amountPaise >= 0 && quantityMilli >= 0)),
      422,
      "Check cost event",
    );
    if (amended && !p.consumes) return commitment(p, actor, deps, work?"WO":"PO", name);
    const sign = amended ? -1 : 1;
    release(
      deps,
      actor,
      {
        ...p,
        amountPaise: sign * amountPaise,
        quantityMilli: sign * quantityMilli,
      },
      amended,
    );
    const g = { s: store(deps, actor), actor, deps, projectId };
    raise(g);
    // An order that grew may take its line to the next level.
    const line =
      amended &&
      amountPaise > 0 &&
      g.s.one(
        "SELECT wbs_code,cost_code,item FROM bud_cost_entries WHERE company_id=? AND event_id=?",
        g.s.c,
        p.consumes,
      );
    if (line)
      heard(
        g,
        { wbsCode: line.wbs_code, costCode: line.cost_code, item: line.item },
        p.docNo,
      );
  });
}
