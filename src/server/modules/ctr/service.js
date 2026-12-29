import { can } from "../../platform/authz/index.js";
import { approvalLimits } from "../../../shared/subcontracts.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { instant, store } from "../updates/store.js";
import { settingOf } from "./values.js";
const denied = "Subcontracts access denied";
// One project, one right and one flag for every Subcontracts call.
export function ctrScope(deps, actor, projectId, right, flag) {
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
// A value of the company reaches every project, so its owner needs the right in
// all of them.
export const everywhere = (g, right) =>
  g.s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      g.s.c,
    )
    .every((p) => can(g.actor, right, { projectId: p.code }));
// Each number series and the create right that owns it. The register and the
// orders placed before the ERP are entered by Procurement.
export const series = {
  SCR: "proc.order.create",
  WO: "ctr.workorder.create",
  WOP: "proc.order.create",
  JMS: "ctr.jms.create",
  SRA: "ctr.subbill.create",
  SAD: "ctr.advance.create",
  RTR: "ctr.subbill.create",
  SMR: "ctr.matrecon.create",
  SDN: "ctr.debitnote.create",
  NDC: "ctr.closure.create",
  SCC: "ctr.closure.create",
  // Finance makes a letter too, without the right to make a bill.
  SBC: "ctr.subbill.create",
};
export function nextNumber(g, prefix, requestKey) {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: prefix,
    createPermission: series[prefix],
    // The work orders of the demo had a series before this module.
    ...(prefix === "WO" && { previousSeedPermission: "ctr.contract.create" }),
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    ...(prefix !== "SBC" && { actor: g.actor }),
    series: prefix,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// What a chain asks about a paper: the amounts from which a step joins, and
// what is not known from the amount alone. A line below cost, and a final bill,
// always go to the last step.
export function chainContext(
  s,
  projectId,
  docType,
  { amountPaise, belowCost = false, final = false, ...more } = {},
) {
  return {
    ...more,
    ...(amountPaise !== undefined && {
      directorPaise: belowCost || final ? Number.MAX_SAFE_INTEGER : amountPaise,
    }),
    limits: Object.fromEntries(
      Object.entries(approvalLimits[docType] ?? {}).map(([step, [key]]) => [
        step,
        settingOf(s, projectId, key),
      ]),
    ),
  };
}
