// The entries that a site person owes today: the labour and the measurement of
// the day, due by the time in the settings. My Day shows a line as soon as the
// page that enters it is built.
import {
  labourCreate,
  labourFlag,
  measureCreate,
  measureFlag,
} from "../../../shared/site.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { say } from "../../../shared/words/say.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { store } from "../updates/store.js";
import { optionOf } from "./options.js";
const entries = [
  {
    code: "LABOUR",
    title: "Daily labour",
    table: "site_daily_labour",
    right: labourCreate,
    flag: labourFlag,
    path: "/site/labour",
  },
  {
    code: "MEASURE",
    title: "Daily measurement",
    table: "site_daily_measure_sheets",
    right: measureCreate,
    flag: measureFlag,
    path: "/site/measure",
  },
];
// What is not sent yet for a day of a project. A draft still counts as due.
export function dueEntries(deps, actor, projectId, day) {
  const s = store(deps, actor);
  return entries
    .filter(
      (e) =>
        can(actor, e.right, { projectId }) &&
        isEnabled(deps.db, e.flag, deps.config.mode, actor.companyId) &&
        !s.one(
          `SELECT 1 FROM ${e.table} WHERE company_id=? AND project_id=? AND day=? AND state<>'DRAFT' AND deleted_at IS NULL`,
          s.c,
          projectId,
          day,
        ),
    )
    .map((e) => ({
      ...e,
      day,
      dueTime: optionOf(s, projectId, "site.daily_entry_due_time"),
    }));
}
registerMyDaySection("site", (deps, actor, projectId, day) => {
  const rows = dueEntries(deps, actor, projectId, day).filter((e) =>
    sitePageBuilt(e.path),
  );
  return (
    rows.length && {
      title: "Site entries due",
      permission: rows[0].right,
      rows: rows.map((e) => ({
        id: "site-" + e.code + "-" + projectId + "-" + day,
        title: say(actor.language, e.title),
        project: projectId,
        detail: "Due by · " + e.dueTime,
        link: e.path + "?project=" + projectId + "&day=" + day,
      })),
    }
  );
});
