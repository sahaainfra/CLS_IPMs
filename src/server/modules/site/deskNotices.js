// Where the work of the desk shows up besides the desk: on My day of the person
// who must do something, and on the Agentic Work Management page. Nothing is sent
// or stored for it. A reminder is there as long as its reason is there.
import {
  deskFlag as flag,
  deskView,
  doneStates,
  itemStates,
} from "../../../shared/site.js";
import { deskPath } from "../../../shared/siteDesk.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { registerAgenticSource } from "../ui/agentic.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { instant, store, today } from "../updates/store.js";
import { run, visibleItems } from "./desk.js";
import { hasRole } from "./service.js";
const done = doneStates.map((x) => `'${x}'`).join(),
  linkOf = (i) => deskPath + "?id=" + i.id + "&project=" + i.project_id,
  dayMs = 86400000;
const open = (deps, actor, projectId) =>
  can(actor, deskView, { projectId }) &&
  sitePageBuilt(deskPath) &&
  isEnabled(deps.db, flag, deps.config.mode, actor.companyId);
// The end of the day, or the hour, that an item is due.
export const dueAt = (i) =>
  Date.parse(
    i.due_on + "T" + (i.due_time ?? "23:59") + ":00+05:30",
  );
// Past due: the person who has it. A day later: the reviewer too. Blocked for
// more than a day: the Construction Manager.
export function deskNotices(deps, actor, projectId) {
  if (!open(deps, actor, projectId)) return [];
  const s = store(deps, actor),
    now = Date.parse(instant(deps)),
    late = s.all(
      `SELECT * FROM site_work_items WHERE company_id=? AND project_id=? AND state NOT IN (${done}) AND due_on<=? AND (holder_id=? OR reviewer_id=?) AND deleted_at IS NULL ORDER BY due_on,reference LIMIT 50`,
      s.c,
      projectId,
      today(deps),
      actor.userId,
      actor.userId,
    ),
    blocked = hasRole(actor, "CM", projectId)
      ? s.all(
          `SELECT i.*,(SELECT max(e.at) FROM site_work_item_events e WHERE e.item_id=i.id AND e.action='block') blocked_at FROM site_work_items i
           WHERE i.company_id=? AND i.project_id=? AND i.state='BLOCKED' AND i.deleted_at IS NULL ORDER BY i.reference LIMIT 50`,
          s.c,
          projectId,
        )
      : [],
    out = [];
  for (const i of late) {
    const past = now - dueAt(i);
    if (i.holder_id === actor.userId)
      out.push({ item: i, word: past > 0 ? "Overdue" : "Due today" });
    else if (past >= dayMs) out.push({ item: i, word: "Escalated" });
  }
  for (const i of blocked)
    if (
      now - Date.parse(i.blocked_at) >= dayMs &&
      !out.some((x) => x.item.id === i.id)
    )
      out.push({ item: i, word: "Blocked for more than a day" });
  return out;
}
registerMyDaySection("siteDesk", (deps, actor, projectId) => {
  const rows = deskNotices(deps, actor, projectId);
  return (
    rows.length && {
      title: "My work desk",
      permission: deskView,
      rows: rows.map(({ item, word }) => ({
        id: "site-desk-" + item.id,
        title: item.reference + " · " + item.title,
        project: projectId,
        detail: say(actor.language, word),
        link: linkOf(item),
      })),
    }
  );
});
// ---------- Agentic Work Management ----------
const stageOf = {
  ASSIGNED: "Plan",
  ACCEPTED: "Plan",
  WORKING: "Doing",
  RETURNED: "Doing",
  BLOCKED: "Waiting",
  ON_HOLD: "Waiting",
  REVIEW: "Waiting",
  CLOSED: "Done",
  REJECTED: "Done",
};
registerAgenticSource("site", (deps, actor, q) => {
  const { projectId } = q;
  if (!open(deps, actor, projectId)) return { rows: [] };
  const s = store(deps, actor),
    { where, args } = visibleItems([{ deps, actor, s, projectId }]),
    // The board shows the open work and what was finished in the last week.
    list = run(
      s,
      "all",
      `SELECT i.*,h.name holder_name,r.name reviewer_name,v.name supervisor_name,
        (SELECT count(*) FROM site_work_item_events e WHERE e.item_id=i.id AND (e.proof IS NOT NULL OR json_array_length(e.photo_ids_json)>0)) proofs
       FROM site_work_items i JOIN iam_users h ON h.id=i.holder_id LEFT JOIN iam_users r ON r.id=i.reviewer_id LEFT JOIN iam_users v ON v.id=i.supervisor_id
       WHERE ${where} AND (i.state NOT IN (${done}) OR i.closed_at>=:since) ORDER BY i.due_on,i.reference LIMIT 200`,
      {
        ...args,
        c: s.c,
        me: actor.userId,
        since: new Date(Date.parse(instant(deps)) - 7 * dayMs).toISOString(),
      },
    );
  return {
    rows: list.map((i) => {
      const by = JSON.parse(i.blocked_by_json ?? "null"),
        waits =
          i.state === "BLOCKED"
            ? by?.number || by?.note
            : i.state === "REVIEW"
              ? i.reviewer_name
              : i.state === "ON_HOLD"
                ? say(actor.language, itemStates.ON_HOLD)
                : null;
      return {
        id: i.id,
        title: i.reference + " · " + i.title,
        detail: say(actor.language, itemStates[i.state]),
        due: i.due_on,
        deadline: new Date(dueAt(i)).toISOString(),
        link: linkOf(i),
        permission: deskView,
        stage: stageOf[i.state],
        ownerId: i.holder_id,
        owner: i.holder_name,
        reviewer: i.reviewer_name,
        supervisor: i.supervisor_name,
        foreman: i.foreman_name,
        site: i.location,
        wbs: i.wbs_code,
        drawing:
          JSON.parse(i.drawing_refs_json)
            .map((r) => r.drawingNo + " Rev " + r.revision)
            .join(", ") || undefined,
        crew: i.crew,
        needed: i.crew_needed,
        ...(i.planned_milli != null && {
          planned: i.planned_milli / 1000,
          actual: (i.actual_milli ?? 0) / 1000,
          unit: i.unit,
        }),
        proofs: Array.from({ length: i.proofs }, () =>
          say(actor.language, "Photo or note"),
        ),
        waitingOn: waits,
        waitingOnMe: i.state === "REVIEW" && i.reviewer_id === actor.userId,
        waitingLink: waits ? linkOf(i) : undefined,
        completedAt: i.closed_at,
      };
    }),
  };
});
