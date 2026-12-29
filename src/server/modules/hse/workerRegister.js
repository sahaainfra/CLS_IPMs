// The register of the workers with the state of their papers, and the papers that
// end soon. The portal of Safety (ERP-124) and My work read the same alerts.
import { certificateKinds, workerEdit, workerFlag, workerView } from "../../../shared/hse.js";
import { alertDays, alertOf, labourView, workerLists } from "../../../shared/hseWorkers.js";
import { firmsHere } from "../ctr/labour.js";
import { check, valid } from "../eng/validators.js";
import { pageOf } from "../inv/requisitions.js";
import { may } from "../site/service.js";
import { offset, store, today } from "../updates/store.js";
import { labourAlerts } from "./labourDocuments.js";
import { hseProjects, hseScope } from "./service.js";
import { faultsOf, papersOf, papersShown } from "./workers.js";
// What each list keeps. A medical check that was made later counts, as in papersOf.
const keeps = {
    all: "1",
    expiring: "state='ACTIVE' AND ending",
    refused: "last='REFUSED'",
    new: "created_at>=?",
  },
  register = `SELECT w.*,p.name project,c.name party,
     (SELECT x.result FROM hse_gate_scans x WHERE x.worker_id=w.id AND x.day=? AND x.deleted_at IS NULL ORDER BY x.at DESC,x.rowid DESC LIMIT 1) last,
     (coalesce((SELECT max(i.valid_to) FROM hse_inductions i WHERE i.worker_id=w.id AND i.deleted_at IS NULL)<=?,0)
       OR coalesce((SELECT m.valid_to FROM hse_medical_records m WHERE m.worker_id=w.id AND m.deleted_at IS NULL ORDER BY m.checked_on DESC,m.created_at DESC,m.rowid DESC LIMIT 1)<=?,0)
       OR EXISTS(SELECT 1 FROM hse_worker_certs k WHERE k.worker_id=w.id AND k.deleted_at IS NULL GROUP BY k.kind HAVING max(k.valid_to)<=?)) ending
   FROM hse_workers w JOIN proj_projects p ON p.company_id=w.company_id AND p.code=w.project_id
     LEFT JOIN ctr_subcontractors f ON f.id=w.subcontractor_id LEFT JOIN mdm_catalog c ON c.id=f.partner_id
   WHERE w.company_id=? AND w.deleted_at IS NULL AND w.project_id IN (SELECT value FROM json_each(?))
     AND (?='' OR instr(upper(w.code||' '||coalesce(w.name,'')||' '||w.trade||' '||coalesce(c.name,'')),upper(?))>0)
     AND (?='' OR coalesce(w.subcontractor_id,'OWN')=?)`;
export function listWorkers(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, workerView, workerFlag),
    s = store(deps, actor),
    day = today(deps),
    limit = offset(day, alertDays[0]),
    list = q.list || "all",
    text = String(q.q ?? "").trim().slice(0, 80),
    party = valid(q.subcontractorId) ? q.subcontractorId : "",
    { size, skip } = pageOf({ page: q.page, size: q.size });
  check(Object.hasOwn(workerLists, list), 422, "Choose a list");
  const codes = JSON.stringify(projects.map((p) => p.code)),
    start = new Date(day + "T00:00:00+05:30").toISOString(),
    args = [day, limit, limit, limit, s.c, codes, text, text, party, party],
    counts = s.one(
      `SELECT ${Object.entries(keeps)
        .map(([k, sql]) => `coalesce(sum(${sql}),0) "${k}"`)
        .join()} FROM (${register})`,
      start,
      ...args,
    ),
    rows = s.all(
      `SELECT * FROM (${register}) WHERE ${keeps[list]} ORDER BY project_id,code LIMIT ? OFFSET ?`,
      ...args,
      ...(list === "new" ? [start] : []),
      size,
      skip,
    ),
    g = { deps, actor, s, day },
    papers = papersOf(g, rows.map((w) => w.id)),
    faults = faultsOf(g, rows, null, day, papers);
  return {
    projects: projects.map((p) => ({
      code: p.code,
      name: p.name,
      canEdit: may({ actor, projectId: p.code }, workerEdit),
      // For the form of a new worker.
      firms: firmsHere({ s, projectId: p.code }).map((f) => ({ id: f.id, name: f.name })),
    })),
    parties: s.all(
      `SELECT DISTINCT f.id,c.name FROM hse_workers w JOIN ctr_subcontractors f ON f.id=w.subcontractor_id JOIN mdm_catalog c ON c.id=f.partner_id
       WHERE w.company_id=? AND w.project_id IN (SELECT value FROM json_each(?)) AND w.deleted_at IS NULL ORDER BY c.name`,
      s.c,
      codes,
    ),
    day,
    list,
    counts,
    rows: rows.map((w) => ({
      id: w.id,
      version: w.version,
      projectId: w.project_id,
      project: w.project,
      code: w.code,
      name: w.name,
      trade: w.trade,
      state: w.state,
      party: w.party,
      today: w.last,
      ...papersShown(w, papers, day),
      faults: faults.get(w.id).map((x) => x.words),
    })),
    total: counts[list],
    size,
  };
}
// ---------- what ends soon ----------
// The newest certificate of each kind of every worker here that ends within 30
// days or is over: alert 30, 7 or OVER.
export const certificateAlerts = (g) =>
  g.s
    .all(
      `SELECT k.id,k.kind,max(k.valid_to) valid_to,k.refresher_on,w.id worker_id,w.code FROM hse_worker_certs k JOIN hse_workers w ON w.id=k.worker_id
       WHERE k.company_id=? AND k.project_id=? AND k.deleted_at IS NULL AND w.deleted_at IS NULL AND w.state='ACTIVE'
       GROUP BY k.worker_id,k.kind HAVING max(k.valid_to)<=? ORDER BY 3,w.code`,
      g.s.c,
      g.projectId,
      offset(g.day, alertDays[0]),
    )
    .map((c) => ({
      type: "CERTIFICATE",
      id: c.id,
      workerId: c.worker_id,
      code: c.code,
      kind: c.kind,
      words: certificateKinds[c.kind],
      validTo: c.valid_to,
      refresherOn: c.refresher_on,
      alert: alertOf(c.valid_to, g.day),
    }));
export function expiryAlerts(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, workerView, workerFlag);
  return {
    day: g.day,
    rows: [...certificateAlerts(g), ...(may(g, labourView) ? labourAlerts(g) : [])],
  };
}
export const routes = [
  ["get", "/hse/workers", workerView, listWorkers],
  ["get", "/hse/expiry-alerts", workerView, expiryAlerts],
];
