import { check, valid } from "../eng/validators.js";
import { current, effective, documents } from "../bud/service.js";
import { entries, gate } from "../bud/ledger.js";
import { workflow } from "../../platform/workflow/service.js";
import { scope, rows } from "./service.js";
import { can } from "../../platform/authz/index.js";
import { store } from "../updates/store.js";
import { planLineStates } from "../../../shared/procurement.js";
const monthPattern = /^\d{4}-(0[1-9]|1[012])$/;
const nextMonth = (m) =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 1)).toISOString().slice(0, 7);
function prices(g) {
  const budget = current(g),
    lines = budget ? effective(g, budget) : [];
  return { budget, lines };
}
const budgetLine = (lines, wbsCode, item) =>
  lines.find(
    (l) =>
      l.wbs_code === wbsCode &&
      [l.resource, l.item_id].some(
        (v) => v && v.toLowerCase() === item.toLowerCase(),
      ),
  );
// The orders placed before the ERP, now that the ledger holds them.
const openings = (g) =>
  g.s.all(
    `SELECT l.id,l.wbs_code,l.quantity_milli,l.taxable_paise,i.name,i.id AS item_id FROM proc_order_lines l
     JOIN proc_orders o ON o.id=l.order_id JOIN mdm_items i ON i.id=l.item_id
     WHERE l.company_id=? AND l.project_id=? AND o.type='OPENING' AND l.event_id IS NOT NULL AND l.deleted_at IS NULL AND o.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
  );
// A programme kept a quantity aside for these orders. The ledger counts it
// once they are imported, so only the rest stays aside.
export function setAside(g, r) {
  if (!r.reservedMilli) return r;
  const orders = openings(g).filter(
      (l) =>
        l.wbs_code === r.wbsCode &&
        [l.name, l.item_id].some(
          (v) => v.toLowerCase() === r.item.toLowerCase(),
        ),
    ),
    sum = (key) => orders.reduce((n, l) => n + l[key], 0),
    covered = Math.min(r.reservedMilli, sum("quantity_milli"));
  return covered
    ? {
        ...r,
        reservedMilli: r.reservedMilli - covered,
        coveredPaise: sum("taxable_paise"),
      }
    : r;
}
// What the sent and approved plans of each month take from the budget. The
// budget gate knows orders and costs only, so an approved plan is counted here
// until its orders reach the ledger. An order posted after the approval uses up
// the earliest approved month first and is then counted by the gate alone.
function planned(g, scheduleId, lines) {
  const key = (wbsCode, item) =>
    JSON.stringify([
      wbsCode,
      budgetLine(lines, wbsCode, item)?.id || item.toLowerCase(),
    ]);
  const months = new Map();
  for (const p of rows(g, "material_plans").filter((p) =>
    ["APPROVED", "SUBMITTED"].includes(p.state),
  )) {
    // A newer schedule may plan a month again. Count one plan for each month.
    const rank = (x) => [
      +(x.state === "APPROVED"),
      +(x.schedule_id === scheduleId),
      x.updated_at,
    ];
    const old = months.get(p.month),
      i = old ? rank(p).findIndex((v, n) => v !== rank(old)[n]) : 0;
    if (!old || (i >= 0 && rank(p)[i] > rank(old)[i])) months.set(p.month, p);
  }
  const plans = new Map([...months.values()].map((p) => [p.id, p]));
  const list = rows(g, "material_lines")
    .filter((l) => plans.has(l.plan_id))
    .map((l) => {
      const p = plans.get(l.plan_id);
      return {
        month: p.month,
        approved: p.state === "APPROVED",
        at: p.updated_at,
        key: key(l.wbs_code, l.item),
        unit: l.unit,
        quantity: l.quantity_milli,
        amount: l.amount_paise,
        open: l.quantity_milli,
      };
    })
    .sort((a, b) => a.month.localeCompare(b.month));
  if (list.some((l) => l.approved)) {
    const before = new Set(openings(g).map((l) => l.id));
    for (const e of entries(g)) {
      // An order placed before the ERP is not an order of these plans.
      if (before.has(e.event_id)) continue;
      // A cost against an order moves the same quantity. It adds nothing new.
      if (e.consumes || !e.item || !e.quantity_milli) continue;
      const code = key(e.wbs_code, e.item);
      let left = e.quantity_milli;
      for (const l of list)
        if (l.approved && l.key === code && l.at <= e.created_at) {
          const used = Math.min(left, l.open);
          l.open -= used;
          left -= used;
        }
    }
  }
  return (r, months) => {
    const others = list.filter(
      (l) =>
        l.key === key(r.wbsCode, r.item) &&
        l.unit === r.unit &&
        !months.includes(l.month),
    );
    const sum = (approved, value) =>
      others
        .filter((l) => l.approved === approved)
        .reduce((n, l) => n + value(l), 0);
    return {
      plannedMilli: sum(true, (l) => l.open),
      plannedPaise: sum(true, (l) =>
        Math.round((l.amount * l.open) / l.quantity),
      ),
      waitingMilli: sum(false, (l) => l.quantity),
    };
  };
}
const none = { plannedMilli: 0, plannedPaise: 0, waitingMilli: 0 };
function price(g, asked, lines, record, others = none) {
  const { coveredPaise, ...r } = setAside(g, asked);
  const line = budgetLine(lines, r.wbsCode, r.item);
  const rate = line?.rate_paise || 0;
  check(
    Number.isSafeInteger(r.quantityMilli * rate) &&
      Number.isSafeInteger(r.quantityMilli + r.reservedMilli),
    422,
    "Resource amount out of range",
  );
  check(!line || line.unit === r.unit, 422, "Use the budget unit");
  const amountPaise = Math.round((r.quantityMilli * rate) / 1000);
  const result = gate(
    g,
    {
      stage: "PLAN",
      item: r.item,
      wbsCode: r.wbsCode,
      quantityMilli: r.quantityMilli + r.reservedMilli + others.plannedMilli,
      amountPaise: amountPaise + others.plannedPaise,
    },
    false,
    record,
  );
  result.quantityLeft -= r.reservedMilli + others.plannedMilli;
  result.balance -= others.plannedPaise;
  result.requestedQty = r.quantityMilli;
  result.amountPaise = amountPaise;
  Object.assign(result, others);
  return { ...r, rate, amountPaise, gate: result };
}
export function resource(g, id, b, seed = false) {
  const a = g.s.find("plan_activities", id);
  check(
    a && a.project_id === g.projectId && !a.milestone,
    422,
    "Choose a task",
  );
  const resources = rows(g, "resources");
  const existing = resources.filter((r) => r.activity_id === id);
  if (!b)
    return existing.map((r) => ({ ...r, gate: JSON.parse(r.gate_detail) }));
  const { kind, item, quantityMilli, unit, deliveryMonth } = b;
  check(
    ["Material", "Plant", "Labour"].includes(kind) &&
      valid(item) &&
      valid(unit) &&
      Number.isSafeInteger(quantityMilli) &&
      quantityMilli > 0 &&
      (!deliveryMonth || monthPattern.test(deliveryMonth)),
    422,
    "Check resource and quantity",
  );
  const schedule = g.s.find("plan_documents", a.schedule_id);
  check(
    seed ||
      schedule.state === "APPROVED" ||
      (["DRAFT", "RETURNED"].includes(schedule.state) &&
        schedule.created_by === g.s.me),
    403,
    "Choose an approved schedule or your own draft",
  );
  const old = existing.find((r) => r.item === item && r.kind === kind);
  const reservedMilli = seed ? b.reservedMilli || 0 : old?.reserved_milli || 0;
  const budget = prices(g).lines,
    request = {
      kind,
      item,
      quantityMilli,
      unit,
      wbsCode: a.wbs_code,
      reservedMilli,
    };
  // The months this task delivers in already hold its own quantity.
  const months = [];
  if (deliveryMonth) months.push(deliveryMonth);
  else
    for (
      let m = a.starts.slice(0, 7);
      m <= a.finish.slice(0, 7);
      m = nextMonth(m)
    )
      months.push(m);
  const others =
    kind === "Material" && !seed
      ? planned(g, a.schedule_id, budget)(request, months)
      : none;
  const line = price(g, request, budget, !seed && !b.preview, others);
  if (kind === "Material" && !seed) {
    const tasks = new Map(
      rows(g, "activities")
        .filter(
          (x) => x.schedule_id === a.schedule_id && x.wbs_code === a.wbs_code,
        )
        .map((x) => [x.id, x]),
    );
    const month = deliveryMonth || a.starts.slice(0, 7);
    const peers = resources.filter(
      (r) =>
        r.id !== old?.id &&
        r.kind === kind &&
        r.item === item &&
        tasks.has(r.activity_id) &&
        (r.delivery_month || tasks.get(r.activity_id).starts.slice(0, 7)) ===
          month,
    );
    if (peers.length)
      line.gate = price(
        g,
        {
          ...line,
          quantityMilli:
            quantityMilli + peers.reduce((n, r) => n + r.quantity_milli, 0),
          reservedMilli: Math.max(
            reservedMilli,
            ...peers.map((r) => r.reserved_milli),
          ),
        },
        budget,
        false,
        others,
      ).gate;
  }
  if (b.preview) return line;
  check(
    kind !== "Material" || !line.gate.blocked || b.draft === true,
    422,
    line.gate.result,
  );
  check(
    !rows(g, "material_plans").some(
      (p) =>
        p.schedule_id === a.schedule_id &&
        ["SUBMITTED", "APPROVED"].includes(p.state) &&
        [deliveryMonth || a.starts.slice(0, 7), old?.delivery_month].includes(
          p.month,
        ),
    ),
    409,
    "Monthly plan is locked",
  );
  const key = g.s.save(
    "plan_resources",
    {
      project_id: g.projectId,
      activity_id: id,
      item,
      kind,
      quantity_milli: quantityMilli,
      unit,
      delivery_month: deliveryMonth || null,
      reserved_milli: reservedMilli,
      gate_detail: JSON.stringify(line.gate),
    },
    old,
  );
  return { ...line, id: key };
}
export function loading(g, id, record = false) {
  const { lines, budget } = prices(g);
  const tasks = rows(g, "activities").filter(
    (a) => a.schedule_id === id && !a.milestone,
  );
  const byId = new Map(tasks.map((a) => [a.id, a])),
    groups = new Map();
  for (const r of rows(g, "resources")) {
    const a = byId.get(r.activity_id);
    if (!a) continue;
    const start = Date.parse(a.starts),
      end = Date.parse(a.finish) + 86400000;
    let allocated = 0;
    for (let t = start; t < end;) {
      const month = r.delivery_month || new Date(t).toISOString().slice(0, 7);
      const next = r.delivery_month
        ? end
        : Math.min(
            end,
            Date.UTC(
              new Date(t).getUTCFullYear(),
              new Date(t).getUTCMonth() + 1,
              1,
            ),
          );
      const key = JSON.stringify([month, a.wbs_code, r.kind, r.item, r.unit]);
      if (!groups.has(key))
        groups.set(key, {
          month,
          wbsCode: a.wbs_code,
          item: r.item,
          kind: r.kind,
          unit: r.unit,
          quantityMilli: 0,
          reservedMilli: 0,
          activities: [],
          ids: [],
        });
      const x = groups.get(key),
        cumulative = Math.round(
          r.quantity_milli * ((next - start) / (end - start)),
        );
      x.quantityMilli += cumulative - allocated;
      allocated = cumulative;
      x.reservedMilli = Math.max(x.reservedMilli, r.reserved_milli);
      x.activities.push(a.code);
      x.ids.push(a.id);
      t = next;
    }
  }
  const taken = planned(g, id, lines);
  const data = [...groups.values()]
    .filter((r) => r.quantityMilli)
    .map((r) =>
      price(
        g,
        r,
        lines,
        record && r.month === record,
        r.kind === "Material" ? taken(r, [r.month]) : none,
      ),
    );
  const phases = budget
    ? g.s.all(
        "SELECT month,cost_paise FROM bud_phases WHERE company_id=? AND project_id=? AND budget_id=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        budget.id,
      )
    : [];
  const months = [...new Set([...phases, ...data].map((r) => r.month))]
    .sort()
    .map((month) => ({
      month,
      amountPaise: data
        .filter((r) => r.month === month)
        .reduce((n, r) => n + r.amountPaise, 0),
      budgetPaise: phases.find((r) => r.month === month)?.cost_paise || 0,
    }));
  return {
    rows: data,
    months,
    budgetId: budget?.id,
    budgetRevision: budget?.revision,
    tasks: tasks.map(({ id, code, title, wbs_code }) => ({
      id,
      code,
      title,
      wbs_code,
    })),
    items: lines.map((l) => ({
      item: l.resource,
      unit: l.unit,
      wbsCode: l.wbs_code,
    })),
  };
}
// How far buying is with a material of a month, as its purchase plan has it.
const buying = (g, month) => {
  const lines = g.s.all(
    `SELECT l.wbs_code,l.description,l.state FROM proc_purchase_plan_lines l JOIN proc_purchase_plans p ON p.id=l.plan_id
     WHERE l.company_id=? AND l.project_id=? AND p.month=? AND l.deleted_at IS NULL AND p.deleted_at IS NULL AND p.state IN ('SUBMITTED','APPROVED')`,
    g.s.c,
    g.projectId,
    month,
  );
  return (r) =>
    planLineStates[
      lines.find(
        (l) =>
          l.wbs_code === r.wbsCode &&
          l.description.toLowerCase() === r.item.toLowerCase(),
      )?.state
    ] ?? null;
};
export function material(g, q, write = false) {
  const schedule = rows(g, "documents").find(
    (d) =>
      d.kind === "SCHEDULE" &&
      (q.scheduleId ? d.id === q.scheduleId : d.state === "APPROVED"),
  );
  check(schedule, 422, "Choose a schedule");
  const draftBudget = documents(g, "BUDGET").find(
    (d) =>
      d.state === "DRAFT" &&
      d.created_by === g.s.me &&
      can(g.actor, "bud.budget.edit", { projectId: g.projectId }),
  );
  const data = loading(g, schedule.id, write && q.month);
  if (!q.month && !write) return data;
  check(monthPattern.test(q.month), 422, "Choose month");
  const bought = buying(g, q.month);
  const list = data.rows.filter(
    (r) => r.month === q.month && r.kind === "Material",
  );
  const plans = rows(g, "material_plans").filter(
    (p) => p.month === q.month && p.schedule_id === schedule.id,
  );
  const f = workflow(g.deps);
  if (!write)
    return {
      ...data,
      draftBudget: draftBudget && {
        id: draftBudget.id,
        version: draftBudget.version,
      },
      scheduleId: schedule.id,
      project: g.projectId,
      rows: list.map((r) => ({ ...r, buying: bought(r) })),
      total: list.reduce((n, r) => n + r.amountPaise, 0),
      edit: can(g.actor, "plan.schedule.edit", { projectId: g.projectId }),
      plans: plans.map((p) => ({
        ...p,
        lines: rows(g, "material_lines").filter((l) => l.plan_id === p.id),
        protocol:
          p.state === "DRAFT"
            ? null
            : f.protocol(g.actor, { docType: "PLAN_MATERIAL", docId: p.id }),
      })),
    };
  const draft = q.draft === true;
  check(
    schedule.state === "APPROVED" && list.length,
    422,
    "Approved schedule and materials required",
  );
  check(
    draft || !list.some((r) => r.gate.blocked),
    422,
    list.find((r) => r.gate.blocked)?.gate.result,
  );
  check(
    !plans.some((p) => ["APPROVED", "SUBMITTED"].includes(p.state)),
    409,
    "Month already sent",
  );
  const reference =
    "MP/" + g.projectId + "/" + q.month + "/" + (plans.length + 1);
  const id = g.s.save("plan_material_plans", {
    project_id: g.projectId,
    month: q.month,
    schedule_id: schedule.id,
    schedule_revision: JSON.parse(schedule.payload).edition || schedule.version,
    budget_id: data.budgetId || null,
    budget_revision: data.budgetRevision ?? null,
    reference,
    state: "DRAFT",
  });
  for (const r of list.filter((r) => !r.gate.blocked))
    g.s.save("plan_material_lines", {
      project_id: g.projectId,
      plan_id: id,
      wbs_code: r.wbsCode,
      item: r.item,
      quantity_milli: r.quantityMilli,
      unit: r.unit,
      amount_paise: r.amountPaise,
      balance_paise: r.gate.balance,
      gate_detail: JSON.stringify(r.gate),
    });
  if (!draft)
    f.submit(
      g.actor,
      {
        docType: "PLAN_MATERIAL",
        docId: id,
        docNo: reference,
        projectId: g.projectId,
        amount: 0,
      },
      "submit-" + id,
    );
  return { id };
}
// The approved material plan of a month, with the first day each material is
// needed in it.
export function approvedMaterials(g, month) {
  const plan = rows(g, "material_plans")
    .filter((p) => p.month === month && p.state === "APPROVED")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (!plan) return null;
  const tasks = new Map(
      rows(g, "activities")
        .filter((a) => a.schedule_id === plan.schedule_id)
        .map((a) => [a.id, a]),
    ),
    needs = rows(g, "resources").filter(
      (r) => r.kind === "Material" && tasks.has(r.activity_id),
    );
  return {
    id: plan.id,
    reference: plan.reference,
    lines: rows(g, "material_lines")
      .filter((l) => l.plan_id === plan.id)
      .map((l) => {
        const days = needs
          .filter(
            (r) =>
              r.item === l.item &&
              tasks.get(r.activity_id).wbs_code === l.wbs_code,
          )
          .map((r) => tasks.get(r.activity_id))
          .filter((a) => a.finish >= month && a.starts.slice(0, 7) <= month)
          .map((a) => (a.starts < month ? month + "-01" : a.starts))
          .sort();
        return {
          wbsCode: l.wbs_code,
          item: l.item,
          quantityMilli: l.quantity_milli,
          unit: l.unit,
          needBy: days[0] ?? month + "-01",
        };
      }),
  };
}
export function materialResolver(deps) {
  function canView(a, id, p) {
    return (
      store(deps, a).find("plan_material_plans", id)?.project_id === p &&
      can(a, "plan.resource.view", { projectId: p }) &&
      can(a, "plan.schedule.view", { projectId: p })
    );
  }
  return {
    chain: "PLAN_LIGHT",
    canView,
    onDecision(a, d) {
      check(
        canView(a, d.doc_id, d.project_id),
        403,
        "Material plan access required",
      );
      const g = scope(deps, a, d.project_id),
        p = g.s.find("plan_material_plans", d.doc_id);
      if (d.status === "APPROVED") {
        const live = loading(g, p.schedule_id);
        const lines = rows(g, "material_lines").filter(
          (l) => l.plan_id === p.id,
        );
        const now = live.rows.filter(
          (r) => r.kind === "Material" && r.month === p.month,
        );
        const over = now.find((r) => r.gate.blocked);
        check(!over, 409, over?.gate.result);
        check(
          g.s.find("plan_documents", p.schedule_id).state === "APPROVED" &&
            live.budgetId === p.budget_id &&
            now.length === lines.length &&
            now.every((r) =>
              lines.some(
                (l) =>
                  l.wbs_code === r.wbsCode &&
                  l.item === r.item &&
                  l.quantity_milli === r.quantityMilli &&
                  l.amount_paise === r.amountPaise,
              ),
            ),
          409,
          "Schedule or budget changed",
        );
      }
      if (p.state !== d.status)
        g.s.save("plan_material_plans", { state: d.status }, p);
    },
  };
}
