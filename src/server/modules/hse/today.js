// What Safety puts on My day and on My work: the permits of the day with their
// end, the toolbox talk and the inspections due; for the people of the site their
// permits and the work that waits for one; for the Safety Engineer the permits to
// issue, the actions to verify, the inspections and the incidents to take up.
import {
  checkCreate,
  checkFlag,
  checkView,
  incidentFlag,
  incidentInvestigate,
  observationClose,
  observationCreate,
  permitCodes,
  permitCreate,
  permitFlag,
  permitIssue,
  permitView,
  ppeFlag,
  workerEdit,
  workerFlag,
  workerView,
} from "../../../shared/hse.js";
import {
  inductionPath,
  labourEdit,
  labourPath,
  labourView,
  talksPath,
  workersPath,
} from "../../../shared/hseWorkers.js";
import { dueDays, ppeIssueRight, ppeRegisterPath } from "../../../shared/hsePpe.js";
import { hsePageBuilt } from "../../../shared/hsePages.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { registerAgenticSource } from "../ui/agentic.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { instant, offset, store, today } from "../updates/store.js";
import { scaffoldView } from "./checks.js";
import { labourAlerts } from "./labourDocuments.js";
import { heldWork } from "./permitGate.js";
import { permitRow } from "./permits.js";
import { dateWords, indiaDay } from "./service.js";
import { observationRow } from "./violations.js";
import { certificateAlerts } from "./workerRegister.js";
const on = (deps, actor, projectId, right, flag) =>
  can(actor, right, { projectId }) && isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
const scopeOf = (deps, actor, projectId) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId,
  day: today(deps),
});
// A row opens its page as soon as that page is there.
const link = (path, id, projectId) =>
  hsePageBuilt(path) ? `${path}?id=${id}&project=${projectId}` : null;
// My work shows only rows that open something: My day until the page is there.
const workLink = (path, id, projectId) => link(path, id, projectId) ?? "/my-day";
const time = (at) =>
  new Date(at).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
const words = (list) => list.filter(Boolean).join(" · ");
const open = "'REQUESTED','ISSUED','APPROVED','SUSPENDED','HANDED_BACK'";
// The permits that touch this day, and the older ones that nobody closed.
export const permitsToday = (g, day) =>
  g.s
    .all(
      `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND state IN (${open}) AND deleted_at IS NULL ORDER BY valid_to,reference LIMIT 100`,
      g.s.c,
      g.projectId,
    )
    .filter((p) => indiaDay(p.valid_from) <= day);
registerMyDaySection("hsePermits", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, permitView, permitFlag)) return null;
  const g = scopeOf(deps, actor, projectId),
    rows = permitsToday(g, day).map((p) => permitRow(g, p));
  return (
    rows.length && {
      title: "Permits today",
      permission: permitView,
      rows: rows.map((p) => ({
        id: p.id,
        title: p.reference + " · " + p.title,
        project: projectId,
        detail: words([
          say(actor.language, p.stateWord),
          say(actor.language, "Ends") + " " + time(p.to),
          p.waitingWith.join(", "),
        ]),
        link: link("/hse/permits", p.id, projectId),
      })),
    }
  );
});
registerMyDaySection("hseTalks", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, workerView, workerFlag)) return null;
  const g = scopeOf(deps, actor, projectId),
    rows = g.s
      .all(
        "SELECT * FROM hse_toolbox_talks WHERE company_id=? AND project_id=? AND held_at>=? AND deleted_at IS NULL ORDER BY held_at",
        g.s.c,
        projectId,
        offset(day, -1),
      )
      .filter((t) => indiaDay(t.held_at) === day);
  return (
    rows.length && {
      title: "Toolbox talk",
      permission: workerView,
      rows: rows.map((t) => ({
        id: t.id,
        title: t.reference + " · " + t.topic,
        project: projectId,
        detail: words([time(t.held_at), `${say(actor.language, "Present")} ${t.present_count}`]),
        link: link(talksPath, t.id, projectId),
      })),
    }
  );
});
registerMyDaySection("hseInductions", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, workerView, workerFlag)) return null;
  const g = scopeOf(deps, actor, projectId),
    rows = g.s
      .all(
        `SELECT x.*,(SELECT count(*) FROM hse_induction_bookings b WHERE b.session_id=x.id AND b.deleted_at IS NULL) booked FROM hse_induction_sessions x
         WHERE x.company_id=? AND x.project_id=? AND x.held_at>=? AND x.state='PLANNED' AND x.deleted_at IS NULL ORDER BY x.held_at LIMIT 20`,
        g.s.c,
        projectId,
        offset(day, -1),
      )
      .filter((x) => indiaDay(x.held_at) === day);
  return (
    rows.length && {
      title: "Safety induction",
      permission: workerView,
      rows: rows.map((x) => ({
        id: x.id,
        title: time(x.held_at) + " · " + x.place,
        project: projectId,
        detail: `${say(actor.language, "Workers to induct")} ${x.booked}`,
        link: link(inductionPath, x.id, projectId),
      })),
    }
  );
});
// Scaffolds without a green tag, and equipment that is over or ends within 7 days.
export function checksDue(g, day) {
  const scaffolds = g.s
      .all(
        "SELECT * FROM hse_scaffolds WHERE company_id=? AND project_id=? AND removed=0 AND (passed=0 OR green_until<=?) AND deleted_at IS NULL ORDER BY tag LIMIT 100",
        g.s.c,
        g.projectId,
        day,
      )
      .map((x) => ({
        id: x.id,
        tag: x.tag,
        location: x.location,
        due: x.green_until ?? day,
        why: scaffoldView(g, x).green ? "Inspect today" : "Red tag",
      })),
    equipment = g.s
      .all(
        "SELECT * FROM hse_equipment WHERE company_id=? AND project_id=? AND expires_on<=? AND deleted_at IS NULL ORDER BY expires_on,tag LIMIT 100",
        g.s.c,
        g.projectId,
        offset(day, 7),
      )
      .map((x) => ({
        id: x.id,
        tag: x.tag,
        location: x.location,
        due: x.expires_on,
        why: x.expires_on < day ? "Its time is over" : "Its time ends soon",
      }));
  return [...scaffolds, ...equipment];
}
registerMyDaySection("hseChecks", (deps, actor, projectId, day) => {
  if (!on(deps, actor, projectId, checkView, checkFlag)) return null;
  const rows = checksDue(scopeOf(deps, actor, projectId), day);
  return (
    rows.length && {
      title: "Safety inspections due",
      permission: checkView,
      rows: rows.map((x) => ({
        id: x.id,
        title: x.tag + " · " + x.location,
        project: projectId,
        detail: say(actor.language, x.why),
        link: link("/hse/observations", x.id, projectId),
      })),
    }
  );
});
// ---------- My work ----------
const endWords = (x) =>
  x.alert === "OVER" ? "Its time is over" : x.renewalAppliedOn ? "Renewal applied" : "Its time ends soon";
export function workRows(deps, actor, projectId) {
  const g = scopeOf(deps, actor, projectId),
    has = (right, flag) => on(deps, actor, projectId, right, flag),
    out = [],
    add = (path, permission, row) =>
      out.push({
        ownerId: actor.userId,
        owner: actor.name,
        permission,
        link: workLink(path, row.id, projectId),
        ...row,
        detail: words([say(actor.language, row.word), row.detail]),
      });
  if (has(permitCreate, permitFlag)) {
    for (const p of g.s.all(
      `SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND (supervisor_id=? OR created_by=?) AND state IN (${open}) AND deleted_at IS NULL ORDER BY valid_from LIMIT 50`,
      g.s.c,
      projectId,
      actor.userId,
      actor.userId,
    )) {
      const x = permitRow(g, p);
      add("/hse/permits", permitView, {
        id: p.id,
        title: x.reference + " · " + x.title,
        word: x.state === "EXPIRED" ? "Hand back this permit" : x.stateWord,
        detail: x.location,
        due: indiaDay(p.valid_to),
        stage: x.state === "EXPIRED" ? "Plan" : x.waitingWith.length ? "Waiting" : "Doing",
      });
    }
    for (const { item, missing } of heldWork(g))
      if ([item.holder_id, item.owner_id, item.supervisor_id].includes(actor.userId))
        out.push({
          id: "held-" + item.id,
          title: item.reference + " · " + item.title,
          detail: words([
            say(actor.language, "Permit to ask for"),
            ...missing.map((code) => say(actor.language, permitCodes[code])),
          ]),
          ownerId: actor.userId,
          owner: actor.name,
          due: item.due_on,
          permission: permitCreate,
          stage: "Plan",
          link: workLink("/hse/permits", item.id, projectId),
        });
  }
  if (has(permitIssue, permitFlag))
    for (const p of g.s.all(
      "SELECT * FROM hse_permits WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND ((state='REQUESTED' AND coalesce(issuer_id,?)=?) OR state='HANDED_BACK') ORDER BY valid_from LIMIT 50",
      g.s.c,
      projectId,
      actor.userId,
      actor.userId,
    ))
      add("/hse/permits", permitView, {
        id: p.id,
        title: p.reference + " · " + p.title,
        word: p.state === "REQUESTED" ? "Permit to issue" : "Permit to close",
        detail: p.location,
        due: indiaDay(p.valid_from),
        stage: "Doing",
      });
  if (has(observationCreate, checkFlag) || has(observationClose, checkFlag)) {
    const verifies = has(observationClose, checkFlag),
      now = instant(deps);
    for (const o of g.s.all(
      `SELECT * FROM hse_observations WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND kind IS NOT NULL
         AND ((? AND state='ACTION_DONE' AND action_by<>?) OR (state='OPEN' AND (created_by=? OR (? AND due_at<?)))) ORDER BY due_at LIMIT 50`,
      g.s.c,
      projectId,
      Number(verifies),
      actor.userId,
      actor.userId,
      Number(verifies),
      now,
    )) {
      const x = observationRow(g, o);
      add("/hse/observations", observationCreate, {
        id: o.id,
        title: x.reference + " · " + x.finding,
        word: x.state === "ACTION_DONE" ? "Verify and close" : x.late ? "Overdue" : "Waiting for action",
        detail: x.location,
        due: indiaDay(o.due_at),
        stage: x.state === "ACTION_DONE" ? "Doing" : "Waiting",
      });
    }
  }
  // Certificates that end together are one row: one refresher answers them.
  if (has(workerEdit, workerFlag))
    for (const [first, ...more] of Map.groupBy(certificateAlerts(g), (c) => c.kind + c.validTo).values())
      add(workersPath, workerView, {
        id: first.workerId,
        title: `${say(actor.language, first.words)} · ${first.code}${more.length ? " + " + more.length : ""}`,
        word: endWords(first),
        detail: dateWords(first.validTo),
        due: first.validTo,
        stage: "Plan",
      });
  if (has(labourEdit, workerFlag))
    for (const x of labourAlerts(g))
      add(labourPath, labourView, {
        id: x.id,
        title: `${say(actor.language, x.words)} · ${x.code}`,
        word: endWords(x),
        detail: dateWords(x.validTo),
        due: x.validTo,
        stage: x.renewalAppliedOn ? "Waiting" : "Plan",
      });
  // Equipment that ends together is one row for the whole site.
  if (has(ppeIssueRight, ppeFlag)) {
    const due = g.s.one(
      "SELECT count(*) n,min(due_on) day FROM hse_ppe_issues WHERE company_id=? AND project_id=? AND state='GIVEN' AND due_on<=? AND deleted_at IS NULL",
      g.s.c,
      projectId,
      offset(g.day, dueDays),
    );
    if (due.n)
      out.push({
        id: "ppe-" + projectId,
        title: `${say(actor.language, "PPE to replace")} · ${due.n}`,
        detail: say(actor.language, due.day < g.day ? "Overdue" : "Due this week"),
        ownerId: actor.userId,
        owner: actor.name,
        due: due.day,
        permission: workerView,
        stage: "Plan",
        link: `${ppeRegisterPath}?project=${projectId}`,
      });
  }
  if (has(checkCreate, checkFlag))
    for (const x of checksDue(g, g.day))
      add("/hse/observations", checkCreate, {
        id: x.id,
        title: x.tag + " · " + x.location,
        word: x.why,
        due: x.due,
        stage: "Plan",
      });
  if (has(incidentInvestigate, incidentFlag))
    for (const x of g.s.all(
      "SELECT * FROM hse_incidents WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (state='REPORTED' OR (state='INVESTIGATING' AND investigator_id=?)) ORDER BY happened_at LIMIT 50",
      g.s.c,
      projectId,
      actor.userId,
    ))
      add("/hse/incidents", incidentInvestigate, {
        id: x.id,
        title: x.reference + " · " + x.words,
        word: x.state === "REPORTED" ? "Incident to take up" : "Being investigated",
        detail: x.location,
        due: indiaDay(x.happened_at),
        stage: x.state === "REPORTED" ? "Plan" : "Doing",
      });
  return out;
}
registerAgenticSource("hse", (deps, actor, { projectId }) => ({
  rows: workRows(deps, actor, projectId),
}));
