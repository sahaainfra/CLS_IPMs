import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
const denied = "Stores access denied";
// One project, one right and one flag for every Stores call.
export function invScope(deps, actor, projectId, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  check(valid(projectId) && projectId !== "all", 422, "Choose one project");
  check(can(actor, right, { projectId }), 403, denied);
  const s = store(deps, actor);
  check(
    s.one(
      "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
      s.c,
      projectId,
    ),
    403,
    denied,
  );
  return { deps, actor, s, projectId };
}
// The projects a person may open with this right, and the one that is asked for.
export function chooseProject(deps, actor, projectId, right) {
  check(actor?.userId, 401, "Sign in required");
  const projects = store(deps, actor)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      actor.companyId,
    )
    .filter((p) => can(actor, right, { projectId: p.code }));
  const project =
    projectId && projectId !== "all" ? projectId : projects[0]?.code;
  check(project, 403, denied);
  return { projects, project };
}
// Each number series and the right that owns it.
const series = {
  OPS: "inv.count.create",
  GRN: "inv.grn.create",
  SRQ: "inv.req.create",
  ISS: "inv.issue.create",
  MRT: "inv.return.create",
  STO: "inv.transfer.create",
  GP: "inv.gatepass.create",
  CNT: "inv.count.create",
  ADJ: "inv.count.create",
  VRD: "inv.count.create",
  MRC: "inv.recon.create",
};
// `authorised`: another module has checked its own right for this paper.
export function nextNumber(g, prefix, requestKey, authorised = false) {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: prefix,
    createPermission: series[prefix],
    // The receipt series was made with the first Stores entry of the menu.
    previousSeedPermission: "inv.receipt.create",
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: authorised ? undefined : g.actor,
    series: prefix,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// An item in use in this project, with the unit Stores keeps it in.
export const stockItem = (g, code) =>
  g.s.one(
    `SELECT i.id,i.code,i.name,i.in_use,coalesce(p.stock_unit,p.unit) AS unit,p.shelf_life_days,p.scrap_item_id
     FROM mdm_items i LEFT JOIN mdm_item_profiles p ON p.id=i.id
     WHERE i.company_id=? AND i.project_id=? AND i.code=? COLLATE NOCASE AND i.deleted_at IS NULL`,
    g.s.c,
    g.projectId,
    code,
  );
export const quantity = (milli) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
