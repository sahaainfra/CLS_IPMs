// The terms and conditions of an order: the library, the templates and the
// clauses of one order. Used by the server, the pages and the papers.
export const termsPath = "/proc/terms",
  termsFlag = "ff.proc.p1513",
  termsView = "proc.terms.view",
  termsEdit = "proc.terms.edit",
  orderTermsEdit = "proc.order.terms.edit",
  libraryType = "PROC_TC_LIBRARY",
  // Days from the issue of an order in which its vendor accepts the terms.
  ackDaysCode = "proc.po.ack_days",
  ackDays = 3,
  ownText = 20;
// The categories in the order in which they are printed.
export const termCategories = {
  PAYMENT: "Payment",
  PRICE: "Price and taxes",
  DELIVERY: "Delivery and transport",
  QUALITY: "Quality and testing",
  WARRANTY: "Warranty and guarantee",
  LATE: "Late delivery and penalties",
  DOCUMENTS: "Documents",
  INSURANCE: "Insurance and risk",
  SAFETY: "Safety at site",
  CANCEL: "Cancellation and short-close",
  DISPUTES: "Disputes and jurisdiction",
  GENERAL: "General",
};
// The first letters of a new clause code.
export const codeLetters = {
  PAYMENT: "P",
  PRICE: "T",
  DELIVERY: "D",
  QUALITY: "Q",
  WARRANTY: "W",
  LATE: "L",
  DOCUMENTS: "B",
  INSURANCE: "I",
  SAFETY: "S",
  CANCEL: "C",
  DISPUTES: "J",
  GENERAL: "G",
};
export const termOrderTypes = {
  PO: "Purchase",
  HIRE: "Hire",
  SERVICE: "Service",
  RC: "Rate contract",
};
// The codes of the item categories; GEN serves an order of several groups.
export const itemGroups = {
  CEM: "Cement and binders",
  STL: "Steel",
  AGG: "Aggregates and sand",
  BRK: "Bricks and blocks",
  HIR: "Hire of machinery",
  SRV: "Services",
  GEN: "General",
};
export const clauseStates = {
  DRAFT: "Draft",
  ACTIVE: "Active",
  RETIRED: "Retired",
};
// The blanks of a clause, filled from the order, and where a missing one is set.
export const placeholders = {
  vendor: "Vendor",
  project: "Project",
  creditDays: "Days of credit",
  ldPctPerWeek: "Late delivery, % a week",
  ldCapPct: "Late delivery, highest %",
  warrantyMonths: "Warranty, months",
  deliverySite: "Delivery site",
  priceBasis: "Price basis",
  poNo: "Order number",
};
const blank = /\{\{(\w+)\}\}/g;
export const blanksOf = (text) => [
  ...new Set([...String(text ?? "").matchAll(blank)].map((m) => m[1])),
];
// A blank without a value stays as it is, so everyone sees what is missing.
export const fillText = (text, values, empty) =>
  text.replace(blank, (whole, key) =>
    values[key] === null || values[key] === undefined || values[key] === ""
      ? (empty ?? whole)
      : String(values[key]),
  );
export const percent = (bp) =>
  bp === null || bp === undefined ? null : String(bp / 100);
// The word of a clause on the page of an order.
export function clauseWord(row) {
  if (blanksOf(row.printed).length) return "Needs a value";
  if (row.source === "OWN") return "Own clause";
  if (row.edited || row.deviation === "VALUE") return "Edited";
  return row.source === "ADDED" ? "Added" : "Standard";
}
export const clauseTones = {
  "Needs a value": "Late",
  "Own clause": "Waiting",
  Edited: "Late",
  Added: "Waiting",
  Standard: "",
};
const place = Object.keys(termCategories);
// The included clauses by category, with the number that the paper prints. The
// page uses the same function, so both always say the same number.
export function numberClauses(rows) {
  const groups = [];
  for (const category of place) {
    const own = rows
      .filter((r) => r.category === category)
      .sort((a, b) => a.position - b.position);
    if (!own.length) continue;
    const on = own.some((r) => r.included),
      n = on ? groups.filter((x) => x.no).length + 1 : null;
    let k = 0;
    groups.push({
      category,
      title: termCategories[category],
      no: n,
      clauses: own.map((r) => ({
        ...r,
        no: r.included ? n + "." + ++k : null,
      })),
    });
  }
  return groups;
}
export const acceptanceWords = {
  ACCEPTED: "Terms accepted",
  WAITING: "Waiting for the vendor",
  NOT_ACCEPTED: "Terms not accepted",
};
// The address of the vendor's page. The words behind "?" never reach a log.
export const vendorPage = (origin, token) => origin + "/#vendor-order?" + token;
