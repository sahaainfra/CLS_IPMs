// Site work approvals (ERP-098): the papers of the site, what stands still until
// their last approval, and the words that the server and the pages share.
import {
  deskFlag,
  deskView,
  hindranceFlag,
  hindranceType,
  hindranceView,
  itemType,
  labourFlag,
  labourType,
  labourView,
  measureFlag,
  measureType,
  measureView,
  dprFlag,
} from "./site.js";
import { quantityType, quantityView } from "./siteDesk.js";
import { dprType, dprView } from "./siteDpr.js";
export const approvalsPath = "/site/approvals",
  requestType = "INV_REQ",
  // The group of the people of a project is a record thread of the project.
  groupEntity = "site_work_group",
  // A remark that says what to correct.
  leastRemark = 10;
// entity      the table of the record
// stops       what waits until the last approval
// lateHours   the hours in which a step is decided
// maker       who sends it
// prefix      its number. A message that names one links to the record
/** @type {Record<string,{title:string,entity:string,right:string,flag:string,stops:string,lateHours:number,maker:string,prefix:string}>} */
export const sitePapers = {
  [itemType]: {
    title: "Work item",
    entity: "site_work_items",
    right: deskView,
    flag: deskFlag,
    stops: "Not done and not in the progress",
    lateHours: 24,
    maker: "The person who has the work",
    prefix: "WI",
  },
  [labourType]: {
    title: "Daily labour",
    entity: "site_daily_labour",
    right: labourView,
    flag: labourFlag,
    stops: "No cost on the ledger and not in the progress report",
    lateHours: 12,
    maker: "Site Engineer or Site Supervisor",
    prefix: "DLR",
  },
  [measureType]: {
    title: "Daily measurement",
    entity: "site_daily_measure_sheets",
    right: measureView,
    flag: measureFlag,
    stops: "Not in the progress and not in the daily match",
    lateHours: 12,
    maker: "Site Supervisor or Site Engineer",
    prefix: "DMS",
  },
  [hindranceType]: {
    title: "Hindrance",
    entity: "site_hindrances",
    right: hindranceView,
    flag: hindranceFlag,
    stops: "Not open, no delay draft and no claim",
    lateHours: 24,
    maker: "Site Engineer",
    prefix: "HND",
  },
  [dprType]: {
    title: "Daily progress report",
    entity: "site_dprs",
    right: dprView,
    flag: dprFlag,
    stops: "Not shared",
    lateHours: 24,
    maker: "Site Supervisor or Site Engineer",
    prefix: "DPR",
  },
  [quantityType]: {
    title: "Element quantities",
    entity: "site_quantity_sheets",
    right: quantityView,
    flag: deskFlag,
    stops: "Not used in the planning",
    lateHours: 24,
    maker: "Site Engineer or Quantity Surveyor",
    prefix: "EQS",
  },
};
// The lists of the page.
export const approvalLists = {
  me: "With me",
  open: "All waiting",
  done: "Decided",
};
export const paperOf = (docType) =>
  sitePapers[docType] ?? {
    title: "Material requisition",
    entity: "inv_requisitions",
    prefix: "SRQ",
  };
