// What the Safety Manager enters once for the incidents: which form a state asks for and
// until when, and the man-hours of the days before the ERP. The ERP knows no form and no
// time of its own; the legal adviser confirms them.
import { incidentFlag, incidentKinds, incidentView, rulesEdit } from "../../../shared/hse.js";
import { dayOf, listOf, textOf } from "../engg/service.js";
import { check } from "../eng/validators.js";
import { may, sameVersion, wholeOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { musterOf } from "./kpi.js";
import { hseProjects, hseRecord, hseScope } from "./service.js";
const rules = "hse_statutory_rules",
  hours = "hse_man_hours";
const stateOf = (g) => g.s.one("SELECT state_code c FROM proj_projects WHERE company_id=? AND code=?", g.s.c, g.projectId)?.c ?? null;
const ruleView = (r) => ({ id: r.id, version: r.version, state: r.state_code, form: r.form, law: r.law, goesTo: r.goes_to, kinds: JSON.parse(r.kinds_json), withinDays: r.within_days });
// The papers that the state of this project asks for after such an incident.
export const papersFor = (g, row) =>
  g.s
    .all(
      "SELECT * FROM hse_statutory_rules WHERE company_id=? AND state_code=? AND EXISTS (SELECT 1 FROM json_each(kinds_json) WHERE value=?) AND deleted_at IS NULL ORDER BY within_days,form",
      g.s.c,
      stateOf(g) ?? "",
      row.kind,
    )
    .map(ruleView);
const musterView = (m) => ({ id: m.id, version: m.version, from: m.from_on, to: m.to_on, hoursMilli: m.hours_milli, ltiOn: m.lti_on, source: m.source });
export function getRules(deps, { actor, query: q }) {
  const projects = hseProjects(deps, actor, q?.projectId, incidentView, incidentFlag),
    g = hseScope(deps, actor, projects[0].code, incidentView, incidentFlag);
  return {
    states: g.s.all("SELECT code,name FROM core_states ORDER BY position").map((x) => ({ ...x })),
    rules: g.s.all("SELECT * FROM hse_statutory_rules WHERE company_id=? AND deleted_at IS NULL ORDER BY state_code,within_days,form", g.s.c).map(ruleView),
    sites: projects.map((p) => {
      const own = hseScope(deps, actor, p.code, incidentView, incidentFlag);
      return { code: p.code, name: p.name, state: stateOf(own), canEdit: may(own, rulesEdit), muster: musterOf(own).map(musterView) };
    }),
  };
}
// The rules are of the company; who keeps them in one project keeps them for all.
function keeper(deps, actor) {
  const [p] = hseProjects(deps, actor, null, rulesEdit, incidentFlag);
  return hseScope(deps, actor, p.code, rulesEdit, incidentFlag);
}
export function saveRule(deps, { actor, params, body: b = {} }) {
  const g = keeper(deps, actor),
    row = params?.id ? g.s.find(rules, String(params.id)) : null;
  check(!params?.id || (row && row.company_id === g.s.c), 404, "Record not found");
  if (row) sameVersion(row, b, () => ruleView(row));
  if (b.remove === true && row) {
    atomic(deps.db, () => g.s.save(rules, { deleted_at: instant(deps) }, row));
    return { removed: true };
  }
  const kinds = [...new Set(listOf(b.kinds, "Choose what happened", 20))],
    within = wholeOf(b.withinDays, "Check the days", { most: 365 });
  check(g.s.one("SELECT 1 FROM core_states WHERE code=?", String(b.state ?? "")), 422, "Choose the state");
  check(kinds.length && kinds.every((k) => Object.hasOwn(incidentKinds, k)), 422, "Choose what happened");
  check(within !== null, 422, "Check the days");
  return atomic(deps.db, () => {
    const id = g.s.save(
      rules,
      {
        state_code: b.state,
        form: textOf(b.form, "Name the paper", { needed: true }),
        law: textOf(b.law, "The text is too long", { most: 300 }),
        goes_to: textOf(b.goesTo, "The text is too long", { most: 200 }),
        kinds_json: JSON.stringify(kinds),
        within_days: within,
      },
      row,
    );
    return ruleView(g.s.find(rules, row?.id ?? id));
  });
}
// Man-hours of days that are not in the daily labour. Two entries never cover one day.
export function saveHours(deps, { actor, params, body: b = {} }) {
  const { row = null, ...g } = params?.id ? hseRecord(deps, actor, hours, params.id, rulesEdit, incidentFlag) : hseScope(deps, actor, b.projectId, rulesEdit, incidentFlag);
  if (row) sameVersion(row, b, () => musterView(row));
  if (b.remove === true && row) {
    atomic(deps.db, () => g.s.save(hours, { deleted_at: instant(deps) }, row));
    return { removed: true };
  }
  const from = dayOf(b.from, "Check the date", { needed: true }),
    to = dayOf(b.to, "Check the date", { needed: true, latest: offset(g.day, -1) }),
    lti = dayOf(b.ltiOn, "Check the date"),
    milli = wholeOf(b.hoursMilli, "Check the hours", { most: 1e12 });
  check(from <= to && (!lti || lti < from), 422, "Check the date");
  check(milli !== null, 422, "Check the hours");
  check(!musterOf(g).some((m) => m.id !== row?.id && m.from_on <= to && m.to_on >= from), 409, "These days are entered already");
  return atomic(deps.db, () => {
    const id = g.s.save(
      hours,
      { project_id: g.projectId, from_on: from, to_on: to, hours_milli: milli, lti_on: lti, source: textOf(b.source, "Say where the hours come from", { needed: true, most: 200 }) },
      row,
    );
    return musterView(g.s.find(hours, row?.id ?? id));
  });
}
export const routes = [
  ["get", "/hse/incident-rules", incidentView, getRules],
  ["post", "/hse/incident-rules", rulesEdit, saveRule, 201],
  ["put", "/hse/incident-rules/:id", rulesEdit, saveRule],
  ["post", "/hse/man-hours", rulesEdit, saveHours, 201],
  ["put", "/hse/man-hours/:id", rulesEdit, saveHours],
];
