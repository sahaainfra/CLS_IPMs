// What waits for a person of the site on Home and in My work: the work that is
// due or sent back, the entries of the day, the blocked work and the lines that
// need the Project Manager. Papers to approve come from the approval engine.
import {
  deskFlag,
  deskView,
  workHomeFlag,
  workHomeView,
} from "../../../shared/site.js";
import { workHomePath } from "../../../shared/siteHome.js";
import { fullDate } from "../../../shared/longDate.js";
import { sitePageBuilt } from "../../../shared/sitePages.js";
import { can } from "../../platform/authz/index.js";
import { isEnabled } from "../core/flags.js";
import { registerNeeds } from "../ui/needSources.js";
import { today } from "../updates/store.js";
import { dueEntries } from "./myDay.js";
import { hasRole } from "./service.js";
import { compare, workScopes } from "./workComparison.js";
const link = (path, query) => path + "?" + new URLSearchParams(query),
  rows = 20;
export function siteNeeds(deps, actor, projectId) {
  const on = (flag) =>
      isEnabled(deps.db, flag, deps.config.mode, actor.companyId),
    may = (right) => can(actor, right, { projectId });
  if (!on(workHomeFlag) || !may(workHomeView)) return [];
  const day = today(deps),
    at = new Date((deps.clock ?? Date.now)()).toISOString(),
    out = [],
    need = (id, title, detail, path, more = {}) =>
      out.push({
        id: "site-" + id,
        project: projectId,
        module: "site",
        kind: "task",
        title,
        detail,
        due: day,
        since: at,
        updatedAt: at,
        link: path,
        ...more,
      });
  const entry = ["SUPERVISOR", "SE"].some((r) => hasRole(actor, r, projectId));
  if (may(deskView) && on(deskFlag)) {
    const item = (where, ...args) =>
      deps.db
        .prepare(
          `SELECT id,reference,title,state,due_on FROM site_work_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND state NOT IN ('CLOSED','REJECTED') AND ${where} ORDER BY due_on,reference LIMIT ${rows}`,
        )
        .all(actor.companyId, projectId, ...args);
    for (const i of entry
      ? item("holder_id=? AND (state='RETURNED' OR due_on<=?)", actor.userId, day)
      : [])
      need(
        "item-" + i.id,
        i.reference + " · " + i.title,
        i.state === "RETURNED" ? "Sent back" : "Due",
        link("/site/desk", { id: i.id, project: projectId }),
        { due: i.due_on },
      );
    for (const i of hasRole(actor, "CM", projectId)
      ? item("state='BLOCKED'")
      : [])
      need(
        "blocked-" + i.id,
        i.reference + " · " + i.title,
        "Blocked",
        link("/site/desk", { id: i.id, project: projectId }),
        { due: i.due_on },
      );
  }
  if (entry)
    for (const e of dueEntries(deps, actor, projectId, day).filter((x) =>
      sitePageBuilt(x.path),
    ))
      need(
        "entry-" + e.code + "-" + projectId + "-" + day,
        e.title + " · " + fullDate(day),
        "Due by " + e.dueTime,
        link(e.path, { project: projectId, q: day }),
      );
  if (hasRole(actor, "PM", projectId)) {
    const { lines } = compare(workScopes(deps, actor, projectId), {});
    for (const l of lines) {
      const behind =
          l.planWord === "BEHIND" && l.behindMilli * 10 > l.plannedMilli,
        budget = { CLOSE: "Close to budget", OVER: "Over budget" }[
          l.budgetWord
        ];
      if (behind || budget)
        need(
          "line-" + l.id,
          l.name,
          [behind && "Behind the plan", budget].filter(Boolean).join(" · "),
          link(workHomePath, { project: projectId }),
        );
    }
  }
  return out;
}
registerNeeds(siteNeeds);
