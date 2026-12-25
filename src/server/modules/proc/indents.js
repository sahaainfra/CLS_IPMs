import { can } from "../../platform/authz/index.js";
import { emit, on } from "../../platform/events/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { requestName } from "../mdm/items.js";
import { store, today } from "../updates/store.js";
import { todayIST } from "../../../shared/today.js";
import {
  indentCreate,
  indentFlag as flag,
  indentStates,
  indentType,
  indentView,
  indentsPath,
  orderView,
  waitsForCode,
} from "../../../shared/procurement.js";
import { cardLink, cardScope, gateOfLines } from "./cards.js";
import { askIndent } from "./gate.js";
import { editable, regateProject } from "./plans.js";
import {
  budgetInForce,
  budgetLine,
  chooseProject,
  nextNumber,
  procScope,
  protocolOf,
} from "./service.js";
const whole = (n) => Number.isSafeInteger(n) && n > 0;
const linesOf = (g, id) =>
  g.s.all(
    "SELECT * FROM proc_indent_lines WHERE company_id=? AND indent_id=? AND deleted_at IS NULL ORDER BY created_at,rowid",
    g.s.c,
    id,
  );
const sum = (rows) => rows.reduce((n, l) => n + l.amount_paise, 0);
const stopped = (l) => l.gate_result === "Blocked";
// A person who does not see the orders, such as a site engineer, sees the
// indents they raised.
const ownOnly = (g) => !can(g.actor, orderView, { projectId: g.projectId });
const mayCreate = (g) => can(g.actor, indentCreate, { projectId: g.projectId });
// Items that a steward still checks: a request, or a row of the item register.
function requests(g) {
  return g.s
    .all(
      `SELECT c.id,c.code,c.name,s.steward_id AS steward FROM mdm_changes c JOIN mdm_item_specs s ON s.id=c.id
       WHERE c.company_id=? AND c.project_id=? AND c.page='items' AND c.source_id IS NULL AND c.state IN ('SUBMITTED','RETURNED') AND c.deleted_at IS NULL
       UNION ALL SELECT m.id,m.code,m.title,m.owner_id FROM mdm_work m JOIN wf_instances w ON w.company_id=m.company_id AND w.doc_type='MDM_WORK' AND w.doc_id=m.id
       WHERE m.company_id=? AND m.project_id=? AND m.kind='request' AND w.status IN ('SUBMITTED','RETURNED') AND m.deleted_at IS NULL`,
      g.s.c,
      g.projectId,
      g.s.c,
      g.projectId,
    )
    .map((r) => ({ ...r, name: requestName(r.name) }));
}
const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
// What the list shows: a draft says what keeps it from being sent.
function stateOf(indent, lines) {
  if (indent.state === "DRAFT")
    return lines.some((l) => !l.item_id)
      ? "ITEM_CODE"
      : lines.some(stopped)
        ? "BLOCKED"
        : "DRAFT";
  if (["APPROVED", "CLOSED"].includes(indent.state))
    return lines.every((l) => l.ordered_milli >= l.quantity_milli)
      ? "ORDERED"
      : "APPROVED";
  return indent.state;
}
function saveHead(g, b, old = null, key = undefined) {
  check(date(b?.needBy), 422, "Choose the need-by date");
  check(
    valid(b.purpose) && b.purpose.length <= 200,
    422,
    "Say what it is for, in 200 letters or less",
  );
  return g.s.save(
    "proc_indents",
    {
      need_by: b.needBy,
      purpose: b.purpose.trim(),
      ...(!old && {
        project_id: g.projectId,
        reference: nextNumber(g, "MR", key),
        raised_by: g.s.me,
        state: "DRAFT",
      }),
    },
    old,
  );
}
function saveLine(g, indentId, b, old = null) {
  check(
    b &&
      valid(b.wbsCode) &&
      g.s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        b.wbsCode,
      ),
    422,
    "Choose a WBS code of this project",
  );
  check(whole(b.quantityMilli), 422, "Enter a quantity");
  check(
    b.itemCode ? valid(b.itemCode) : valid(b.requestId),
    422,
    "Choose an item",
  );
  const item = b.itemCode
    ? g.s.one(
        "SELECT i.*,p.unit FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.project_id=? AND i.code=? COLLATE NOCASE AND i.in_use=1 AND i.deleted_at IS NULL",
        g.s.c,
        g.projectId,
        b.itemCode.trim(),
      )
    : null;
  check(!b.itemCode || item, 422, "The item is not in use in this project");
  const request = item ? null : requests(g).find((r) => r.id === b.requestId);
  check(item || request, 422, "The item request is closed");
  const name = item?.name ?? request.name,
    now = budgetLine(budgetInForce(g).lines, b.wbsCode, {
      id: item?.id ?? "-",
      name,
    }),
    unit = now?.unit ?? (b.unit || item?.unit);
  check(valid(unit) && unit.length <= 20, 422, "Enter the unit");
  check(!now || !b.unit || b.unit === now.unit, 422, "Use the budget unit");
  // The maker's own rate counts only where the budget has none.
  const rate = now ? 0 : (b.ratePaise ?? 0);
  check(Number.isSafeInteger(rate) && rate >= 0, 422, "Enter the rate");
  return g.s.save(
    "proc_indent_lines",
    {
      project_id: g.projectId,
      indent_id: indentId,
      wbs_code: b.wbsCode,
      item_id: item?.id ?? null,
      item_request_id: request?.id ?? null,
      description: now?.resource ?? name,
      quantity_milli: b.quantityMilli,
      unit,
      expected_rate_paise: rate,
      ...(!old && {
        plan_line_id: b.planLineId ?? null,
        split_from_id: b.splitFromId ?? null,
      }),
    },
    old,
  );
}
const lineList = (b) => {
  check(
    Array.isArray(b?.lines) && b.lines.length > 0 && b.lines.length <= 50,
    422,
    "Add a line",
  );
  return b.lines;
};
// Blank, with its lines, or from one line of a purchase plan.
export function createIndent(deps, actor, b, key) {
  if (b?.planLineId !== undefined) return fromPlanLine(deps, actor, b, key);
  const g = procScope(deps, actor, b?.projectId, indentCreate, flag),
    lines = lineList(b),
    id = saveHead(g, b, null, key);
  for (const {
    wbsCode,
    itemCode,
    requestId,
    quantityMilli,
    unit,
    ratePaise,
  } of lines)
    saveLine(g, id, {
      wbsCode,
      itemCode,
      requestId,
      quantityMilli,
      unit,
      ratePaise,
    });
  regateProject(g);
  return oneIndent(deps, actor, id);
}
function fromPlanLine(deps, actor, { planLineId, ratePaise }, key) {
  check(actor?.userId, 401, "Sign in required");
  const found = store(deps, actor).find(
    "proc_purchase_plan_lines",
    String(planLineId),
  );
  check(found, 404, "Line unavailable");
  const g = procScope(deps, actor, found.project_id, indentCreate, flag),
    plan = g.s.find("proc_purchase_plans", found.plan_id);
  check(
    ["SUBMITTED", "APPROVED"].includes(plan.state),
    409,
    "Submit the purchase plan first",
  );
  check(!found.indent_id && !found.order_id, 409, "This line has an indent");
  const item = found.item_id && g.s.find("mdm_items", found.item_id),
    request = requests(g).find((r) => same(r.name, found.description));
  check(item || request, 409, "Ask for the item code first");
  const id = saveHead(
    g,
    {
      needBy: found.need_by,
      purpose: found.description + " · " + plan.reference,
    },
    null,
    key,
  );
  saveLine(g, id, {
    wbsCode: found.wbs_code,
    itemCode: item?.code,
    requestId: request?.id,
    quantityMilli: found.quantity_milli,
    unit: found.unit,
    ratePaise,
    planLineId: found.id,
  });
  g.s.save("proc_purchase_plan_lines", { indent_id: id }, found);
  regateProject(g);
  return oneIndent(deps, actor, id);
}
// An indent with the right asked for. Another project's indent answers 403.
function indentScope(deps, actor, id, right) {
  check(actor?.userId, 401, "Sign in required");
  const indent = store(deps, actor).one(
    "SELECT * FROM proc_indents WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    actor.companyId,
    String(id),
    String(id),
  );
  check(indent, 404, "Indent unavailable");
  const g = procScope(deps, actor, indent.project_id, right, flag);
  check(
    indent.raised_by === g.s.me || !ownOnly(g),
    403,
    "Procurement access denied",
  );
  return { g, indent };
}
// Only the maker changes, splits and sends an indent.
function making(deps, actor, id) {
  const found = indentScope(deps, actor, id, indentCreate);
  check(
    found.indent.raised_by === found.g.s.me,
    403,
    "Only the person who raised the indent can change it",
  );
  check(
    editable.includes(found.indent.state),
    409,
    "Only a draft or an indent sent back can be changed",
  );
  return found;
}
export function changeIndent(deps, actor, id, b) {
  const { g, indent } = making(deps, actor, id);
  check(b?.version === indent.version, 409, "Record changed");
  saveHead(g, b, indent);
  const old = linesOf(g, indent.id),
    kept = new Set();
  for (const l of lineList(b)) {
    const line = l?.id === undefined ? null : old.find((x) => x.id === l.id);
    check(l?.id === undefined || line, 422, "Line unavailable");
    check(!kept.has(l.id), 422, "A line is there twice");
    if (line) kept.add(line.id);
    // A line of the purchase plan keeps its item and its place in the work.
    const item = line?.item_id && g.s.find("mdm_items", line.item_id);
    check(
      !line?.plan_line_id ||
        (l.wbsCode === line.wbs_code &&
          (item ? same(l.itemCode, item.code) : !l.itemCode)),
      409,
      "The item of a purchase plan line cannot be changed",
    );
    saveLine(
      g,
      indent.id,
      {
        wbsCode: l.wbsCode,
        itemCode: l.itemCode,
        requestId: l.requestId,
        quantityMilli: l.quantityMilli,
        unit: l.unit,
        ratePaise: l.ratePaise,
      },
      line,
    );
  }
  for (const line of old)
    if (!kept.has(line.id)) {
      check(
        !line.plan_line_id,
        409,
        "A line of the purchase plan cannot be removed",
      );
      g.s.save(
        "proc_indent_lines",
        { deleted_at: new Date(deps.clock?.() ?? Date.now()).toISOString() },
        line,
      );
    }
  regateProject(g);
  return oneIndent(deps, actor, indent.id);
}
// Asks the budget now and refuses while a line stops. The words name the line.
function mustPass(g, indent) {
  const lines = askIndent(g, indent.id);
  check(lines.length, 422, "Add a line first");
  const name = (l) => l.item?.name ?? l.description;
  const waits = lines.find((l) => !l.item);
  check(!waits, 409, waitsForCode + (waits ? " · " + name(waits) : ""));
  const over = lines.find((l) => stopped(l) || l.answer.waiting);
  check(!over, 409, over ? name(over) + " · " + over.gate_words : "");
  const bare = lines.find((l) => !l.cost_code);
  check(!bare, 422, bare ? name(bare) + " has no cost code" : "");
  check(sum(lines) > 0, 422, "Enter the rate");
  return lines;
}
// A draft that Stores asked for and the buyer does not need.
export function dropDraft(deps, actor, id) {
  const { g, indent } = making(deps, actor, id);
  check(indent.state === "DRAFT", 409, "This indent is raised already");
  g.s.save("proc_indents", { state: "WITHDRAWN" }, indent);
}
export function submitIndent(deps, actor, id, key) {
  const { g, indent } = making(deps, actor, id),
    lines = mustPass(g, indent),
    flow = workflow(deps);
  if (indent.state === "RETURNED") {
    const { instanceId } = flow.protocol(actor, {
      docType: indentType,
      docId: indent.id,
    });
    flow.transition(actor, instanceId, "resubmit", {}, key);
  } else {
    g.s.save("proc_indents", { state: "SUBMITTED" }, indent);
    g.s.finish("proc-code-" + indent.id);
    flow.submit(
      actor,
      {
        docType: indentType,
        docId: indent.id,
        docNo: indent.reference,
        projectId: indent.project_id,
        amount: sum(lines),
      },
      key,
    );
  }
  return oneIndent(deps, actor, indent.id);
}
// The part the budget allows stays here. The rest becomes a new draft that
// waits for a budget revision.
export function splitIndent(deps, actor, id, { lineId, qtyNow } = {}, key) {
  const { g, indent } = making(deps, actor, id),
    line = linesOf(g, indent.id).find((l) => l.id === lineId);
  check(line, 404, "Line unavailable");
  check(
    whole(qtyNow) && qtyNow < line.quantity_milli,
    422,
    "Enter a quantity below the quantity of the line",
  );
  const answer = askIndent(g, indent.id).find((l) => l.id === lineId).answer;
  check(answer?.blocked && answer.found, 409, "This line is not over budget");
  check(
    qtyNow <= answer.leftMilli,
    409,
    "The budget has less than this quantity left",
  );
  const rest = line.quantity_milli - qtyNow;
  g.s.save(
    "proc_indent_lines",
    { quantity_milli: qtyNow },
    g.s.find("proc_indent_lines", line.id),
  );
  const next = saveHead(
    g,
    { needBy: indent.need_by, purpose: indent.purpose },
    null,
    key,
  );
  saveLine(g, next, {
    wbsCode: line.wbs_code,
    itemCode: g.s.find("mdm_items", line.item_id).code,
    quantityMilli: rest,
    unit: line.unit,
    planLineId: line.plan_line_id,
    splitFromId: line.id,
  });
  regateProject(g);
  return {
    now: oneIndent(deps, actor, indent.id),
    rest: oneIndent(deps, actor, next),
  };
}
const summary = (g, indent, lines = linesOf(g, indent.id)) => {
  const state = stateOf(indent, lines),
    told =
      lines.find((l) => !l.item_id) ?? lines.find(stopped) ?? lines[0] ?? {};
  return {
    id: indent.id,
    reference: indent.reference,
    project: indent.project_id,
    raisedBy: g.s.find("iam_users", indent.raised_by)?.name,
    raisedOn: todayIST(indent.created_at),
    needBy: indent.need_by,
    purpose: indent.purpose,
    lines: lines.length,
    item: told.description,
    amountPaise: sum(lines),
    gateWords: told.gate_words,
    stopped: lines.some(stopped),
    state,
    label: indentStates[state],
    waitingWith:
      protocolOf(g, indentType, indent)?.waitingWith?.names ??
      (state === "ITEM_CODE" ? [stewardOf(g, told)].filter(Boolean) : []),
  };
};
const requestOf = (g, line) =>
  line.item_id
    ? null
    : requests(g).find(
        (r) => r.id === line.item_request_id || same(r.name, line.description),
      );
const stewardOf = (g, line) => {
  const by = requestOf(g, line)?.steward;
  return by && g.s.find("iam_users", by)?.name;
};
export function listIndents(deps, actor, { projectId = "all", status } = {}) {
  check(actor?.userId, 401, "Sign in required");
  const { projects } = chooseProject(deps, actor, projectId, indentView);
  const chosen = projects.filter(
    (p) => projectId === "all" || p.code === projectId,
  );
  check(chosen.length, 403, "Procurement access denied");
  check(
    !status || Object.hasOwn(indentStates, status),
    422,
    "Choose a status of the list",
  );
  const scopes = chosen.map((p) =>
    procScope(deps, actor, p.code, indentView, flag),
  );
  return {
    projects,
    canCreate: scopes.filter(mayCreate).map((g) => g.projectId),
    rows: scopes
      .flatMap((g) =>
        g.s
          .all(
            "SELECT * FROM proc_indents WHERE company_id=? AND project_id=? AND deleted_at IS NULL",
            g.s.c,
            g.projectId,
          )
          .filter((i) => i.raised_by === g.s.me || !ownOnly(g))
          .map((i) => summary(g, i)),
      )
      .filter((r) => !status || r.state === status)
      .sort((a, b) => b.reference.localeCompare(a.reference)),
  };
}
export function oneIndent(deps, actor, id) {
  const { g, indent } = indentScope(deps, actor, id, indentView),
    lines = linesOf(g, indent.id),
    open = ["DRAFT", "RETURNED", "SUBMITTED"].includes(indent.state),
    edit =
      indent.raised_by === g.s.me &&
      mayCreate(g) &&
      editable.includes(indent.state);
  // The budget is read again, but a page that is only opened saves nothing.
  const answers = open ? readAnswers(g, indent.id) : new Map();
  return {
    ...summary(g, indent, lines),
    version: indent.version,
    canEdit: edit,
    canSubmit: edit && lines.every((l) => l.item_id && !stopped(l)),
    sent: !!protocolOf(g, indentType, indent),
    lines: lines.map((l) => {
      const item = l.item_id && g.s.find("mdm_items", l.item_id),
        request = requestOf(g, l),
        answer = answers.get(l.id),
        plan =
          l.plan_line_id &&
          g.s.find(
            "proc_purchase_plans",
            g.s.find("proc_purchase_plan_lines", l.plan_line_id).plan_id,
          );
      const left =
        answer?.blocked && answer.found
          ? Math.min(answer.leftMilli, l.quantity_milli)
          : 0;
      return {
        id: l.id,
        wbsCode: l.wbs_code,
        itemCode: item?.code ?? null,
        item: item?.name ?? l.description,
        budgetItem: l.description,
        request: request && {
          id: request.id,
          code: request.code,
          with: g.s.find("iam_users", request.steward)?.name,
        },
        quantityMilli: l.quantity_milli,
        unit: l.unit,
        inBudget: !!l.budget_line_id,
        ratePaise: l.budget_rate_paise || l.expected_rate_paise,
        amountPaise: l.amount_paise,
        costCode: l.cost_code,
        gateResult: l.gate_result,
        gateWords: l.gate_words,
        leftAfterMilli: l.left_after_milli,
        leftAfterPaise: l.left_after_paise,
        // What can be raised now, when only the quantity is too much.
        splitMilli:
          edit &&
          answer?.revision.reasonType === "QUANTITY_CHANGE" &&
          left > 0 &&
          left < l.quantity_milli
            ? left
            : 0,
        revision: stopped(l) ? (answer?.revision ?? null) : null,
        planId: plan?.id ?? null,
        plan: plan?.reference ?? null,
        orderedMilli: l.ordered_milli,
        orders: g.s.all(
          "SELECT DISTINCT o.id,o.reference FROM proc_order_lines x JOIN proc_orders o ON o.id=x.order_id WHERE x.company_id=? AND x.indent_line_id=? AND x.deleted_at IS NULL AND o.deleted_at IS NULL AND o.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED') ORDER BY o.reference",
          g.s.c,
          l.id,
        ),
        rfqs: g.s.all(
          "SELECT r.id,r.reference FROM proc_rfq_lines x JOIN proc_rfqs r ON r.id=x.rfq_id WHERE x.company_id=? AND x.id=? AND x.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state<>'CANCELLED'",
          g.s.c,
          l.rfq_line_id ?? "",
        ),
        split: g.s.all(
          "SELECT i.id,i.reference FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id WHERE l.company_id=? AND (l.split_from_id=? OR l.id=?) AND l.deleted_at IS NULL ORDER BY i.reference",
          g.s.c,
          l.id,
          l.split_from_id ?? "",
        ),
      };
    }),
  };
}
const readAnswers = (g, id) =>
  new Map(askIndent(g, id, false).map((l) => [l.id, l.answer]));
// Finds the place in the work or the item for a line of an indent.
export function searchIndent(
  deps,
  actor,
  { projectId, kind, wbsCode, q = "" },
) {
  const g = procScope(deps, actor, projectId, indentCreate, flag);
  check(typeof q === "string" && q.length <= 80, 422, "Shorten the search");
  const like = "%" + q.trim().replace(/[%_\\]/g, "\\$&") + "%";
  if (kind === "wbs")
    return g.s.all(
      `SELECT w.code,w.name,(SELECT a.title FROM plan_activities a WHERE a.company_id=w.company_id AND a.project_id=w.project_id AND a.wbs_code=w.code AND a.deleted_at IS NULL AND a.title LIKE ? ESCAPE '\\' LIMIT 1) AS activity
       FROM proj_wbs w WHERE w.company_id=? AND w.project_id=? AND w.deleted_at IS NULL
       AND (w.code LIKE ? ESCAPE '\\' OR w.name LIKE ? ESCAPE '\\' OR activity IS NOT NULL) ORDER BY w.code LIMIT 20`,
      like,
      g.s.c,
      g.projectId,
      like,
      like,
    );
  if (kind === "plan")
    return g.s.all(
      `SELECT l.id,p.reference,l.description AS item,l.wbs_code AS wbsCode,l.quantity_milli AS quantityMilli,l.unit,l.need_by AS needBy,l.state FROM proc_purchase_plan_lines l
         JOIN proc_purchase_plans p ON p.id=l.plan_id WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND l.indent_id IS NULL AND l.order_id IS NULL
         AND p.state IN ('SUBMITTED','APPROVED') AND p.deleted_at IS NULL ORDER BY l.need_by,l.rowid`,
      g.s.c,
      g.projectId,
    );
  check(kind === "item", 422, "Choose what to search");
  const found = new Map();
  const add = (r) => found.has(r.code) || found.set(r.code, r);
  // What the budget has at this place comes first.
  for (const l of budgetInForce(g).lines)
    if (l.wbs_code === wbsCode && l.item_id && !found.has(l.item_id)) {
      const item = g.s.find("mdm_items", l.item_id);
      if (
        (item.code + " " + l.resource + " " + item.name)
          .toLowerCase()
          .includes(q.trim().toLowerCase())
      )
        add({
          code: item.code,
          name: l.resource,
          unit: l.unit,
          ratePaise: l.rate_paise,
          state: "In the budget",
        });
    }
  if (q.trim()) {
    for (const r of requests(g))
      if (
        (r.code + " " + r.name).toLowerCase().includes(q.trim().toLowerCase())
      )
        add({
          requestId: r.id,
          code: r.code,
          name: r.name,
          unit: "",
          state: "Being checked",
        });
    for (const i of g.s.all(
      `SELECT i.code,i.name,p.unit FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.project_id=? AND i.in_use=1 AND i.deleted_at IS NULL
       AND (i.code LIKE ? ESCAPE '\\' OR i.name LIKE ? ESCAPE '\\') ORDER BY i.name,i.code LIMIT 20`,
      g.s.c,
      g.projectId,
      like,
      like,
    ))
      add({ ...i, unit: i.unit ?? "", state: "Active" });
  }
  return [...found.values()].slice(0, 20);
}
// The steward approved an item. The indents and plans that waited for its code
// go on, and the maker is told.
on("mdm.item.approved", (p, actor, deps) => {
  if (!isEnabled(deps.db, flag, deps.config.mode, actor.companyId)) return;
  const s = store(deps, actor),
    g = { deps, actor, s, projectId: p.projectId };
  for (const table of ["proc_indent_lines", "proc_purchase_plan_lines"])
    for (const line of s.all(
      `SELECT * FROM ${table} WHERE company_id=? AND project_id=? AND item_id IS NULL AND deleted_at IS NULL`,
      s.c,
      p.projectId,
    ))
      if (
        line.item_request_id === p.requestId ||
        same(line.description, p.name)
      ) {
        s.save(table, { item_id: p.itemId }, line);
        const indent =
          line.indent_id &&
          !line.plan_id &&
          s.find("proc_indents", line.indent_id);
        if (indent?.state === "DRAFT")
          s.assign(
            "proc-code-" + indent.id,
            indent.raised_by,
            p.projectId,
            "proc",
            indent.reference + " · The item code is ready",
            p.code + " · " + line.description,
            today(deps),
            indentsPath +
              "?" +
              new URLSearchParams({ project: p.projectId, id: indent.id }),
            indentCreate,
          );
      }
  regateProject(g);
});
export const indentResolver = (deps) => ({
  chain: indentType,
  card(d) {
    const g = cardScope(deps, d),
      lines = linesOf(g, d.doc_id);
    return {
      items: lines.map((l) => l.description),
      amountPaise: sum(lines),
      ...gateOfLines(lines),
      link: cardLink(indentsPath, d),
    };
  },
  withdrawReturned: true,
  canView(a, id, projectId) {
    const s = store(deps, a),
      indent = s.find("proc_indents", id);
    return (
      indent?.project_id === projectId &&
      isEnabled(deps.db, flag, deps.config.mode, a.companyId) &&
      can(a, indentView, { projectId }) &&
      (indent.raised_by === a.userId || !ownOnly({ actor: a, projectId }))
    );
  },
  // The budget may have changed since the last step.
  beforeAction(actor, d, task, action) {
    // The maker is refused by the protocol itself.
    if (action !== "approve" || d.submitted_by === actor.userId) return;
    const g = scopeOf(deps, actor, d);
    mustPass(g, g.s.find("proc_indents", d.doc_id));
  },
  resubmitAmount(actor, d) {
    const g = scopeOf(deps, actor, d);
    return sum(mustPass(g, g.s.find("proc_indents", d.doc_id)));
  },
  onDecision(actor, d) {
    const g = scopeOf(deps, actor, d),
      indent = g.s.find("proc_indents", d.doc_id);
    if (indent.state !== d.status)
      g.s.save("proc_indents", { state: d.status }, indent);
    const lines = linesOf(g, indent.id);
    if (d.status === "APPROVED")
      for (const l of lines)
        emit(deps, actor, "proc.pr.approved", {
          eventId: l.id,
          projectId: d.project_id,
          docNo: d.doc_no,
          wbsCode: l.wbs_code,
          costCode: l.cost_code,
          budgetLine: l.budget_line_id,
          item: l.description,
          quantityMilli: l.quantity_milli,
          amountPaise: l.amount_paise,
        });
    if (!["REJECTED", "WITHDRAWN"].includes(d.status)) return;
    // The plan line is free again, or stays with the other part of a split.
    for (const l of lines.filter((l) => l.plan_line_id)) {
      const other = g.s.one(
        `SELECT l.indent_id AS id FROM proc_indent_lines l JOIN proc_indents i ON i.id=l.indent_id
         WHERE l.company_id=? AND l.plan_line_id=? AND l.deleted_at IS NULL AND i.state NOT IN ('REJECTED','WITHDRAWN') ORDER BY i.reference LIMIT 1`,
        g.s.c,
        l.plan_line_id,
      );
      const planLine = g.s.find("proc_purchase_plan_lines", l.plan_line_id);
      if (planLine.indent_id !== (other?.id ?? null))
        g.s.save(
          "proc_purchase_plan_lines",
          { indent_id: other?.id ?? null },
          planLine,
        );
    }
    regateProject(g);
  },
});
const scopeOf = (deps, actor, d) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId: d.project_id,
});
// Photos and drawings of an indent, until it is decided.
export const indentFiles = (deps) => (actor, id) => {
  const indent = store(deps, actor).find("proc_indents", id);
  if (!indent) return null;
  const projectId = indent.project_id;
  return {
    projectId,
    purpose: "OTHER",
    canView: indentResolver(deps).canView(actor, id, projectId),
    canAttach:
      indent.raised_by === actor.userId && editable.includes(indent.state),
  };
};
