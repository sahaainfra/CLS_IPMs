import {createOrderRight,orderFlag,orderPath} from "../../../shared/workOrders.js";
import {
  registrationFlag,
  registerPath,
  changesPath,
  registerRight,
} from "../../../shared/registration.js";
import { subcontractorView } from "../../../shared/subcontracts.js";
import { lazy } from "react";
import {compliancePath,labourFlag,labourPath,labourView} from "../../../shared/labour.js";
import {debitFlag,debitMake,debitPath,debitView} from "../../../shared/debitNotes.js";
import {
  comparisonPath,
  ctrFlag,
  homeFlag,
  openingPath,
  optionsPath,
  subHomePath,
  subHomeView,
  workOrderView,
} from "../../../shared/subcontracts.js";
import {certificatePath,closureFlag,closurePath,closureView,noDuesPath} from "../../../shared/closure.js";
import {subApprovalFlag,subApprovalView,subApprovalsPath,subDayPath,subRulesPath} from "../../../shared/subApprovals.js";
import {confirmationsPath,statementFlag,statementView,statementsPath} from "../../../shared/subStatements.js";
import {subReport,subReportFlag,subReportsPath} from "../../../shared/subReports.js";
export const ctrPages = [
  {path:subReportsPath,label:"Subcontract reports",permission:subReport,flag:subReportFlag,icon:"folder",Page:lazy(()=>import("./SubReports"))},
  {path:statementsPath,label:"Subcontractor statements",permission:statementView,flag:statementFlag,icon:"folder",Page:lazy(()=>import("./Statements"))},
  {path:confirmationsPath,label:"Balance confirmations",permission:statementView,flag:statementFlag,icon:"folder",Page:lazy(()=>import("./BalanceConfirmations"))},
  {path:subDayPath,label:"Subcontracts day",permission:subHomeView,flag:subApprovalFlag,icon:"folder",Page:lazy(()=>import("./SubMyDay"))},
  {path:subApprovalsPath,label:"Subcontract approvals",permission:subApprovalView,flag:subApprovalFlag,icon:"folder",Page:lazy(()=>import("./SubApprovals"))},
  {path:subRulesPath,label:"Approval rules",permission:subApprovalView,flag:subApprovalFlag,icon:"folder",Page:lazy(()=>import("./SubApprovalRules"))},
  {path:closurePath,label:"Close the work order",permission:closureView,flag:closureFlag,icon:"folder",Page:lazy(()=>import("./Closing"))},
  {path:noDuesPath,label:"No dues",permission:closureView,flag:closureFlag,icon:"folder",Page:lazy(()=>import("./NoDues"))},
  {path:certificatePath,label:"Completion certificates",permission:closureView,flag:closureFlag,icon:"folder",Page:lazy(()=>import("./Certificates"))},
  ...[labourPath,compliancePath].map((path,i)=>({
    path,
    label:i?"Monthly compliance":"Labour and compliance",
    permission:labourView,
    flag:labourFlag,
    icon:"folder",
    Page:lazy(()=>import("./SubLabour"))
  })),
  ...[false,true].map(make=>({
    path:debitPath+(make?"/new":""),
    label:make?"New debit note":"Debit notes",
    permission:make?debitMake:debitView,
    flag:debitFlag,
    icon:"folder",
    Page:lazy(()=>import("./DebitNotes"))
  })),
  {path:"/ctr/material-recons",label:"Material reconciliations",permission:"ctr.matrecon.view",flag:"ff.ctr.p1712",icon:"folder",Page:lazy(()=>import("./MaterialRecons"))},
  ...["advances","retention","sub-guarantees","defect-liability"].map((name,i)=>({
    path:"/ctr/"+name,label:["Advances","Retention","Guarantees received","Defect liability"][i],
    permission:i%2===0?"ctr.advance.view":"ctr.retention.view",
    flag:"ff.ctr.p1711",icon:"folder",Page:lazy(()=>import("./SubFinance"))
  })),
  ...[false,true].map(make=>({
    path:"/ctr/sub-bills"+(make?"/new":""),
    label:make?"New bill":"RA bills",
    permission:make?"ctr.subbill.create":"ctr.subbill.view",
    flag:"ff.ctr.p1710",
    icon:"folder",
    Page:lazy(()=>import("./SubBills"))
  })),
 ...["measurement-abstract","ready-to-bill","ncr-holds"].map((page,i)=>({path:"/ctr/"+page,label:["Abstract of quantities","Ready to bill","NCR holds"][i],permission:"ctr.jms.view",flag:"ff.ctr.p1709",icon:"folder",Page:lazy(()=>import("./Abstract"))})),
  ...["measurements","measurements/new","measurement-books"].map((page,i)=>({path:"/ctr/"+page,label:["Measurements","New measurement","Measurement books"][i],permission:i===1?"ctr.jms.create":"ctr.jms.view",flag:"ff.ctr.p1707",icon:"folder",Page:lazy(()=>import("./Measurements"))})),
  ...[false, true].map(create=>({
    path:orderPath+(create?"/new":""),
    label:create?"New work order":"Work orders",
    permission:create?createOrderRight:workOrderView,
    flag:orderFlag,
    icon:"folder",
    Page:lazy(()=>import("./WorkOrders"))
  })),
  {
    path: "/ctr/work-rfqs",
    label: "Work RFQs",
    permission: workOrderView,
    flag: "ff.ctr.p1705",
    icon: "folder",
    Page: lazy(() => import("./WorkPackages")),
  },
  {
    path: "/ctr/sub-dashboard",
    label: "Subcontractor dashboard",
    permission: subcontractorView,
    flag: "ff.ctr.p1704",
    icon: "folder",
    Page: lazy(() => import("./SubDashboard")),
  },
  ...[
    [registerPath, "Subcontractors", subcontractorView],
    [registerPath + "/new", "Add subcontractor", registerRight],
    [changesPath, "Subcontractor changes", subcontractorView],
  ].map(([path, label, permission]) => ({
    path,
    label,
    permission,
    flag: registrationFlag,
    icon: "folder",
    Page: lazy(() => import("./Registration")),
  })),
  {
    path: subHomePath,
    label: "Subcontracts dashboard",
    permission: subHomeView,
    flag: homeFlag,
    icon: "folder",
    Page: lazy(() => import("./SubHomePage")),
  },
  {
    path: comparisonPath,
    label: "Budget and work orders",
    permission: subHomeView,
    flag: homeFlag,
    icon: "folder",
    Page: lazy(() => import("./BudgetComparisonPage")),
  },
  {
    path: openingPath,
    label: "Work orders placed before the ERP",
    permission: workOrderView,
    flag: ctrFlag,
    icon: "folder",
    Page: lazy(() => import("./OpeningWorkOrders")),
  },
  {
    path: optionsPath,
    label: "Options and taxes",
    permission: subHomeView,
    flag: ctrFlag,
    icon: "folder",
    Page: lazy(() => import("./Options")),
  },
];
