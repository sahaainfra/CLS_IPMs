import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
import { current, effective } from "../bud/service.js";
// One project, one right and one flag for every procurement call.
export function procScope(deps, actor, projectId, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  check(valid(projectId) && projectId !== "all", 422, "Choose one project");
  check(can(actor, right, { projectId }), 403, "Procurement access denied");
  const s = store(deps, actor);
  check(
    s.one(
      "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
    ),
    403,
    "Procurement access denied",
  );
  return { deps, actor, s, projectId };
}
// The projects a person may open with this right, and the one that is asked for.
export function chooseProject(deps, actor, projectId, right) {
  const projects = deps.db
    .prepare(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
    )
    .all(actor?.companyId ?? "")
    .filter((p) => can(actor, right, { projectId: p.code }));
  return {
    projects,
    project: projectId && projectId !== "all" ? projectId : projects[0]?.code,
  };
}
// Each number series, its owner and the first owner of older demo databases.
const series = {
  MR: ["proc.indent.create", "proc.request.create"],
  RFQ: ["proc.rfq.create", "proc.request.create"],
  CS: ["proc.cs.create"],
  PPL: ["proc.order.create"],
  PO: ["proc.order.create"],
  HO: ["proc.order.create"],
  SO: ["proc.order.create"],
  OPN: ["proc.order.create"],
};
export function nextNumber(g, prefix, requestKey) {
  const [createPermission, previousSeedPermission] = series[prefix];
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: prefix,
    createPermission,
    previousSeedPermission,
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: g.actor,
    series: prefix,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// The lines of the budget in force, once for a whole request.
export function budgetInForce(g) {
  const budget = current(g);
  return { budget, lines: budget ? effective(g, budget) : [] };
}
export const budgetLine = (lines, wbsCode, item) =>
  lines.find(
    (l) =>
      l.wbs_code === wbsCode &&
      (l.item_id === item.id ||
        l.resource.toLowerCase() === item.name.toLowerCase()),
  );
// The approval of a document, or null while it is a draft. A draft that was
// dismissed never had one.
const neverSent = (g, docType, d) =>
  d.state === "DRAFT" ||
  (d.state === "WITHDRAWN" &&
    !g.s.one(
      "SELECT 1 FROM wf_instances WHERE company_id=? AND doc_type=? AND doc_id=? AND deleted_at IS NULL LIMIT 1",
      g.s.c,
      docType,
      d.id,
    ));
export const protocolOf = (g, docType, d) =>
  neverSent(g, docType, d)
    ? null
    : workflow(g.deps).protocol(g.actor, { docType, docId: d.id });
