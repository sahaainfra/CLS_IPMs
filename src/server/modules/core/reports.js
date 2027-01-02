import {maySeeMaterial} from "../inv/materialAccess.js";
import { scope as planningScope } from "../plan/service.js";
import { compareBaselines } from "../plan/revisions.js";
import { readPages as planningPages } from "../plan/routes.js";
import {planPermissions,planReport} from "../plan/reports.js";
const planningReports=["plan-comparison","plan-variance","plan-baseline"];
import {budgetReport,budgetSignoff} from "../bud/reports.js";
import {budgetPermissions} from "../bud/catalog.js";
import {setupReport} from "../fin/reports.js";
import {readOwned} from "./ownedReports.js";
import {procReportKeys,procReports} from "../../../shared/procurementReports.js";
import {storesReportKeys,storesReports} from "../../../shared/storesReports.js";
import {subReportKeys} from "../../../shared/subcontractReports.js";
import {registerReportKeys} from "../../../shared/enggRegister.js";
import {shutReportKeys,shutReports} from "../../../shared/shuttering.js";
import {qaReportKeys} from "../../../shared/qa.js";
import {bimReportKeys} from "../../../shared/bim.js";
import {hindranceReportKeys} from "../../../shared/siteHindrance.js";
import {productivityReportKeys} from "../../../shared/siteProductivity.js";
import {setupReportPermissions} from "../../../shared/financeReports.js";
import {partyReportKeys} from "../../../shared/finParties.js";
import {bookReportKeys} from "../../../shared/finBooks.js";
import {alertReportKeys} from "../../../shared/approvalAlerts.js";
import {bcaReportKeys} from "../../../shared/budgetActual.js";
import {projectPermissions} from "../proj/reportCatalog.js";
import {projectReport} from "../proj/reports.js";
import {estimatePermissions,catalog as estimateCatalog,permitted as mayReport} from "../est/reportCatalog.js";
import {estimateReport} from "../est/reports.js";
import {dashboardScope as estimateScope} from "../est/home.js";
import {bplantPermissions} from "../rmc/reportCatalog.js";
import {batchReport} from "../rmc/reports.js";
import {rmcReports} from "../../../shared/rmcPages.js";
import {access as rmcScope} from "../rmc/operations.js";
import {readPage as rmcPage} from "../rmc/reads.js";
import { plantPermissions } from "../plant/reportCatalog.js";
import { plantReport } from "../plant/reports.js";
import {fleetReports} from "../../../shared/fleet.js";
import {readPage as plantPage} from "../plant/pages.js";
import {reportPermissions as itemPermissions,registerReport} from "../mdm/reports.js";
import {payPermissions} from "../pay/catalog.js";
import {verifyDownload} from "../pay/service.js";
import {signoffTitle} from "../hr/designations.js";
import {
  printService,
  applyVersions,
  activeSettings,
  printedHeader,
} from "./printSettings.js";
import { randomUUID, createHash } from "node:crypto";
import { can } from "../../platform/authz/index.js";
import { writeAudit } from "../../platform/audit/index.js";
import { transaction } from "../../platform/db/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { check, valid } from "../eng/validators.js";
import { isEnabled } from "./flags.js";
import { reportEntries, estimateEntries } from "../../../shared/reportSignOff.js";
import { validProject } from "../../../shared/numbering.js";

export function letterhead(db, companyId) {
  const row = db
    .prepare(
      `SELECT c.name,c.address,c.gstin,c.version,p.logo,p.pan,p.cin,
 (SELECT file_id FROM core_record_files WHERE company_id=c.id AND entity_type='company' AND entity_id=c.id AND kind='logo' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1) AS logoFileId
 FROM core_companies c LEFT JOIN core_company_profile p ON p.company_id=c.id AND p.deleted_at IS NULL
 WHERE c.id=? AND c.deleted_at IS NULL`,
    )
    .get(companyId);
  check(row, 404, "Company not found");
  return {
    ...row,
    logo: row.logo ?? row.name.slice(0, 1),
    pan: row.pan ?? "",
    cin: row.cin ?? "",
  };
}
function chains(db, companyId) {
  const rows = db
    .prepare(
      "SELECT * FROM core_signoff_chains WHERE (company_id IS NULL OR company_id=?) AND deleted_at IS NULL ORDER BY CASE WHEN company_id IS NULL THEN 0 ELSE 1 END,id",
    )
    .all(companyId);
  const names = new Map(
    db
      .prepare("SELECT id,designation FROM iam_roles WHERE deleted_at IS NULL")
      .all()
      .map((r) => [r.id, r.designation]),
  );
  return Object.fromEntries(
    rows.map((r) => {
      const maker = r.alternate_role
        ? [r.generated_by_role, r.alternate_role]
        : r.generated_by_role;
      const roles = [maker, r.approved_by_role, r.authorised_by_role];
      return [
        r.report_key,
        {
          roles,
          designations: roles.map((code) =>
            [code]
              .flat()
              .map((c) => (["estimate","rates"].includes(r.report_key)&&c==="EST"&&"Estimation Engineer")||(r.report_key==="bplant"&&({BPIC:"Batching Plant In-charge",PLANTMGR:"Plant Manager",DIR:"Director"})[c])||(r.report_key==="plant"&&({PMSUP:"Plant & Machinery Supervisor",PLANTMGR:"Plant & Equipment Manager"})[c])||(r.report_key==="project"&&c==="PCE"&&"Project Engineer or Contracts Engineer")||(r.report_key==="projmoney"&&c==="ACC"&&"Accounts Officer")||names.get(c))
              .join(" or "),
          ),
        },
      ];
    }),
  );
}
export const reportPermissions = {...planPermissions,...budgetPermissions,...setupReportPermissions,...partyReportKeys,...bookReportKeys,...bcaReportKeys,...alertReportKeys,...projectPermissions,...Object.fromEntries(planningReports.map(k=>[k,"plan.baseline.view"])),"plan-weekly":"plan.weekly_plan.view","plan-ppc":"plan.weekly_plan.view","plan-programme":"plan.schedule.print","plan-dashboard":"plan.schedule.view","bud-dashboard":"bud.budget.view",...estimatePermissions,...bplantPermissions,...rmcReports,...plantPermissions,...fleetReports,
 ...payPermissions, ...itemPermissions,
  "pay-dashboard":"pay.payroll.view",
  "mdm-dashboard":"mdm.record.view",
  "plant-fuel-reports":"plant.fuel.report",
  "plant-utilisation":"plant.register.view",
  "rmc-dashboard":"rmc.register.view",
  "est-dashboard":"est.estimate.view",
  "proj-dashboard":"proj.project.view",
  "proj-boq":"proj.version.view",
  "plant-dashboard":"plant.register.view",
  "admin-dashboard":"admin.super.view",
  "hr-dashboard":"hr.employee.view","core-dashboard":"core.settings.view","iam-dashboard":"iam.user.view","turnaround":"workflow.protocol.view",
  sample: "core.settings.view",
  "word-register": "core.words.view",
  "project-register": "core.settings.view",
  projects: "proj.project.view",
  hr: "hr.employee.view",
  payroll: "pay.payroll.create",
  "pay-register":"pay.payroll.view",
  "pay-payslip":"ui.home.view",
  items: "mdm.item.create",
  purchase: "proc.order.create",
  "proc-rfq":"proc.rfq.view",
  "inv-grn":"inv.grn.view",
  "inv-issue":"inv.home.view",
  "inv-return":"inv.home.view",
  "inv-transfer":"inv.home.view",
  "inv-gate-pass":"inv.home.view",
  "inv-adjustment":"inv.home.view",
  "inv-item-card":"inv.ledger.view",
  ...procReportKeys,
  ...storesReportKeys,
  ...subReportKeys,
  ...registerReportKeys,
  ...shutReportKeys,
  ...qaReportKeys,
  ...hindranceReportKeys,
  ...bimReportKeys,
  ...productivityReportKeys,
  "proc-comparison":"proc.cs.view",
  "engg-uses":"engg.use_log.view",
  "bd-tenders":"bd.tender.export",
  "ctr-work-comparison":"ctr.workorder.view",
  "ctr-work-order":"ctr.workorder.view",
  "proc-order":"proc.order.view",
  billing: "fin.invoice.create",
  finance: "fin.invoice.create",
};
export function reports(deps, actor) {
  const { db, config, clock = Date.now } = deps;
  check(actor?.userId, 401, "Sign in required");
  const { companyId, userId } = actor;
  check(
    isEnabled(db, "ff.core.setup", config.mode, companyId),
    404,
    "Reports disabled",
  );
  const admin = actor.roles.some(
    (r) =>
      r.projectId === null &&
      can({ ...actor, roles: [r] }, "core.report.downloads"),
  );
  function allowed(key, project, filters=null, docId=null) {
    const field = {"inv-issue":"issueId","inv-return":"returnId","inv-gate-pass":"gatePassId"}[key];
    const proof = field && filters?.[field];
    if(Object.hasOwn(estimatePermissions,key)){
      const scope=estimateScope(deps,actor,project||"all");
      check(mayReport(scope,estimateCatalog.find(r=>r.key===key)),403,"Report access denied");
    }
    if(Object.hasOwn(rmcReports,key))rmcScope(deps,actor,key.slice(4),project||"all");
    if (key === "rmc-dashboard") check(["ff.rmc.register","ff.rmc.p2002"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"Dashboard disabled");
    if (key === "est-dashboard") check(["ff.est.register","ff.mdm.register","ff.est.p0901"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"Dashboard disabled");
    if(planningReports.includes(key)){
      check(project && can(actor,"plan.schedule.view",{projectId:project}),403,"Planning access denied");
      check(["ff.plan.p1301","ff.plan.p1303"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"Baselines disabled");
    }
    if (["plan-weekly","plan-ppc"].includes(key)) {
      check(["ff.plan.p1301","ff.plan.p1304"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"Weekly planning disabled");
      check(project && can(actor,"plan.schedule.view",{projectId:project}),403,"Planning access denied");
    }
    if (key === "plan-programme") check(["ff.plan.p1301","ff.plan.p1302"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"Programme disabled");
    if (key === "plan-dashboard") check(isEnabled(db,"ff.plan.p1301",config.mode,companyId),404,"Dashboard disabled");
    if(key==="bud-dashboard")check(isEnabled(db,"ff.bud.p1201",config.mode,companyId),404,"Dashboard disabled");
    if (key === "proj-boq") check(["ff.proj.p1004","ff.proj.boq"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"BOQ reports disabled");
    if (key === "proj-dashboard") check(isEnabled(db,"ff.proj.p1004",config.mode,companyId),404,"Dashboard disabled");
    if (key === "plant-dashboard") check(["ff.plant.register","ff.plant.p1701"].every(flag=>isEnabled(db,flag,config.mode,companyId)),404,"Dashboard disabled");
    if (Object.hasOwn(itemPermissions,key)||key === "mdm-dashboard") check(isEnabled(db, "ff.mdm.p0603", config.mode, companyId),404,"Dashboard disabled");
    check(
      valid(key) && Object.hasOwn(reportPermissions, key),
      422,
      "Unknown report",
    );
    check(
      (!["pay-dashboard","pay-register"].includes(key) || can(actor,"pay.run.export",{projectId: project || null})) &&
      (can(actor, reportPermissions[key], { projectId: project || undefined }) ||
      (proof && (!docId || proof === docId) && maySeeMaterial(deps,actor,project,{[field]:proof}))),
      403,
      "Report access denied",
    );
    if (project) {
      check(validProject(project), 422, "Invalid project");
      check(
        db
          .prepare(
            "SELECT 1 FROM proj_projects WHERE code=? AND company_id=? AND deleted_at IS NULL",
          )
          .get(project, companyId),
        403,
        "Project access denied",
      );
    }
  }
  // A preview shows the same sign-off and leaves nothing in the download log.
  function create(body, key, payslipHistory = undefined, keep = true) {
    check(body && valid(key), 422, "Idempotency-Key required");
    const {
      reportKey,
      period,
      filters = "",
      fileName,
      rowCount,
      docType,
      docId,
      fileId = null,
    } = body;
    const project = body.projectId === "all" ? null : (body.projectId ?? null);
    check(project === null || valid(project));
    allowed(reportKey, project, filters, docId);
    if (reportKey === "pay-payslip")
      check(payslipHistory?.projectId === project && payslipHistory?.status === "APPROVED",403,"Use My Payslips");
    check(valid(period) && valid(fileName), 422, "Invalid file details");
    const date = fileName
      .slice(reportKey.length + 1)
      .match(/^\d{4}-\d{2}(?:-\d{2})?(?=-)/)?.[0];
    const extension = fileName.split(".").at(-1);
    check(
      date &&
        ["pdf", "xlsx"].includes(extension) &&
        fileName ===
          [reportKey, date, project || "all"].join("-") + "." + extension,
      422,
      "Invalid file name",
    );
    check(
      Number.isSafeInteger(rowCount) &&
        rowCount >= 0 &&
        (typeof filters === "string" ||
          (filters && typeof filters === "object")) &&
        JSON.stringify(filters).length <= 4096,
      422,
      "Invalid row count or filters",
    );
    const planning=Object.hasOwn(planPermissions,reportKey)?planReport(deps,actor,reportKey.slice(9),{...filters,projectId:project||"all"}):null;
    if(planning){
      check(filters.digest===planning.digest&&rowCount===planning.rows.length,409,"Refresh planning report")
      check(docId===planning.single?.docId&&docType===planning.single?.docType,403,"Planning approval mismatch")
    }
    const bud=Object.hasOwn(budgetPermissions,reportKey)?budgetReport(deps,actor,reportKey.slice(4),{...filters,projectId:project||"all"},extension):null;
    if(bud){
      check(filters.digest===bud.digest&&rowCount===bud.rows.length,409,"Report changed, refresh before printing");
      check(docId===bud.single?.docId&&docType===bud.single?.docType,403,"Report approval mismatch");
    }
    const fin=Object.hasOwn(setupReportPermissions,reportKey)?setupReport(deps,actor,reportKey.slice(4),{...filters,projectId:project||"all"}):null;
    if(fin)check(!docType&&!docId&&filters.digest===fin.digest&&rowCount===fin.rows.length,409,"Report changed, refresh before printing");
    // The paper of an order or a statement names the document itself, without a digest.
    const proc=procReports.find(r=>r.logKey===reportKey&&(r.asks!=="one"||filters?.digest));
    if(proc){
      const data=readOwned("proc",deps,actor,proc.key,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(docId===data.single?.docId&&docType===data.single?.docType,403,"Report approval mismatch");
    }
    const inv=storesReports.find(r=>r.logKey===reportKey&&!["one","card"].includes(r.asks));
    if(inv){
      const data=readOwned("inv",deps,actor,inv.key,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    const shut=shutReports.find(r=>r.logKey===reportKey);
    if(shut){
      const data=readOwned("shut",deps,actor,shut.key,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(partyReportKeys,reportKey)){
      const data=readOwned("fin",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(bcaReportKeys,reportKey)){
      const data=readOwned("fin-budget-actual",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(bookReportKeys,reportKey)){
      const data=readOwned("fin-books",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(alertReportKeys,reportKey)){
      const data=readOwned("ntf",deps,actor,reportKey,{...filters});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(subReportKeys,reportKey)){
      const data=readOwned("ctr",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(docId===data.single?.docId&&docType===data.single?.docType,403,"Report approval mismatch");
    }
    if(Object.hasOwn(registerReportKeys,reportKey)){
      const data=readOwned("engg",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(qaReportKeys,reportKey)){
      const data=readOwned("qa",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    if(Object.hasOwn(hindranceReportKeys,reportKey)){
      const data=readOwned("siteHindrances",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(docId===data.single?.docId&&docType===data.single?.docType,403,"Report approval mismatch");
    }
    if(Object.hasOwn(productivityReportKeys,reportKey)){
      const data=readOwned("siteProductivity",deps,actor,reportKey,{...filters,projectId:project||"all"});
      check(filters.digest===data.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
      check(!docType&&!docId,403,"Report approval mismatch");
    }
    const proj = Object.hasOwn(projectPermissions,reportKey)?projectReport(deps,actor,reportKey,{...filters,projectId:project||"all"},extension):null;
    if(proj){
      check(filters.digest===proj.digest && rowCount===proj.rows.length+proj.micro.length,409,"Report changed, refresh before printing");
      check(docId===proj.single?.docId&&docType===proj.single?.docType,403,"Report approval mismatch");
      check(date===proj.asOf.slice(0,7),422,"Check the report month");
    }
    const pay = Object.hasOwn(payPermissions, reportKey)
      ? verifyDownload(deps, actor, body, extension)
      : null;
    if (["PAY_RUN", "WAGE_RUN", "PAY_BANK_RELEASE"].includes(docType))
      check(pay, 422, "Use a payroll report");
    if (fileId !== null) {
      check(valid(fileId));
      const f = db
        .prepare(
          "SELECT project_id FROM core_files WHERE id=? AND company_id=? AND created_by=? AND deleted_at IS NULL",
        )
        .get(fileId, companyId, userId);
      check(f && f.project_id === project, 403, "File access denied");
    }
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(body))
      .digest("hex");
    return transaction(db, () => {
      const prev = db
        .prepare(
          "SELECT fingerprint,result_json FROM core_report_signoffs WHERE company_id=? AND created_by=? AND request_key=?",
        )
        .get(companyId, userId, key);
      if (prev) {
        check(prev.fingerprint === fingerprint, 409, "Request key reused");
        return JSON.parse(prev.result_json);
      }
      let estimate;
      if(Object.hasOwn(estimatePermissions,reportKey)){
        check(filters && typeof filters==="object",422,"Choose report filters");
        estimate=estimateReport(deps,actor,reportKey,{...filters,projectId:project||"all"});
        check(estimate.digest===filters.digest&&rowCount===estimate.rows.length,409,"Report changed, refresh before printing");
        check(docId===estimate.single?.docId&&docType===estimate.single?.docType,403,"Approval mismatch");
        check(date===estimate.to.slice(0,7)&&period===estimate.from+" – "+estimate.to,422,"Check the report period");
      }
      const bplant=Object.hasOwn(bplantPermissions,reportKey);
      if(bplant){
        check(filters&&typeof filters==="object",422,"Choose report filters");
        const data=batchReport(deps,actor,reportKey.slice(7),{...filters,projectId:project||"all"});
        check(data.digest===filters.digest&&rowCount===data.rows.length,409,"Report changed, refresh before printing");
        check(docId===data.single?.docId&&docType===data.single?.docType,403,"Approval mismatch");
      }
      const plant = Object.hasOwn(plantPermissions,reportKey);
      if (plant) {
        check(filters && typeof filters==="object",422,"Select machinery report filters");
        const data=plantReport(deps,actor,reportKey.slice(6),{...filters,projectId:project||"all"});
        check(data.rows.length===rowCount && data.digest===filters.digest,409,"Report changed, refresh before printing");
        check(docType===data.single?.docType && docId===data.single?.docId,403,"Report approval mismatch");
      }
      const batching=Object.hasOwn(rmcReports,reportKey);
      if(batching){
        check(typeof filters==="object",422,"Choose batching filters");
        const result=rmcPage(rmcScope(deps,actor,reportKey.slice(4),project||"all"),filters);
        const expected = result.digest
          ? result.rows.reduce((n,r)=>n+r.lines.length,0)
          : result.total;
        check(expected===rowCount && (!result.digest||filters.digest===result.digest),409,"Report changed, refresh before printing");
        if(docType||docId)check(result.total===1&&result.rows[0].docType===docType&&result.rows[0].id===docId,403,"Approval mismatch");
      }
      const machinery = Object.hasOwn(fleetReports,reportKey)||["plant-fuel-reports","plant-utilisation"].includes(reportKey);
      if(machinery){
        check(docType===undefined&&docId===undefined&&typeof filters==="object",422,"Select register filters");
        const result=plantPage(deps,actor,reportKey.slice(6),{...filters,projectId:project||"all"});
        check(result.total===rowCount,409,"Report changed, refresh before printing");
      }
      const itemReport=Object.hasOwn(itemPermissions,reportKey);
      if(itemReport&&reportKey!=="item-card"){
       check(docType===undefined&&docId===undefined,422,"Register reports have no document approval");
       const result=registerReport(deps,actor,reportKey,{...(typeof filters==="object"?filters:{}),projectId:project||"all"});
       check(result.total===rowCount,409,"Register changed, refresh before printing");
      }
      if(reportKey==="item-card"){
        check(project && rowCount===1 && valid(filters?.itemId),422,"Select one item");
        const record=db.prepare("SELECT i.id,s.id AS request FROM mdm_items i LEFT JOIN mdm_item_specs s ON i.id=s.item_id AND s.company_id=i.company_id WHERE i.company_id=? AND i.project_id=? AND i.id=? AND i.deleted_at IS NULL").get(companyId,project,filters.itemId);
        check(record && (record.request?docType==="MDM_CHANGE"&&docId===record.request:!docType&&!docId),403,"Item approval mismatch");
      }
      if(planningReports.includes(reportKey)){
        const g=planningScope(deps,actor,project,"plan.baseline.view");
        check(filters && typeof filters==="object",422,"Choose the plan filters");
        if(reportKey==="plan-baseline"){
          const d=g.s.find("plan_documents",filters.id);
          check(d&&d.project_id===project&&d.kind==="BASELINE"&&(["APPROVED","SUPERSEDED"].includes(d.state)?docId===d.id&&docType==="PLAN_BASELINE":!docId&&!docType),403,"Baseline approval mismatch");
          check(d.version===filters.version&&rowCount===1,409,"Refresh the baseline");
        }else{
          check(!docType&&!docId,422,"Choose a register export");
          if(reportKey==="plan-comparison"){
            const result=compareBaselines(g,filters);
            check(result.rows.length===rowCount&&JSON.stringify(result.versions)===JSON.stringify(filters.versions),409,"Refresh the comparison");
          }else{
            const result=planningPages(g,"variance",filters).groups[0];
            check(result.rows.length===rowCount&&result.version===filters.version&&result.baselineId===filters.baselineId,409,"Refresh the variance");
          }
        }
      }
      if (["plan-weekly","plan-ppc"].includes(reportKey)) {
        const plans = db.prepare("SELECT id,version,state,payload FROM plan_documents WHERE company_id=? AND project_id=? AND kind='WEEKLY' AND deleted_at IS NULL").all(companyId,project);
        if(reportKey==="plan-weekly"){
          const d=plans.find(r=>r.id===filters?.weeklyId);
          check(d && (d.state==="APPROVED"?docType==="PLAN_WEEKLY"&&docId===d.id:!docType&&!docId),403,"Weekly plan approval mismatch");
          const count=db.prepare("SELECT count(*) n FROM plan_commitments WHERE company_id=? AND project_id=? AND weekly_id=? AND deleted_at IS NULL").get(companyId,project,d.id).n;
          check(d.version===filters.version&&rowCount===count,409,"Refresh the weekly plan before printing");
        }else{
          check(!docType&&!docId,422,"PPC covers multiple weeks");
          const count=plans.filter(r=>r.state==="APPROVED"&&JSON.parse(r.payload).closed).length;
          check(rowCount===Math.min(count,8),409,"Refresh the trend before printing");
        }
      }
      if (reportKey === "plan-programme") {
        check(project && filters && valid(filters.scheduleId) && typeof filters.search === "string",422,"Choose a programme");
        const schedule = db.prepare("SELECT state,version FROM plan_documents WHERE company_id=? AND project_id=? AND id=? AND kind='SCHEDULE' AND deleted_at IS NULL").get(companyId,project,filters.scheduleId);
        check(schedule && can(actor,"plan.schedule.view",{projectId:project}),403,"Programme access denied");
        const approved = schedule.state === "APPROVED";
        check(approved ? docType === "PLAN_SCHEDULE" && docId === filters.scheduleId : !docType && !docId,403,"Programme approval mismatch");
        const lines = db.prepare("SELECT code,title,wbs_code FROM plan_activities WHERE company_id=? AND project_id=? AND schedule_id=? AND deleted_at IS NULL").all(companyId,project,filters.scheduleId);
        const count = lines.filter(r => [r.code,r.title,r.wbs_code].join(" ").toLowerCase().includes(filters.search.toLowerCase())).length;
        check(schedule.version===filters.version && count===rowCount,409,"Refresh the programme before printing");
      }
      let history = reportKey === "pay-payslip" ? payslipHistory : undefined;
      if (docType !== undefined || docId !== undefined) {
        check(
          (project || estimate?.single) && (planning?.single || bud?.single || estimate?.single || proj?.single || pay || reportKey.startsWith("inv-") || ["plan-programme","plan-weekly","proc-comparison","ctr-work-comparison","ctr-work-order","ctr-measurement-sheet","ctr-ra-bill-print","ctr-no-dues","ctr-material-recon","ctr-advance","site-hindrance-record","ctr-retention-release","proc-order"].includes(reportKey) || rowCount === 1),
          422,
          "A single document needs one project and row",
        );
        check(
          !["project-register", "word-register", "sample"].includes(reportKey),
          422,
          "Register reports have no document approval",
        );
        history = workflow(deps).signoff(actor, { docType, docId });
        check(history.projectId === (estimate?.single?.projectId||project), 403, "Document outside project");
      }
      const chain = applyVersions(deps, actor, chains(db, companyId))[
        planning?planning.chain:fin?fin.chain:bud?bud.chain:proj?proj.chain:estimate?estimate.chain:bplant?"bplant":plant||batching||machinery||reportKey==="plant-dashboard"?"plant":[...planningReports,"project-register", "word-register", "sample", "proj-boq", "plan-programme","plan-weekly","plan-ppc"].includes(reportKey)
          ? "projects"
          : pay || ["pay-dashboard","pay-register","pay-payslip"].includes(reportKey)?"payroll":reportKey==="hr-dashboard"?"hr":itemReport||reportKey==="mdm-dashboard"?"items":reportKey.endsWith("-dashboard")||reportKey==="turnaround"?"projects":reportKey.startsWith("proc-")?"purchase":reportKey.startsWith("inv-")?"stores":reportKey.startsWith("ctr-")||Object.hasOwn(subReportKeys,reportKey)?"subcontract":Object.hasOwn(partyReportKeys,reportKey)||Object.hasOwn(bookReportKeys,reportKey)||Object.hasOwn(bcaReportKeys,reportKey)||Object.hasOwn(alertReportKeys,reportKey)?"finance":reportKey.startsWith("engg-")?"drawings":reportKey.startsWith("qa-")?"quality":reportKey.startsWith("site-")?"sitework":reportKey.startsWith("bim-")?"projects":reportKey
          : pay || ["pay-dashboard","pay-register","pay-payslip"].includes(reportKey)?"payroll":reportKey==="hr-dashboard"?"hr":itemReport||reportKey==="mdm-dashboard"?"items":reportKey.endsWith("-dashboard")||reportKey==="turnaround"?"projects":reportKey.startsWith("proc-")?"purchase":reportKey.startsWith("inv-")?"stores":reportKey.startsWith("ctr-")||Object.hasOwn(subReportKeys,reportKey)?"subcontract":Object.hasOwn(partyReportKeys,reportKey)||Object.hasOwn(bookReportKeys,reportKey)?"finance":reportKey.startsWith("engg-")?"drawings":reportKey.startsWith("qa-")?"quality":reportKey.startsWith("site-")?"sitework":reportKey.startsWith("bd-")?"projects":reportKey
      ];
      check(chain, 422, "Unknown chain");
      const generatedAt = new Date(clock()).toISOString(),
        id = randomUUID();
      // A salary approval is not authority to release a bank file.
      if (pay?.key === "bank-transfer" && history) {
        const release = db
          .prepare(
            "SELECT id FROM wf_instances WHERE company_id=? AND doc_type='PAY_BANK_RELEASE' AND doc_id=? AND project_id=? AND status='APPROVED' AND deleted_at IS NULL",
          )
          .get(companyId, docId, project);
        history.authorisedBy = release
          ? workflow(deps).signoff(actor, {
              docType: "PAY_BANK_RELEASE",
              docId,
            }).authorisedBy
          : null;
      }
      if(reportKey==="item-card"&&history?.authorisedBy&&!history.approvedBy.length)
        history={...history,approvedBy:[history.authorisedBy],authorisedBy:null};
      const designations=[...chain.designations];
      if(estimate?.projectAnalysis&&chain.roles[1]==="COMMGR")designations[1]="Project Manager";
      if(planning)history=planning.stamp?null:planning.signoff;
      if(fin)history=fin.signoff;
      if(bud&&history)history=budgetSignoff(history);
      if(bud?.chain==="budget")designations.splice(0,3,"Project Control Engineer","Project Manager / Finance",history?.authorisedBy?.label||"Project Director / Director");
      if(bud?.chain==="hobudget")designations.splice(0,3,"Accounts Officer","Finance Manager","Director");
      const signOff=estimate?estimateEntries(history,designations,estimate.projectAnalysis):reportEntries(
        { ...actor, designation:signoffTitle(db,companyId,userId,project,actor.designation),at: generatedAt },
        history,
        designations,
      );
      if(plant||bplant||proj||bud||planning) {
        for(const [i,box] of signOff.entries()){
          if(!history) Object.assign(box,{name:"",at:"",source:"role"});
          box.designation=chain.designations[i];
        }
        if(history) Object.assign(signOff[0],{name:history.generatedBy.name,at:new Date(history.generatedBy.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}),source:"history"});
      }
      if(history&&(reportKey.startsWith("proc-")||["inv-grn","inv-issue","inv-reconciliation"].includes(reportKey)))
        Object.assign(signOff[0],{name:history.generatedBy.name,designation:history.generatedBy.designation||chain.designations[0],at:new Date(history.generatedBy.at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}),source:"history"});
      if(itemReport)signOff[0].designation=chain.designations[0];
      if (pay && !pay.runId)
        for (const [i, entry] of signOff.entries()) {
          Object.assign(entry, {
            name: "",
            at: "",
            source: "role",
            designation: chain.designations[i],
          });
        }
      const printSettings = activeSettings(deps, companyId);
      const header = letterhead(db, companyId);
      if (pay)
        for (const field of ["pan", "gstin"])
          if (header[field]) header[field] = "••••" + header[field].slice(-4);

      const result = {
        printSettings,
        id,
        generatedBy: userId,
        generatedAt,
        reportKey,
        projectId: project,
        period,
        filters,
        fileName,
        rowCount,
        fileId,
        docType,
        docId,
        approved: proj?.approved ?? pay?.approved ?? history?.status === "APPROVED",
        signOff,
        company: printedHeader(header, printSettings),
      };
      if (!keep) return result;
      const row = db
        .prepare(
          `INSERT INTO core_report_signoffs(id,company_id,report_key,period,project_id,filters_json,generated_by,generated_at,approved_by_json,authorised_by_json,file_id,file_name,row_count,request_key,fingerprint,result_json,created_at,created_by,updated_at,updated_by)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
        )
        .get(
          id,
          companyId,
          reportKey,
          period,
          project,
          JSON.stringify(filters),
          userId,
          generatedAt,
          JSON.stringify(signOff[1]),
          JSON.stringify(signOff[2]),
          fileId,
          fileName,
          rowCount,
          key,
          fingerprint,
          JSON.stringify(result),
          generatedAt,
          userId,
          generatedAt,
          userId,
        );
      if(proj||reportKey.endsWith("-dashboard"))
        db.prepare("INSERT INTO ui_dashboard_downloads(id,company_id,module,scope,as_of,filters,format,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(id,companyId,proj?"proj":reportKey.split("-")[0],project||"all",period,JSON.stringify(filters),extension,generatedAt,userId,generatedAt,userId);
      writeAudit(db, companyId, "core_report_signoffs", id, null, row, userId);
      return result;
    });
  }
  function list({ reportKey, period, projectId }, downloads = false) {
    if (downloads) check(admin, 403, "Administrator required");
    if (reportKey !== undefined) check(valid(reportKey));
    if (period !== undefined) check(valid(period));
    if (projectId !== undefined) check(validProject(projectId));
    if (!downloads && !admin) {
      check(valid(reportKey), 422, "Report key required");
      allowed(reportKey, projectId);
    }
    const params = [companyId],
      where = ["company_id=?", "deleted_at IS NULL"];
    for (const [column, value] of [
      ["report_key", reportKey],
      ["period", period],
      ["project_id", projectId],
      ["generated_by", admin ? undefined : userId],
    ]) {
      if (value !== undefined) {
        where.push(column + "=?");
        params.push(value);
      }
    }
    return db
      .prepare(
        "SELECT result_json,generated_by FROM core_report_signoffs WHERE " +
          where.join(" AND ") +
          " ORDER BY generated_at DESC,id",
      )
      .all(...params)
      .flatMap((row) => {
        const result = JSON.parse(row.result_json);
        if (result.reportKey === "pay-payslip") return row.generated_by === userId ? [result] : [];
        if (result.reportKey === "payroll" || result.reportKey.startsWith("pay-")) {
          const projectId = result.projectId || null;
          if (!can(actor, "pay.salary.view", {projectId}) ||
              !can(actor, reportPermissions[result.reportKey], {projectId})) return [];
        }
        return [result];
      })
      .filter(
        (r) =>
          admin ||
          can(actor, reportPermissions[r.reportKey], {
            projectId: r.projectId || undefined,
          }),
      );
  }
  return {
    letterhead: () => letterhead(db, companyId),
    chains: () => applyVersions(deps, actor, chains(db, companyId)),
    ...printService(deps, actor),
    create,
    list,
    downloads: (q) => list(q, true),
  };
}
export const reportRoutes = [
  ["get", "print-settings", "read"],
  ["put", "print-settings", "save"],
  ["put", "signoff-chains/:reportKey", "save"],
  ["get", "letterhead", "letterhead"],
  ["get", "signoff-chains", "chains"],
  ["get", "report-signoffs", "list"],
  ["post", "report-signoffs", "create"],
  ["get", "report-downloads", "downloads"],
];
export function mountReports(api, deps) {
  for (const [method, path, action] of reportRoutes)
    api[method]("/core/" + path, (req, res) => {
      const service = reports(deps, req.actor);
      if (action === "letterhead" || action === "chains")
        check(can(req.actor,"ui.home.view"),403,"Report metadata denied");
      res.set("Cache-Control", "private, no-store");
      res.json({
        data:
          method !== "get"
            ? service[action](
                req.body,
                req.get("Idempotency-Key"),
                req.params.reportKey,
              )
            : service[action](req.query),
      });
    });
}
