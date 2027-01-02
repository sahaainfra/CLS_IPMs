// The pages of Safety. Each prompt adds its pages under its own line, and sets
// their paths to true in src/shared/hsePages.js.
import { lazy } from "react";
import { ppeIssuePath, ppeIssueRight, ppeRegisterPath } from "../../../shared/hsePpe.js";
import { checkFlag, checkView, hseFlag, incidentCreate, incidentFlag, incidentView, observationView, penaltyFlag, penaltyView, permitCreate, permitFlag, permitView, ppeFlag, riskFlag, riskView, settingsEdit, settingsPath, workerFlag, workerView } from "../../../shared/hse.js";
import { clientPenaltiesPath, penaltiesPath, schedulePath } from "../../../shared/hsePenalties.js";
import { checklistsPath, equipmentPath, inspectionsPath, observationsPath, scaffoldsPath } from "../../../shared/hseChecks.js";
import { approvalsPath, boardPath, permitsPath, requestPath } from "../../../shared/hsePermits.js";
import { incidentsPath, reportPath } from "../../../shared/hseIncidents.js";
import { hiraPath, jsaPath, needsPath, plansPath } from "../../../shared/hseRisk.js";
import { gatePath, inductionPath, labourPath, labourView, talksPath, workersPath } from "../../../shared/hseWorkers.js";
/** @type {{path:string,label:string,permission:string,flag:string,icon:string,Page:any}[]} */
export const hseModulePages = [
  // ERP-115
  {
    path: settingsPath,
    label: "Safety options",
    permission: settingsEdit,
    flag: hseFlag,
    icon: "settings",
    Page: lazy(() => import("./HseOptions")),
  },
  // ERP-116
  // ERP-117
  {
    path: plansPath,
    label: "Safety plan",
    permission: riskView,
    flag: riskFlag,
    icon: "site",
    Page: lazy(() => import("./SafetyPlan")),
  },
  {
    path: hiraPath,
    label: "Hazards and risks (HIRA)",
    permission: riskView,
    flag: riskFlag,
    icon: "site",
    Page: lazy(() => import("./Hira")),
  },
  {
    path: jsaPath,
    label: "Job safety analysis (JSA)",
    permission: riskView,
    flag: riskFlag,
    icon: "site",
    Page: lazy(() => import("./Jsa")),
  },
  {
    path: needsPath,
    label: "Permits needed",
    permission: riskView,
    flag: riskFlag,
    icon: "site",
    Page: lazy(() => import("./PermitNeeds")),
  },
  // ERP-118
  {
    path: permitsPath,
    label: "Permits to work",
    permission: permitView,
    flag: permitFlag,
    icon: "site",
    Page: lazy(() => import("./Permits")),
  },
  {
    path: requestPath,
    label: "Request a permit",
    permission: permitCreate,
    flag: permitFlag,
    icon: "site",
    Page: lazy(() => import("./PermitRequest")),
  },
  {
    path: boardPath,
    label: "Permit board",
    permission: permitView,
    flag: permitFlag,
    icon: "site",
    Page: lazy(() => import("./PermitBoard")),
  },
  {
    path: approvalsPath,
    label: "Permits waiting for me",
    permission: permitView,
    flag: permitFlag,
    icon: "site",
    Page: lazy(() => import("./PermitApprovals")),
  },
  // ERP-119
  {
    path: workersPath,
    label: "Workers and training",
    permission: workerView,
    flag: workerFlag,
    icon: "site",
    Page: lazy(() => import("./Workers")),
  },
  {
    path: gatePath,
    label: "Worker gate",
    permission: workerView,
    flag: workerFlag,
    icon: "site",
    Page: lazy(() => import("./Gate")),
  },
  {
    path: inductionPath,
    label: "Safety induction",
    permission: workerView,
    flag: workerFlag,
    icon: "site",
    Page: lazy(() => import("./Induction")),
  },
  {
    path: talksPath,
    label: "Toolbox talks",
    permission: workerView,
    flag: workerFlag,
    icon: "site",
    Page: lazy(() => import("./Toolbox")),
  },
  {
    path: labourPath,
    label: "Labour documents",
    permission: labourView,
    flag: workerFlag,
    icon: "site",
    Page: lazy(() => import("./LabourDocuments")),
  },
  // ERP-120
  {
    path: ppeIssuePath,
    label: "Issue PPE",
    permission: ppeIssueRight,
    flag: ppeFlag,
    icon: "site",
    Page: lazy(() => import("./PpeIssue")),
  },
  {
    path: ppeRegisterPath,
    label: "PPE register",
    permission: workerView,
    flag: ppeFlag,
    icon: "site",
    Page: lazy(() => import("./PpeRegister")),
  },
  // ERP-121
  {
    path: inspectionsPath,
    label: "Safety inspections",
    permission: checkView,
    flag: checkFlag,
    icon: "site",
    Page: lazy(() => import("./Inspections")),
  },
  {
    path: observationsPath,
    label: "Safety observations",
    permission: observationView,
    flag: checkFlag,
    icon: "site",
    Page: lazy(() => import("./Observations")),
  },
  {
    path: scaffoldsPath,
    label: "Scaffolds",
    permission: checkView,
    flag: checkFlag,
    icon: "site",
    Page: lazy(() => import("./Scaffolds")),
  },
  {
    path: equipmentPath,
    label: "Safety equipment",
    permission: checkView,
    flag: checkFlag,
    icon: "site",
    Page: lazy(() => import("./Equipment")),
  },
  {
    path: checklistsPath,
    label: "Safety checklists",
    permission: checkView,
    flag: checkFlag,
    icon: "site",
    Page: lazy(() => import("./SafetyChecklists")),
  },
  // ERP-122
  {
    path: penaltiesPath,
    label: "Violations and penalties",
    permission: penaltyView,
    flag: penaltyFlag,
    icon: "site",
    Page: lazy(() => import("./Penalties")),
  },
  {
    path: schedulePath,
    label: "Penalty schedule",
    permission: penaltyView,
    flag: penaltyFlag,
    icon: "site",
    Page: lazy(() => import("./PenaltySchedule")),
  },
  {
    path: clientPenaltiesPath,
    label: "Client penalties",
    permission: penaltyView,
    flag: penaltyFlag,
    icon: "site",
    Page: lazy(() => import("./ClientPenalties")),
  },
  // ERP-123
  {
    path: reportPath,
    label: "Report an incident",
    permission: incidentCreate,
    flag: incidentFlag,
    icon: "site",
    Page: lazy(() => import("./IncidentReport")),
  },
  {
    path: incidentsPath,
    label: "Incidents",
    permission: incidentView,
    flag: incidentFlag,
    icon: "site",
    Page: lazy(() => import("./Incidents")),
  },
  // ERP-124
  // ERP-125
  // ERP-126
  // ERP-127
  // ERP-128
];
