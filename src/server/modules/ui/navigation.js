import {pageBuilt} from "../../../shared/enggPages.js";
import {followsSubmittals} from "../engg/options.js";
import {sitePageBuilt} from "../../../shared/sitePages.js";
import {hindrancePath} from "../../../shared/siteHindrance.js";
import {productivityKept,registerKept} from "../site/options.js";
import {productivityPath} from "../../../shared/siteProductivity.js";
import {billPageBuilt} from "../../../shared/billPages.js";
import {qaPageBuilt} from "../../../shared/qaPages.js";
import {additionKept} from "../qa/additions.js";
import {hsePageBuilt} from "../../../shared/hsePages.js";
import {modelsPath} from "../../../shared/bimPaths.js";
import {bimProjects} from "../bim/options.js";
import {groupNotes} from "../../../shared/procurement.js";
const groupNote=(title,lang)=>groupNotes[title] && say(lang,groupNotes[title]);
import {say} from "../../../shared/words/say.js";
import {linkedPeople} from "../pay/slips.js";
import { captureOptions } from "../core/files/captures.js";
import { phoneSlots } from "./phone.js";
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { transaction } from "../../platform/db/index.js";
import { check } from "../eng/validators.js";
import { demoProjects } from "../core/demo.js";
import { isEnabled } from "../core/flags.js";
import { unreadCount } from "../msg/index.js";
import { uiHome } from "./home.js";

const permission = "ui.home.view";
export const navigationRoutes = [
  "/navigation",
  "/navigation/registry",
  "/context-options",
  "/context",
  "/bell",
  "/search",
  "/search/commands",
].map((path) => [path === "/context" ? "put" : "get", path, permission]);
export function workspace(deps, actor, projectId) {
  const { db, config } = deps;
  check(actor?.userId, 401, "Sign in required");
  const enabled = (flag) => isEnabled(db, flag, config.mode, actor.companyId);
  check(enabled("ff.ui.p0307"), 404, "Navigation disabled");
  check(can(actor, permission), 403, "No permission");
  const projects = (
    deps.listProjects ? deps.listProjects(actor) : demoProjects(deps, actor)
  ).filter((p) => can(actor, permission, { projectId: p.code }));
  const selected = projects.length === 1 ? projects[0].code : projectId;
  if (projectId !== undefined && projectId !== "all") {
    check(
      typeof projectId === "string" && /^[\w-]{1,100}$/.test(projectId),
      422,
      "Invalid project",
    );
    check(
      projects.some((p) => p.code === projectId),
      403,
      "Project access denied",
    );
  }
  const scope = projects.filter(
    (p) => !selected || selected === "all" || selected === p.code,
  );
  const allowed = (key) =>
    can(actor, key, { projectId: selected === "all" ? undefined : selected });
  const entries = db
    .prepare(
      "SELECT id AS path,label AS name,group_name AS title,group_order AS groupId,permission,flag,icon,menu FROM ui_navigation_entries WHERE deleted_at IS NULL AND (company_id IS NULL OR company_id=?) ORDER BY group_order,position",
    )
    .all(actor.companyId)
    .filter(
      (p) =>
        allowed(p.permission) &&
        (p.path !== "/ctr/work-rfqs" || allowed("ctr.statement.view")) &&
        (p.path!=="/payroll/my-payslips" || linkedPeople(deps,actor).some(x=>!selected||selected==="all"||x.project_id===selected)) &&
        enabled(p.flag) &&
        (p.path!=="/settings/words" || enabled("ff.core.words1")) &&
        (!p.path.startsWith("/plan/") || (enabled("ff.plan.p1301") && allowed("plan.schedule.view"))) &&
        (!p.path.startsWith("/proj/") || enabled("ff.proj.p1004")) &&
        pageBuilt(p.path) &&
        (p.path!=="/engg/design-submittals" || followsSubmittals(deps,actor,scope)) &&
        sitePageBuilt(p.path) &&
        (p.path!==hindrancePath || registerKept(deps,actor,scope)) &&
        (p.path!==productivityPath || productivityKept(deps,actor,scope)) &&
        billPageBuilt(p.path) &&
        qaPageBuilt(p.path) &&
        additionKept(deps,actor,p.path,p.permission,scope) &&
        hsePageBuilt(p.path) &&
        (p.path !== modelsPath || !enabled(p.flag) || bimProjects(deps,actor).some((code) => scope.some((x) => x.code === code) && can(actor, p.permission, {projectId: code}))) &&
        (p.path!=="/admin/backups" || allowed("admin.super.view") || enabled("ff.ops.project_backup")) &&
        (p.path!=="/rmc/power-staff" || (enabled("ff.hse.p1905") && enabled("ff.rmc.p2004"))) &&
        (p.path!=="/est/rates" || enabled("ff.mdm.register")) &&
        (!p.flag?.startsWith("ff.est.p090") || (enabled("ff.est.register") && enabled("ff.mdm.register") && allowed("est.estimate.view"))) &&
        (!p.flag?.startsWith("ff.rmc.") || (enabled("ff.rmc.register") && enabled("ff.rmc.p2002"))) &&
        (!p.flag?.startsWith("ff.plant.") || enabled("ff.plant.register")) &&
        (p.flag !== "ff.mdm.p0606" || (enabled("ff.mdm.register") && enabled("ff.mdm.p0603") && enabled("ff.est.register"))) &&
        (p.flag !== "ff.mdm.p0602" || enabled("ff.mdm.p0603")) &&
        (p.path !== "/core/home" || enabled("ff.core.setup")),
    );
  // Distinguish the existing Estimates source feed from the Item Master rate library.
  if (entries.some(e=>e.path==="/admin/rate-library")) {
    const sources=entries.find(e=>e.path==="/est/rates");
    if(sources)sources.name="Rate sources";
  }
  // The employee dashboard and the IAM account editor are separate pages.
  if (entries.some((page) => page.path === "/me")) {
    const account = entries.find((page) => page.path === "/account/profile");
    if (account) account.name = "Account details";
  }
  // Retain the original key for an offline language switch in an open menu.
  if (actor.language !== "en" && enabled("ff.core.words1")) {
    for (const entry of entries) {
      entry.labelKey = entry.name;
      entry.name = say(actor.language, entry.labelKey);
    }
  }
  return { entries, projects, scope, enabled, allowed };
}
function context(deps, actor, projects, value) {
  const { db, clock = Date.now } = deps;
  const { companyId, userId } = actor;
  return transaction(db, () => {
    const row = db
      .prepare(
        "SELECT id,project_id FROM ui_context WHERE company_id=? AND user_id=?",
      )
      .get(companyId, userId);
    if (value !== undefined && value !== row?.project_id) {
      const id = row?.id ?? randomUUID(),
        now = new Date(clock()).toISOString();
      db.prepare(
        `INSERT INTO ui_context(id,company_id,user_id,project_id,created_at,updated_at,created_by,updated_by)
 VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(company_id,user_id) DO UPDATE SET project_id=excluded.project_id,updated_at=excluded.updated_at,updated_by=excluded.updated_by,version=ui_context.version+1`,
      ).run(id, companyId, userId, value, now, now, userId, userId);
      writeAudit(
        db,
        companyId,
        "ui_context",
        id,
        row ? { projectId: row.project_id } : null,
        { projectId: value },
        userId,
      );
    }
    const saved = value ?? row?.project_id;
    return {
      projects,
      projectId:
        projects.length === 1
          ? projects[0].code
          : projects.some((p) => p.code === saved)
            ? saved
            : "all",
    };
  });
}
export function navigationService(deps) {
  const home = uiHome(deps);
  return (path, actor, query = {}, body = {}) => {
    const projectId = path === "/context" ? body?.projectId : query.projectId;
    const { entries, projects, scope, enabled } = workspace(
      deps,
      actor,
      projectId,
    );
    if (path === "/context")
      check(typeof projectId === "string", 422, "Choose a project");
    if (path === "/context-options" || path === "/context")
      return context(
        deps,
        actor,
        projects,
        path === "/context" ? projectId : undefined,
      );
    if (path === "/navigation/registry") return { entries };
    const pages = entries.filter((p) => p.menu);
    if (path === "/navigation") {
      const groups = [];
      for (const page of pages) {
        // Stores and Subcontracts share an order value, Client billing and its older
        // pages, Finance and Accounts too. Keep their shortcuts separate.
        const id =
          page.title === "Subcontracts"
            ? "ctr"
            : page.title === "More billing pages"
              ? "bill-more"
              : page.title === "More quality pages"
                ? "qa-more"
              : page.title === "More safety pages"
                ? "hse-more"
              : page.title === "Accounts"
                ? "accounts"
                : page.groupId;
        let group = groups.find((row) => row.id === id);
        if (!group) {
          group = {
            id,
            title: page.title,
            note: groupNote(page.title,enabled("ff.core.words1") ? actor.language : "en"),
            noteKey: groupNotes[page.title],
            icon: page.icon,
            pages: [],
            count: 0,
          };
          groups.push(group);
        }
        group.pages.push(page);
        group.count++;
      }
      return {
        groups,
        ...phoneSlots(entries, actor.roles),
        captureRecords: entries.some((p) => p.path === "/field/scan")
          ? captureOptions(deps, actor, scope)
          : [],
        scan: entries.some((p) => p.path === "/field/scan"),
        paths: entries.map((p) => p.path),
      };
    }
    const { q = "" } = query;
    check(typeof q === "string" && q.length <= 120, 422, "Invalid search");
    const contains = (text) =>
      text.toLowerCase().includes(q.trim().toLowerCase());
    if (path === "/search/commands")
      return {
        items: entries.filter(
          (p) => (p.menu || p.path === "/field/scan") && contains(p.name),
        ),
      };
    const work = enabled("ff.ui.home") ? home(actor, projectId).work : [];
    if (path === "/bell") {
      const alerts = work
        .filter((r) => !r.done)
        .sort((a, b) =>
          String(b.updatedAt ?? b.since ?? b.due).localeCompare(
            String(a.updatedAt ?? a.since ?? a.due),
          ),
        );
      return {
        count: alerts.length,
        items: alerts.slice(0, 10),
        unread: unreadCount(deps.db, actor, scope),
      };
    }
    return {
      items: work
        .filter((r) => contains([r.title, r.id, r.detail].join(" ")))
        .slice(0, 40),
    };
  };
}
