import { workflow } from "../workflow/service.js";
import { can } from "../authz/index.js";
import { check, valid } from "../../modules/eng/validators.js";
import { date } from "../../modules/hr/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { isEnabled } from "../../modules/core/flags.js";
export const eventRoutes = [
  ["/core/events", "core.audit.view", "ff.core.p0103"],
  ["/core/posting-queue", "core.posting.view", "ff.core.p0103"],
  ["/ui/approval-alerts", "workflow.protocol.view", "ff.workflow.protocol"],
];
export function readEvents(deps, actor, path, q = {}) {
  const { db, config } = deps;
  const [, right, flag] = eventRoutes.find(([url]) => url === path);
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(db, flag, config.mode, actor.companyId),
    404,
    "Feature disabled",
  );
  const allowed = (projectId) => can(actor, right, { projectId });
  const { name, from, to, module, state, projectId } = q;
  check(allowed(), 403, "Access denied");
  check(
    Object.values(q).every((v) => typeof v === "string") &&
      (!projectId || validProject(projectId)) &&
      (!from || date(from)) &&
      (!to || date(to)) &&
      (!from || !to || from <= to) &&
      (!state || ["WAITING", "PICKED", "FAILED"].includes(state)) &&
      (!module || /^[a-z]\w*$/.test(module)) &&
      (!name || valid(name)),
    422,
    "Invalid filter",
  );
  if (projectId) check(allowed(projectId), 403, "Project denied");
  const list = (table) =>
    db
      .prepare(
        "SELECT * FROM " +
          table +
          " WHERE company_id=? AND deleted_at IS NULL ORDER BY created_at DESC,id",
      )
      .all(actor.companyId);
  const visible = (p) => (!projectId || projectId === p) && allowed(p);
  if (path === "/core/posting-queue")
    return list("core_posting_queue")
      .filter(
        (r) =>
          visible(r.project_id) &&
          (!module || r.module === module) &&
          (!state || r.state === state),
      )
      .map((r) => ({ ...r, taxSplit: JSON.parse(r.tax_split) }));
  if (path === "/ui/approval-alerts") {
    const flow = workflow(deps);
    return list("ntf_approval_alerts").filter((r) => {
      if (!visible(r.project_id)) return false;
      try {
        const doc=flow.describe(actor, r.instance_id);
        if(doc.status==="APPROVED"&&doc.review?.conditions.some(x=>x.cycle===doc.cycle))
          r.label="Approved with conditions";
        return true;
      } catch (e) {
        if ([403, 404].includes(e.status)) return false;
        throw e;
      }
    });
  }
  return list("wf_outbox").flatMap((r) => {
    const day = r.created_at.slice(0, 10);
    if ((name && r.event !== name) || (from && day < from) || (to && day > to))
      return [];
    const payload = JSON.parse(r.payload);
    const project =
      payload.projectId ??
      db
        .prepare(
          "SELECT project_id FROM wf_instances WHERE id=? AND company_id=?",
        )
        .get(payload.instance_id ?? null, actor.companyId)?.project_id;
    if (
      project
        ? !visible(project)
        : projectId ||
          !actor.roles.some(
            (r) => r.projectId === null && can({ ...actor, roles: [r] }, right),
          )
    )
      return [];
    return [
      {
        id: r.id,
        name: r.event,
        payload,
        madeAt: r.created_at,
        deliveredAt: r.delivered_at,
      },
    ];
  });
}
export function mountEvents(api, deps) {
  for (const [path] of eventRoutes)
    api.get(path, (req, res) =>
      res
        .set("Cache-Control", "no-store")
        .json({ data: readEvents(deps, req.actor, path, req.query) }),
    );
}
