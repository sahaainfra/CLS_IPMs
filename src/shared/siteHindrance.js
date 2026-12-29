// The hindrance register (ERP-096): the words and the rules that the server and
// the pages share.
import { hindranceView } from "./site.js";
export const hindrancePath = "/site/hindrances",
  fullDayOption = "site.hindrance_full_day_hours";
export const hindranceStates = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting approval",
  OPEN: "Open",
  CLOSED: "Closed",
};
// Approved ones count: the days, the links and the claim stand on them.
export const approvedStates = ["OPEN", "CLOSED"];
// The chips of the register, and what each asks the server for.
export const hindranceChips = {
  ALL: ["All", {}],
  OPEN: ["Open", { state: "OPEN" }],
  CLIENT: ["Client", { cause: "CLIENT" }],
  SUBCONTRACTOR: ["Subcontractor", { cause: "SUBCONTRACTOR" }],
  WEATHER: ["Weather", { cause: "WEATHER" }],
};
// What stands behind a hindrance beside its photos and drawings.
export const evidenceKinds = {
  TECHNICAL_QUERY: "Technical query",
  LETTER: "Letter",
  DIARY: "Site diary",
};
// The causes that can ask the client for more time.
export const delayCauses = { CLIENT: "Client", WEATHER: "Neutral" };
export const registerReport = "site-hindrance-register",
  paperReport = "site-hindrance-record",
  letterReport = "site-hindrance-letter",
  hindranceReportKeys = {
    [registerReport]: hindranceView,
    [paperReport]: hindranceView,
    [letterReport]: hindranceView,
  };
const dayMs = 86400000,
  india = 5.5 * 3600000;
export const indiaDay = (at) =>
  new Date(Date.parse(at) + india).toISOString().slice(0, 10);
/**
 * The days of a stop in thousandths: a day on which the work stood for the hours
 * of a full day is one day, a shorter one is half a day. Without an end the stop
 * runs to the end of `today`.
 * @returns {[string, number][]}
 */
export function stopDays({ from, to, today }, fullHours) {
  const start = Date.parse(from) + india,
    end = to ? Date.parse(to) + india : Date.parse(today) + dayMs,
    /** @type {[string, number][]} */
    days = [];
  for (let at = Math.floor(start / dayMs) * dayMs; at < end; at += dayMs) {
    const stood = Math.min(end, at + dayMs) - Math.max(start, at);
    if (stood > 0)
      days.push([
        new Date(at).toISOString().slice(0, 10),
        stood >= fullHours * 3600000 ? 1000 : 500,
      ]);
  }
  return days;
}
export const sumDays = (days) => days.reduce((n, [, milli]) => n + milli, 0);
// Two stops on one day are one day lost: the longer of them.
export function onceDays(lists) {
  const days = new Map();
  for (const list of lists)
    for (const [day, milli] of list)
      days.set(day, Math.max(days.get(day) ?? 0, milli));
  return [...days];
}
// "9", "1.5"
export const dayCount = (milli) =>
  milli === null || milli === undefined ? "—" : String(milli / 1000);
