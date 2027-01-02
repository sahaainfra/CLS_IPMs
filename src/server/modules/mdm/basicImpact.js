// What a new basic rate moves: our own rates whose analysis uses the resource, the open
// estimates, and the tenders that are still open at the place. Only what the lookup would
// really give the new rate to is moved; a project with its own rate keeps it, and the
// list says so.
import { tenderFlag, tenderView } from "../../../shared/bd.js";
import { sameUnit } from "../../../shared/rateSchedules.js";
import { can } from "../../platform/authz/index.js";
import { tenderFilter } from "../bd/access.js";
import { isEnabled } from "../core/flags.js";
import { check, valid } from "../eng/validators.js";
import { catalogue } from "../est/sources.js";
import { store, today } from "../updates/store.js";
import { basicRight, lookupIn, placeOf, placeOfProject, placeRates, rateAt } from "./basicRates.js";
import { extendedChange, repriced } from "./rates.js";
const rank = { PROJECT: 0, CITY: 1, STATE: 2, CENTRAL: 3 },
  openTenders = ["OPEN", "GO_NO_GO", "COSTING", "IN_APPROVAL", "READY"];
const sameCity = (x, y) => !!x && !!y && x.toLowerCase() === y.toLowerCase();
// Does a rate of place `p` count at place `at`, where `level` is what counts there now?
const reaches = (p, at, level) =>
  (p.level === "CENTRAL" ||
    (p.state === at.state && (p.level === "STATE" || sameCity(p.city, at.city)))) &&
  rank[p.level] <= rank[level ?? "CENTRAL"];
const analysisOf = (s, id) => {
  const doc = s.one(
    "SELECT * FROM est_documents WHERE company_id=? AND id=? AND kind='ANALYSIS' AND deleted_at IS NULL",
    s.c,
    id,
  );
  return doc && { ...doc, settings: JSON.parse(doc.settings || "{}") };
};
const linesOf = (s, id) =>
  s.all(
    "SELECT l.*,c.code FROM est_resources l JOIN mdm_catalog c ON c.id=l.rate_id WHERE l.company_id=? AND l.analysis_id=? AND l.deleted_at IS NULL",
    s.c,
    id,
  );
// `changes`: the code of a resource with the line that has its new rate and unit.
export function basicImpact(deps, a, place, changes) {
  const s = store(deps, a),
    day = today(deps),
    used = new Map(),
    // The lines of an analysis that the change is about, in the same unit.
    matches = (id) => {
      if (!used.has(id))
        used.set(
          id,
          linesOf(s, id).filter((l) => changes.has(l.code) && sameUnit(l.unit, changes.get(l.code).unit)),
        );
      return used.get(id);
    },
    next = (l) => changes.get(l.code).rate_paise;
  const ownRates = s
    .all(
      "SELECT * FROM ra_own_rates WHERE company_id=? AND state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED') AND analysis_id IS NOT NULL AND deleted_at IS NULL ORDER BY reference,revision DESC",
      s.c,
    )
    .flatMap((r) => {
      const at = { level: r.level, state: r.state_code, city: r.city },
        doc = analysisOf(s, r.analysis_id),
        lines = doc ? matches(doc.id).filter((l) => reaches(place, at, rateAt(s, at, l.code, day)?.level)) : [];
      if (!lines.length) return [];
      const { unit } = repriced(doc, lines, next);
      return [
        {
          id: r.id,
          reference: r.reference,
          description: r.description,
          unit: r.unit,
          place: r.city ?? r.state_code,
          state: r.state,
          oldPaise: r.rate_paise,
          newPaise: unit,
          differencePaise: unit - r.rate_paise,
        },
      ];
    });
  const costings = [],
    libraries = new Map();
  for (const e of s.all(
    "SELECT id,source_code,title,revision,project_id,state FROM est_documents WHERE company_id=? AND kind='ESTIMATE' AND state IN ('DRAFT','SUBMITTED','RETURNED') AND deleted_at IS NULL ORDER BY source_code,revision DESC",
    s.c,
  )) {
    const projectId = e.project_id;
    if (!["est.estimate.view", "est.estimate.cost"].every((k) => can(a, k, { projectId }))) continue;
    const at = placeOfProject(s, projectId);
    if (!reaches(place, at)) continue;
    const items = s.all(
      "SELECT i.* FROM est_items i JOIN est_sections c ON c.id=i.section_id AND c.deleted_at IS NULL WHERE i.company_id=? AND c.estimate_id=? AND i.analysis_id IS NOT NULL AND i.deleted_at IS NULL",
      s.c,
      e.id,
    );
    let count = 0,
      differencePaise = 0,
      kept = 0;
    for (const i of items) {
      const lines = matches(i.analysis_id);
      if (!lines.length) continue;
      if (!libraries.has(projectId))
        libraries.set(projectId, [...catalogue({ deps, actor: a, s }, projectId, day), ...placeRates(s, day)]);
      const moving = lines.filter((l) => {
        const now = lookupIn(s, libraries.get(projectId), { code: l.code, projectId, place: at, day });
        return reaches(place, at, now?.level);
      });
      count++;
      if (moving.length) differencePaise += extendedChange(i, repriced(analysisOf(s, i.analysis_id), moving, next));
      else kept++;
    }
    if (count)
      costings.push({
        id: e.id,
        code: e.source_code,
        title: e.title,
        project: projectId,
        state: e.state,
        items: count,
        // Every one of its items has a rate of the project itself.
        keeps: kept === count,
        differencePaise,
      });
  }
  const filter = tenderFilter(a),
    tenders =
      can(a, tenderView) && isEnabled(deps.db, tenderFlag, deps.config.mode, a.companyId)
        ? s
            .all(
              `SELECT t.id,t.reference,t.name_of_work name,t.stage,t.location,t.state_code,t.submission_at FROM tdr_tenders t
               WHERE t.company_id=? AND t.deleted_at IS NULL AND t.state NOT IN ('REJECTED','WITHDRAWN') AND t.stage IN (SELECT value FROM json_each(?)) AND ${filter.sql} ORDER BY t.submission_at IS NULL,t.submission_at,t.reference`,
              s.c,
              JSON.stringify(openTenders),
              ...filter.args,
            )
            .filter((t) => {
              const at = { state: t.state_code, city: t.location };
              return [...changes.keys()].some((code) => reaches(place, at, rateAt(s, at, code, day)?.level));
            })
            .map((t) => ({ id: t.id, reference: t.reference, name: t.name, stage: t.stage, place: t.location, submissionAt: t.submission_at }))
        : [];
  return {
    ownRates,
    costings,
    tenders,
    totalPaise: costings.reduce((n, c) => n + c.differencePaise, 0),
  };
}
// GET mdm/resource-rates/impact?code=&level=&state=&city=&paise= : one rate before it is
// written anywhere.
export function rateImpact(deps, a, q = {}) {
  const s = basicRight(deps, a),
    place = placeOf(s, q),
    paise = Number(q.paise);
  check(valid(q.code) && Number.isSafeInteger(paise) && paise > 0, 422, "Check the resource and the rate");
  const now = rateAt(s, place, q.code, today(deps));
  check(now, 422, "No basic rate of this resource at this place");
  return {
    code: now.code,
    name: now.name,
    unit: now.unit,
    oldPaise: now.rate_paise,
    newPaise: paise,
    ...basicImpact(deps, a, place, new Map([[now.code, { rate_paise: paise, unit: now.unit }]])),
  };
}
