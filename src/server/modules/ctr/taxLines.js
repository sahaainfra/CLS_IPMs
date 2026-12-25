import { can } from "../../platform/authz/index.js";
import {
  adviser,
  ctrFlag as flag,
  standardTaxLines,
  subHomeView,
  taxBases,
  taxKinds,
  taxManage,
} from "../../../shared/subcontracts.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { atomic, today } from "../updates/store.js";
import { chooseProject, ctrScope, everywhere } from "./service.js";
import { settingOf } from "./values.js";
const levelOf = (r) =>
  r.work_order_id
    ? "WORK_ORDER"
    : r.subcontractor_id
      ? "SUBCONTRACTOR"
      : r.project_id
        ? "PROJECT"
        : "COMPANY";
// From the widest to the narrowest. The last one that is there wins.
const order = ["COMPANY", "PROJECT", "SUBCONTRACTOR", "WORK_ORDER"];
const has = (gst) => gst === "REGISTERED";
// The section and the rate of the TDS master on a day, in basis points.
export function tdsOf(s, projectId, subcontractor, day) {
  const code = settingOf(s, projectId, "ctr.tax.tds_section"),
    row = s.one(
      "SELECT * FROM mdm_tds_sections WHERE company_id=? AND law='INCOME_TAX' AND state='ACTIVE' AND code=? AND effective_from<=? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1",
      s.c,
      code,
      day,
    );
  if (!row)
    return { section: code, rateBp: null, why: "Not in the TDS master" };
  const own = {
    section: row.section,
    section2025: row.section_code_2025 || null,
    thresholdPaise: row.threshold_paise,
  };
  if (!subcontractor)
    return {
      ...own,
      rateBp: null,
      individualBp: row.individual_milli / 10,
      otherBp: row.other_milli / 10,
      why: "Rate by the constitution of the subcontractor",
    };
  const c = subcontractor;
  if (c.pan_status !== "SEEN")
    return {
      ...own,
      rateBp: settingOf(s, projectId, "ctr.tax.tds_no_pan"),
      why: "PAN not seen",
    };
  if (
    c.lower_tds_bp !== null &&
    c.lower_tds_from <= day &&
    c.lower_tds_to >= day &&
    (!c.id ||
      s.one(
        "SELECT coalesce(sum(b.gross_paise),0) AS used FROM ctr_bills b JOIN ctr_work_orders o ON o.id=b.work_order_id WHERE b.company_id=? AND o.subcontractor_id=? AND b.state='APPROVED' AND b.deleted_at IS NULL AND b.billed_on BETWEEN ? AND ?",
        s.c,
        c.id,
        c.lower_tds_from,
        day,
      ).used < c.lower_tds_limit_paise)
  )
    return {
      ...own,
      rateBp: c.lower_tds_bp,
      limitPaise: c.lower_tds_limit_paise,
      why: "Lower deduction certificate " + c.lower_tds_no,
    };
  const single = ["INDIVIDUAL", "HUF"].includes(c.constitution);
  return {
    ...own,
    rateBp: (single ? row.individual_milli : row.other_milli) / 10,
    why: single ? "Individual or HUF" : "Not an individual or HUF",
  };
}
// Every line in force for a project, a subcontractor or a work order, with the
// level that set it.
export function taxLinesFor(s, { projectId, subcontractor, workOrderId }, day) {
  const saved = s
    .all(
      `SELECT * FROM ctr_tax_lines WHERE company_id=? AND deleted_at IS NULL AND effective_from<=? AND (effective_to IS NULL OR effective_to>=?)
       AND (project_id IS NULL OR project_id=?) AND (subcontractor_id IS NULL OR subcontractor_id=?) AND (work_order_id IS NULL OR work_order_id=?)
       ORDER BY effective_from,created_at,id`,
      s.c,
      day,
      day,
      projectId ?? "",
      subcontractor?.id ?? "",
      workOrderId ?? "",
    )
    .sort((a, b) => order.indexOf(levelOf(a)) - order.indexOf(levelOf(b)));
  const last = new Map(saved.map((r) => [r.code, r])),
    codes = new Set([
      ...standardTaxLines.map((l) => l.code),
      ...saved.map((r) => r.code),
    ]);
  return [...codes].map((code) => {
    const standard = standardTaxLines.find((l) => l.code === code),
      own = last.get(code),
      tds = standard?.master ? tdsOf(s, projectId, subcontractor, day) : null,
      rateBp =
        own?.rate_bp ??
        (tds
          ? tds.rateBp
          : standard?.setting
            ? settingOf(s, projectId, standard.setting)
            : null),
      // GST belongs to a subcontractor who is registered for it.
      out = code === "GST" && subcontractor && !has(subcontractor.gst_status);
    return {
      id: own?.id ?? code,
      code,
      name: own?.name ?? standard.name,
      kind: own?.kind ?? standard.kind,
      base: own?.base ?? standard.base,
      rateBp,
      amountPaise: own?.amount_paise ?? null,
      section: own?.section ?? tds?.section ?? null,
      section2025: own?.section ? null : (tds?.section2025 ?? null),
      split: own ? !!own.state_split : !!standard.split,
      from: own?.effective_from ?? null,
      to: own?.effective_to ?? null,
      active: (own ? !!own.active : !standard.off) && !out,
      level: own ? levelOf(own) : "STANDARD",
      note: out
        ? "No GST: the subcontractor is not registered for it"
        : (own?.note ?? tds?.why ?? standard?.note ?? null),
      reason: own?.reason ?? null,
      ...(tds?.individualBp !== undefined && {
        individualBp: tds.individualBp,
        otherBp: tds.otherBp,
      }),
      adviser,
      standard: !!standard,
      version: own?.version ?? null,
    };
  });
}
// The subcontractor and the work order that a line is asked for.
function scopes(g, q) {
  const { s, projectId } = g,
    order = q.workOrderId && s.find("ctr_work_orders", String(q.workOrderId)),
    subcontractor = s.find(
      "ctr_subcontractors",
      String(order?.subcontractor_id ?? q.subcontractorId ?? ""),
    );
  check(
    (!q.workOrderId || order?.project_id === projectId) &&
      (!q.subcontractorId || subcontractor?.id === q.subcontractorId),
    422,
    "Choose a work order and its subcontractor",
  );
  return { projectId, subcontractor, workOrderId: order?.id };
}
export function listTaxLines(deps, actor, q) {
  const { projects, project } = chooseProject(
      deps,
      actor,
      q.projectId,
      subHomeView,
    ),
    g = ctrScope(deps, actor, project, subHomeView, flag);
  return {
    project,
    projects,
    canChange: can(actor, taxManage, { projectId: project }),
    adviser,
    subcontractors: g.s
      .all(
        `SELECT r.id,r.reference,p.name FROM ctr_subcontractors r JOIN mdm_catalog p ON p.id=r.partner_id
         WHERE r.company_id=? AND r.state='APPROVED' AND r.deleted_at IS NULL AND EXISTS(SELECT 1 FROM json_each(r.projects) j WHERE j.value=?) ORDER BY r.reference`,
        g.s.c,
        project,
      )
      .map((r) => ({ id: r.id, name: r.reference + " · " + r.name })),
    workOrders: g.s
      .all(
        `SELECT o.id,o.reference,p.name FROM ctr_work_orders o JOIN ctr_subcontractors r ON r.id=o.subcontractor_id JOIN mdm_catalog p ON p.id=r.partner_id
         WHERE o.company_id=? AND o.project_id=? AND o.state NOT IN ('REJECTED','WITHDRAWN','CANCELLED') AND o.deleted_at IS NULL ORDER BY o.reference`,
        g.s.c,
        project,
      )
      .map((r) => ({ id: r.id, name: r.reference + " · " + r.name })),
    rows: taxLinesFor(g.s, scopes(g, q), today(deps)),
  };
}
const optional = (v, ok) => v === null || v === undefined || ok(v);
// One change of a line, at one level. A change of the past is not possible: it
// starts on a day from today, and the older row keeps its days.
function save(g, b, line) {
  const { s, deps, projectId } = g,
    day = today(deps),
    reason = String(b.reason ?? "").trim(),
    level = b.level,
    from = b.from ?? day;
  check(order.includes(level), 422, "Choose a level");
  check(
    !["COMPANY", "SUBCONTRACTOR"].includes(level) || everywhere(g, taxManage),
    403,
    "Company access needed",
  );
  const { subcontractor, workOrderId } = scopes(g, b);
  check(
    level !== "SUBCONTRACTOR" || subcontractor,
    422,
    "Choose a subcontractor",
  );
  check(level !== "WORK_ORDER" || workOrderId, 422, "Choose a work order");
  check(reason.length >= 5 && reason.length <= 300, 422, "Give a reason");
  check(
    date(from) && from >= day && optional(b.to, (v) => date(v) && v >= from),
    422,
    "Check the dates",
  );
  const rate = b.rateBp ?? line.rateBp ?? null,
    amount = b.amountPaise ?? line.amountPaise ?? null,
    active = b.active ?? line.active;
  check(
    optional(rate, (v) => Number.isInteger(v) && v >= 0 && v <= 10000) &&
      optional(amount, (v) => Number.isSafeInteger(v) && v >= 0) &&
      typeof active === "boolean" &&
      optional(b.section, (v) => valid(v) && v.length <= 60),
    422,
    "Check the rate",
  );
  check(!active || rate !== null || amount !== null, 422, "Enter the rate");
  const place = {
    project_id: ["COMPANY", "SUBCONTRACTOR"].includes(level) ? null : projectId,
    subcontractor_id: level === "SUBCONTRACTOR" ? subcontractor.id : null,
    work_order_id: level === "WORK_ORDER" ? workOrderId : null,
  };
  const fields = {
    ...place,
    code: line.code,
    name: line.name,
    kind: line.kind,
    base: line.base,
    // A line that is only switched keeps the rate of its setting or master.
    rate_bp: b.rateBp ?? (line.standard ? null : rate),
    amount_paise: amount,
    section: b.section ?? (line.standard ? null : (line.section ?? null)),
    state_split: +line.split,
    effective_from: from,
    effective_to: b.to ?? null,
    active: +active,
    note: line.standard ? null : (line.note ?? null),
    reason,
  };
  const same = s.one(
    `SELECT * FROM ctr_tax_lines WHERE company_id=? AND code=? AND effective_from=? AND deleted_at IS NULL
     AND coalesce(project_id,'')=? AND coalesce(subcontractor_id,'')=? AND coalesce(work_order_id,'')=?`,
    s.c,
    line.code,
    from,
    place.project_id ?? "",
    place.subcontractor_id ?? "",
    place.work_order_id ?? "",
  );
  return s.save("ctr_tax_lines", fields, same);
}
const scoped = (deps, actor, b) =>
  ctrScope(
    deps,
    actor,
    chooseProject(deps, actor, b?.projectId, taxManage).project,
    taxManage,
    flag,
  );
const answer = (g, b, code) =>
  taxLinesFor(g.s, scopes(g, b), b.from ?? today(g.deps)).find(
    (l) => l.code === code,
  );
export function addTaxLine(deps, actor, b) {
  const g = scoped(deps, actor, b),
    name = String(b.name ?? "").trim();
  check(name.length >= 2 && name.length <= 60, 422, "Enter the name");
  check(
    Object.hasOwn(taxKinds, b.kind) && Object.hasOwn(taxBases, b.base),
    422,
    "Choose a kind and a base",
  );
  const code = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  check(
    code &&
      !standardTaxLines.some((l) => l.code === code) &&
      !g.s.one(
        "SELECT 1 FROM ctr_tax_lines WHERE company_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        code,
      ),
    409,
    "A line with this name is there already",
  );
  return atomic(deps.db, () => {
    save(g, b, {
      code,
      name,
      kind: b.kind,
      base: b.base,
      split: false,
      active: true,
    });
    return answer(g, b, code);
  });
}
export function changeTaxLine(deps, actor, id, b) {
  const g = scoped(deps, actor, b),
    code =
      standardTaxLines.find((l) => l.code === id)?.code ??
      g.s.find("ctr_tax_lines", id)?.code;
  check(code, 404, "Line not found");
  return atomic(deps.db, () => {
    save(g, b, answer(g, { ...b, from: undefined }, code));
    return answer(g, b, code);
  });
}
