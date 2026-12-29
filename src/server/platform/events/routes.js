import { workflow } from "../workflow/service.js";
import { can } from "../authz/index.js";
import { check, valid } from "../../modules/eng/validators.js";
import { date } from "../../modules/hr/validators.js";
import { validProject } from "../../../shared/numbering.js";
import { isEnabled } from "../../modules/core/flags.js";
const moneyPermissions = {
  pay: "pay.salary.view",
  hr: "pay.salary.view",
  plant: "plant.register.view",
  rmc: "rmc.batch.view",
  bud: "bud.ledger.view",
  bd: "bd.emd.view",
  shut: "inv.ledger.view",
  proj: "proj.project.view",
  bill: "bill.control_tower.view",
  // A Site Engineer reads work orders without their money.
  ctr: "ctr.statement.view",
};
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
  const page = Number(q.page ?? 1),
    size = Number(q.size ?? 50);
  check(
    Number.isSafeInteger(page) &&
      page > 0 &&
      Number.isSafeInteger(size) &&
      size > 0 &&
      size <= 100,
    422,
    "Invalid page",
  );
  const flow = workflow(deps);
  const queue = path === "/core/posting-queue",
    alerts = path === "/ui/approval-alerts";
  const direct = queue || alerts;
  const table = queue
    ? "core_posting_queue"
    : alerts
      ? "ntf_approval_alerts"
      : "wf_outbox";
  const filters = ["r.company_id=?", "r.deleted_at IS NULL"],
    args = [actor.companyId];
  function filter(sql, value) {
    if (value) {
      filters.push(sql);
      args.push(value);
    }
  }
  if (queue) {
    filter("r.module=?", module);
    filter("r.state=?", state);
  } else if (!alerts) {
    filter("r.event=?", name);
    filter("substr(r.created_at,1,10)>=?", from);
    filter("substr(r.created_at,1,10)<=?", to);
  }
  // Join the authoritative instance even for postings emitted with only a document key.
  const owner = alerts
    ? "w.id=r.instance_id"
    : queue
      ? "w.doc_type=r.doc_type AND w.doc_id=r.doc_id"
      : `w.id=coalesce(json_extract(r.payload,'$.instance_id'),
        (SELECT id FROM wf_instances x WHERE x.company_id=r.company_id
         AND x.doc_type=json_extract(r.payload,'$.docType') AND x.doc_id=json_extract(r.payload,'$.docId')))`;
  const project = direct
    ? "r.project_id"
    : "coalesce(w.project_id,json_extract(r.payload,'$.projectId'))";
  filter(project + "=?", projectId);
  const sql = `SELECT r.*,w.id AS workflowId,w.project_id AS ownerProject,w.doc_type AS ownerType,w.doc_id AS ownerId,w.deleted_at AS removed,w.context AS ownerContext
    FROM ${table} r LEFT JOIN wf_instances w ON w.company_id=r.company_id AND ${owner}
    WHERE ${filters.join(" AND ")} AND r.created_at<=? AND (r.created_at<? OR r.id>?)
    ORDER BY r.created_at DESC,r.id LIMIT 100`;
  const statement = db.prepare(sql);
  const decisions = new Map();
  function visible({
    workflowId,
    ownerProject,
    ownerType,
    ownerId,
    removed,
    ownerContext,
    ...r
  }) {
    const payload = direct ? null : JSON.parse(r.payload);
    const projectId = ownerProject ?? r.project_id ?? payload?.projectId;
    if (!projectId || !allowed(projectId) || removed) return;
    const type = r.doc_type ?? payload?.docType;
    const salary = can(actor, "pay.salary.view", { projectId });
    if (workflowId) {
      if (
        (type && type !== ownerType) ||
        ((r.doc_id ?? payload?.docId) != null &&
          String(r.doc_id ?? payload.docId) !== ownerId) ||
        ((r.project_id ?? payload?.projectId) &&
          projectId !== (r.project_id ?? payload.projectId))
      )
        return;
      if (!decisions.has(workflowId)) {
        try {
          decisions.set(
            workflowId,
            flow.canRead(actor, {
              id: workflowId,
              company_id: r.company_id,
              project_id: projectId,
              doc_type: ownerType,
              doc_id: ownerId,
              context: ownerContext,
            }),
          );
        } catch (e) {
          if (![403, 404].includes(e.status)) throw e;
          decisions.set(workflowId, false);
        }
      }
      if (!decisions.get(workflowId)) return;
    } else {
      if (
        alerts ||
        payload?.instance_id ||
        !type ||
        !(r.doc_id ?? payload?.docId)
      )
        return;
      const mod = queue ? r.module : r.event.split(".")[0];
      if (!queue && !Number.isSafeInteger(payload.amountPaise)) return;
      const permission = moneyPermissions[mod];
      if (
        !Object.hasOwn(moneyPermissions, mod) ||
        !can(actor, permission, { projectId })
      )
        return;
      const resolver = deps.workflowResolvers?.[type];
      if (
        resolver &&
        !resolver.canView(actor, r.doc_id ?? payload.docId, projectId)
      )
        return;
    }
    const sensitive =
      /^(HR_|PAY_|PAY$|WAGE_RUN|pay\.)/.test(type ?? ownerType) ||
      ["pay", "hr"].includes(r.module ?? r.event?.split(".")[0]);
    if (queue) {
      if (sensitive && !salary) return;
      return { ...r, taxSplit: JSON.parse(r.tax_split) };
    }
    if (alerts) {
      const doc = flow.describe(actor, workflowId);
      if (
        doc.status === "APPROVED" &&
        doc.review?.conditions.some((x) => x.cycle === doc.cycle)
      )
        r.label = "Approved with conditions";
      return r;
    }
    if (sensitive && !salary) {
      if (!workflowId || /^(PAY|WAGE_RUN|HR_PAYROLL|pay\.)/.test(ownerType))
        return;
      for (const key of [
        "amount",
        "amountPaise",
        "amount_paise",
        "taxSplit",
        "tax_split",
        "comment",
      ])
        delete payload[key];
    }
    return {
      id: r.id,
      name: r.event,
      payload,
      madeAt: r.created_at,
      deliveredAt: r.delivered_at,
    };
  }
  // Count only accessible rows towards the page. Hidden records never consume slots.
  // Existing notification consumers request the complete authorized inbox.
  const paged = !alerts || q.page !== undefined || q.size !== undefined;
  const data = [];
  // Each batch starts after the last row of the one before.
  let skip = (page - 1) * size,
    last = { created_at: "~", id: "" },
    hasMore = false;
  for (;;) {
    const batch = statement.all(
      ...args,
      last.created_at,
      last.created_at,
      last.id,
    );
    for (const row of batch) {
      const item = visible(row);
      if (!item) continue;
      if (skip) {
        skip--;
        continue;
      }
      if (paged && data.length === size) {
        hasMore = true;
        break;
      }
      data.push(item);
    }
    if (hasMore || batch.length < 100) break;
    last = batch.at(-1);
  }
  return paged ? { data, page: { page, size, hasMore } } : { data };
}
export function mountEvents(api, deps) {
  for (const [path] of eventRoutes)
    api.get(path, (req, res) =>
      res
        .set("Cache-Control", "no-store")
        .json(readEvents(deps, req.actor, path, req.query)),
    );
}
