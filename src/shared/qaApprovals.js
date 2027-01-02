// The approvals of Quality (ERP-112): every paper that waits for a decision, what stands
// still until the last one, the hours of a step, and the words that the server and the
// pages share. Who approves stands in the approval engine, never here.
import {
  cardType,
  cardView,
  closureType,
  concessionType,
  itpType,
  itpView,
  ncrFlag,
  ncrView,
  pourFlag,
  qaFlag,
  requestFlag,
  requestType,
  requestView,
  testFlag,
  testView,
  checklistFlag,
  contractFlag,
} from "./qa.js";
import { changeType, templateView } from "./qaChecklists.js";
import { contractRulesType, externalType, externalView, methodType } from "./qaContract.js";
import { cubeTestType, materialTestType } from "./qaTests.js";
export const approvalsPath = "/qa/approvals",
  waiverType = "QA_POINT_WAIVER",
  // The people of a project write to each other on a record thread of the project.
  groupEntity = "qa_group",
  // A remark that says what to correct.
  leastRemark = 10,
  // The pouring permission is given at least this long before the pour.
  hoursBeforePour = 6;
// entity     the table of the record
// stops      what waits until the last approval
// lateHours  the hours of a step. An RFI has the minutes of its option, and a pour card
//            the time before its pour
// prefix     its number. A message that names one links to the record
/** @type {Record<string,{title:string,entity:string,right:string,flag:string,stops:string,lateHours:number,prefix?:string}>} */
export const qaPapers = {
  [itpType]: {
    title: "Inspection and test plan",
    entity: "qa_itps",
    right: itpView,
    flag: qaFlag,
    stops: "No planned points and not usable",
    lateHours: 24,
    prefix: "ITP",
  },
  [requestType]: {
    title: "Request for inspection",
    entity: "qa_inspection_requests",
    right: requestView,
    flag: requestFlag,
    stops: "The next step of the work waits",
    lateHours: 24,
    prefix: "RFI",
  },
  [cardType]: {
    title: "Pour card",
    entity: "qa_pour_cards",
    right: cardView,
    flag: pourFlag,
    stops: "The plant cannot release the concrete",
    lateHours: 24,
    prefix: "PC",
  },
  [closureType]: {
    title: "Closure of an NCR",
    entity: "qa_ncrs",
    right: ncrView,
    flag: ncrFlag,
    stops: "The bill hold stays",
    lateHours: 72,
    prefix: "NCR",
  },
  [concessionType]: {
    title: "Concession of an NCR",
    entity: "qa_ncrs",
    right: ncrView,
    flag: ncrFlag,
    stops: "The NCR stays open and the bill hold stays",
    lateHours: 24,
  },
  [cubeTestType]: {
    title: "Result of a cube test",
    entity: "qa_cube_tests",
    right: testView,
    flag: testFlag,
    stops: "Not in the acceptance of the concrete",
    lateHours: 24,
  },
  [materialTestType]: {
    title: "Result of a material test",
    entity: "qa_tests",
    right: testView,
    flag: testFlag,
    stops: "The lot is not accepted",
    lateHours: 24,
  },
  [changeType]: {
    title: "Change of a checklist or test plan",
    entity: "qa_line_settings",
    right: templateView,
    flag: checklistFlag,
    stops: "Not used on new requests and lots",
    lateHours: 24,
    prefix: "CLC",
  },
  [waiverType]: {
    title: "Waiver of a point",
    entity: "qa_waivers",
    right: cardView,
    flag: pourFlag,
    stops: "The point stays open",
    lateHours: 24,
    prefix: "PWV",
  },
  [contractRulesType]: {
    title: "Contract quality rules",
    entity: "qa_contract_rules",
    right: externalView,
    flag: contractFlag,
    stops: "The rules before it stay in force",
    lateHours: 24,
    prefix: "CQR",
  },
  [methodType]: {
    title: "Method statement",
    entity: "qa_method_statements",
    right: itpView,
    flag: contractFlag,
    stops: "The work does not start by it",
    lateHours: 24,
    prefix: "MS",
  },
  [externalType]: {
    title: "Report of an outside laboratory",
    entity: "qa_external_samples",
    right: externalView,
    flag: contractFlag,
    stops: "The result does not count",
    lateHours: 24,
    prefix: "TPS",
  },
};
// The lists of the page.
export const approvalLists = {
  me: "With me",
  open: "All waiting",
  done: "Decided",
};
export const slaWords = { ON_TIME: "On time", SOON: "Due soon", LATE: "Late", TEST: "Waiting for a test" };
// Due soon is the last quarter of the time of a step, or the time from `soon` on.
/** @param {{since:string,due:string|null,soon?:string|null}} x @param {string} now */
export function slaOf({ since, due, soon = null }, now) {
  if (!due) return null;
  if (now > due) return "LATE";
  const from = soon
    ? Date.parse(soon)
    : Date.parse(due) - (Date.parse(due) - Date.parse(since)) / 4;
  return Date.parse(now) >= from ? "SOON" : "ON_TIME";
}
