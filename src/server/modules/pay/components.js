import {
  componentTypes,
  calculations,
  switches,
} from "../../../shared/payComponents.js";
import { validProject } from "../../../shared/numbering.js";
import { can } from "../../platform/authz/index.js";
import { revisions } from "../../platform/revisions/index.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { date } from "../hr/validators.js";
import { store, atomic } from "../updates/store.js";

export const entityType = "pay.component";
const table = "pay_components",
  view = "pay.payroll.view",
  create = "pay.payroll.create";
const enabled = (deps, a) =>
  isEnabled(deps.db, "ff.mdm.p16608", deps.config.mode, a.companyId);
function verify(deps, a, projectId, write = false) {
  check(a?.userId, 401, "Sign in required");
  check(enabled(deps, a), 404, "Pay components disabled");
  check(
    can(a, view, { projectId }) && (!write || can(a, create, { projectId })),
    403,
    "Component access denied",
  );
}
function definition(r) {
  return {
    code: r.code,
    name: r.name,
    type: r.type,
    taxable: !!r.taxable,
    pfWage: !!r.pf_wage,
    esiWage: !!r.esi_wage,
    pt: !!r.pt,
    calculation: r.calculation,
    order: r.sort_order,
    effectiveFrom: r.effective_from,
    active: !!r.active,
  };
}
function fields(d) {
  check(
    valid(d.name) &&
      componentTypes.includes(d.type) &&
      calculations.includes(d.calculation) &&
      switches.every((k) => typeof d[k] === "boolean") &&
      Number.isSafeInteger(d.order) &&
      d.order >= 0 &&
      d.order <= 2147483647 &&
      date(d.effectiveFrom),
    422,
    "Check component fields and effective date",
  );
  return {
    code: d.code,
    name: d.name.trim(),
    type: d.type,
    taxable: +d.taxable,
    pf_wage: +d.pfWage,
    esi_wage: +d.esiWage,
    pt: +d.pt,
    calculation: d.calculation,
    sort_order: d.order,
    effective_from: d.effectiveFrom,
    active: +d.active,
  };
}
export function componentOwner(deps) {
  const read = (a, id) => store(deps, a).find(table, id);
  const canViewType = (a) => enabled(deps, a) && can(a, view);
  function canView(a, id, p) {
    const r = read(a, id);
    return (
      !!r &&
      (!p || p === r.project_id) &&
      canViewType(a) &&
      can(a, view, { projectId: r.project_id })
    );
  }
  return {
    chain: "HR_PAY",
    reasons: ["RATE_CHANGE", "CORRECTION", "SCOPE_CHANGE", "OTHER"],
    canViewType,
    canView,
    canRevise: (a, id) =>
      canView(a, id) && can(a, create, { projectId: read(a, id).project_id }),
    snapshot(a, id) {
      const r = read(a, id);
      return {
        amount: 0,
        projectId: r.project_id,
        effectiveFrom: r.effective_from,
        summary: {
          ...definition(r),
          docNo: r.code + " · " + r.name.slice(0, 100),
        },
      };
    },
    details(doc) {
      const s = store(deps, { companyId: doc.company_id });
      const d = definition(s.find(table, doc.doc_id));
      const rev = s.one(
        "SELECT reason_type,reason FROM core_revisions WHERE company_id=? AND entity_type=? AND record_id=?",
        s.c,
        entityType,
        doc.doc_id,
      );
      return {
        pay: [
          d.name,
          d.type,
          d.calculation,
          "Effective from · " + d.effectiveFrom,
          "Order · " + d.order,
          ...switches.map(
            (k, i) =>
              ["Taxable", "PF wage", "ESI wage", "PT", "Active"][i] +
              " · " +
              (d[k] ? "Yes" : "No"),
          ),
          ...(rev ? [rev.reason_type + " · " + rev.reason] : []),
        ],
      };
    },
  };
}
const join = `SELECT c.*,r.entity_key,r.rev_no,r.id AS revision_id FROM pay_components c
 JOIN core_revisions r ON r.company_id=c.company_id AND r.record_id=c.id AND r.project_id=c.project_id AND r.entity_type='pay.component'
 WHERE c.company_id=? AND r.approved_at IS NOT NULL AND c.deleted_at IS NULL AND r.deleted_at IS NULL`;
function present(r) {
  return {
    id: r.entity_key,
    projectId: r.project_id,
    revisionId: r.revision_id,
    revNo: r.rev_no,
    recordId: r.id,
    ...definition(r),
  };
}
// Select the newest approved definition effective on the pay date, then
// apply active. Filtering inactive rows first would resurrect old rates.
export function runComponents(s, run) {
  if (!["runs", "wage-runs"].includes(run.kind)) return [];
  const rows =
    run.state === "DRAFT"
      ? s.all(
          join +
            ` AND c.project_id=? AND c.effective_from<=?
 ORDER BY r.rev_no DESC`,
          s.c,
          run.project_id,
          run.effective_on,
        )
      : s.all(
          join +
            ` AND c.project_id=? AND EXISTS (SELECT 1 FROM pay_run_components u WHERE u.company_id=c.company_id AND u.run_id=? AND u.component_record_id=c.id AND u.deleted_at IS NULL)`,
          s.c,
          run.project_id,
          run.id,
        );
  const chosen = new Map();
  for (const r of rows)
    if (!chosen.has(r.entity_key)) chosen.set(r.entity_key, present(r));
  return [...chosen.values()]
    .filter((r) => r.active)
    .sort((a, b) => a.order - b.order || a.code.localeCompare(b.code));
}
export function listComponents(deps, a, { projectId = "all", q = "", type }) {
  verify(deps, a);
  check(
    (projectId === "all" || validProject(projectId)) &&
      typeof q === "string" &&
      q.length <= 120 &&
      (!type || componentTypes.includes(type)),
    422,
    "Check search filters",
  );
  const s = store(deps, a);
  if (projectId !== "all") {
    verify(deps, a, projectId);
    check(
      s.one(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        projectId,
      ),
      404,
      "Unknown project",
    );
  }
  const rows = s
    .all(
      join +
        ` AND r.status='APPROVED_IN_FORCE' AND (?='all' OR c.project_id=?)
 AND EXISTS(SELECT 1 FROM proj_projects p WHERE p.company_id=c.company_id AND p.code=c.project_id AND p.deleted_at IS NULL)
 ORDER BY c.sort_order,c.code,c.project_id`,
      s.c,
      projectId,
      projectId,
    )
    .filter(
      (r) =>
        can(a, view, { projectId: r.project_id }) &&
        (!type || r.type === type) &&
        [r.name, r.code].some((v) =>
          v.toLowerCase().includes(q.trim().toLowerCase()),
        ),
    )
    .map(present);
  return { rows };
}
export function componentAccess(deps, a, id, projectId, write = false) {
  verify(deps, a, undefined, write);
  check(
    typeof id === "string" &&
      /^[a-f0-9-]{36}$/.test(id) &&
      (projectId === undefined ||
        projectId === "all" ||
        validProject(projectId)),
    422,
    "Check component ID and project",
  );
  const row = store(deps, a).find(table, id);
  check(row, 404, "Component not found");
  verify(deps, a, row.project_id, write);
  check(
    !projectId || projectId === "all" || projectId === row.project_id,
    403,
    "Project mismatch",
  );
  return row.project_id;
}
export function history(deps, a, id, projectId) {
  componentAccess(deps, a, id, projectId);
  const service = revisions(deps);
  const rows = service.history(a, { entityType, entityKey: id });
  check(rows.length, 404, "Component not found");
  return { rows, reasons: service.reasons(a, entityType) };
}
export function submitComponent(deps, a, projectId, d) {
  verify(deps, a, projectId, true);
  const s = store(deps, a);
  check(
    validProject(projectId) &&
      valid(d.code) &&
      /^[A-Z][A-Z0-9_-]{0,29}$/.test(d.code),
  );
  return atomic(deps.db, () => {
    check(
      !s.one(
        "SELECT 1 FROM pay_components WHERE company_id=? AND project_id=? AND code=?",
        s.c,
        projectId,
        d.code,
      ),
      409,
      "Code already exists",
    );
    const recordId = s.save(table, { project_id: projectId, ...fields(d) });
    return revisions(deps).submitBaseline(
      a,
      { entityType, entityKey: recordId, recordId, projectId },
      "component-" + recordId,
    );
  });
}
export function revise(deps, a, id, b) {
  const projectId = componentAccess(deps, a, id, b.projectId, true);
  return atomic(deps.db, () => {
    const s = store(deps, a);
    const parent = s.one(
      join + " AND r.entity_key=? AND r.status='APPROVED_IN_FORCE'",
      s.c,
      id,
    );
    check(parent, 404, "Approved component not found");
    check(
      b.revisionId === parent.revision_id,
      409,
      "Reload the latest revision",
    );
    const before = definition(parent),
      patch = b.changes;
    check(
      patch &&
        typeof patch === "object" &&
        !Array.isArray(patch) &&
        Object.keys(patch).every(
          (k) => k !== "code" && Object.hasOwn(before, k),
        ),
      422,
      "Check revision fields",
    );
    const data = fields({ ...before, ...patch });
    check(
      data.effective_from >= parent.effective_from &&
        Object.keys(data).some((k) => data[k] !== parent[k]),
      422,
      "Change a field and check the effective date",
    );
    const recordId = s.save(table, { project_id: projectId, ...data });
    const service = revisions(deps);
    const draft = service.openRevision(
      a,
      {
        entityType,
        entityKey: id,
        projectId,
        recordId,
        reasonType: b.reasonType,
        reason: b.reason,
      },
      "open-" + recordId,
    );
    return service.submit(a, draft.id, "send-" + recordId);
  });
}
