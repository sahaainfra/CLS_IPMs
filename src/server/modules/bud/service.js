import { syncRevision } from "./revisions.js";
import { emit, eventTypes } from "../../platform/events/index.js";
import { today } from "../updates/store.js";
eventTypes.define("bud.overhead.allocated", { module: "bud", money: true });
import { phaseBudget, billingRows, saveBilling } from "./phasing.js";
import { reason, effect } from "./changes.js";
import { date } from "../hr/validators.js";
import { randomUUID } from "node:crypto";
import { store } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { issueNumber } from "../core/numbering/index.js";
import { parseProjectId } from "../../platform/widgets/home.js";
import { list } from "../proj/commercial.js";
import { headOfficeView, monthDays } from "../../../shared/finCentres.js";
import { isSharing, knownMethod, sharesPosted } from "./overheads.js";
import { preview, codes, target } from "./baseline.js";

export const view = "bud.budget.view",
  flag = "ff.bud.p1201";
export const kinds = {
  BUDGET: "BUD_BUDGET",
  TRANSFER: "BUD_CHANGE",
  REVISION: "BUD_CHANGE",
  VARIATION: "BUD_CHANGE",
  DRAWDOWN: "BUD_CONTINGENCY",
  CONFIG: "BUD_POLICY",
  DEPARTMENT: "BUD_POLICY",
  ALLOCATION: "BUD_POLICY",
  RUN: "BUD_POLICY",
};
// The revision that only gives the lines their cost codes.
export const mapping = "COST_CODE_MAPPING";
export const sum = (rows, key = "amount_paise") =>
  rows.reduce((n, r) => n + r[key], 0);
// The class of the head decides, never the first letters of the code.
function ownOverhead(g, category, code) {
  if (category !== "OVERHEAD") return;
  const head = g.s.one(
    "SELECT h.cost_class FROM fin_cost_codes c JOIN fin_cost_heads h ON h.id=c.head_id WHERE c.company_id=? AND c.code=? AND c.deleted_at IS NULL",
    g.s.c,
    code ?? "",
  );
  check(
    head?.cost_class !== "HEAD_OFFICE",
    422,
    code + " is a head office code. Choose a site overhead code",
  );
}
const integer = (v) => Number.isSafeInteger(v) && v > 0;
export function budgetScope(deps, actor, projectId = "all", right = view) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Budget disabled",
  );
  parseProjectId(projectId);
  const s = store(deps, actor);
  const projects = s
    .all(
      "SELECT * FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      s.c,
    )
    .filter(
      (p) =>
        (projectId === "all" || projectId === p.code) &&
        [view, right].every((permission) =>
          can(actor, permission, { projectId: p.code }),
        ),
    );
  check(projects.length, 403, "Budget access denied");
  return { deps, actor, s, projectId, projects };
}
export function required(g, right) {
  check(
    g.projectId !== "all" && can(g.actor, right, { projectId: g.projectId }),
    403,
    "Budget access denied",
  );
}
export function documents(g, kind) {
  return list(g, "bud_documents")
    .filter((d) => !kind || d.kind === kind)
    .sort((a, b) => b.revision - a.revision);
}
export const current = (g) =>
  documents(g, "BUDGET").find((d) => d.state === "APPROVED");
export function own(g, id) {
  const r = g.s.find("bud_documents", String(id));
  check(r && r.project_id === g.projectId, 404, "Budget record unavailable");
  return r;
}
const readLines = (g, id) =>
  g.s.all(
    "SELECT * FROM bud_lines WHERE company_id=? AND project_id=? AND budget_id=? AND deleted_at IS NULL ORDER BY wbs_code,resource",
    g.s.c,
    g.projectId,
    id,
  );
export function effective(g, d) {
  const lines = readLines(g, d.id);
  for (const c of documents(g).filter(
    (r) =>
      r.parent_id === d.id &&
      r.state === "APPROVED" &&
      ["DRAWDOWN", "TRANSFER"].includes(r.kind),
  )) {
    const { from, to } = JSON.parse(c.payload);
    const source = lines.find((l) => l.id === from),
      target = lines.find((l) => l.id === to);
    source.amount_paise -= c.amount_paise;
    target.amount_paise += c.amount_paise;
  }
  return lines;
}
export function canReadBudgetDocument(deps, actor, d) {
  const [part, permission] = {
    BUDGET: [1, "budget.view"],
    CONFIG: [3, "check.view"],
    DEPARTMENT: [4, "dept_budget.view"],
    ALLOCATION: [4, "alloc.view"],
    RUN: [4, "alloc.view"],
  }[d.kind] || [2, "change.view"];
  const scope = { projectId: d.project_id };
  return (
    ((can(actor, view, scope) && can(actor, "bud." + permission, scope)) ||
      // The CFO decides how the head office cost is shared, without the rest
      // of the budget.
      (isSharing(d) && can(actor, headOfficeView, scope))) &&
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId) &&
    isEnabled(deps.db, "ff.bud.p120" + part, deps.config.mode, actor.companyId)
  );
}
export function describe(g, d) {
  const details = JSON.parse(d.payload);
  if (d.kind === "RUN")
    details.shares = details.shares.filter(
      (x) =>
        can(g.actor, view, { projectId: x.projectId }) &&
        can(g.actor, "bud.alloc.view", { projectId: x.projectId }),
    );
  if (d.kind === "ALLOCATION") delete details.weights;

  const protocol =
    d.state === "DRAFT"
      ? null
      : workflow(g.deps).protocol(g.actor, {
          docType: kinds[d.kind],
          docId: d.id,
        });
  return {
    canSubmit:
      d.created_by === g.s.me && ["DRAFT", "RETURNED"].includes(d.state),
    id: d.id,
    projectId: g.projectId,
    kind: d.kind,
    reference: d.reference,
    revision: d.revision,
    version: d.version,
    state: d.state,
    label:
      (d.kind === "BUDGET" ? BUDGET_STATUS : CHANGE_STATUS)[d.state] || d.state,
    rights: Object.fromEntries(
      [
        "budget.amend",
        "budget.create",
        "change.create",
        "budget.edit",
        "budget.print",
        "budget.export",
        "check.configure",
        "check.view",
        "check.use",
        "ledger.view",
        "alloc.run",
      ].map((k) => [k, can(g.actor, "bud." + k, { projectId: g.projectId })]),
    ),
    reason: d.reason,
    reasonType: d.reason_type,
    updated: d.updated_at,
    due: d.due_on,
    amountPaise: d.amount_paise,
    parentId: d.parent_id,
    owner: g.s.person(d.created_by)?.name,
    details,
    protocol,
  };
}
export function budgetMargin(g, d) {
  check(d.kind === "BUDGET", 422, "Choose a budget");
  const lines = effective(g, d),
    { salePaise } = JSON.parse(d.payload),
    targetPct = target(g);
  const amount = (category) =>
    sum(lines.filter((l) => l.category === category));
  const reserve = amount("RESERVE"),
    contingency = amount("CONTINGENCY"),
    overheads = amount("OVERHEAD");
  const cost = sum(lines),
    margin = salePaise - cost + reserve,
    after = margin - reserve;
  const pct = (n) => Math.round((n * 10000) / salePaise) / 100;
  const nodes = [...new Set(lines.map((l) => l.wbs_code).filter(Boolean))].map(
    (code) => {
      const ls = lines.filter((l) => l.wbs_code === code),
        sale = sum(ls, "sale_paise"),
        cost = sum(ls);
      const value = sale - cost;
      return {
        code,
        title: ls[0].resource,
        salePaise: sale,
        costPaise: cost,
        marginPaise: value,
        pct: sale ? Math.round((value * 10000) / sale) / 100 : null,
        warning: sale > 0 && value * 100 < sale * targetPct,
      };
    },
  );
  return {
    lines,
    nodes,
    salePaise,
    costPaise: cost,
    marginPaise: margin,
    afterReservePaise: after,
    marginPct: pct(margin),
    afterReservePct: pct(after),
    reserve,
    contingency,
    overheads,
    direct: cost - reserve - contingency - overheads,
    targetPct,
    limitPaise: Math.round((salePaise * (100 - targetPct)) / 100),
    warning: margin * 100 < salePaise * targetPct,
  };
}
export function newDoc(
  g,
  kind,
  payload,
  amount,
  reason,
  { parent = null, revision = 0, due = null } = {},
) {
  check(integer(amount) || amount === 0, 422, "Invalid amount");
  check(
    valid(reason) && (due == null || date(due)),
    422,
    "Check reason and date",
  );
  const id = randomUUID(),
    series =
      kind === "BUDGET"
        ? "BUD"
        : ["DRAWDOWN", "TRANSFER", "REVISION", "VARIATION"].includes(kind)
          ? "BCR"
          : null;
  const reference = series
    ? issueNumber(g.deps.db, {
        companyId: g.s.c,
        actor: g.actor,
        projectId: g.projectId,
        series,
        requestKey: id,
        at: new Date((g.deps.clock ?? Date.now)()),
      })
    : kind + "-" + g.projectId + "-" + (documents(g, kind).length + 1);
  g.s.save(
    "bud_documents",
    {
      project_id: g.projectId,
      kind,
      reference,
      revision,
      parent_id: parent,
      state: "DRAFT",
      amount_paise: amount,
      reason,
      due_on: due,
      reason_type: payload.reasonType ?? null,
      payload: JSON.stringify(payload),
    },
    null,
    id,
  );
  return own(g, id);
}
function saveLines(g, doc, lines, copyMap = null) {
  for (const l of lines) {
    const {
      wbs_code = null,
      category,
      resource,
      quantity_milli,
      unit,
      rate_paise,
      generated_paise,
      amount_paise,
      sale_paise = 0,
      reason = null,
    } = l;
    check(
      valid(resource) &&
        valid(unit) &&
        integer(quantity_milli) &&
        integer(rate_paise) &&
        Number.isSafeInteger(amount_paise) &&
        amount_paise >= 0 &&
        Object.hasOwn(codes, category),
      422,
      "Check resource, unit, quantity and price",
    );
    ownOverhead(g, category, l.cost_code ?? codes[category]);
    const saved = g.s.save("bud_lines", {
      budget_id: doc.id,
      project_id: g.projectId,
      category,
      cost_code: l.cost_code ?? codes[category],
      source_line_id: l.source_line_id ?? null,
      generated_quantity_milli: l.generated_quantity_milli ?? quantity_milli,
      generated_rate_paise: l.generated_rate_paise ?? rate_paise,
      item_id: l.item_id ?? null,
      gst_code: l.gst_code ?? null,
      billing_part: l.billing_part ?? null,
      wbs_code,
      resource,
      quantity_milli,
      unit,
      rate_paise,
      generated_paise,
      amount_paise,
      sale_paise,
      reason,
    });
    if (copyMap) copyMap.set(l.id, saved);
  }
  syncRevision(g, doc);
  return doc;
}
export function createBudgetService(g) {
  const right = () => required(g, "bud.budget.create");
  function generate(b) {
    right();
    const result = preview(g, b);
    const exists = result.issues.find((x) => x.code === "EXISTS");
    check(!exists, 409, exists?.message);
    check(
      !result.issues.length && !result.unrated.length && result.lines.length,
      422,
      result.issues[0]?.message || "Check missing rates",
    );
    return saveLines(
      g,
      newDoc(
        g,
        "BUDGET",
        result.payload,
        result.total,
        b.reason || "Generated from baseline",
      ),
      result.lines,
    );
  }
  function amend(d, b) {
    required(g, "bud.budget.amend");
    const reasonType = reason(g, b);
    // A cost code mapping moves no money, so a transfer may wait beside it.
    check(
      reasonType === mapping ||
        !documents(g).some(
          (r) => r.parent_id === d.id && r.state === "SUBMITTED",
        ),
      409,
      "Finish pending budget changes first",
    );
    check(
      current(g)?.id === d.id &&
        !documents(g, "BUDGET").some((r) =>
          ["DRAFT", "SUBMITTED", "RETURNED"].includes(r.state),
        ),
      409,
      "Choose the current approved budget",
    );
    const lines = effective(g, d);
    const expected = b.expected ? Math.round(Number(b.expected) * 100) : null;
    check(
      expected == null || Number.isSafeInteger(expected),
      422,
      "Check expected change",
    );
    const copyMap = new Map();
    const revision = saveLines(
      g,
      newDoc(
        g,
        "BUDGET",
        { ...JSON.parse(d.payload), correction: false, reasonType, expected },
        sum(lines),
        b.reason,
        {
          parent: d.id,
          revision:
            Math.max(...documents(g, "BUDGET").map((x) => x.revision)) + 1,
          due: b.due,
        },
      ),
      lines.map((l) => ({ ...l, source_line_id: l.id })),
      copyMap,
    );

    for (const p of phases(g, d))
      g.s.save("bud_phases", {
        budget_id: revision.id,
        project_id: g.projectId,
        month: p.month,
        profile: p.profile,
        line_amounts: JSON.stringify(
          Object.fromEntries(
            Object.entries(JSON.parse(p.line_amounts || "{}")).map(
              ([id, value]) => [copyMap.get(id), value],
            ),
          ),
        ),
        cost_paise: p.cost_paise,
        sale_paise: p.sale_paise,
      });
    return revision;
  }
  function reopen(d) {
    required(g, "bud.budget.edit");
    editable(g, d);
    check(
      d.state === "RETURNED" &&
        workflow(g.deps).protocol(g.actor, {
          docType: kinds.BUDGET,
          docId: d.id,
        }).instanceId,
      409,
      "Return required",
    );
    g.s.save(
      "bud_documents",
      {
        state: "DRAFT",
        payload: JSON.stringify({ ...JSON.parse(d.payload), correction: true }),
      },
      d,
    );
    syncRevision(g, own(g, d.id));
    return own(g, d.id);
  }
  function adjust(d, b) {
    check(d.state === "DRAFT", 409, "Start a revision");
    check(d.reason_type !== mapping, 409, "This revision changes codes only");
    editable(g, d);
    required(g, "bud.budget.edit");
    check(
      valid(b.reason) && Array.isArray(b.lines) && b.lines.length,
      422,
      "Give the reason and adjusted lines",
    );
    for (const l of b.lines) {
      check(
        l &&
          typeof l === "object" &&
          (!l.wbsCode || list(g, "proj_wbs").some((w) => w.code === l.wbsCode)),
        422,
        "Check WBS",
      );
      const old = l.id && g.s.find("bud_lines", l.id);
      check(!l.id || old?.budget_id === d.id, 422, "Choose a budget line");
      const {
        resource = old?.resource,
        unit = old?.unit,
        quantityMilli = old?.quantity_milli,
        ratePaise = old?.rate_paise,
        category = old?.category,
      } = l;
      check(
        valid(resource) &&
          valid(unit) &&
          integer(quantityMilli) &&
          integer(ratePaise) &&
          Object.hasOwn(codes, category) &&
          Number.isSafeInteger(quantityMilli * ratePaise),
        422,
        "Check line details",
      );
      const amount = Math.round((quantityMilli * ratePaise) / 1000);
      check(integer(amount), 422, "Check amount");
      g.s.save(
        "bud_lines",
        {
          project_id: g.projectId,
          budget_id: d.id,
          resource,
          unit,
          category,
          wbs_code: l.wbsCode || old?.wbs_code || null,
          cost_code:
            old?.category === category ? old.cost_code : codes[category],
          quantity_milli: quantityMilli,
          rate_paise: ratePaise,
          amount_paise: amount,
          generated_paise: old?.generated_paise ?? 0,
          sale_paise: old?.sale_paise ?? 0,
          reason: b.reason,
        },
        old,
      );
    }
    g.s.save("bud_documents", { amount_paise: sum(readLines(g, d.id)) }, d);
    for (const r of phases(g, d))
      g.s.save("bud_phases", { deleted_at: new Date().toISOString() }, r);
    syncRevision(g, own(g, d.id));
    return own(g, d.id);
  }
  // New cost codes on the lines of a mapping revision. No amount changes.
  function mapCodes(d, lines) {
    required(g, "bud.budget.edit");
    editable(g, d);
    check(
      d.state === "DRAFT" && d.reason_type === mapping,
      409,
      "Start a cost code mapping revision",
    );
    check(Array.isArray(lines) && lines.length, 422, "Choose the lines");
    for (const l of lines) {
      const old = g.s.find("bud_lines", String(l?.id));
      const free = ["CONTINGENCY", "RESERVE"].includes(old?.category);
      check(old?.budget_id === d.id, 422, "Choose a budget line");
      check(
        (l.costCode === "" && free) ||
          g.s.one(
            "SELECT 1 FROM fin_cost_codes WHERE company_id=? AND code=? AND state='ACTIVE' AND deleted_at IS NULL",
            g.s.c,
            l.costCode ?? "",
          ),
        422,
        "Choose an active cost code",
      );
      ownOverhead(g, old.category, l.costCode);
      if (old.cost_code !== l.costCode)
        g.s.save("bud_lines", { cost_code: l.costCode, reason: d.reason }, old);
    }
    syncRevision(g, own(g, d.id));
    return own(g, d.id);
  }
  function phase(d, b) {
    return phaseBudget(g, d, b);
  }
  return { generate, amend, phase, adjust, reopen, mapCodes };
}
export const phases = (g, d) =>
  list(g, "bud_phases").filter((r) => r.budget_id === d.id);
function editable(g, d) {
  check(d.kind === "BUDGET" && d.created_by === g.s.me, 403, "Maker only");
  check(["DRAFT", "RETURNED"].includes(d.state), 409, "Budget locked");
}
export function changeBudget(g, b) {
  required(g, "bud.change.create");
  const data = effect(g, b);
  check(
    !documents(g, "BUDGET").some(
      (x) =>
        x.parent_id === data.parentId &&
        ["DRAFT", "SUBMITTED", "RETURNED"].includes(x.state) &&
        // An approved transfer is carried into an open cost code mapping.
        !(
          x.reason_type === mapping && ["TRANSFER", "DRAWDOWN"].includes(b.kind)
        ),
    ),
    409,
    "Resolve the open revision first",
  );
  return newDoc(
    g,
    b.kind,
    { ...data, reasonType: reason(g, b) },
    b.amountPaise,
    b.reason,
    { parent: data.parentId, due: b.due },
  );
}
export function ledgerConfig(g, kind, b) {
  required(g, kind === "CONFIG" ? "bud.check.configure" : "bud.budget.create");
  let payload,
    amount = 0;
  if (kind === "CONFIG") {
    check(
      !documents(g, "CONFIG").some((x) => x.state === "SUBMITTED"),
      409,
      "A proposal is already awaiting approval",
    );
    check(
      (!b.start || date(b.start)) &&
        (!b.head || Object.hasOwn(codes, b.head)) &&
        [
          "pr",
          "po",
          "wo",
          "other",
          ...["plan", "alloc", "issue"].filter((k) => b[k] != null),
        ].every((k) => ["Off", "Block", "Warn"].includes(b[k])) &&
        Number.isFinite(b.tolerance) &&
        b.tolerance >= 0 &&
        b.tolerance <= 100 &&
        Number.isFinite(b.targetPct) &&
        b.targetPct >= 0 &&
        b.targetPct < 100,
      422,
      "Check budget limits",
    );
    payload = {
      head: b.head || null,
      start: b.start || null,
      plan: b.plan || "Block",
      alloc: b.alloc || "Block",
      issue: b.issue || "Block",
      pr: b.pr,
      po: b.po,
      wo: b.wo,
      other: b.other,
      tolerance: b.tolerance,
      targetPct: b.targetPct,
    };
  } else if (kind === "DEPARTMENT") {
    check(
      valid(b.year) &&
        Array.isArray(b.departments) &&
        b.departments.length &&
        b.departments.every((r) => valid(r.name) && integer(r.amountPaise)),
      422,
      "Check department costs",
    );
    amount = sum(b.departments, "amountPaise");
    payload = { year: b.year, departments: b.departments };
  } else {
    check(
      kind === "ALLOCATION" &&
        knownMethod(b.method),
      422,
      "Check allocation rule",
    );
    if (b.method === "FIXED") {
      const codes = g.s.all(
        "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
        g.s.c,
      );
      check(
        b.weights &&
          codes.every(
            (p) =>
              Number.isSafeInteger(b.weights[p.code]) && b.weights[p.code] >= 0,
          ) &&
          codes.reduce((n, p) => n + b.weights[p.code], 0) === 10000,
        422,
        "Shares must total 100 percent",
      );
    }
    payload = {
      method: b.method,
      weights: b.method === "FIXED" ? b.weights : undefined,
    };
  }
  return newDoc(g, kind, payload, amount, b.reason);
}
export function readiness(g, d) {
  const lines = effective(g, d),
    nodes = new Set(list(g, "proj_wbs").map((w) => w.code));
  const missing = lines.filter(
    (l) =>
      (!l.cost_code && !["CONTINGENCY", "RESERVE"].includes(l.category)) ||
      !l.unit ||
      !integer(l.rate_paise) ||
      !integer(l.quantity_milli) ||
      (!["RESERVE", "OVERHEAD", "CONTINGENCY"].includes(l.category) &&
        !nodes.has(l.wbs_code)),
  );
  const problems = missing.map(
    (l) => "Check WBS, code, quantity, unit and rate for " + l.resource,
  );
  if (
    !phases(g, d).length ||
    sum(phases(g, d), "cost_paise") !== d.amount_paise
  )
    problems.push("Generate phasing first");
  return problems;
}
function noPending(g, d) {
  check(
    !documents(g).some(
      (x) =>
        x.parent_id === d.parent_id &&
        d.parent_id &&
        x.kind !== "BUDGET" &&
        x.state === "SUBMITTED",
    ),
    409,
    "Resolve pending changes first",
  );
}
function validateSubmission(g, d) {
  check(d.created_by === g.s.me, 403, "Maker only");
  check(["DRAFT", "RETURNED"].includes(d.state), 409, "Already submitted");
  required(
    g,
    ["DRAWDOWN", "TRANSFER", "REVISION", "VARIATION"].includes(d.kind)
      ? "bud.change.create"
      : "bud.budget.create",
  );
  if (d.kind === "BUDGET") {
    const problems = readiness(g, d);
    check(!problems.length, 422, problems[0]);
    if (d.reason_type === mapping)
      check(
        sum(readLines(g, d.id)) === own(g, d.parent_id).amount_paise,
        422,
        "A cost code mapping cannot change the total",
      );
    else noPending(g, d);
  }
}
export function submit(g, d, key) {
  validateSubmission(g, d);
  if (d.kind === "BUDGET" && d.parent_id) {
    const rows = billingRows(g, d);
    if (rows.length && !rows[0].id)
      saveBilling(
        g,
        d,
        rows.map((r) => ({
          month: r.month,
          billed: r.billing_paise,
          received: r.receipt_paise,
        })),
      );
  }
  const f = workflow(g.deps),
    docType = kinds[d.kind];
  if (d.state === "RETURNED" || JSON.parse(d.payload).correction)
    return f.transition(
      g.actor,
      f.protocol(g.actor, { docType, docId: d.id }).instanceId,
      "resubmit",
      {},
      key,
    );
  return f.submit(
    g.actor,
    {
      projectId: g.projectId,
      docType,
      docId: d.id,
      docNo: d.reference,
      amount: d.amount_paise,
      amountChange: JSON.parse(d.payload).bp,
      reasonType: d.reason_type,
    },
    key,
  );
}
export function withBudget(deps) {
  const resolvers = {};
  for (const chain of new Set(Object.values(kinds))) {
    resolvers[chain] = {
      chain,
      canView(actor, id, projectId) {
        const d = store(deps, actor).find("bud_documents", id);
        return (
          !!d &&
          d.project_id === projectId &&
          kinds[d.kind] === chain &&
          canReadBudgetDocument(deps, actor, d)
        );
      },
      submitContext: (actor, _projectId, id) => ({
        sharing: isSharing(store(deps, actor).find("bud_documents", id)),
      }),
      resubmitContext: (actor, instance) => ({
        sharing: isSharing(
          store(deps, actor).find("bud_documents", instance.doc_id),
        ),
      }),
      resubmitAmount(actor, instance) {
        const g = budgetScope(deps, actor, instance.project_id),
          d = own(g, instance.doc_id);
        validateSubmission(g, d);
        if (d.kind === "BUDGET" && d.parent_id) {
          const rows = billingRows(g, d);
          if (rows.length && !rows[0].id)
            saveBilling(
              g,
              d,
              rows.map((r) => ({
                month: r.month,
                billed: r.billing_paise,
                received: r.receipt_paise,
              })),
            );
        }
        if (d.kind === "BUDGET") return d.amount_paise;
      },
      details(d) {
        const r = store(deps, { companyId: d.company_id }).find(
          "bud_documents",
          d.doc_id,
        );
        return { budget: [r.reference, r.reason, r.amount_paise, r.revision] };
      },
      onDecision(actor, instance) {
        const base = store(deps, actor),
          sharing = isSharing(base.find("bud_documents", instance.doc_id)),
          g = sharing
            ? { deps, actor, s: base, projectId: instance.project_id }
            : budgetScope(deps, actor, instance.project_id),
          r = own(g, instance.doc_id);
        if (instance.status === r.state) return;
        if (
          instance.status === "APPROVED" &&
          ["TRANSFER", "DRAWDOWN"].includes(r.kind)
        ) {
          const parent = current(g),
            { from } = JSON.parse(r.payload);
          check(
            parent?.id === r.parent_id &&
              effective(g, parent).find((l) => l.id === from)?.amount_paise >=
                r.amount_paise,
            409,
            "Budget balance changed",
          );
        }
        if (
          instance.status === "APPROVED" &&
          r.kind === "BUDGET" &&
          r.parent_id
        ) {
          const old = current(g);
          check(old?.id === r.parent_id, 409, "Budget changed");
          if (r.reason_type === mapping) {
            // A transfer approved while the mapping waited is carried over.
            noPending(g, r);
            const amounts = new Map(
              effective(g, old).map((l) => [l.id, l.amount_paise]),
            );
            for (const l of readLines(g, r.id))
              if (amounts.get(l.source_line_id) !== l.amount_paise)
                g.s.save(
                  "bud_lines",
                  { amount_paise: amounts.get(l.source_line_id) },
                  l,
                );
          }
          g.s.save("bud_documents", { state: "SUPERSEDED" }, old);
          syncRevision(g, own(g, old.id));
        }
        if (
          instance.status === "APPROVED" &&
          ["REVISION", "VARIATION"].includes(r.kind)
        ) {
          const old = current(g),
            data = JSON.parse(r.payload);
          check(
            old?.id === r.parent_id &&
              !documents(g, "BUDGET").some((v) =>
                ["SUBMITTED", "DRAFT", "RETURNED"].includes(v.state),
              ),
            409,
            "Finish open revisions first",
          );
          const maker = {
            ...g,
            actor: g.s.person(r.created_by),
            s: store(deps, g.s.person(r.created_by)),
          };
          required(maker, "bud.budget.amend");
          const lines = effective(g, old).map((l) =>
            l.id === data.to
              ? {
                  ...l,
                  amount_paise: l.amount_paise + data.delta,
                  rate_paise: Math.round(
                    ((l.amount_paise + data.delta) * 1000) / l.quantity_milli,
                  ),
                  reason: r.reason,
                }
              : l,
          );
          saveLines(
            maker,
            newDoc(
              maker,
              "BUDGET",
              {
                ...JSON.parse(old.payload),
                reasonType: r.reason_type,
                change: r.reference,
                correction: false,
              },
              sum(lines),
              r.reason,
              {
                parent: old.id,
                revision:
                  Math.max(...documents(g, "BUDGET").map((x) => x.revision)) +
                  1,
              },
            ),
            lines,
          );
        }
        if (instance.status === "APPROVED" && r.kind === "RUN") {
          const { month, shares } = JSON.parse(r.payload);
          for (const share of shares)
            if (share.amount && sharesPosted(g.s, share.projectId))
              emit(deps, actor, "bud.overhead.allocated", {
                projectId: share.projectId,
                amountPaise: share.amount,
                docType: "BUD_POLICY",
                docId: r.id,
                docNo: r.reference,
                // A run of an earlier version has no month.
                postingDate: month ? monthDays(month)[1] : today(deps),
                costCode: "HOH-ADMIN",
                taxSplit: {},
              });
        }
        g.s.save("bud_documents", { state: instance.status }, r);
        if (r.kind === "BUDGET") syncRevision(g, own(g, r.id), instance);
      },
    };
  }
  return {
    ...deps,
    fileResolvers: {
      ...deps.fileResolvers,
      bud_documents(actor, id) {
        const d = store(deps, actor).find("bud_documents", id);
        if (
          !d ||
          !["BUDGET", "TRANSFER", "DRAWDOWN", "REVISION", "VARIATION"].includes(
            d.kind,
          )
        )
          return null;
        const projectId = d.project_id,
          allowed = (key) => can(actor, key, { projectId });
        return {
          projectId,
          purpose: "OTHER",
          canView:
            allowed(view) &&
            isEnabled(deps.db, flag, deps.config.mode, actor.companyId) &&
            (d.kind === "BUDGET" ||
              (allowed("bud.change.view") &&
                isEnabled(
                  deps.db,
                  "ff.bud.p1202",
                  deps.config.mode,
                  actor.companyId,
                ))),
          canAttach:
            (d.state === "SUBMITTED" &&
              canReadBudgetDocument(deps, actor, d) &&
              can(actor, "workflow.protocol.view", { projectId }) &&
              workflow({
                ...deps,
                workflowResolvers: { ...deps.workflowResolvers, ...resolvers },
              })
                .protocol(actor, { docType: kinds[d.kind], docId: d.id })
                .canAct.includes("return")) ||
            allowed(
              d.kind === "BUDGET" ? "bud.budget.edit" : "bud.change.create",
            ),
          approved: ["APPROVED", "SUPERSEDED"].includes(d.state),
          approvedKinds: ["PROOF"],
          attachmentKinds: ["PROOF"],
        };
      },
    },
    workflowResolvers: { ...deps.workflowResolvers, ...resolvers },
  };
}

export const CHANGE_STATUS = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  APPROVED: "Approved",
  RETURNED: "Returned for correction",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  WITHDRAWN: "Cancelled",
  SUPERSEDED: "Superseded by a revision",
};
export const BUDGET_STATUS = {
  ...CHANGE_STATUS,
  APPROVED: "Approved (locked)",
};
