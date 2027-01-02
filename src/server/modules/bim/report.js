// What the reading of a version gave: the report, the list of its elements and the queue.
// Who may see a version may read these, by the same door (versionScope).
import { modelManage, modelView } from "../../../shared/bim.js";
import { milli } from "../../../shared/bimParts.js";
import { check } from "../eng/validators.js";
import { chosenProjects, openJob, reportRow, versionScope } from "./service.js";
const notRead = "The elements of this model are not read yet",
  beingRead = "The model is being read. Try again in a few minutes",
  sums = "count(*) n,sum(qty_volume) volume,sum(qty_area) area,sum(qty_length) length,sum(qty_weight) weight",
  rounded = (x) => ({ volume: milli(x.volume), area: milli(x.area), length: milli(x.length), weight: milli(x.weight) });
// A version whose elements are whole. While a file is read again the old rows change.
function readScope(deps, r) {
  const g = versionScope(deps, r.actor, r.params.id),
    row = reportRow(g.s, g.version.id);
  check(!openJob(g.s, g.version.id), 409, beingRead);
  check(row, 409, notRead);
  return { ...g, row };
}
const identity = ({ version: v, model }) => ({
  projectId: v.project_id,
  modelId: model.id,
  model: model.title,
  versionId: v.id,
  versionNo: v.version_no,
  state: v.state,
  fileHash: v.file_hash,
});
function getReport(deps, r) {
  const g = readScope(deps, r),
    { row } = g,
    { hash: _hash, ...found } = JSON.parse(row.report_json),
    groups = g.s.all(
      `SELECT storey,category,qty_source source,${sums} FROM bim_elements WHERE version_id=? AND deleted_at IS NULL GROUP BY storey,category,qty_source`,
      g.version.id,
    ),
    at = (name) => (name === null ? found.storeys.length : found.storeys.indexOf(name));
  return {
    ...identity(g),
    ...found,
    groups: groups
      .sort((a, b) => at(a.storey) - at(b.storey) || a.category.localeCompare(b.category) || a.source.localeCompare(b.source))
      .map((x) => ({ storey: x.storey, category: x.category, source: x.source, count: x.n, ...rounded(x) })),
    // Each kind of part over all storeys: from the millionths, not from rounded lines.
    totals: g.s
      .all(`SELECT category,${sums} FROM bim_elements WHERE version_id=? AND deleted_at IS NULL GROUP BY category ORDER BY category`, g.version.id)
      .map((x) => ({ category: x.category, count: x.n, ...rounded(x) })),
    milliseconds: row.milliseconds,
    memoryMb: row.peak_memory_mb,
    readAt: row.updated_at,
  };
}
const size = 50;
const shown = (e) => ({
  id: e.id,
  guid: e.guid,
  localId: e.local_id,
  category: e.category,
  name: e.name,
  tag: e.tag,
  storey: e.storey,
  building: e.building,
  material: e.material,
  typeName: e.type_name,
  grade: e.grade,
  size: e.size_text,
  thicknessMm: e.thickness_mm,
  code: e.class_code,
  props: e.props_json ? JSON.parse(e.props_json) : null,
  ...rounded({ volume: e.qty_volume, area: e.qty_area, length: e.qty_length, weight: e.qty_weight }),
  source: e.qty_source,
});
function getElements(deps, r) {
  const g = readScope(deps, r),
    q = r.query ?? {},
    page = Number(q.page ?? 1),
    limit = Number(q.size ?? size),
    where = ["version_id=? AND deleted_at IS NULL"],
    args = [g.version.id];
  check(Number.isSafeInteger(page) && page >= 1 && Number.isSafeInteger(limit) && limit >= 1 && limit <= 500, 422, "Check the page");
  check([q.q, q.storey, q.category].every((x) => x === undefined || (typeof x === "string" && x.length <= 300)), 422, "Check the search words");
  if (q.storey) {
    where.push("storey=?");
    args.push(q.storey);
  }
  if (q.category) {
    where.push("category=?");
    args.push(q.category);
  }
  if (q.q?.trim()) {
    where.push("(instr(lower(coalesce(tag,'')),lower(?))>0 OR instr(lower(coalesce(name,'')),lower(?))>0 OR guid=?)");
    args.push(q.q.trim(), q.q.trim(), q.q.trim());
  }
  const from = "FROM bim_elements WHERE " + where.join(" AND "),
    all = g.s.one(`SELECT ${sums} ${from}`, ...args);
  return {
    ...identity(g),
    rows: g.s.all(`SELECT * ${from} ORDER BY tag IS NULL,tag,guid LIMIT ? OFFSET ?`, ...args, limit, (page - 1) * limit).map(shown),
    total: all.n,
    sums: rounded(all),
    page,
    size: limit,
  };
}
/** One element for resolveElement: the door of the viewer, the BOQ match and Quality. */
export function elementOf(g, version, guid) {
  check(!openJob(g.s, version.id), 409, beingRead);
  check(reportRow(g.s, version.id), 409, notRead);
  const row = g.s.one("SELECT * FROM bim_elements WHERE version_id=? AND guid=? AND deleted_at IS NULL", version.id, guid);
  return row ? shown(row) : null;
}
// The queue, for those who add models: what waits, runs and what went wrong lately.
function getJobs(deps, r) {
  const { s, projects } = chosenProjects(deps, r.actor, r.query?.projectId, modelManage);
  return {
    rows: s.all(
      `SELECT j.id,j.project_id AS projectId,j.version_id AS versionId,v.version_no AS versionNo,m.id AS modelId,m.title AS model,j.kind,j.state,j.tries,
        j.started_at AS startedAt,j.finished_at AS finishedAt,j.peak_memory_mb AS memoryMb,j.message
       FROM bim_jobs j JOIN bim_model_versions v ON v.id=j.version_id JOIN bim_models m ON m.id=v.model_id
       WHERE j.company_id=? AND j.project_id IN (SELECT value FROM json_each(?)) AND j.deleted_at IS NULL ORDER BY j.created_at DESC,j.rowid DESC LIMIT 100`,
      s.c,
      JSON.stringify(projects.map((p) => p.code)),
    ),
  };
}
export const routes = [
  ["get", "/bim/versions/:id/report", modelView, getReport],
  ["get", "/bim/versions/:id/elements", modelView, getElements],
  ["get", "/bim/jobs", modelManage, getJobs],
];
