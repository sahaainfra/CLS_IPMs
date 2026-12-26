import {planningPages} from "../../../shared/planning.js";
import {financePages} from "../../../shared/financePages.js";
import {subcontractLabels} from "../../../shared/i18n/locales/te/subcontracts.js";
import {storesLabels} from "../../../shared/i18n/locales/te/stores.js";
import {groupNotes} from "../../../shared/procurement.js";
const groupNote=(title,lang)=>groupNotes[title] && say(lang,groupNotes[title]);
import {finLabels} from "../../../shared/i18n/locales/te/fin.js";
import {say} from "../../../shared/words/say.js";
import {projectPages} from "../../../shared/projectPages.js";
import {linkedPeople} from "../pay/slips.js";
import { captureOptions } from "../core/files/captures.js";
import { phoneSlots } from "./phone.js";
import { randomUUID } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { transaction } from "../../platform/db/index.js";
import { check } from "../eng/validators.js";
import { demoProjects } from "../core/demo.js";
import {pages as rmcPages} from "../../../shared/rmcPages.js";
import { fleetPages } from "../../../shared/fleet.js";
import { operations } from "../../../shared/plantPages.js";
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
        (p.path!=="/payroll/my-payslips" || linkedPeople(deps,actor).some(x=>!selected||selected==="all"||x.project_id===selected)) &&
        enabled(p.flag) &&
        (!p.path.startsWith("/plan/") || (enabled("ff.plan.p1301") && allowed("plan.schedule.view"))) &&
        (!p.path.startsWith("/proj/") || enabled("ff.proj.p1004")) &&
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
    if (account) account.name = actor.language === "te" ? "ఖాతా వివరాలు" : "Account details";
  }
  if(actor.language==="te")for(const e of entries)e.name=({
    "/finance/setup":"ఫైనాన్స్ ఏర్పాటు",
    ...Object.fromEntries(financePages.map(p=>[p.path,finLabels[p.label]])), "/finance/accounts/account":"ఖాతా","/finance/setup-reports":finLabels["Finance set-up reports"],
    "/inv":storesLabels.Stores,"/inv/opening-stock":storesLabels["Stock before the ERP"],"/inv/grn":storesLabels["Goods received"],"/inv/requisitions":storesLabels.Requisitions,"/inv/issues":storesLabels.Issues,"/inv/returns":storesLabels["Returns to store"],"/inv/transfers":storesLabels["Transfers and gate passes"],"/inv/stock/by-site":storesLabels["Stock by site"],"/inv/settings/quality-hold":storesLabels["Hold until test report"],"/ctr/sub":subcontractLabels["Subcontracts dashboard"],"/ctr/sub/budget":subcontractLabels["Budget and work orders"],"/ctr/opening-work-orders":subcontractLabels["Work orders placed before the ERP"],"/ctr/settings/options":subcontractLabels["Options and taxes"],"/proc":say(actor.language,"Procurement"),"/proc/purchase-plans":say(actor.language,"Purchase plan"),"/proc/indents":say(actor.language,"Indents"),"/proc/vendors-by-category":say(actor.language,"Approved vendors"),"/proc/rfqs":say(actor.language,"Requests for quotation"),"/proc/comparisons":say(actor.language,"Comparative statements"),"/proc/orders":say(actor.language,"Orders"),"/proc/follow-up":say(actor.language,"Delivery follow-up"),"/proc/last-rates":say(actor.language,"Last purchase rates"),"/proc/reports":say(actor.language,"Procurement reports"),"/proc/opening-orders":say(actor.language,"Orders placed before the ERP"),
    "/plan/home":"ప్రణాళిక",
    "/plan/material-plan":say(actor.language,"Material plan"),"/plan/photos":say(actor.language,"Site photos"),"/plan/reports":say(actor.language,"Planning reports"),
    ...Object.fromEntries(planningPages.map(([name,label])=>["/plan/"+name,say(actor.language,label)])),
    "/bud/home":"బడ్జెట్", "/bud/change":"బడ్జెట్ మార్పు", "/bud/generate":"బడ్జెట్ తయారీ", "/bud/budgets":"బడ్జెట్లు", "/proj/reports":"ప్రాజెక్టు నివేదికలు",
    ...Object.fromEntries(projectPages.map(p=>[p.path,p.te])),
    ...Object.fromEntries([...operations,...fleetPages].map(p=>[p.path,p.te])),
    "/plant/reports":"యంత్రాల నివేదికలు",
    "/est/import":"క్లయింట్ బీఓక్యూ దిగుమతి",
    "/est/compare":"సంచికల పోలిక",
    "/est/resources":"వనరుల సారాంశం",
    "/est/takeoffs":"కొలత పత్రాలు",
    "/est/takeoff":"కొలత పత్రం",
    "/est/bbs":"కడ్డీల వంపు పట్టికలు",
    "/est/bbs/sheet":"బీబీఎస్ సవరణ",
    "/est/bbs-summary":"వ్యాసం వారీగా బీబీఎస్",
    "/est/mto-delta":"సవరణ వ్యత్యాసాలు",
    "/est/mto-explosion":"పదార్థాల అవసరాలు",
    "/est/review":"అంచనా సమీక్ష",
    "/est/bid-price":"బిడ్ ధర ఖరారు",
    "/est/home":"అంచనాలు", "/est/estimate":"అంచనా", "/est/estimates":"అంచనాలు", "/est/estimate/new":"కొత్త అంచనా", "/admin/rate-analyses":"ధర విశ్లేషణలు",
    "/admin/rate-analyses/analysis":"ధర విశ్లేషణ",
    "/admin/rate-analyses/impact":"ధర మార్పు ప్రభావం",
    "/admin/schedule-of-rates":"ధరల షెడ్యూల్",
    "/plant/machine-rates":"యంత్రాల ధరలు", "/admin/approval-matrix":"ఆమోద క్రమం",
    "/rmc/power-staff":"పదార్థాలు, విద్యుత్, సిబ్బంది", "/rmc/reports":"ప్లాంట్ నివేదికలు", "/est/rates":"ధరల మూలాలు",
    "/rmc/home":"కాంక్రీట్ ప్లాంట్", "/rmc/batches":"బ్యాచ్‌లు", "/rmc/requisitions":"కాంక్రీట్ అభ్యర్థనలు", "/rmc/delivery-tickets":"డెలివరీ టికెట్లు", "/rmc/consumption":"పదార్థాల వినియోగం", ...Object.fromEntries(rmcPages.map(p=>[p.path,p.te])),
    "/plant/home":"యంత్రాలు", "/plant/dashboard":"యంత్రాల వివరాలు", "/plant/maintenance":"నిర్వహణ", "/plant/record":"యంత్రం రికార్డు",
    "/mdm/home":"వస్తువుల పట్టిక హోమ్",
    "/admin/master-data/change-requests":"మార్పు అభ్యర్థనలు",
    "/admin/master-data/duplicates":"నకలు వస్తువులు",
    "/admin/master-data/common/uom":"కొలత ప్రమాణాలు",
    "/admin/master-data/common/gst-rates":"జీఎస్టీ రేట్లు",
    "/admin/master-data/common/hsn-sac":"HSN/SAC కోడ్‌లు",
    "/admin/items/item":"వస్తువు",
    "/admin/items/categories":"వస్తు వర్గాలు మరియు లక్షణాలు",
    "/admin/items/reports":"వస్తువుల నివేదికలు","/admin/master-data/common/states":"రాష్ట్రాలు, సరఫరా స్థలాలు",
    "/admin/items/migration":"వస్తువుల బదిలీ",
    "/admin/rate-library":"వనరుల ధరల పట్టిక",
    "/admin/partners":"వ్యాపార భాగస్వాములు",
    "/admin/partners/partner":"భాగస్వామి వివరాలు",
    "/admin/partners/new":"భాగస్వామి నమోదు",
    "/admin/partners/approvals":"భాగస్వాముల ఆమోదాలు మరియు బ్యాంకు మార్పులు",
    "/admin/items":"వస్తువుల పట్టిక",
    "/admin/items/new":"కొత్త వస్తువు",
    "/admin/master-data/common/pay-components":"జీత అంశాలు","/pay/home":"జీతాలు","/admin/super":"సూపర్ అడ్మిన్","/admin/it-requisitions":"ఐటీ అభ్యర్థనలు","/admin/backups":"బ్యాకప్‌లు","/calendar":"క్యాలెండర్","/admin/holidays":"రాష్ట్రాల సెలవుల జాబితాలు","/admin/company-holidays":"కంపెనీ సెలవులు","/admin/theme":"రంగుల థీమ్"})[e.path]||e.name;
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
        let group = groups.at(-1);
        if (group?.id !== page.groupId) {
          group = {
            id: page.groupId,
            title: page.title,
            note: groupNote(page.title,actor.language),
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
        ...phoneSlots(entries),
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
