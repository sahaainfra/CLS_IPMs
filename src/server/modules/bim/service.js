// What every part of BIM shares: the scope of a call, the projects that use
// BIM, and how a model and a version are found.
import { can } from "../../platform/authz/index.js";
import {
  bimFlag as flag,
  modelManage,
  modelRelease,
  modelView,
  seenBySite,
} from "../../../shared/bim.js";
import { unreleasedView } from "../../../shared/engg.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { projectsOf } from "../engg/service.js";
import { store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import { projectsKey } from "../../../shared/bim.js";
export { dayOf, listOf, partnerName, partnerOf, textOf } from "../engg/service.js";
const denied = "BIM access denied";
export const models = "bim_models",
  versions = "bim_model_versions",
  uploads = "bim_uploads",
  versionDrawings = "bim_version_drawings",
  requirements = "bim_requirements";
export function opened(deps, actor) {
  check(actor?.userId, 401, "Sign in required");
  check(
    isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    404,
    "Page unavailable",
  );
  return store(deps, actor);
}
export const usesBim = (s, projectId) =>
  optionOf(s, projectsKey).includes(projectId);
// One project, one right. A project without BIM answers as if there were no page.
export function bimScope(deps, actor, projectId, right = modelView) {
  const s = opened(deps, actor);
  check(valid(projectId) && projectId !== "all", 422, "Choose one project");
  check(
    can(actor, right, { projectId }) &&
      s.one(
        "SELECT 1 FROM proj_projects WHERE company_id=? AND code=? AND deleted_at IS NULL",
        s.c,
        projectId,
      ),
    403,
    denied,
  );
  check(usesBim(s, projectId), 404, "BIM is not switched on for this project");
  return { deps, actor, s, projectId, day: today(deps) };
}
// The projects of a list: the one that is asked for, or all that use BIM.
export function chosenProjects(deps, actor, asked, right = modelView) {
  const s = opened(deps, actor),
    allowed = projectsOf(deps, actor, right);
  check(allowed.length, 403, denied);
  const wanted =
    !asked || asked === "all" ? allowed : allowed.filter((p) => p.code === asked);
  check(wanted.length, 403, denied);
  return { s, projects: wanted.filter((p) => usesBim(s, p.code)) };
}
export const may = (g, right) => can(g.actor, right, { projectId: g.projectId });
// Planning, the designer desk and the Project Manager see a version before it is
// released, by the rule of the drawings. The site sees what was released.
export const seesUnreleased = (g) =>
  may(g, modelManage) || may(g, modelRelease) || may(g, unreleasedView);
export const maySee = (g, version) =>
  seenBySite.includes(version.state) || seesUnreleased(g);
// A record of another company answers as if it were not there, a record of
// another project is refused.
function recordScope(deps, actor, table, id, right) {
  const row = opened(deps, actor).find(table, String(id ?? ""));
  check(row, 404, "Record not found");
  return { ...bimScope(deps, actor, row.project_id, right), row };
}
export function modelScope(deps, actor, id, right = modelView) {
  const { row: model, ...g } = recordScope(deps, actor, models, id, right);
  return { ...g, model };
}
export function versionScope(deps, actor, id, right = modelView) {
  const { row: version, ...g } = recordScope(deps, actor, versions, id, right);
  check(maySee(g, version), 403, "This version is not released yet");
  return { ...g, version, model: g.s.find(models, version.model_id) };
}
export const versionsOf = (g, modelId) =>
  g.s.all(
    "SELECT * FROM bim_model_versions WHERE company_id=? AND model_id=? AND deleted_at IS NULL ORDER BY version_no DESC",
    g.s.c,
    modelId,
  );
export const releasedOf = (g, modelId) =>
  g.s.one(
    "SELECT * FROM bim_model_versions WHERE company_id=? AND model_id=? AND state='RELEASED' AND deleted_at IS NULL",
    g.s.c,
    modelId,
  ) ?? null;
// The reading of a file (reading.js): what waits or runs, and what came out of it.
export const openJob = (s, versionId) =>
  s.one(
    "SELECT * FROM bim_jobs WHERE company_id=? AND version_id=? AND state IN ('WAITING','RUNNING') AND deleted_at IS NULL",
    s.c,
    versionId,
  );
export const reportRow = (s, versionId) =>
  s.one(
    "SELECT * FROM bim_version_reports WHERE company_id=? AND version_id=? AND deleted_at IS NULL",
    s.c,
    versionId,
  );
export const personName = (s, id) =>
  id
    ? (s.one("SELECT name FROM iam_users WHERE company_id=? AND id=?", s.c, id)
        ?.name ?? null)
    : null;
