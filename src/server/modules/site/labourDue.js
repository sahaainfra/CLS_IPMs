// The daily labour that is not in: a line for the maker and for the Construction
// Manager on My day, and the days of the list. Nothing is stored; a line goes
// away when the paper is sent.
import { labourCreate, labourFlag as flag } from "../../../shared/site.js";
import { fullDate } from "../../../shared/longDate.js";
import { labourPath } from "../../../shared/siteLabour.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { calendarFor } from "../core/calendar.js";
import { isEnabled } from "../core/flags.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { instant, offset, store, today } from "../updates/store.js";
import { optionOf } from "./options.js";
import { hasRole } from "./service.js";

// What is due every working day: the table of its papers, who enters it and the
// papers that count for the day. Its dueTime takes the place of the one in the
// options.
const labour = {
  table: "site_daily_labour",
  right: labourCreate,
  flag,
  where: "replaces_id IS NULL",
};
// The working days of a project without a sent paper, as far back as an entry is
// still taken. A project owes older days only from its first paper on. A day is
// late once its due time is past; today is told before that when it is asked for.
export function lateDays(
  deps,
  actor,
  projectId,
  { withToday = false, day = today(deps), of = labour } = {},
) {
  if (
    !isEnabled(deps.db, of.flag, deps.config.mode, actor.companyId) ||
    !(
      can(actor, of.right, { projectId }) || hasRole(actor, "CM", projectId)
    )
  )
    return [];
  const s = store(deps, actor),
    now = Date.parse(instant(deps)),
    dueTime = of.dueTime ?? optionOf(s, projectId, "site.daily_entry_due_time"),
    back = optionOf(s, projectId, "site.offline_max_days"),
    first = s.one(
      `SELECT min(day) day FROM ${of.table} WHERE company_id=? AND project_id=? AND deleted_at IS NULL`,
      s.c,
      projectId,
    ).day,
    there = new Map(
      s
        .all(
          `SELECT id,day,state,reference FROM ${of.table} WHERE company_id=? AND project_id=? AND day>=? AND ${of.where} AND deleted_at IS NULL`,
          s.c,
          projectId,
          offset(day, -back),
        )
        .map((r) => [r.day, r]),
    ),
    calendar = calendarFor(deps, s.c),
    out = [];
  for (let n = back; n >= 0; n--) {
    const d = offset(day, -n),
      paper = there.get(d),
      late = now > Date.parse(d + "T" + dueTime + ":00+05:30");
    if (
      (paper && paper.state !== "DRAFT") ||
      (n && (!first || d < first)) ||
      (!paper && !calendar.isWorkingDay({ project: projectId }, d)) ||
      (!late && !withToday)
    )
      continue;
    out.push({
      projectId,
      day: d,
      dueTime,
      late,
      id: paper?.id ?? null,
      reference: paper?.reference ?? null,
    });
  }
  return out;
}
registerMyDaySection("site-labour", (deps, actor, projectId, day) => {
  if (!sitePageBuilt(labourPath) || day !== today(deps)) return null;
  const maker = can(actor, labourCreate, { projectId }),
    // The maker has a line for today already (myDay.js).
    rows = lateDays(deps, actor, projectId).filter(
      (r) => !maker || r.day !== day,
    );
  return (
    rows.length && {
      title: "Daily labour not in",
      permission: "site.labour.view",
      rows: rows.map((r) => ({
        id: "site-labour-" + projectId + "-" + r.day,
        title: say(actor.language, "Daily labour not in"),
        project: projectId,
        detail: fullDate(r.day) + " · " + r.dueTime,
        link:
          labourPath +
          "?project=" +
          projectId +
          (r.id ? "&id=" + r.id : maker ? "&q=" + r.day : ""),
      })),
    }
  );
});
