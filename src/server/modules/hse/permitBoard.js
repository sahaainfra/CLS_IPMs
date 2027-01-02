// The board of the permits of a day, site by site: what is active, what waits, what ends
// soon, what is over and not closed, what was refused, and the work that stands still for
// want of a permit. The permits that wait for a person. And the warning before the end.
import { permitCodes, permitCreate, permitFlag, permitRules, permitView } from "../../../shared/hse.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { dayOf } from "../engg/service.js";
import { midnight } from "../qa/service.js";
import { may } from "../site/service.js";
import { atomic, instant, offset, store } from "../updates/store.js";
import { heldWork, logRows, permitOnWay } from "./permitGate.js";
import { heldOn } from "./permitDays.js";
import { permitCan } from "./permitPage.js";
import { permitRow, permits } from "./permits.js";
import { hseProjects, hseScope, indiaDay } from "./service.js";
const columnOf = (x) =>
  x.state === "ACTIVE"
    ? x.minutesLeft <= permitRules.stopWarningMinutes
      ? "ending"
      : "active"
    : ["EXPIRED", "HANDED_BACK"].includes(x.state)
      ? "open"
      : x.state === "REFUSED"
        ? "refused"
        : x.state === "CLOSED"
          ? "active"
          : "waiting";
// The permits of this day; today also the ones that are over and not closed, and everything
// that still waits for a decision.
function rowsOf(g, day) {
  const now = day === g.day;
  return g.s
    .all(
      `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND state<>'WITHDRAWN' AND deleted_at IS NULL
         AND ((valid_from<? AND valid_to>? AND state<>'REFUSED') OR (state='REFUSED' AND updated_at>=? AND updated_at<?) OR (? AND state IN ('REQUESTED','ISSUED','APPROVED','SUSPENDED','HANDED_BACK') AND valid_from<?))
       ORDER BY valid_from,reference LIMIT 300`,
      g.s.c,
      g.projectId,
      midnight(offset(day, 1)),
      midnight(day),
      midnight(day),
      midnight(offset(day, 1)),
      Number(now),
      midnight(offset(day, 2)),
    )
    .filter((p) => !now || p.state !== "CLOSED")
    .map((p) => permitRow(g, p));
}
export function permitBoard(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, permitView, permitFlag),
    first = hseScope(deps, actor, projects[0].code, permitView, permitFlag),
    day = dayOf(q.date, "Check the date") ?? first.day;
  return {
    day,
    today: first.day,
    now: instant(deps),
    sites: projects.map((p) => {
      const g = hseScope(deps, actor, p.code, permitView, permitFlag),
        columns = { active: [], waiting: [], ending: [], open: [], refused: [] };
      for (const x of rowsOf(g, day)) columns[columnOf(x)].push(x);
      return {
        code: p.code,
        name: p.name,
        columns,
        held:
          day === g.day
            ? heldWork(g).map(({ item, missing, words }) => {
                const on = permitOnWay(g, item, missing),
                  x = on && permitRow(g, on);
                return {
                  id: item.id,
                  reference: item.reference,
                  title: item.title,
                  location: item.location,
                  missing,
                  words,
                  permit: x && { id: x.id, reference: x.reference, stateWord: x.stateWord, waitingWith: x.waitingWith },
                };
              })
            : [],
        // Man-days of the daily labour that were held for a permit.
        heldMilli: heldOn(g, day),
        refusals: logRows(g, "l.day=?", day),
        canAsk: may(g, permitCreate),
      };
    }),
  };
}
// ---------- what waits for this person ----------
const whatOf = (x) => (x.issue ? "ISSUE" : x.authorise ? "AUTHORISE" : x.decideTime ? "TIME" : x.close ? "CLOSE" : null);
export function permitApprovals(deps, { actor, query: q = {} }) {
  const projects = hseProjects(deps, actor, q.projectId, permitView, permitFlag);
  return {
    projects,
    rows: projects
      .flatMap((p) => {
        const g = hseScope(deps, actor, p.code, permitView, permitFlag);
        return g.s
          .all(
            `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (state IN ('REQUESTED','ISSUED','HANDED_BACK')
               OR EXISTS (SELECT 1 FROM hse_permit_extensions e WHERE e.permit_id=hse_permits.id AND e.state='REQUESTED' AND e.deleted_at IS NULL)) ORDER BY valid_from LIMIT 200`,
            g.s.c,
            g.projectId,
          )
          .map((row) => ({ what: whatOf(permitCan(g, row)), ...permitRow(g, row) }))
          .filter((x) => x.what);
      })
      .sort((a, b) => a.from.localeCompare(b.from)),
  };
}
// ---------- the end comes near ----------
// Half an hour before its end the supervisor and the Safety Engineer have the permit on
// their list: stop the work in time, or ask for more time. Once for each end.
const warning = (id, who) => `hse-permit-end:${id}:${who}`;
export function scheduledPermits(deps) {
  const now = instant(deps),
    soon = new Date(Date.parse(now) + permitRules.stopWarningMinutes * 60000).toISOString();
  for (const p of deps.db
    .prepare(
      "SELECT * FROM hse_permits WHERE state='APPROVED' AND valid_to>? AND valid_to<=? AND valid_from<=? AND coalesce(warned_to,'')<>valid_to AND deleted_at IS NULL ORDER BY company_id,valid_to LIMIT 200",
    )
    .all(now, soon, now)) {
    // The server itself, with no more than what this one record needs.
    const actor = { companyId: p.company_id, userId: "scheduler", roles: [{ code: "HSEE", projectId: p.project_id }] },
      s = store(deps, actor),
      end = new Date(p.valid_to).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
    atomic(deps.db, () => {
      for (const who of new Set([p.supervisor_id, p.issued_by])) {
        const user = who && s.person(who);
        if (!user || !can(user, permitView, { projectId: p.project_id })) continue;
        const title = `${p.reference} · ${say(user.language, "Ends at")} ${end}`,
          detail = [say(user.language, permitCodes[p.type_code]), p.location, say(user.language, "Stop the work in time and hand the permit back")].join(" · "),
          old = s.find("ui_work_items", warning(p.id, who));
        // More time was given: the same entry speaks of the new end.
        if (old) s.save("ui_work_items", { title, detail, due: indiaDay(p.valid_to), completed_at: null }, old);
        else
          s.assign(warning(p.id, who), who, p.project_id, "hse", title, detail, indiaDay(p.valid_to), `/hse/permits?id=${p.id}&project=${p.project_id}`, permitView);
      }
      s.save(permits, { warned_to: p.valid_to }, p);
    });
  }
}
// Handed back or suspended: nobody has to be warned any more.
export function endWarning(g, permit) {
  for (const old of g.s.all(
    "SELECT * FROM ui_work_items WHERE company_id=? AND id IN (?,?) AND completed_at IS NULL AND deleted_at IS NULL",
    g.s.c,
    warning(permit.id, permit.supervisor_id),
    warning(permit.id, permit.issued_by),
  ))
    g.s.save("ui_work_items", { completed_at: instant(g.deps) }, old);
}
export const routes = [
  ["get", "/hse/permits/board", permitView, permitBoard],
  ["get", "/hse/permit-approvals", permitView, permitApprovals],
];
