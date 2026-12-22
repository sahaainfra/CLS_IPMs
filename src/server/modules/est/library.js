import { check, valid } from "../eng/validators.js";
import { isEnabled } from "../core/flags.js";
import { date } from "../hr/validators.js";
import { can } from "../../platform/authz/index.js";
import { store } from "../updates/store.js";

export const libraryEnabled = (d, c) =>
  isEnabled(d.db, "ff.est.register", d.config.mode, c) &&
  isEnabled(d.db, "ff.mdm.register", d.config.mode, c);
export function estScope(
  deps,
  actor,
  p = "all",
  permission = "est.estimate.view",
) {
  check(actor?.userId, 401, "Sign in required");
  check(libraryEnabled(deps, actor.companyId), 404, "Estimates disabled");
  const s = store(deps, actor);
  check(p === "all" || valid(p), 422, "Choose a project");
  const projects = s
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
    .filter(
      (r) =>
        (p === "all" || p === r.code) &&
        can(actor, permission, { projectId: r.code }),
    );
  check(projects.length, 403, "Project access denied");
  return { deps, actor, s, projects };
}
// The existing dated Item Master rate remains the only price record.
export function publishRate(s, projectId, input) {
  const {
    code,
    name,
    unit,
    ratePaise,
    sourceKind,
    source,
    region,
    month,
    plantId = null,
    machineId = null,
    grade = null,
    hsn = null,
    gstCode = null,
  } = input;
  check(
    ["CENTRAL", "STATE", "CITY", "PROJECT"].includes(
      input.level || "PROJECT",
    ) &&
      (input.level !== "CITY" || valid(input.cityCode)),
    422,
    "Check place level",
  );
  check(
    date(month + "-01") &&
      Number.isSafeInteger(ratePaise) &&
      ratePaise > 0 &&
      [name, code, source, region, unit].every(valid),
    422,
    "Check the rate and source",
  );
  const link = plantId
    ? s.one(
        "SELECT * FROM est_rate_sources WHERE company_id=? AND project_id=? AND plant_id=? AND month=? AND grade=? AND deleted_at IS NULL",
        s.c,
        projectId,
        plantId,
        month,
        grade,
      )
    : null;
  const effective = input.wageDate || month + "-01";
  const old = link
    ? s.find("mdm_catalog", link.rate_id)
    : s.one(
        "SELECT * FROM mdm_catalog WHERE company_id=? AND project_id=? AND page='rates' AND code=? AND effective_on=? AND deleted_at IS NULL",
        s.c,
        projectId,
        code,
        effective,
      );
  check(!old || old.state === "APPROVED", 409, "Rate under review");
  const details = JSON.stringify({
    code,
    name,
    unit,
    price: (ratePaise / 100).toFixed(2),
    effective,
    sourceKind,
    source,
    region,
    month,
    plantId,
    machineId,
    grade,
    hsn,
    gstCode,
    sourceIds: input.sourceIds,
    withDiesel: input.withDiesel,
  });
  if (old && old.details === details) return old.id;
  check(
    !old || link || old.id === input.replaceId,
    409,
    "An unrelated rate already uses this code",
  );
  const id = s.save(
    "mdm_catalog",
    {
      project_id: projectId,
      page: "rates",
      code,
      name,
      details,
      rate_paise: ratePaise,
      effective_on: effective,
      state: "APPROVED",
    },
    old,
  );
  const existing = s.one(
    "SELECT * FROM est_rate_sources WHERE company_id=? AND rate_id=?",
    s.c,
    id,
  );
  s.save(
    "est_rate_sources",
    {
      level: input.level || "PROJECT",
      state_code: input.stateCode || region,
      city_code: input.cityCode || null,
      project_id: projectId,
      rate_id: id,
      source_kind: sourceKind,
      region,
      month,
      plant_id: plantId,
      machine_id: machineId,
      grade,
      hsn,
      gst_code: gstCode,
      unit,
    },
    existing,
  );
  return id;
}
export function library(g, q) {
  if (q.month) check(date(q.month + "-01"), 422, "Choose a month");
  const rows = g.projects
    .flatMap(({ code }) =>
      g.s.all(
        `SELECT c.id,c.project_id AS projectId,c.name,c.rate_paise AS ratePaise,c.details,c.effective_on AS effective FROM mdm_catalog c JOIN est_rate_sources e ON e.company_id=c.company_id AND e.project_id=c.project_id AND e.rate_id=c.id WHERE c.company_id=? AND c.project_id=? AND c.page='rates' AND c.state='APPROVED' AND c.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY c.effective_on DESC,c.code`,
        g.s.c,
        code,
      ),
    )
    .map((r) => ({ ...JSON.parse(r.details), ...r, details: undefined }))
    .filter(
      (r) =>
        (r.sourceKind === "PLANT" ||
          can(g.actor, "est.estimate.view", { projectId: r.projectId })) &&
        (!q.month || r.month === q.month) &&
        (!q.plantId || r.plantId === q.plantId) &&
        (!q.sourceKind || r.sourceKind === q.sourceKind),
    );
  for (const r of rows)
    if (
      !can(g.actor, "est.estimate.cost", { projectId: r.projectId }) &&
      !(
        r.sourceKind === "PLANT" &&
        !can(g.actor, "est.estimate.view", { projectId: r.projectId }) &&
        can(g.actor, "rmc.cost.view", { projectId: r.projectId })
      )
    ) {
      delete r.price;
      delete r.ratePaise;
    }
  return { rows, projects: g.projects };
}
