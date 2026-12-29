// What every part of the Drawings module shares: the scope of a call, the
// numbers, and how one drawing and one revision are found.
import { can } from "../../platform/authz/index.js";
import {
  drawingRelease,
  drawingView,
  queryCreate,
  submittalCreate,
  transmittalCreate,
  unreleasedView,
} from "../../../shared/engg.js";
import { isEnabled } from "../core/flags.js";
import { ensureSeries, issueNumber } from "../core/numbering/index.js";
import { check, valid } from "../eng/validators.js";
import { instant, store, today } from "../updates/store.js";
const denied = "Drawings access denied";
export const drawings = "engg_drawings",
  revisions = "engg_drawing_revisions";
const on = (deps, actor, flag) =>
  isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
// One project, one right and one flag for every call of the module.
export function enggScope(deps, actor, projectId, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  check(on(deps, actor, flag), 404, "Page unavailable");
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
  return { deps, actor, s, projectId, day: today(deps) };
}
// The projects a person may open with this right.
export function projectsOf(deps, actor, right) {
  check(actor?.userId, 401, "Sign in required");
  return store(deps, actor)
    .all(
      "SELECT code,name FROM proj_projects WHERE company_id=? AND deleted_at IS NULL ORDER BY code",
      actor.companyId,
    )
    .filter((p) => can(actor, right, { projectId: p.code }));
}
// The projects of a list: the one that is asked for, or all that are allowed.
export function chosenProjects(deps, actor, asked, right, flag) {
  const projects = projectsOf(deps, actor, right);
  check(on(deps, actor, flag), 404, "Page unavailable");
  check(projects.length, 403, denied);
  if (!asked || asked === "all") return projects;
  const one = projects.filter((p) => p.code === asked);
  check(one.length, 403, denied);
  return one;
}
export const may = (g, right) =>
  can(g.actor, right, { projectId: g.projectId });
// A value of the company reaches every project, so its owner needs the right in
// all of them.
export const everywhere = (s, actor, right) =>
  s
    .all(
      "SELECT code FROM proj_projects WHERE company_id=? AND deleted_at IS NULL",
      s.c,
    )
    .every((p) => can(actor, right, { projectId: p.code }));
// A record of one table, in the scope of its own project. A record of another
// company or another project answers the same as one that is not there.
export function recordScope(deps, actor, table, id, right, flag) {
  check(actor?.userId, 401, "Sign in required");
  const row = store(deps, actor).find(table, String(id ?? ""));
  check(row, 404, "Record not found");
  return { ...enggScope(deps, actor, row.project_id, right, flag), row };
}
// Each number series and the create right that owns it.
export const series = {
  ENGG_TQ: { prefix: "TQ", createPermission: queryCreate },
  ENGG_TRN: { prefix: "TRN", createPermission: transmittalCreate },
  ENGG_DSP: { prefix: "DSP", createPermission: submittalCreate },
};
export function nextNumber(g, key, requestKey) {
  ensureSeries(g.deps.db, {
    companyId: g.s.c,
    series: key,
    ...series[key],
  });
  return issueNumber(g.deps.db, {
    companyId: g.s.c,
    projectId: g.projectId,
    actor: g.actor,
    series: key,
    requestKey,
    at: new Date(instant(g.deps)),
  });
}
// ---------- what a request brings ----------
const isDay = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
export function dayOf(value, message, { needed = false, latest } = {}) {
  if (value === undefined || value === null || value === "") {
    check(!needed, 422, message);
    return null;
  }
  check(isDay(value) && (!latest || value <= latest), 422, message);
  return value;
}
export function textOf(value, message, { needed = false, most = 200 } = {}) {
  const text = typeof value === "string" ? value.trim() : "";
  check(
    (value === undefined || value === null || typeof value === "string") &&
      text.length <= most &&
      (!needed || text),
    422,
    message,
  );
  return text || null;
}
// A list of a request: nothing sent is an empty list.
export function listOf(value, message, most = 100) {
  check(
    value === undefined || (Array.isArray(value) && value.length <= most),
    422,
    message,
  );
  return value ?? [];
}
// A partner of the company, of one kind when one is asked.
export function partnerOf(g, id, message, kind) {
  if (!id) return null;
  check(valid(id), 422, message);
  const p = g.s.one(
    "SELECT id,code,name,json_extract(details,'$.kind') AS kind FROM mdm_catalog WHERE company_id=? AND page='partners' AND state='APPROVED' AND deleted_at IS NULL AND (id=? OR code=?)",
    g.s.c,
    id,
    id,
  );
  check(p && (!kind || p.kind === kind), 422, message);
  return p;
}
export const partnerName = (s, id) =>
  id
    ? (s.one("SELECT name FROM mdm_catalog WHERE company_id=? AND id=?", s.c, id)
        ?.name ?? null)
    : null;
// A letter to the proof consultant asks for an approval too, but not for the one
// of the client. For a transmittal row named t and its item named i.
export const toProofSql =
  "EXISTS(SELECT 1 FROM engg_design_submittals p WHERE p.company_id=t.company_id AND p.revision_id=i.revision_id AND p.proof_id=t.partner_id AND p.deleted_at IS NULL)";
// ---------- drawings and revisions ----------
export const revisionsOf = (g, drawingId) =>
  g.s.all(
    "SELECT * FROM engg_drawing_revisions WHERE company_id=? AND drawing_id=? AND deleted_at IS NULL ORDER BY sequence DESC",
    g.s.c,
    drawingId,
  );
export function revisionScope(deps, actor, id, right, flag) {
  const g = recordScope(deps, actor, revisions, id, right, flag),
    { row: revision, ...rest } = g;
  check(maySee(g, revision), 404, "Record not found");
  return { ...rest, revision, drawing: g.s.find(drawings, revision.drawing_id) };
}
// Released to the site. A revision from before this register was given out on
// paper, sometimes with no date on record.
export const isReleased = (r) =>
  !!r.released_at || (r.source === "EARLIER" && r.state === "APPROVED");
// A revision that the site works to: issued for construction, released, and not
// replaced or withdrawn. The same in SQL, for a revision row named r.
export const inUse = (r) =>
  r.status_code === "IFC" &&
  r.state === "APPROVED" &&
  isReleased(r) &&
  !r.superseded_at;
export const inUseSql =
  "r.deleted_at IS NULL AND r.status_code='IFC' AND r.state='APPROVED' AND (r.released_at IS NOT NULL OR r.source='EARLIER') AND r.superseded_at IS NULL";
// The people of the site do not know a revision before it is released. An older
// one stays open to them: they built from it.
export const maySee = (g, r) =>
  can(g.actor, unreleasedView, { projectId: r.project_id }) ||
  (isReleased(r) && can(g.actor, drawingView, { projectId: r.project_id }));
export const managesRelease = (g) => may(g, drawingRelease);
// "Rev C": the word stands before the number on every page and paper.
export const revName = (revision) => "Rev " + revision;
export const named = (drawing, revision) =>
  drawing.drawing_no + " " + revName(revision.revision);
