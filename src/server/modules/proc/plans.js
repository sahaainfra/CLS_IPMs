import { can } from "../../platform/authz/index.js";
import { on } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { materialQuantities } from "../bud/ledger.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { approvedMaterials } from "../plan/material.js";
import { offset, store, today } from "../updates/store.js";
import {
  indentCreate,
  indentFlag as flag,
  leadDefaults,
  orderStates,
  planEdit,
  planLineStates,
  planType,
  plansPath,
  planView,
} from "../../../shared/procurement.js";
import { askOpenRevisions } from "./orderRevisions.js";
import { cardLink, cardScope, gateOfLines } from "./cards.js";
import { askOpenIndents, askOpenOrders, gateOf } from "./gate.js";
import {
  budgetInForce,
  budgetLine,
  chooseProject,
  nextNumber,
  procScope,
  protocolOf,
} from "./service.js";
const monthPattern = /^\d{4}-(0[1-9]|1[012])$/;
// Lines a buyer adds: what is bought, hired or ordered as a service.
const bought = [
  "MATERIAL",
  "PLANT_CONCRETE",
  "EQUIPMENT",
  "TRANSPORT",
  "OTHER",
];
export const editable = ["DRAFT", "RETURNED"];
const of = (g, table, where = "", ...values) =>
  g.s.all(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND project_id=? AND deleted_at IS NULL" +
      where,
    g.s.c,
    g.projectId,
    ...values,
  );
const linesOf = (g, planId) =>
  of(
    g,
    "proc_purchase_plan_lines",
    " AND plan_id=? ORDER BY created_at,rowid",
    planId,
  );
const itemByName = (g, name) =>
  g.s.one(
    "SELECT * FROM mdm_items WHERE company_id=? AND project_id=? AND name=? COLLATE NOCASE AND in_use=1 AND deleted_at IS NULL ORDER BY code LIMIT 1",
    g.s.c,
    g.projectId,
    name,
  );
const nameOf = (g, l) =>
  (l.item_id && g.s.find("mdm_items", l.item_id)?.name) || l.description;
const inBudget = (lines, l, name) =>
  budgetLine(lines, l.wbs_code, { id: l.item_id ?? "-", name });
// The days of the item, or of its category. Null while nobody has set them.
export function leadDays(g, itemId, category) {
  const days = (column, value) =>
    value &&
    g.s.one(
      `SELECT days FROM proc_lead_days WHERE company_id=? AND ${column}=? AND deleted_at IS NULL`,
      g.s.c,
      value,
    );
  const own =
    itemId &&
    g.s.one(
      "SELECT c.code FROM mdm_item_specs x JOIN mdm_catalog c ON c.id=x.category_id WHERE x.company_id=? AND x.item_id=? AND x.deleted_at IS NULL",
      g.s.c,
      itemId,
    )?.code;
  return (
    (
      days("item_id", itemId) ||
      days("category_code", category) ||
      days("category_code", own)
    )?.days ?? null
  );
}
function ensureLeadDays(g) {
  for (const [category_code, days] of Object.entries(leadDefaults))
    if (
      !g.s.one(
        "SELECT 1 FROM proc_lead_days WHERE company_id=? AND category_code=?",
        g.s.c,
        category_code,
      )
    )
      g.s.save("proc_lead_days", { category_code, days });
}
const orderDate = (needBy, days) =>
  days === null ? null : offset(needBy, -days);
// The lines asked for from this plan line, without those that were refused.
const indentsOf = (g, planLineId) =>
  g.s.all(
    `SELECT l.*,i.reference FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id
     WHERE l.company_id=? AND l.plan_line_id=? AND l.deleted_at IS NULL AND i.deleted_at IS NULL AND i.state NOT IN ('REJECTED','WITHDRAWN')
     ORDER BY i.reference`,
    g.s.c,
    planLineId,
  );
// The budget's answer for every line that has no order. Lines of one plan share what the budget has left, in their order.
function assess(g, plan) {
  const { lines: budget } = budgetInForce(g),
    taken = new Map(),
    out = [];
  for (const line of linesOf(g, plan.id)) {
    if (line.order_id) continue;
    // Once it is asked for, the line shows what its indents say.
    const indents = line.indent_id ? indentsOf(g, line.id) : [];
    if (indents.length) {
      const stopped = indents.find((l) => l.gate_result === "Blocked"),
        told = stopped ?? indents[0];
      out.push({
        line,
        now: { id: told.budget_line_id, cost_code: told.cost_code },
        answer: {
          result: told.gate_result,
          words: told.gate_words,
          revision:
            stopped &&
            gateOf(g, {
              wbsCode: stopped.wbs_code,
              item: stopped.description,
              unit: stopped.unit,
              quantityMilli: stopped.quantity_milli,
              amountPaise: stopped.amount_paise,
            }).revision,
        },
        state: indents.some((l) => !l.item_id)
          ? "WAITING_ITEM_CODE"
          : !stopped
            ? "INDENTED"
            : stopped.budget_line_id
              ? "BLOCKED"
              : "NOT_IN_BUDGET",
      });
      continue;
    }
    const name = nameOf(g, line),
      now = inBudget(budget, line, name),
      item = now?.resource ?? name,
      amountPaise = Math.round(
        (line.quantity_milli * (now?.rate_paise ?? 0)) / 1000,
      ),
      key = line.wbs_code + "\n" + item.toLowerCase(),
      before = taken.get(key) ?? { milli: 0, paise: 0 };
    // Without an item code nothing can be ordered, so the budget waits too.
    const answer =
      line.item_id &&
      gateOf(
        g,
        {
          wbsCode: line.wbs_code,
          item,
          unit: line.unit,
          quantityMilli: line.quantity_milli,
          amountPaise,
        },
        { before },
      );
    if (answer && !answer.blocked)
      taken.set(key, {
        milli: before.milli + line.quantity_milli,
        paise: before.paise + amountPaise,
      });
    out.push({
      line,
      now,
      answer,
      state: !answer
        ? "WAITING_ITEM_CODE"
        : !answer.blocked
          ? "TO_INDENT"
          : answer.found
            ? "BLOCKED"
            : "NOT_IN_BUDGET",
    });
  }
  return out;
}
// Asks the budget again and keeps what changed.
function regate(g, plan) {
  for (const { line, now, answer, state } of assess(g, plan)) {
    const next = {
      state,
      gate_result: answer?.result ?? null,
      gate_words: answer?.words ?? null,
      budget_line_id: now?.id ?? null,
      cost_code: now?.cost_code ?? null,
    };
    if (Object.entries(next).some(([k, v]) => line[k] !== v))
      g.s.save("proc_purchase_plan_lines", next, line);
  }
}
// After an approved budget revision or material plan, or a change of an indent,
// everything that is not ordered yet asks the budget again.
export function regateProject(g) {
  askOpenIndents(g);
  askOpenOrders(g);
  askOpenRevisions(g);
  for (const plan of of(
    g,
    "proc_purchase_plans",
    " AND state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED')",
  ))
    regate(g, plan);
}
for (const name of [
  "core.revision.approved",
  "workflow.PLAN_MATERIAL.approved",
  "workflow.PROC_INDENT.approved",
  "workflow.PROC_ORDER.approved",
  "workflow.PROC_RELEASE.approved",
  "workflow.PROC_ORDER_REV.approved",
])
  on(name, (payload, actor, deps, instance) => {
    const projectId = instance?.project_id ?? payload.projectId;
    if (
      (name === "core.revision.approved" &&
        payload.entityType !== "bud.budget") ||
      !isEnabled(deps.db, flag, deps.config.mode, actor.companyId)
    )
      return;
    regateProject({ deps, actor, s: store(deps, actor), projectId });
  });
function writeLine(g, plan, input, old = null) {
  const { lines: budget } = budgetInForce(g);
  check(
    Number.isSafeInteger(input.quantity_milli) && input.quantity_milli > 0,
    422,
    "Enter a quantity",
  );
  check(date(input.need_by), 422, "Choose the need-by date");
  check(
    input.note == null ||
      (typeof input.note === "string" && input.note.length <= 500),
    422,
    "Shorten the note",
  );
  check(
    !input.category_code ||
      g.s.one(
        "SELECT 1 FROM mdm_catalog WHERE company_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL AND code=?",
        g.s.c,
        input.category_code,
      ),
    422,
    "Choose an item category",
  );
  const now = inBudget(budget, input, nameOf(g, input));
  check(!now || now.unit === input.unit, 422, "Use the budget unit");
  const days = leadDays(g, input.item_id, input.category_code);
  return g.s.save(
    "proc_purchase_plan_lines",
    {
      ...input,
      project_id: g.projectId,
      plan_id: plan.id,
      lead_days: days ?? 0,
      order_by: orderDate(input.need_by, days),
    },
    old,
  );
}
const known = (projectId) =>
  check(valid(projectId) && projectId !== "all", 422, "Choose one project");
export function generatePlan(deps, actor, b, key) {
  known(b?.projectId);
  const g = procScope(deps, actor, b.projectId, planEdit, flag);
  check(monthPattern.test(b.month ?? ""), 422, "Choose a month");
  check(
    b.empty === undefined || typeof b.empty === "boolean",
    422,
    "Check the request",
  );
  check(
    !of(
      g,
      "proc_purchase_plans",
      " AND month=? AND state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED')",
      b.month,
    ).length,
    409,
    "This month already has a purchase plan",
  );
  const material = b.empty ? null : approvedMaterials(g, b.month);
  check(b.empty || material, 422, "No approved material plan for this month");
  ensureLeadDays(g);
  const { budget, lines } = budgetInForce(g);
  const id = g.s.save("proc_purchase_plans", {
    project_id: g.projectId,
    reference: nextNumber(g, "PPL", key),
    month: b.month,
    material_plan_id: material?.id ?? null,
    budget_id: budget?.id ?? null,
    state: "DRAFT",
  });
  const plan = g.s.find("proc_purchase_plans", id);
  for (const m of material?.lines ?? []) {
    const line = budgetLine(lines, m.wbsCode, { id: "-", name: m.item }),
      item =
        (line?.item_id && g.s.find("mdm_items", line.item_id)) ||
        itemByName(g, m.item);
    writeLine(g, plan, {
      wbs_code: m.wbsCode,
      item_id: item?.id ?? null,
      description: m.item,
      quantity_milli: m.quantityMilli,
      unit: m.unit,
      need_by: m.needBy,
      category_code: null,
      note: null,
    });
  }
  regate(g, plan);
  return onePlan(deps, actor, id);
}
// A plan with the right asked for. Another project's plan answers 403.
function planScope(deps, actor, id, right) {
  check(actor?.userId, 401, "Sign in required");
  const plan = store(deps, actor).one(
    "SELECT * FROM proc_purchase_plans WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(plan, 404, "Purchase plan unavailable");
  return { g: procScope(deps, actor, plan.project_id, right, flag), plan };
}
const editing = (plan) =>
  check(
    editable.includes(plan.state),
    409,
    "Only a draft or a plan sent back can be changed",
  );
export function addLine(deps, actor, id, b) {
  const { g, plan } = planScope(deps, actor, id, planEdit);
  editing(plan);
  check(b && valid(b.wbsCode), 422, "Choose a WBS code");
  check(
    g.s.one(
      "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
      b.wbsCode,
    ),
    422,
    "Choose a WBS code of this project",
  );
  check(
    b.itemCode ? valid(b.itemCode) : valid(b.description),
    422,
    "Choose an item or describe it",
  );
  const item = b.itemCode
    ? g.s.one(
        "SELECT i.*,p.unit FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.project_id=? AND i.code=? COLLATE NOCASE AND i.in_use=1 AND i.deleted_at IS NULL",
        g.s.c,
        g.projectId,
        b.itemCode.trim(),
      )
    : null;
  check(!b.itemCode || item, 422, "The item code is not in this project");
  const now = budgetLine(budgetInForce(g).lines, b.wbsCode, {
    id: item?.id ?? "-",
    name: item?.name ?? b.description,
  });
  const unit = now?.unit ?? (b.unit || item?.unit);
  check(valid(unit) && unit.length <= 20, 422, "Enter the unit");
  ensureLeadDays(g);
  writeLine(g, plan, {
    wbs_code: b.wbsCode,
    item_id: item?.id ?? null,
    description: b.description?.trim() || now?.resource || item.name,
    quantity_milli: b.quantityMilli,
    unit,
    need_by: b.needBy,
    category_code: b.category || null,
    note: b.note?.trim() || null,
  });
  regate(g, plan);
  return onePlan(deps, actor, plan.id);
}
function planLine(g, plan, lineId) {
  const line = g.s.find("proc_purchase_plan_lines", String(lineId));
  check(line?.plan_id === plan.id, 404, "Line unavailable");
  return line;
}
export function changeLine(deps, actor, id, lineId, b) {
  const { g, plan } = planScope(deps, actor, id, planEdit);
  editing(plan);
  const line = planLine(g, plan, lineId);
  check(b?.version === line.version, 409, "Record changed");
  check(!line.indent_id && !line.order_id, 409, "This line has an indent");
  if (b.removed === true)
    g.s.save(
      "proc_purchase_plan_lines",
      { deleted_at: new Date(g.deps.clock?.() ?? Date.now()).toISOString() },
      line,
    );
  else
    writeLine(
      g,
      plan,
      {
        wbs_code: line.wbs_code,
        item_id: line.item_id,
        description: line.description,
        unit: line.unit,
        quantity_milli: b.quantityMilli ?? line.quantity_milli,
        need_by: b.needBy ?? line.need_by,
        category_code: b.category ?? line.category_code,
        note: b.note === undefined ? line.note : b.note?.trim() || null,
      },
      line,
    );
  regate(g, plan);
  return onePlan(deps, actor, plan.id);
}
export function submitPlan(deps, actor, id, key) {
  const { g, plan } = planScope(deps, actor, id, planEdit);
  check(plan.state === "DRAFT", 409, "Only a draft can be submitted");
  check(linesOf(g, plan.id).length, 422, "Add a line first");
  regate(g, plan);
  g.s.save("proc_purchase_plans", { state: "SUBMITTED" }, plan);
  workflow(deps).submit(
    actor,
    {
      docType: planType,
      docId: plan.id,
      docNo: plan.reference,
      projectId: plan.project_id,
      // A plan commits nothing, so the money step is left out.
      amount: 0,
    },
    key,
  );
  return onePlan(deps, actor, plan.id);
}
const summary = (g, plan) => {
  const lines = linesOf(g, plan.id),
    count = (...states) => lines.filter((l) => states.includes(l.state)).length;
  const protocol = protocolOf(g, planType, plan);
  return {
    id: plan.id,
    reference: plan.reference,
    project: plan.project_id,
    month: plan.month,
    state: plan.state,
    label: orderStates[plan.state],
    version: plan.version,
    lines: lines.length,
    toIndent: count("TO_INDENT"),
    blocked: count("BLOCKED", "NOT_IN_BUDGET"),
    ordered: count("ORDERED"),
    waitingWith: protocol?.waitingWith?.names ?? [],
  };
};
export function listPlans(deps, actor, { projectId = "all", month } = {}) {
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, planView);
  const chosen = projects.filter(
    (p) => projectId === "all" || p.code === projectId,
  );
  check(chosen.length, 403, "Procurement access denied");
  check(!month || monthPattern.test(month), 422, "Choose a month");
  const scopes = chosen.map((p) =>
    procScope(deps, actor, p.code, planView, flag),
  );
  return {
    projects,
    canEdit: chosen
      .filter((p) => can(actor, planEdit, { projectId: p.code }))
      .map((p) => p.code),
    rows: scopes
      .flatMap((g) =>
        of(
          g,
          "proc_purchase_plans",
          month ? " AND month=?" : "",
          ...(month ? [month] : []),
        ).map((p) => summary(g, p)),
      )
      .sort(
        (a, b) =>
          b.month.localeCompare(a.month) ||
          b.reference.localeCompare(a.reference),
      ),
  };
}
export function onePlan(deps, actor, id) {
  const { g, plan } = planScope(deps, actor, id, planView),
    day = today(deps),
    { budget, lines: budgetLines } = budgetInForce(g),
    quantities = new Map(materialQuantities(g).rows.map((r) => [r.id, r]));
  const edit = can(actor, planEdit, { projectId: g.projectId }),
    answers = new Map(
      assess(g, plan).map(({ line, answer }) => [line.id, answer]),
    );
  const reference = (table, key) => key && g.s.find(table, key)?.reference;
  return {
    ...summary(g, plan),
    budget: budget && budget.reference + " · Rev " + budget.revision,
    materialPlan:
      reference("plan_material_plans", plan.material_plan_id) || null,
    canEdit: edit && editable.includes(plan.state),
    canSubmit: edit && plan.state === "DRAFT",
    canIndent:
      ["SUBMITTED", "APPROVED"].includes(plan.state) &&
      can(actor, indentCreate, { projectId: g.projectId }),
    lines: linesOf(g, plan.id).map((l) => {
      const item = l.item_id && g.s.find("mdm_items", l.item_id),
        stopped = ["BLOCKED", "NOT_IN_BUDGET"].includes(l.state),
        waiting = !["INDENTED", "ORDERED"].includes(l.state);
      const now = quantities.get(l.budget_line_id);
      return {
        id: l.id,
        version: l.version,
        wbsCode: l.wbs_code,
        itemCode: item?.code ?? null,
        item: l.description,
        budgetLineId: l.budget_line_id,
        leftMilli: now?.leftMilli ?? null,
        quantityMilli: l.quantity_milli,
        unit: l.unit,
        needBy: l.need_by,
        leadDays: l.order_by ? l.lead_days : null,
        orderBy: l.order_by,
        orderWord:
          !waiting || !l.order_by || l.order_by > day
            ? null
            : l.order_by === day
              ? "Order today"
              : "Late to order",
        category: l.category_code,
        note: l.note,
        gateResult: l.gate_result,
        gateWords: l.gate_words,
        state: l.state,
        label: planLineStates[l.state],
        indents: indentsOf(g, l.id).map((i) => ({
          id: i.indent_id,
          reference: i.reference,
          quantityMilli: i.quantity_milli,
        })),
        orderId: l.order_id,
        order: reference("proc_orders", l.order_id) || null,
        revision: stopped ? (answers.get(l.id)?.revision ?? null) : null,
      };
    }),
    options:
      edit && editable.includes(plan.state)
        ? {
            lines: budgetLines
              .filter((l) => bought.includes(l.category) && l.wbs_code)
              .map((l) => ({
                id: l.id,
                wbsCode: l.wbs_code,
                item: l.resource,
                unit: l.unit,
                itemCode:
                  (l.item_id && g.s.find("mdm_items", l.item_id)?.code) || null,
              })),
            categories: g.s.all(
              "SELECT DISTINCT code,name FROM mdm_catalog WHERE company_id=? AND page='categories' AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
              g.s.c,
            ),
          }
        : null,
  };
}
export const planResolver = (deps) => ({
  chain: planType,
  // Nothing is committed by a plan, so its card has no amount.
  card(d) {
    const g = cardScope(deps, d),
      lines = linesOf(g, d.doc_id);
    return {
      items: lines.map((l) => nameOf(g, l)),
      ...gateOfLines(lines),
      link: cardLink(plansPath, d),
    };
  },
  withdrawReturned: true,
  canView: (a, id, projectId) =>
    store(deps, a).find("proc_purchase_plans", id)?.project_id === projectId &&
    isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
    can(a, planView, { projectId }),
  onDecision(actor, d) {
    const s = store(deps, actor),
      plan = s.find("proc_purchase_plans", d.doc_id);
    if (plan.state !== d.status)
      s.save("proc_purchase_plans", { state: d.status }, plan);
  },
});
