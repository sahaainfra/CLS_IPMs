// What Quality puts on My day and on My work: the inspections of the day with
// their times, the pours, the cubes to test, and for the people of the site their
// own requests and the points that they must ask for.
import {
  noRequestKinds,
  cardView,
  contractFlag,
  inspectCreate,
  pointTypes,
  pourFlag,
  requestCreate,
  requestFlag,
  requestView,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { qaPageBuilt } from "../../../shared/qaPages.js";
import { externalPath, externalView, mayBeHeld, tpqaPath } from "../../../shared/qaContract.js";
import { testAlerts as testAlertWords } from "../../../shared/qaTests.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { registerAgenticSource } from "../ui/agentic.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { offset, store, today } from "../updates/store.js";
import { holds } from "./handovers.js";
import { mayInspect } from "./inspections.js";
import { cardPage, holdWords } from "./pourCards.js";
import { requestRow } from "./requests.js";
import { indiaDay } from "./service.js";
import { externalAlertsOf } from "./externalSamples.js";
import { testAlerts } from "./testTracker.js";
import { heldBy } from "./tpqa.js";
const on = (deps, actor, projectId, right, flag) =>
  can(actor, right, { projectId }) &&
  isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
const scopeOf = (deps, actor, projectId) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId,
  day: today(deps),
});
// A row opens its page as soon as that page is there.
const link = (path, id, projectId) =>
  qaPageBuilt(path) ? `${path}?id=${id}&project=${projectId}` : null;
// My work shows only rows that open something: My day until the page is there.
const workLink = (path, id, projectId) => link(path, id, projectId) ?? "/my-day";
const time = (at) =>
  new Date(at).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
const openRequests = (g) =>
  g.s.all(
    "SELECT * FROM qa_inspection_requests WHERE company_id=? AND project_id=? AND state IN ('SUBMITTED','INSPECTING') AND deleted_at IS NULL ORDER BY requested_for",
    g.s.c,
    g.projectId,
  );
// The requests that wait today: those of the day, and older ones not decided yet.
export const requestsToday = (g, day) =>
  openRequests(g).filter((r) => indiaDay(r.requested_for) <= day);
registerMyDaySection("qaRequests", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, requestView, requestFlag)) return null;
  const g = scopeOf(deps, actor, projectId),
    rows = requestsToday(g, day).map((r) => requestRow(g, r));
  return (
    rows.length && {
      title: "Inspections today",
      permission: requestView,
      rows: rows.map((r) => ({
        id: r.id,
        title: r.reference + " · " + r.title,
        project: projectId,
        detail: [
          "Asked for · " + time(r.requestedFor),
          r.late && say(actor.language, "Late"),
          r.urgentReason && say(actor.language, "Urgent"),
          r.waitingWith.join(", "),
        ]
          .filter(Boolean)
          .join(" · "),
        link: link("/qa/inspection-requests", r.id, projectId),
      })),
    }
  );
});
registerMyDaySection("qaPours", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, cardView, pourFlag)) return null;
  const g = scopeOf(deps, actor, projectId),
    rows = g.s
      .all(
        `SELECT * FROM qa_pour_cards WHERE company_id=? AND project_id=? AND state<>'POURED' AND deleted_at IS NULL ORDER BY planned_at`,
        g.s.c,
        projectId,
      )
      .filter((c) => c.state === "POURING" || indiaDay(c.planned_at) === day);
  return (
    rows.length && {
      title: "Pours today",
      permission: cardView,
      rows: rows.map((c) => {
        const x = cardPage(g, c);
        return {
          id: c.id,
          title: x.reference + " · " + x.title,
          project: projectId,
          detail: [
            x.stateWord,
            holdWords(x.holds, (w) => say(actor.language, w)),
            time(c.planned_at),
            x.grade,
          ]
            .filter(Boolean)
            .join(" · "),
          link: link("/qa/pour-cards", c.id, projectId),
        };
      }),
    }
  );
});
registerMyDaySection("qaCubes", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, testView, testFlag)) return null;
  const rows = store(deps, actor).all(
    `SELECT t.age_days,t.due_on,s.grade,s.location,count(*) sets,min(t.id) id FROM qa_cube_tests t JOIN qa_cube_samples s ON s.id=t.sample_id
     WHERE t.company_id=? AND t.project_id=? AND t.state='PLANNED' AND t.sent_on IS NULL AND t.due_on<=? AND t.deleted_at IS NULL GROUP BY 1,2,3,4 ORDER BY t.due_on`,
    actor.companyId,
    projectId,
    day,
  );
  return (
    rows.length && {
      title: "Cubes to test",
      permission: testView,
      rows: rows.map((r) => ({
        id: r.id,
        title: r.location + " · " + r.grade,
        project: projectId,
        detail: `Sets · ${r.sets} · ${r.age_days} ${say(actor.language, "days")}`,
        link: link("/qa/test-tracker", "cube_" + r.id, projectId),
      })),
    }
  );
});
// The tests that need a person, for each with the word that says why: due, without a
// result or a report, failed, overdue, missed.
const alertsOf = (deps, actor, projectId) =>
  on(deps, actor, projectId, testView, testFlag)
    ? testAlerts(
        scopeOf(deps, actor, projectId),
        actor.roles.filter((r) => !r.projectId || r.projectId === projectId).map((r) => r.code),
      )
    : [];
const testWords = (lang, x) => ({
  title: [x.doc, x.ageDays ? `${x.ageDays} ${say(lang, "days")} · ${x.grade}` : say(lang, x.title)]
    .filter(Boolean)
    .join(" · "),
  detail: [
    say(lang, testAlertWords[x.alert]) + (x.lateDays ? ` · ${x.lateDays} ${say(lang, "days")}` : ""),
    x.place,
    x.with.join(", "),
  ]
    .filter(Boolean)
    .join(" · "),
});
registerMyDaySection("qaTests", (deps, actor, projectId) => {
  // Cubes of today stand in the section above.
  const rows = alertsOf(deps, actor, projectId).filter(
    (x) => x.alert !== "DUE_TODAY" || x.kind !== "cube",
  );
  return (
    rows.length && {
      title: "Tests to look after",
      permission: testView,
      rows: rows.map((x) => ({
        id: x.id,
        project: projectId,
        ...testWords(actor.language, x),
        link: link("/qa/test-tracker", x.id, projectId),
      })),
    }
  );
});
// ERP-109: the reports of outside laboratories that are late, due or not complete, and
// the serious findings of the agency past their day.
registerMyDaySection("qaContract", (deps, actor, projectId) => {
  if (!on(deps, actor, projectId, externalView, contractFlag)) return null;
  const g = scopeOf(deps, actor, projectId),
    lang = actor.language,
    rows = [
      ...externalAlertsOf(
        g,
        actor.roles.filter((r) => !r.projectId || r.projectId === projectId).map((r) => r.code),
      ).map((x) => ({
        id: x.id,
        project: projectId,
        title: x.reference + " · " + x.title,
        detail: [say(lang, x.alertWord) + (x.lateDays ? ` · ${x.lateDays} ${say(lang, "days")}` : ""), x.laboratory].join(" · "),
        link: link(externalPath, x.id, projectId),
      })),
      ...heldBy(g).map((f) => ({
        id: f.reference,
        project: projectId,
        title: f.reference + " · " + f.finding,
        detail: say(lang, mayBeHeld),
        link: qaPageBuilt(tpqaPath) ? tpqaPath + "?project=" + projectId : null,
      })),
    ];
  return rows.length && { title: "Outside laboratories and the quality agency", permission: externalView, rows };
});
// ---------- My work ----------
// The technician of the laboratory: what is to be tested today or is late.
function testWork(deps, actor, projectId) {
  if (!actor.roles.some((r) => r.code === "LABTECH")) return [];
  return alertsOf(deps, actor, projectId)
    .filter((x) => ["DUE_TODAY", "NO_RESULT", "OVERDUE", "NO_REPORT"].includes(x.alert) && !x.closing)
    .map((x) => ({
      id: x.id,
      ...testWords(actor.language, x),
      ownerId: actor.userId,
      owner: actor.name,
      due: x.dueOn,
      permission: testView,
      stage: "Doing",
      link: workLink("/qa/test-tracker", x.id, projectId),
    }));
}
// For the people of the site: their open requests with their state, rejected ones
// to ask again, and the points of the next three days that nobody asked for. For
// a Quality Engineer: the inspections to do.
export function workRows(deps, actor, projectId) {
  if (!on(deps, actor, projectId, requestView, requestFlag)) return [];
  const g = scopeOf(deps, actor, projectId),
    raises = can(actor, requestCreate, { projectId }),
    inspects = can(actor, inspectCreate, { projectId }),
    path = "/qa/inspection-requests",
    row = (r, more) => ({
      id: r.id,
      title: r.reference + " · " + r.title,
      detail: say(actor.language, more.word) + " · " + r.location,
      ownerId: actor.userId,
      owner: actor.name,
      due: indiaDay(r.requested_for),
      permission: requestView,
      link: workLink(path, r.id, projectId),
      stage: more.stage,
    }),
    out = [];
  if (raises)
    for (const r of g.s.all(
      "SELECT * FROM qa_inspection_requests WHERE company_id=? AND project_id=? AND created_by=? AND state IN ('SUBMITTED','INSPECTING','WITNESS','REJECTED') AND deleted_at IS NULL ORDER BY requested_for",
      g.s.c,
      projectId,
      actor.userId,
    ))
      out.push(
        row(r, r.state === "REJECTED" ? { stage: "Plan", word: "Rejected" } : { stage: "Waiting", word: "Waiting for inspection" }),
      );
  if (raises)
    for (const p of g.s.all(
      `SELECT * FROM qa_planned_points WHERE company_id=? AND project_id=? AND state='PLANNED' AND planned_on<=? AND kind NOT IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY planned_on,sequence`,
      g.s.c,
      projectId,
      offset(g.day, 3),
      JSON.stringify(noRequestKinds),
    ))
      out.push({
        id: p.id,
        title: say(actor.language, "RFI to raise") + " · " + p.title,
        detail: say(actor.language, pointTypes[p.point_type]) + " · " + p.location,
        ownerId: actor.userId,
        owner: actor.name,
        due: p.planned_on,
        permission: requestCreate,
        stage: "Plan",
        link: qaPageBuilt(path + "/new")
          ? `${path}/new?q=point.${p.id}&project=${projectId}`
          : "/my-day",
      });
  // The Quality Engineer, and the Project Manager where the ITP lets them inspect.
  if (inspects)
    for (const r of openRequests(g))
      if (holds(g, r.inspector_id) && mayInspect(g, r))
        out.push({
          ...row(r, { stage: "Doing", word: "To inspect" }),
          link: workLink(path + "/inspect", r.id, projectId),
        });
  return out;
}
registerAgenticSource("qa", (deps, actor, { projectId }) => ({
  rows: [...workRows(deps, actor, projectId), ...testWork(deps, actor, projectId)],
}));
