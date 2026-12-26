import { can } from "../../platform/authz/index.js";
import {
  rfqView,
  rfqStates,
  orderStates,
  rfqCreate,
  comparisonCreate,
  comparisonView,
  quoteEnter,
} from "../../../shared/procurement.js";
import { moneyView, workOrderView } from "../../../shared/subcontracts.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, today } from "../updates/store.js";
import { isEnabled } from "../core/flags.js";
import {
  chooseProject,
  procScope,
  nextNumber,
  budgetInForce,
} from "./service.js";
import { eligibility, holdReasons } from "../ctr/registrationLife.js";
import { history } from "../ctr/ratings.js";
import { workflow } from "../../platform/workflow/service.js";

export const workFlag = "ff.ctr.p1705";
export function workEnabled(deps, a, projectId) {
  return (
    isEnabled(deps.db, workFlag, deps.config.mode, a.companyId) &&
    can(a, workOrderView, { projectId }) &&
    can(a, moneyView, { projectId })
  );
}
export function scope(deps, a, p, right) {
  const g = procScope(deps, a, p, workOrderView, workFlag);
  const has = (k) => can(a, k, { projectId: p });
  // A commercial reviewer can read the work package through the subcontract menu.
  check(
    has(moneyView) && (has(right) || [comparisonView, rfqView].includes(right)),
    403,
    "Work RFQ access denied",
  );
  return { ...g, has, cost: has(moneyView) };
}
export function workDocument(deps, a, id, comparison = false) {
  check(a?.userId, 401, "Sign in required");
  const table = comparison ? "proc_comparisons" : "proc_rfqs";
  const r = store(deps, a).one(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL",
    a.companyId,
    String(id),
    String(id),
  );
  return (comparison ? r?.work_choice : r?.kind === "WORK") ? r : null;
}
export const child = (g, table, field, id) =>
  g.s.all(
    "SELECT * FROM " +
      table +
      " WHERE company_id=? AND project_id=? AND " +
      field +
      "=? AND deleted_at IS NULL ORDER BY rowid",
    g.s.c,
    g.projectId,
    id,
  );
export const note = (v = "", limit = 2000) => {
  check(typeof v === "string" && v.length <= limit, 422, "Check text length");
  return v.trim();
};
const count = (v, max = 1000000) => {
  check(Number.isSafeInteger(v) && v >= 0 && v <= max, 422, "Check the number");
  return v;
};
export function boqOf(g) {
  const args = [g.s.c, g.projectId];
  // Imported BOQ items can carry the same line_id as the original project BOQ.
  return g.s.all(
    `SELECT b.id,b.title description,b.unit,b.quantity_milli quantityMilli,b.rate_paise ratePaise,b.wbs_code wbsCode,b.item_code itemCode
 FROM proj_boq_items b JOIN proj_records r ON r.id=b.record_id WHERE b.company_id=? AND b.project_id=? AND b.deleted_at IS NULL AND r.state='APPROVED' AND r.deleted_at IS NULL
 UNION ALL SELECT l.id,coalesce(l.item_title,w.name),l.unit,l.quantity_milli,l.rate_paise,coalesce(l.wbs_code,w.code),l.item_code
 FROM proj_boq_lines l JOIN proj_wbs w ON w.id=l.wbs_id JOIN proj_records r ON r.id=l.record_id WHERE l.company_id=? AND l.project_id=? AND l.deleted_at IS NULL AND r.state='APPROVED' AND r.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM proj_boq_items i WHERE i.line_id=l.id AND i.deleted_at IS NULL) ORDER BY wbsCode`,
    ...args,
    ...args,
  );
}
function firms(g) {
  return g.s.all(
    `SELECT f.*,p.name FROM ctr_subcontractors f JOIN mdm_catalog p ON p.id=f.partner_id WHERE f.company_id=? AND f.deleted_at IS NULL AND p.deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(f.projects) WHERE value=?) ORDER BY f.reference`,
    g.s.c,
    g.projectId,
  );
}
function refuse(g, f, trade) {
  if (!f) return "Subcontractor not registered for this project";
  if (!JSON.parse(f.trades).includes(trade)) return "Trade does not match";
  if (f.state === "SUBMITTED") return "";
  return eligibility(g.s, f, g.projectId, today(g.deps), "comparison");
}
export function workStart(deps, a, p) {
  const g = scope(deps, a, p, rfqCreate),
    budgets = budgetInForce(g).lines;
  return {
    boq: boqOf(g).map(({ ratePaise, ...line }) => ({
      ...line,
      budgets: budgets
        .filter(
          (b) =>
            line.wbsCode === b.wbs_code ||
            line.wbsCode.startsWith(b.wbs_code + "."),
        )
        .map((b) => ({ id: b.id, code: b.cost_code, name: b.resource })),
    })),
    firms: firms(g)
      .map((f) => ({
        id: f.id,
        name: f.name,
        state: f.state,
        trades: JSON.parse(f.trades).filter((t) => !refuse(g, f, t)),
      }))
      .filter((f) => f.trades.length),
  };
}
export function createWork(deps, a, b, key) {
  const g = scope(deps, a, b.projectId, rfqCreate),
    { s, projectId: project_id } = g;
  const choices = workStart(deps, a, project_id),
    partners = firms(g);
  check(
    valid(b.trade) &&
      date(b.closesOn) &&
      (!b.siteVisit || (date(b.siteVisit) && b.siteVisit <= b.closesOn)),
    422,
    "Check trade and dates",
  );
  check(
    Array.isArray(b.lines) &&
      b.lines.length &&
      b.lines.length <= 500 &&
      new Set(b.lines.map((l) => l?.boqLineId)).size === b.lines.length,
    422,
    "Choose distinct BOQ lines",
  );
  check(
    Array.isArray(b.subcontractorIds) &&
      b.subcontractorIds.length &&
      new Set(b.subcontractorIds).size === b.subcontractorIds.length,
    422,
    "Choose subcontractors",
  );
  const vendors = b.subcontractorIds.map((id) => {
    const f = partners.find((r) => r.id === id);
    const why = refuse(g, f, b.trade);
    check(!why, 422, why);
    return f;
  });
  const lines = b.lines.map((l) => {
    const row = choices.boq.find((r) => r.id === l?.boqLineId);
    check(row, 422, "Choose the approved project BOQ");
    const budget = row.budgets.find((r) => r.id === l.budgetLineId);
    check(
      budget || (!row.budgets.length && !l.budgetLineId),
      422,
      "Select the budget for this WBS",
    );
    const quantity_milli = count(
      l.quantityMilli ?? row.quantityMilli,
      row.quantityMilli,
    );
    check(quantity_milli > 0, 422, "Enter the quantity");
    return {
      project_id,
      quantity_milli,
      unit: row.unit,
      description: row.description,
      work_source: JSON.stringify({
        boqLineId: row.id,
        wbsCode: row.wbsCode,
        budgetLineId: budget?.id ?? null,
        costCode: budget?.code ?? null,
      }),
    };
  });
  const spec = {
    trade: b.trade,
    scope: note(b.scope, 5000),
    siteVisit: b.siteVisit || null,
    materials: note(b.materials),
    machines: note(b.machines),
    water: note(b.water),
    power: note(b.power),
    retentionBp: count(b.retentionBp ?? 0, 10000),
    advanceBp: count(b.advanceBp ?? 0, 10000),
    paymentDays: count(b.paymentDays ?? 0, 3650),
    measurement: note(b.measurement),
  };
  check(spec.scope, 422, "Enter the scope of work");
  const rfq_id = s.save("proc_rfqs", {
    project_id,
    kind: "WORK",
    reference: nextNumber(g, "RFQ", key),
    closes_on: b.closesOn,
    work_scope: JSON.stringify(spec),
    state: "DRAFT",
  });
  for (const line of lines) s.save("proc_rfq_lines", { ...line, rfq_id });
  for (const f of vendors)
    s.save("proc_rfq_vendors", { project_id, rfq_id, vendor_id: f.partner_id });
  return workRfq(g, s.find("proc_rfqs", rfq_id));
}
export function technical(g, f) {
  const { s, projectId: p } = g;
  const latest = history(s, p, f.id)[0];
  const load = s.one(
    "SELECT count(*) n,coalesce(sum(amount_paise),0) total FROM ctr_work_orders WHERE company_id=? AND project_id=? AND subcontractor_id=? AND state IN ('APPROVED','ISSUED') AND closed_on IS NULL AND deleted_at IS NULL",
    s.c,
    p,
    f.id,
  );
  const site = s.one(
    "SELECT open_ncrs n FROM ctr_site_records WHERE company_id=? AND project_id=? AND subcontractor_id=? AND deleted_at IS NULL ORDER BY day DESC LIMIT 1",
    s.c,
    p,
    f.id,
  );
  let names = [];
  if (f.state === "SUBMITTED") {
    const req = s.one(
      "SELECT id FROM ctr_subcontractor_requests WHERE company_id=? AND subcontractor_id=? AND state='SUBMITTED' AND deleted_at IS NULL",
      s.c,
      f.id,
    );
    if (req)
      names = workflow(g.deps).waitingNames(g.actor, "CTR_SUB_REG", req.id);
  }
  return {
    id: f.id,
    reference: f.reference,
    name: f.name,
    state: f.state,
    waiting: names,
    band: latest?.band ?? null,
    openNcrs: site?.n ?? null,
    compliance: holdReasons(s, f, today(g.deps)) || f.state,
    liveOrders: load.n,
    loadPaise: g.cost ? load.total : null,
  };
}
export function workRfq(g, r) {
  const { s } = g,
    partners = firms(g),
    source = JSON.parse(r.work_scope);
  const invited = child(g, "proc_rfq_vendors", "rfq_id", r.id),
    quotes = child(g, "proc_quotes", "rfq_id", r.id);
  const vendors = invited.map((v) => {
    const f =
      partners.find((f) => f.partner_id === v.vendor_id) ??
      s.one(
        "SELECT f.*,p.name FROM ctr_subcontractors f JOIN mdm_catalog p ON p.id=f.partner_id WHERE f.company_id=? AND f.partner_id=?",
        s.c,
        v.vendor_id,
      );
    check(f, 409, "Registration no longer available");
    const q = quotes.find((q) => q.vendor_id === v.vendor_id);
    return {
      ...technical(g, f),
      quote: q
        ? {
            id: q.id,
            ...JSON.parse(q.work_offer),
            validTo: q.valid_to,
            lines: child(g, "proc_quote_lines", "quote_id", q.id).map((l) => ({
              id: l.id,
              lineId: l.rfq_line_id,
              ratePaise: l.rate_paise,
            })),
          }
        : null,
    };
  });
  const lines = child(g, "proc_rfq_lines", "rfq_id", r.id).map((l) => ({
    ...JSON.parse(l.work_source),
    id: l.id,
    description: l.description,
    quantityMilli: l.quantity_milli,
    unit: l.unit,
  }));
  return {
    ...source,
    id: r.id,
    reference: r.reference,
    kind: r.kind,
    state: r.state,
    closesOn: r.closes_on,
    projectId: g.projectId,
    vendors,
    lines,
    comparisonId: s.one(
      "SELECT id FROM proc_comparisons WHERE rfq_id=? AND deleted_at IS NULL AND state NOT IN ('REJECTED','WITHDRAWN')",
      r.id,
    )?.id,
    canEdit: g.has(rfqCreate),
    canQuote: g.has(quoteEnter),
    canCompare: g.has(comparisonCreate),
  };
}
export function sendWork(g, r) {
  check(r.state === "DRAFT", 409, "Already sent");
  const rows = child(g, "proc_rfq_vendors", "rfq_id", r.id),
    list = firms(g);
  for (const row of rows) {
    const why = refuse(
      g,
      list.find((f) => f.partner_id === row.vendor_id),
      JSON.parse(r.work_scope).trade,
    );
    check(!why, 422, why);
  }
  const sent_on = today(g.deps);
  for (const row of rows) g.s.save("proc_rfq_vendors", { sent_on }, row);
  g.s.save("proc_rfqs", { sent_on, state: "SENT" }, r);
  return workRfq(g, g.s.find("proc_rfqs", r.id));
}
export function quoteWork(g, r, b) {
  const { s, projectId: project_id } = g;
  check(r.state === "SENT", 409, "Send the request first");
  const rfq = workRfq(g, r),
    v = rfq.vendors.find((x) => x.id === b.subcontractorId);
  check(v, 422, "Choose an invited subcontractor");
  check(!v.quote, 409, "Quotation already entered");
  const why = refuse(
    g,
    firms(g).find((f) => f.id === v.id),
    rfq.trade,
  );
  check(!why, 409, why);
  check(
    typeof b.gstRegistered === "boolean" &&
      date(b.validTo) &&
      b.validTo >= (b.quotedOn || today(g.deps)) &&
      date(b.quotedOn || today(g.deps)) &&
      (b.quotedOn || today(g.deps)) <= today(g.deps) &&
      b.validTo >= today(g.deps),
    422,
    "Check GST and validity",
  );
  check(
    Array.isArray(b.lines) &&
      b.lines.length &&
      new Set(b.lines.map((l) => l?.lineId)).size === b.lines.length,
    422,
    "Check quotation lines",
  );
  const offer = {
    gstRegistered: b.gstRegistered,
    mobilisationDays: count(b.mobilisationDays),
    manpower: count(b.manpower),
    machines: note(b.machines),
    exceptions: note(b.exceptions),
  };
  const lines = b.lines.map((l) => {
    check(
      rfq.lines.some((x) => x.id === l?.lineId) &&
        Number.isSafeInteger(l.ratePaise) &&
        l.ratePaise > 0,
      422,
      "Check quoted line and rate",
    );
    return {
      project_id,
      rfq_line_id: l.lineId,
      rate_paise: l.ratePaise,
      landed_paise: l.ratePaise,
    };
  });
  const quote_id = s.save("proc_quotes", {
    project_id,
    rfq_id: r.id,
    vendor_id: s.find("ctr_subcontractors", v.id).partner_id,
    quoted_on: b.quotedOn || today(g.deps),
    valid_to: b.validTo,
    work_offer: JSON.stringify(offer),
  });
  for (const line of lines) s.save("proc_quote_lines", { quote_id, ...line });
  return workRfq(g, r);
}
export function workList(deps, a, q, comparisons = false) {
  check(a?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, workFlag, deps.config.mode, a.companyId),
    404,
    "Page unavailable",
  );
  const { projects } = chooseProject(deps, a, q.projectId, workOrderView);
  const selected = projects.filter(
    (p) =>
      (!q.projectId || q.projectId === "all" || p.code === q.projectId) &&
      can(a, moneyView, { projectId: p.code }),
  );
  check(selected.length, 403, "Project access required");
  const page = Number(q.page ?? 1),
    size = Number(q.size ?? 50);
  check(
    Number.isSafeInteger(page) &&
      page > 0 &&
      Number.isSafeInteger(page * size) &&
      Number.isInteger(size) &&
      size >= 1 &&
      size <= 100,
    422,
    "Check page and size",
  );
  check(
    !q.status || Object.hasOwn(comparisons ? orderStates : rfqStates, q.status),
    422,
    "Choose a status of the list",
  );
  const s = store(deps, a),
    doc = comparisons ? "c" : "r";
  const from = `FROM proc_rfqs r ${comparisons ? "JOIN proc_comparisons c ON c.rfq_id=r.id AND c.company_id=r.company_id AND c.project_id=r.project_id AND c.work_choice IS NOT NULL AND c.deleted_at IS NULL" : ""}
    WHERE r.company_id=? AND r.project_id IN (${selected.map(() => "?").join(",")})
    AND r.kind='WORK' AND r.deleted_at IS NULL ${q.status ? "AND " + doc + ".state=?" : ""}`;
  const args = [
    s.c,
    ...selected.map((p) => p.code),
    ...(q.status ? [q.status] : []),
  ];
  const rows = s
    .all(
      `SELECT ${doc}.id,${doc}.reference,${doc}.state,r.reference rfq,r.project_id projectId,r.work_scope,
    r.closes_on closesOn,(SELECT count(*) FROM proc_rfq_vendors v WHERE v.rfq_id=r.id AND v.deleted_at IS NULL) asked,
    (SELECT count(*) FROM proc_quotes q WHERE q.rfq_id=r.id AND q.deleted_at IS NULL) received
    ${from} ORDER BY ${doc}.reference DESC LIMIT ? OFFSET ?`,
      ...args,
      size,
      (page - 1) * size,
    )
    .map(({ work_scope, ...row }) => ({
      ...row,
      scope: JSON.parse(work_scope).scope,
    }));
  const creators = selected.filter((p) =>
    can(a, rfqCreate, { projectId: p.code }),
  );
  return {
    rows,
    page: { page, size, total: s.one("SELECT count(*) n " + from, ...args).n },
    projects: creators,
    canCreate: creators.length > 0,
  };
}
