import { isEnabled } from "../core/flags.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import {
  moneyView,
  workOrderView,
  orderTypes,
} from "../../../shared/subcontracts.js";
import {
  createOrderRight,
  orderFlag,
  supplyType,
} from "../../../shared/workOrders.js";
import { check } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today, instant } from "../updates/store.js";
import { note, technical } from "../proc/workRfqs.js";
import { ctrScope, nextNumber } from "./service.js";
import { workItems } from "./budgetComparison.js";
import { itemsOf } from "./openingOrders.js";
import { eligibility } from "./registrationLife.js";
import { settingOf } from "./values.js";
import {
  scheduleDetails,
  mapItem,
  mapped,
  evaluate,
  sources,
  whole,
} from "./workBudget.js";
import {
  comparison,
  routeFor,
  standards,
  tax,
  termsFor,
  termsOf,
} from "./workTerms.js";

export const orders = "ctr_work_orders",
  lines = "ctr_work_order_items";
export const live = (o) => ["APPROVED", "ISSUED", "CLOSED"].includes(o.state);
export const status = (o) =>
  o.state === "ISSUED" && o.accepted_at
    ? "ACCEPTED"
    : o.state === "RETURNED"
      ? "DRAFT"
      : o.state;
export const own = (g, o) =>
  o.created_by === g.s.me &&
  can(g.actor, createOrderRight, { projectId: g.projectId });
export function orderScope(deps, a, id, right = workOrderView) {
  check(a?.userId, 401, "Sign in required");
  const s = store(deps, a);
  const o = s.find(orders, id);
  check(o, 404, "Work order not found");
  return { ...ctrScope(deps, a, o.project_id, right, orderFlag), o };
}
export function party(g, id) {
  const f = g.s.find("ctr_subcontractors", id || "");
  check(
    f && JSON.parse(f.projects).includes(g.projectId),
    422,
    "Choose a subcontractor of this project",
  );
  return { ...f, name: g.s.find("mdm_catalog", f.partner_id).name };
}
function catalogue(s, id, projectId) {
  const r = s.one(
    "SELECT i.id,i.name,coalesce(p.stock_unit,p.unit) unit FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.id=? AND i.project_id=? AND i.deleted_at IS NULL",
    s.c,
    id || "",
    projectId,
  );
  check(r?.unit, 422, "Choose a material with a unit");
  return r;
}
export function choices(deps, a, p) {
  const g = ctrScope(deps, a, p, createOrderRight, orderFlag),
    { s } = g,
    src = sources(g);
  const firms = s
    .all(
      "SELECT id FROM ctr_subcontractors WHERE company_id=? AND state='APPROVED' AND deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(projects) WHERE value=?)",
      s.c,
      p,
    )
    .map(({ id }) => {
      const f = party(g, id);
      return { id, name: f.name, ...tax(g, f, today(deps)) };
    });
  const comparisons = s.all(
    "SELECT id,reference FROM proc_comparisons WHERE company_id=? AND project_id=? AND state='APPROVED' AND work_choice IS NOT NULL AND deleted_at IS NULL",
    s.c,
    p,
  );
  return {
    firms,
    comparisons,
    boq: src.boq,
    wbs: src.wbs,
    activities: src.activities.filter((l) => l.state === "APPROVED"),
    budgets: src.lines.map(({ wbs_code, cost_code, resource, id }) => ({
      wbsCode: wbs_code,
      costCode: cost_code,
      resource,
      id,
    })),
    terms: standards(g, src.contract),
    materials: s.all(
      "SELECT i.id,i.name FROM mdm_items i JOIN mdm_item_profiles p ON p.id=i.id WHERE i.company_id=? AND i.project_id=? AND i.deleted_at IS NULL AND p.deleted_at IS NULL AND coalesce(p.stock_unit,p.unit) IS NOT NULL ORDER BY i.name",
      s.c,
      p,
    ),
  };
}
function materials(g, b, items) {
  for (const rows of [b.freeIssue, b.chargeable, b.machines]) {
    check(
      rows == null ||
        (Array.isArray(rows) && rows.every((x) => x && typeof x === "object")),
      422,
      "Check the material and machine lists",
    );
  }
  const charged = new Set((b.chargeable || []).map(x=>x.itemId));
  check(charged.size === (b.chargeable || []).length && !(b.freeIssue || []).some(x=>charged.has(x.itemId)),422,"Check the material and machine lists");
  const read = (x, free) => {
    const m = catalogue(g.s, x.itemId, g.projectId);
    const row = { item_id: m.id, name: m.name, unit: m.unit };
    if (!free) return { ...row, handling_bp: whole(x.handlingBp ?? 0, 10000) };
    const basis = x.basis || "ISSUE_RATE";
    check(
      items.some((i) => i.wbsCode === x.wbsCode) &&
        ["ISSUE_RATE", "ISSUE_RATE_PLUS_PCT", "FIXED"].includes(basis),
      422,
      "Check the free issue WBS and recovery basis",
    );
    return {
      ...row,
      wbs_code: x.wbsCode,
      basis,
      scrap_credit_bp: whole(x.scrapCreditBp ?? Math.round((x.scrapCreditPct??0)*100),10000),
      replacement_paise: whole(x.replacementPaise??0,Number.MAX_SAFE_INTEGER),
      per_unit_milli:x.perUnitMilli==null?null:whole(x.perUnitMilli,Number.MAX_SAFE_INTEGER,1),
      plant_grade:x.plantGrade||null,
      allowance_bp: whole(x.allowanceBp ?? 0, 10000),
      markup_bp: whole(x.markupBp ?? 0, 10000),
      fixed_rate_paise: whole(
        x.fixedRatePaise ?? 0,
        Number.MAX_SAFE_INTEGER,
        basis === "FIXED" ? 1 : 0,
      ),
    };
  };
  return {
    freeIssue: (b.freeIssue || []).map((x) => read(x, true)),
    chargeable: (b.chargeable || []).map((x) => read(x, false)),
    machines: (b.machines || []).map((m) => {
      const name = note(m.name),
        unit = note(m.unit);
      check(name && unit, 422, "Enter the machine and hire unit");
      return { name, unit, ratePaise: whole(m.ratePaise) };
    }),
  };
}
function related(s, o) {
  const get = (t) =>
    s.all(
      "SELECT * FROM ctr_wo_" +
        t +
        " WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL",
      s.c,
      o.id,
    );
  return {
    freeIssue: get("free_issue").map((r) => ({
      itemId: r.item_id,
      name: r.name,
      unit: r.unit,
      wbsCode: r.wbs_code,
      basis: r.basis,
      scrapCreditBp:r.scrap_credit_bp,replacementPaise:r.replacement_paise,perUnitMilli:r.per_unit_milli,plantGrade:r.plant_grade,
      allowanceBp: r.allowance_bp,
      markupBp: r.markup_bp,
      fixedRatePaise: r.fixed_rate_paise,
    })),
    chargeable: get("chargeable").map((r) => ({
      itemId: r.item_id,
      name: r.name,
      unit: r.unit,
      handlingBp: r.handling_bp,
    })),
  };
}
export function saveOrder(deps, a, input, key, csId = null, id = null) {
  const g = id
    ? orderScope(deps, a, id, createOrderRight)
    : ctrScope(deps, a, input.projectId, createOrderRight, orderFlag);
  const { s, projectId: project_id, o } = g;
  if (o) {
    check(own(g, o), 403, "Only the maker can edit");
    check(
      status(o) === "DRAFT" &&
        o.source !== "OPENING" &&
        input.version === o.version,
      409,
      "Refresh your draft. Approved orders need an amendment",
    );
  }
  const c = comparison(g, o?.comparison_id || csId);
  const previous = o ? JSON.parse(o.order_detail) : {};
  const b = o
    ? {
        ...previous,
        ...related(s, o),
        title: o.title,
        subcontractorId: o.subcontractor_id,
        type: o.type,
        reason: o.reason || "",
        startsOn: o.starts_on,
        endsOn: o.ends_on,
        ...input,
        terms: { ...previous.terms, ...input.terms },
      }
    : input;
  const f = party(g, b.subcontractorId || c?.chosenId),
    type = b.type || "ITEM_RATE",
    reason = note(b.reason);
  check(Object.hasOwn(orderTypes, type), 422, "Choose a type");
  check(
    c || reason.length >= 10,
    422,
    "Explain the negotiated order in at least ten characters",
  );
  const src = sources(g),
    defaults = standards(g, src.contract),
    base = termsFor(defaults, c);
  const raw =
    b.items ??
    (o
      ? itemsOf(s, id).map((l) => mapped(src, o, l))
      : c?.lines.map((l) => ({
          ...l,
          comparisonLineId: l.id,
          ratePaise: l.pick.ratePaise,
        })));
  check(
    Array.isArray(raw) && raw.length && raw.length <= 500,
    422,
    "Add work items",
  );
  const items = raw.map((l) => mapItem(src, type, l));
  const amount_paise = whole(items.reduce((t, l) => t + l.amountPaise, 0));
  const problem = eligibility(
    s,
    f,
    project_id,
    today(deps),
    "order",
    amount_paise,
  );
  check(!problem, 422, problem);
  const starts_on = b.startsOn || null,
    ends_on = b.endsOn || null;
  check(
    (!starts_on || date(starts_on)) &&
      (!ends_on || date(ends_on)) &&
      (!starts_on || !ends_on || ends_on >= starts_on),
    422,
    "Check start and end dates",
  );
  const termsReason = note(b.termsReason),
    ordered_on = o?.ordered_on || today(deps);
  const detail = {
    ...materials(g, b, items),
    ...termsOf(defaults, base, b.terms, termsReason),
    termsReason,
    ...tax(g, f, ordered_on),
    comparison: c?.reference || null,
  };
  const t = detail.terms,
    decision = routeFor(c, f.id, items, detail);
  evaluate(g, items, id, true);
  const row = {
    project_id,
    reference: o?.reference || nextNumber(g, "WO", key),
    ordered_on,
    starts_on,
    ends_on,
    subcontractor_id: f.id,
    source: c ? "CS" : "NEGOTIATED",
    comparison_id: c?.id || null,
    title: note(b.title ?? c?.scope.scope),
    type,
    amount_paise,
    reason,
    route: decision.route,
    retention_bp: t.retentionBp,
    retention_rule: t.retentionRule,
    security_bp: t.securityBp,
    advance_bp: t.advanceBp,
    advance_recovery_bp: t.advanceRecoveryBp,
    payment_days: t.paymentDays,
    tolerance_bp: t.toleranceBp,
    terms: t.clauses,
    gst_mode: detail.gstMode,
    gst_bp: detail.gstBp,
    tds_section: detail.tdsSection,
    ld_terms: JSON.stringify([t.ldBp, t.ldCapBp]),
    order_detail: JSON.stringify({ ...detail, ...decision }),
  };
  const work_order_id = s.save(orders, row, o);
  const add = (table, rows) => {
    if (o)
      for (const old of s.all(
        "SELECT * FROM " +
          table +
          " WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL",
        s.c,
        id,
      ))
        s.save(table, { deleted_at: instant(deps) }, old);
    for (const r of rows) s.save(table, { ...r, work_order_id, project_id });
  };
  add(
    lines,
    items.map((l, position) => ({
      position,
      description: l.description,
      boq_line_id: l.boqLineId,
      client_boq_code: l.client?.itemCode || null,
      client_rate_paise: l.clientRatePaise,
      wbs_code: l.wbsCode,
      budget_line_id: l.budgetLineId,
      cost_code: l.costCode,
      activity_id: l.activityId,
      unit: l.unit,
      quantity_milli: l.quantityMilli,
      rate_paise: l.ratePaise,
      amount_paise: l.amountPaise,
      gate_result: l.gate.decision,
      gate_words: l.gate.result,
      work_detail: JSON.stringify({
        drawing: l.drawing,
        comparisonLineId: l.comparisonLineId,
        resource: l.resource,
        notInBoq: l.notInBoq,
        internalReason: l.internalReason,
        milestones: l.milestones,
      }),
    })),
  );
  add("ctr_wo_free_issue", detail.freeIssue);
  add("ctr_wo_chargeable", detail.chargeable);
  return readOrder(deps, a, work_order_id);
}
function progress(g) {
  return new Map(workItems(g).map((l) => [l.id, l]));
}
export function evaluated(g, record = false, totals = progress(g)) {
  const src = sources(g),
    o = g.o;
  return evaluate(
    g,
    itemsOf(g.s, o.id).map((l) => {
      const item = mapped(src, o, l),
        v = totals.get(l.id);
      const certifiedPaise = v?.billedPaise ?? item.certifiedPaise;
      return {
        ...item,
        certifiedPaise,
        certifiedMilli: v?.billedMilli ?? item.certifiedMilli,
        billedMilli: v?.billedMilli ?? item.certifiedMilli,
        measuredMilli: v?.measuredMilli ?? item.certifiedMilli,
        openPaise: o.state === "CLOSED" ? 0 : item.amountPaise - certifiedPaise,
      };
    }),
    o.id,
    record,
    live(o),
  );
}
function summary(g, o, items) {
  const { s, projectId } = g,
    money = can(g.actor, moneyView, { projectId }),
    f = party(g, o.subcontractor_id);
  const waiting =
    o.state === "SUBMITTED"
      ? workflow(g.deps).waitingNames(g.actor, o.route, o.id)
      : [];
  const certified = items.reduce((t, i) => t + i.certifiedPaise, 0);
  return {
    id: o.id,
    version: o.version,
    reference: o.reference,
    projectId,
    subcontractorId: f.id,
    subcontractor: f.name,
    type: o.type,
    supply: supplyType(o.type),
    title: o.title || o.paper_no,
    source: o.source,
    route: o.route,
    comparisonId: o.comparison_id,
    startsOn: o.starts_on,
    endsOn: o.ends_on,
    orderedOn: o.ordered_on,
    approvedOn: o.approved_on,
    issuedAt: o.issued_at,
    acceptedAt: o.accepted_at,
    state: status(o),
    waitingWith: waiting.join(", "),
    gateWord: items.find((l) => l.gate.blocked)?.gate.result || "Within budget",
    money,
    ...(money && {
      amountPaise: o.amount_paise,
      certifiedPaise: certified,
      openPaise: o.state === "CLOSED" ? 0 : o.amount_paise - certified,
      certifiedPct: o.amount_paise
        ? Math.round((certified * 10000) / o.amount_paise) / 100
        : 0,
    }),
  };
}
export function listOrders(deps, a, q) {
  const projects = store(deps, a)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      a.companyId,
    )
    .filter(
      (p) =>
        can(a, workOrderView, { projectId: p.code }) &&
        (!q.projectId || q.projectId === "all" || p.code === q.projectId),
    );
  check(projects.length, 403, "Subcontracts access denied");
  const rows = projects.flatMap(({ code }) => {
    const g = ctrScope(deps, a, code, workOrderView, orderFlag);
    const totals = progress(g);
    return g.s
      .all(
        "SELECT * FROM ctr_work_orders WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY created_at DESC",
        g.s.c,
        code,
      )
      .filter(
        (o) =>
          (!q.subcontractorId || o.subcontractor_id === q.subcontractorId) &&
          (!q.status || status(o) === q.status),
      )
      .map((o) => summary(g, o, evaluated({ ...g, o }, false, totals)));
  });
  return {
    rows,
    projects,
    canCreate: projects.some((p) =>
      can(a, createOrderRight, { projectId: p.code }),
    ),
  };
}
export function readOrder(deps, a, id) {
  if (/^WOP?-\d+$/.test(id)) {
    check(a?.userId, 401, "Sign in required");
    const db = store(deps, a);
    id =
      db.one(
        "SELECT id FROM ctr_work_orders WHERE company_id=? AND reference=? AND deleted_at IS NULL",
        db.c,
        id,
      )?.id || id;
  }
  const g = orderScope(deps, a, id),
    { s, projectId: p, o } = g,
    items = evaluated(g);

  scheduleDetails(g, items);
  const row = summary(g, o, items),
    maker = own(g, o),
    opening = o.source === "OPENING";
  const documents = (table) =>
    s.all(
      "SELECT id,reference,state FROM " +
        table +
        " WHERE company_id=? AND work_order_id=? AND deleted_at IS NULL",
      s.c,
      id,
    );
  const changesEnabled = isEnabled(
    deps.db,
    "ff.ctr.p1707",
    deps.config.mode,
    a.companyId,
  );
  const data = {
    ...row,
    changesEnabled,
    canCheckMeasurement:
      changesEnabled &&
      live(o) &&
      o.state !== "CLOSED" &&
      can(a, "ctr.jms.view", { projectId: p }),
    canCheck: can(a, "bud.check.use", { projectId: p }),
    canEdit: maker && row.state === "DRAFT",
    canIssue: maker && row.state === "APPROVED",
    canAccept: maker && row.state === "ISSUED",
    canCopy:
      row.state === "REJECTED" && can(a, createOrderRight, { projectId: p }),
    canMeasure: live(o) && o.state !== "CLOSED",
    canBill: (opening || !!o.accepted_at) && live(o) && o.state !== "CLOSED",
    measurements: documents("ctr_measurements"),
    bills: documents("ctr_bills"),
    revisions: [
      { revision: o.revision, reference: o.reference, state: row.state },
    ],
  };
  if (!row.money)
    return {
      ...data,
      items: items.map((l) => ({
        id: l.id,
        description: l.description,
        quantityMilli: l.quantityMilli,
        certifiedMilli: l.certifiedMilli,
        measuredMilli: l.measuredMilli,
        billedMilli: l.billedMilli,
        unit: l.unit,
        wbsCode: l.wbsCode,
        activity: l.activity,
        boqLineId: l.boqLineId,
        gate: { result: l.gate.result },
      })),
    };
  const details = JSON.parse(o.order_detail || "{}"),
    f = party(g, o.subcontractor_id),
    meta = JSON.parse(f.categories);
  const instance = s.one(
    "SELECT doc_type FROM wf_instances WHERE company_id=? AND doc_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
    s.c,
    id,
  );
  const protocol = instance
    ? workflow(deps).protocol(a, { docType: instance.doc_type, docId: id })
    : null;
  const project = s.one(
    "SELECT name,place FROM proj_projects WHERE company_id=? AND code=?",
    s.c,
    p,
  );
  return {
    ...data,
    ...details,
    ...related(s, o),
    items,
    project,
    reason: o.reason,
    protocol,
    docType: instance?.doc_type,
    history: JSON.parse(o.acceptance || "{}").history || [],
    maker: s.person(o.created_by)?.name,
    firm: {
      ...technical({ ...g, cost: true }, f),
      class: meta.class,
      limit: settingOf(s, p, "ctr.sub.class_limits")[meta.class],
    },
    terms: details.terms || {
      retentionBp: o.retention_bp,
      advanceBp: o.advance_bp,
      paymentDays: o.payment_days,
      advanceRecoveryBp: o.advance_recovery_bp,
    },
    attachments: s.all(
      "SELECT f.id,f.name,r.kind FROM core_record_files r JOIN core_files f ON f.id=r.file_id WHERE r.company_id=? AND r.entity_type='ctr_work_orders' AND r.entity_id=? AND r.deleted_at IS NULL AND f.deleted_at IS NULL",
      s.c,
      id,
    ),
  };
}

export function copyOrder(deps, a, id, key) {
  const x = readOrder(deps, a, id);
  check(x.canCopy, 409, "Choose a rejected work order");
  return saveOrder(deps, a, x, key, x.comparisonId);
}
