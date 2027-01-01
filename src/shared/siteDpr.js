// The daily progress report: the words, sections and sums that the server, the
// page and the print share.
import { shortOf } from "./site.js";
import { crewWord } from "./siteDesk.js";
import { shareOf } from "./siteMeasure.js";
export const dprType = "SITE_DPR",
  dprPath = "/site/dprs",
  // Everybody who sees Site work reads the reports.
  dprView = "site.workhome.view",
  dprCreate = "site.dpr.create";
export const dprStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting check",
  APPROVED: "Approved",
};
export const dprChips = {
  all: "All",
  check: "Waiting check",
  open: "Hindrance open",
  draft: "Drafts",
};
// The sections of the page and of the paper, in their order.
export const dprSections = {
  WORK: "Work done against planned",
  LABOUR: "Labour",
  MATERIAL: "Material",
  MACHINES: "Machines",
  HINDRANCES: "Hindrances",
  QUALITY: "Quality",
  PHOTOS: "Photos",
  NEXT_DAY: "Next day",
  GENERAL: "General",
};
// What one supervisor enters. The rest is of the whole site.
export const ownSections = ["WORK", "LABOUR", "HINDRANCES", "PHOTOS", "GENERAL"];
export const weathers = {
  CLEAR: "Clear",
  CLOUDY: "Cloudy",
  LIGHT_RAIN: "Light rain",
  HEAVY_RAIN: "Heavy rain",
  WIND: "Strong wind",
  FOG: "Fog",
};
export const drawingName = (r) => r.drawingNo + " Rev " + r.revision;
export const materialWords = { RECEIVED: "Received", ISSUED: "Issued" };
const results = {
  APPROVED: "Passed",
  APPROVED_WITH_COMMENTS: "Passed with comments",
  REJECTED: "Rejected",
};
// What Quality did that day with one request, or an NCR that was found.
export const qualityWords = (q) =>
  q.ncr
    ? ["NCR"]
    : [q.requested && "Requested", results[q.result]].filter(Boolean);
// The word of done against planned for one row.
export const workWord = (done, planned) =>
  !planned
    ? null
    : done < planned
      ? "Behind"
      : done > planned
        ? "Ahead"
        : "On plan";
/** Done and planned for each work: the item of the order, the planned work or the
 * activity, in its own unit. Two works are never added up, also in the same unit:
 * boring and the hard rock in it are both metres of one pile.
 * @param {any[]} rows */
export function workSums(rows) {
  const works = new Map();
  for (const r of rows) {
    const key = [
        r.workOrderItemId ?? r.workItemId ?? r.activityId,
        r.unit,
      ].join("|"),
      u = works.get(key) ?? {
        key,
        work: r.work,
        unit: r.unit,
        doneMilli: 0,
        plannedMilli: 0,
        // A row without a plan says nothing about the plan.
        againstMilli: 0,
      };
    u.doneMilli += r.doneMilli;
    if (r.plannedMilli) {
      u.plannedMilli += r.plannedMilli;
      u.againstMilli += r.doneMilli;
    }
    works.set(key, u);
  }
  return [...works.values()].map(({ againstMilli, ...u }) => ({
    ...u,
    plannedMilli: u.plannedMilli || null,
    shareBp: shareOf(againstMilli, u.plannedMilli),
  }));
}
/** One line for our staff, our gang, each labour contractor and each subcontractor.
 * A subcontractor stands against the whole promise of its work order.
 * @param {any[]} rows */
export function labourSums(rows) {
  const out = new Map();
  for (const r of rows) {
    const key = [r.category, r.workOrderId ?? r.firm ?? ""].join("|"),
      x = out.get(key) ?? {
        key,
        category: r.category,
        firm: r.firm ?? null,
        people: 0,
        manDaysMilli: 0,
        otHoursMilli: 0,
        promised: r.promised ?? null,
        trades: [],
      };
    x.people += r.headcount;
    x.manDaysMilli += r.manDaysMilli;
    x.otHoursMilli += r.otHoursMilli;
    x.trades.push({ trade: r.trade, people: r.headcount, needed: r.needed });
    out.set(key, x);
  }
  return [...out.values()].map((x) => ({
    ...x,
    word: crewWord(x.people, x.promised),
    short: shortOf(x.people, x.promised),
  }));
}
