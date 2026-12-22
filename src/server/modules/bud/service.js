import { date } from "../hr/validators.js";
import { randomUUID } from "node:crypto";
import { store, today } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { issueNumber } from "../core/numbering/index.js";
import { parseProjectId } from "../../platform/widgets/home.js";
import { activePack, list } from "../proj/commercial.js";
import { projectData } from "../proj/setup.js";
import { withTax } from "../../../client/modules/proj/contractTerms.js";
export const view = "bud.budget.view",
  flag = "ff.bud.p1201";
const codes = {
  MATERIAL: "MAT-OTH",
  LABOUR: "LAB-SKL",
  EQUIPMENT: "PLT-HIRE",
  TRANSPORT: "PLT-HIRE",
  SUBCONTRACT: "SUB-CIV",
  OTHER: "SOH-EST",
  OVERHEAD: "SOH-EST",
  CONTINGENCY: "SOH-EST",
  RESERVE: "SOH-EST",
};
export const kinds = {
  BUDGET: "BUD_BUDGET",
  TRANSFER: "BUD_CHANGE",
  DRAWDOWN: "BUD_CONTINGENCY",
  CONFIG: "BUD_POLICY",
  DEPARTMENT: "BUD_POLICY",
  ALLOCATION: "BUD_POLICY",
};
export const sum = (rows, key = "amount_paise") =>
  rows.reduce((n, r) => n + r[key], 0);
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
export function describe(g, d) {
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
    reason: d.reason,
    due: d.due_on,
    amountPaise: d.amount_paise,
    parentId: d.parent_id,
    owner: g.s.person(d.created_by)?.name,
    details: JSON.parse(d.payload),
    protocol,
  };
}
export function budgetMargin(g, d) {
  check(d.kind === "BUDGET", 422, "Choose a budget");
  const lines = effective(g, d),
    { salePaise, targetPct } = JSON.parse(d.payload);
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
function newDoc(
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
        : ["DRAWDOWN", "TRANSFER"].includes(kind)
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
      payload: JSON.stringify(payload),
    },
    null,
    id,
  );
  return own(g, id);
}
function saveLines(g, doc, lines) {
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
    g.s.save("bud_lines", {
      budget_id: doc.id,
      project_id: g.projectId,
      category,
      cost_code: codes[category],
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
  }
  return doc;
}
export function createBudgetService(g) {
  const right = () => required(g, "bud.budget.create");
  function generate(b) {
    right();
    check(
      !documents(g, "BUDGET").some(
        (d) => !["REJECTED", "WITHDRAWN"].includes(d.state),
      ),
      409,
      "Amend the current budget",
    );
    const p = projectData(g),
      pack = activePack(g),
      records = list(g, "proj_records");
    const versions = list(g, "proj_contract_versions").filter(
      (v) => v.vtype === "CONTRACT",
    );
    const approved = versions.filter((v) =>
      records.some((r) => r.id === v.record_id && r.state === "APPROVED"),
    );
    const version =
      approved.find((v) => v.record_id === pack?.source_id) || approved.at(-1);
    check(
      p?.approval === "APPROVED" && pack?.state === "APPROVED" && version,
      422,
      "Approved baseline and contract BOQ required",
    );
    const wbs = list(g, "proj_wbs"),
      items = list(g, "est_items"),
      analyses = list(g, "est_documents");
    // Older BOQs retain WBS references but have no explicit estimate ID.
    const sections = new Map(
      list(g, "est_sections").map((s) => [s.id, s.estimate_id]),
    );
    const source = list(g, "proj_boq_lines").filter(
      (r) => r.record_id === version.record_id,
    );
    const imported = list(g, "proj_boq_items").filter(
      (r) => r.record_id === version.record_id,
    );
    const norms = list(g, "proj_boq_line_norms");
    const codes = new Set(
      source
        .map((l) => wbs.find((w) => w.id === l.wbs_id)?.code)
        .filter(Boolean),
    );
    const matchingIds = new Set(
      items
        .filter((l) => codes.has(l.wbs_code))
        .map((l) => sections.get(l.section_id)),
    );
    const estimateId =
      version.estimate_id ||
      (matchingIds.size === 1 ? [...matchingIds][0] : null);
    const estimate = analyses.find(
      (r) => r.id === estimateId && r.kind === "ESTIMATE",
    );
    const lines = (imported.length ? imported : source).map((l) => {
      const w = wbs.find((r) => r.id === l.wbs_id || r.code === l.wbs_code);
      check(w, 422, "Map the BOQ before generating");
      const item = items.find(
        (r) =>
          r.id === l.source_item_id ||
          (sections.get(r.section_id) === estimateId && r.wbs_code === w.code),
      );
      const ra = analyses.find((r) => r.id === item?.analysis_id);
      const unitCost =
        sum(norms.filter((n) => n.item_id === l.id)) ||
        ra?.direct_paise ||
        l.rate_paise;
      const amount = Math.round((unitCost * l.quantity_milli) / 1000);
      return {
        wbs_code: w.code,
        resource: l.title || item?.title || w.name,
        category: "MATERIAL",
        quantity_milli: l.quantity_milli,
        unit: l.unit,
        rate_paise: unitCost,
        generated_paise: amount,
        amount_paise: amount,
        sale_paise: Math.round((l.rate_paise * l.quantity_milli) / 1000),
      };
    });
    check(lines.length, 422, "No contract BOQ lines");
    const cfg = documents(g, "CONFIG").find((d) => d.state === "APPROVED");
    const payload = {
      pack: pack.reference,
      packId: pack.id,
      boq: version.record_id,
      estimate: estimate?.doc_no,
      estimateRevision: version.estimate_revision || estimate?.revision,
      start: p.contract.start,
      end: p.contract.completion,
      salePaise: p.contract.valuePaise,
      withGst: withTax(p.contract),
      targetPct: cfg ? JSON.parse(cfg.payload).targetPct : 5,
    };
    return saveLines(
      g,
      newDoc(
        g,
        "BUDGET",
        payload,
        sum(lines),
        b.reason || "Generated from baseline",
      ),
      lines,
    );
  }
  function amend(d, b) {
    right();
    check(
      current(g)?.id === d.id &&
        !documents(g, "BUDGET").some((r) =>
          ["DRAFT", "SUBMITTED", "RETURNED"].includes(r.state),
        ),
      409,
      "Choose the current approved budget",
    );
    const lines = effective(g, d);
    return saveLines(
      g,
      newDoc(g, "BUDGET", JSON.parse(d.payload), sum(lines), b.reason, {
        parent: d.id,
        revision: d.revision + 1,
        due: b.due,
      }),
      lines,
    );
  }
  function adjust(d, b) {
    editable(g, d);
    right();
    check(
      valid(b.reason) && Array.isArray(b.lines) && b.lines.length,
      422,
      "Give the reason and adjusted lines",
    );
    for (const l of b.lines) {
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
          cost_code: codes[category],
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
      g.s.save("bud_phases", { deleted_at: today(g.deps) }, r);
    return own(g, d.id);
  }
  function phase(d, b) {
    editable(g, d);
    right();
    check(
      b.profile === "SCURVE" && !phases(g, d).length,
      422,
      "Choose SCURVE on an unphased budget",
    );
    const { start, end, salePaise } = JSON.parse(d.payload);
    const months = [];
    for (
      let day = start.slice(0, 7) + "-01";
      day <= end && months.length < 1200;
      day =
        new Date(Date.parse(day) + 32 * 86400000).toISOString().slice(0, 7) +
        "-01"
    )
      months.push(day.slice(0, 7));
    const cumulative = (amount, i) => {
      const t = i / months.length;
      return Math.round(amount * t * t * (3 - 2 * t));
    };
    months.forEach((month, i) => {
      const delta = (amount) =>
        cumulative(amount, i + 1) - cumulative(amount, i);
      g.s.save("bud_phases", {
        project_id: g.projectId,
        budget_id: d.id,
        profile: b.profile,
        month,
        cost_paise: delta(d.amount_paise),
        sale_paise: delta(salePaise),
      });
    });
    return d;
  }
  return { generate, amend, phase, adjust };
}
export const phases = (g, d) =>
  list(g, "bud_phases").filter((r) => r.budget_id === d.id);
function editable(g, d) {
  check(d.kind === "BUDGET" && d.created_by === g.s.me, 403, "Maker only");
  check(["DRAFT", "RETURNED"].includes(d.state), 409, "Budget locked");
}
export function changeBudget(g, b) {
  required(g, "bud.change.create");
  const d = current(g);
  check(
    d && ["DRAWDOWN", "TRANSFER"].includes(b.kind) && integer(b.amountPaise),
    422,
    "Check budget and amount",
  );
  const lines = effective(g, d),
    from = lines.find((l) => l.id === b.from),
    to = lines.find((l) => l.id === b.to);
  check(
    from &&
      to &&
      from !== to &&
      from.amount_paise >= b.amountPaise &&
      to.wbs_code &&
      (b.kind === "DRAWDOWN"
        ? from.category === "CONTINGENCY"
        : !!from.wbs_code),
    422,
    "Check source, balance and destination",
  );
  return newDoc(
    g,
    b.kind,
    {
      percent: Math.round((b.amountPaise * 10000) / d.amount_paise) / 100,
      from: from.id,
      to: to.id,
      source: from.wbs_code || from.resource,
      target: to.wbs_code,
    },
    b.amountPaise,
    b.reason,
    { parent: d.id, due: b.due },
  );
}
export function ledgerConfig(g, kind, b) {
  required(g, "bud.budget.create");
  let payload,
    amount = 0;
  if (kind === "CONFIG") {
    check(
      ["pr", "po", "wo", "other"].every((k) =>
        ["Block", "Warn"].includes(b[k]),
      ) &&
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
      kind === "ALLOCATION" && b.method === "REVENUE",
      422,
      "Check allocation rule",
    );
    payload = { method: b.method };
  }
  return newDoc(g, kind, payload, amount, b.reason);
}
function validateSubmission(g, d) {
  check(d.created_by === g.s.me, 403, "Maker only");
  check(["DRAFT", "RETURNED"].includes(d.state), 409, "Already submitted");
  required(
    g,
    ["DRAWDOWN", "TRANSFER"].includes(d.kind)
      ? "bud.change.create"
      : "bud.budget.create",
  );
  if (d.kind === "BUDGET")
    check(
      phases(g, d).length && sum(phases(g, d), "cost_paise") === d.amount_paise,
      422,
      "Generate phasing first",
    );
}
export function submit(g, d, key) {
  validateSubmission(g, d);
  const f = workflow(g.deps),
    docType = kinds[d.kind];
  if (d.state === "RETURNED")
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
          can(actor, view, { projectId }) &&
          isEnabled(deps.db, flag, deps.config.mode, actor.companyId)
        );
      },
      resubmitAmount(actor, instance) {
        const g = budgetScope(deps, actor, instance.project_id),
          d = own(g, instance.doc_id);
        validateSubmission(g, d);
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
        const g = budgetScope(deps, actor, instance.project_id),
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
        g.s.save("bud_documents", { state: instance.status }, r);
      },
    };
  }
  return {
    ...deps,
    workflowResolvers: { ...deps.workflowResolvers, ...resolvers },
  };
}
