// The form of a permit, filled from the work: the type that the server picks and why, the
// crew of the daily labour with a word for each worker, the machines and the scaffolds.
// Nothing is saved here. The phone keeps the answer, so the form works without signal.
import { permitCodes, permitCreate, permitFlag, permitIssue } from "../../../shared/hse.js";
import { can } from "../../platform/authz/index.js";
import { dayOf } from "../engg/service.js";
import { openItem } from "../site/workItems.js";
import { instant } from "../updates/store.js";
import { liftingMachines, machineFaults, scaffoldFaults } from "./checks.js";
import { crewOfWork, jsaFor } from "./jsa.js";
import { permitNeeds } from "./needs.js";
import { option } from "./options.js";
import { permitOnWay } from "./permitGate.js";
import { itemRefs, permitFaults, permitRow, workOf } from "./permits.js";
import { isGated, isHighRisk, typeOf } from "./permitTypes.js";
import { firmName, hseProjects, hseScope, placeKey } from "./service.js";
import { workerFaults } from "./workers.js";
const hour = 3600000,
  half = 30 * 60000,
  at = (day, time) => new Date(`${day}T${time}:00+05:30`).toISOString();
// The people of the project who issue a permit, without the one who asks.
const issuersOf = (g) =>
  g.s
    .all(
      "SELECT DISTINCT u.id,u.name FROM iam_users u JOIN iam_assignments a ON a.company_id=u.company_id AND a.user_id=u.id AND a.deleted_at IS NULL AND a.role_code='HSEE' AND (a.project_id IS NULL OR a.project_id=?) WHERE u.company_id=? AND u.deleted_at IS NULL ORDER BY u.name",
      g.projectId,
      g.s.c,
    )
    .filter((u) => u.id !== g.actor.userId && can(g.s.person(u.id), permitIssue, { projectId: g.projectId }));
// The times that the form begins with: after the notice, to the end of the shift.
function timesOf(g, day, maxHours) {
  const notice = option(g, "permit_notice_hours") * hour,
    now = Date.parse(instant(g.deps)),
    first = new Date(Math.ceil((now + notice) / half) * half).toISOString(),
    from = [first, at(day, "08:00")].sort().at(-1),
    most = new Date(Date.parse(from) + (maxHours ?? 12) * hour).toISOString(),
    evening = at(day, "18:00"),
    to = evening > from ? [evening, most].sort()[0] : new Date(Date.parse(from) + 2 * hour).toISOString();
  return { from, to };
}
// The filled form, with nothing saved: what the work gives, and what is missing.
export function permitDraft(deps, { actor, query: q }) {
  const g = hseScope(deps, actor, q?.projectId, permitCreate, permitFlag),
    x = workOf(g, q, { placed: false }),
    work = { item: x.item, workItemId: x.item?.id, activityId: x.activity?.id, wbsCode: x.wbs },
    needs = permitNeeds(g, work),
    day = [dayOf(q.day, "Check the date") ?? x.item?.day ?? g.day, g.day].sort().at(-1),
    { labour, people } = crewOfWork(g, { item: x.item, activityId: x.activity?.id, firm: x.firm, asked: true }),
    rows = people.map((p) => p.row),
    jsa = jsaFor(g, work),
    key = placeKey(x.location ?? ""),
    codes = Object.keys(permitCodes).filter((code) => typeOf(g, code)),
    shownTypes = codes.map((code) => {
      const type = typeOf(g, code),
        times = timesOf(g, day, type.max_hours),
        why = needs.why.find((w) => w.code === code) ?? null,
        last = times.to.slice(0, 10);
      return {
        code,
        title: type.title,
        needed: !!why,
        why: why && { by: why.by, value: why.value },
        highRisk: isHighRisk(g, code),
        maxHours: type.max_hours,
        ...times,
        faults: workerFaults(g, rows, type, last),
        // What stands in the way before anything is filled in.
        stops: permitFaults(
          g,
          {
            high_risk: isHighRisk(g, code),
            work_item_id: x.item?.id,
            activity_id: x.activity?.id,
            wbs_code: x.wbs,
            location_key: key,
            supervisor_id: actor.userId,
            jsa_id: jsa?.id,
            valid_from: times.from,
            valid_to: times.to,
            // The machine and the scaffolds are chosen on the form, each with its own word.
            machine_ids_json: "[]",
            scaffold_tags_json: "[]",
          },
          type,
        ).filter((words) => words !== "Name the crane"),
      };
    }),
    picked = new Set([...JSON.parse(x.item?.machine_ids_json ?? "[]"), ...(q.machineId ? [String(q.machineId)] : [])]),
    waiting = needs.types.length ? permitOnWay(g, { id: x.item?.id ?? "", location: x.location }, needs.types) : null;
  return {
    projectId: g.projectId,
    workItemId: x.item?.id ?? null,
    workItem: x.item?.reference ?? null,
    title: x.item?.title ?? x.activity?.title ?? null,
    location: x.location,
    wbsCode: x.wbs,
    activityId: x.activity?.id ?? null,
    activity: x.activity ? { code: x.activity.code, title: x.activity.title } : null,
    workOrder: x.order?.reference ?? null,
    party: firmName(g, x.firm?.id),
    day,
    now: instant(deps),
    types: needs.types,
    why: needs.why,
    hira: needs.hira,
    jsa: jsa?.reference ?? null,
    jsaTitle: jsa?.title ?? null,
    noticeHours: option(g, "permit_notice_hours"),
    allTypes: shownTypes.map(({ faults: _, ...type }) => type),
    labour,
    crew: people
      .map(({ row: w, picked: on }) => ({
        id: w.id,
        code: w.code,
        name: w.name,
        trade: w.trade,
        picked: on,
        words: Object.fromEntries(shownTypes.map((type) => [type.code, type.faults.get(w.id)])),
      }))
      .sort((a, b) => Number(b.picked) - Number(a.picked)),
    machines: liftingMachines(g).map((m) => ({
      id: m.id,
      tag: m.tag,
      name: m.name,
      picked: picked.has(m.id),
      words: machineFaults(g, [m.id], day),
    })),
    scaffolds: g.s
      .all(
        "SELECT tag,location FROM hse_scaffolds WHERE company_id=? AND project_id=? AND removed=0 AND deleted_at IS NULL ORDER BY tag LIMIT 100",
        g.s.c,
        g.projectId,
      )
      .map((s) => ({ ...s, picked: !!key && placeKey(s.location).startsWith(key), words: scaffoldFaults(g, [s.tag]) })),
    issuers: issuersOf(g),
    drawings: itemRefs(g, x.item),
    onWay: waiting && { id: waiting.id, reference: waiting.reference, type: waiting.type_code, stateWord: permitRow(g, waiting).stateWord },
  };
}
// The open work that a permit can be asked for, what needs one first.
export function permitWork(deps, { actor, query: q }) {
  const projects = hseProjects(deps, actor, q?.projectId, permitCreate, permitFlag),
    search = "%" + String(q?.search ?? "").slice(0, 80).replace(/[\\%_]/g, "\\$&") + "%";
  return {
    projects,
    rows: projects.flatMap((p) => {
      const g = hseScope(deps, actor, p.code, permitCreate, permitFlag);
      return g.s
        .all(
          `SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND kind IN ('PLAN','TASK','FOLLOW_UP') AND wbs_code IS NOT NULL AND state NOT IN ('CLOSED','REJECTED') AND deleted_at IS NULL
             AND (title LIKE ? ESCAPE '\\' OR reference LIKE ? ESCAPE '\\') ORDER BY due_on,reference LIMIT 50`,
          g.s.c,
          g.projectId,
          search,
          search,
        )
        .filter((item) => seen(deps, actor, item))
        .map((item) => {
          const needs = permitNeeds(g, { item }),
            high = needs.types.filter(isGated),
            on = high.length ? permitOnWay(g, item, high) : null,
            x = on && permitRow(g, on);
          return {
            projectId: g.projectId,
            id: item.id,
            reference: item.reference,
            title: item.title,
            location: item.location,
            dueOn: item.day ?? item.due_on,
            hira: needs.hira,
            types: needs.types,
            permit: x && { id: x.id, reference: x.reference, type: x.type, state: x.state, stateWord: x.stateWord },
          };
        });
    })
      .sort((a, b) => Number(!!b.types.length) - Number(!!a.types.length)),
  };
}
// The work of somebody else is not in the list of a supervisor.
function seen(deps, actor, item) {
  try {
    return !!openItem(deps, actor, item.id);
  } catch (e) {
    if (e.status === 404 || e.status === 403) return false;
    throw e;
  }
}
export const routes = [
  ["get", "/hse/permits/draft", permitCreate, permitDraft],
  ["get", "/hse/permit-work", permitCreate, permitWork],
];
