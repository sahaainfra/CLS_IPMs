// Retention, deposits and withheld money on both sides (ERP-169): the path, the right and
// the words, once for the server and the browser.
export const retentionFlag = "ff.fin.p2328",
  retentionView = "fin.retention.view",
  retentionPath = "/finance/retention",
  discountOption = "fin.opt.discount_retention";
export const sides = { client: "Held by clients", ours: "Held by us" };
export const heldKinds = { RETENTION: "Retention", SECURITY: "Security deposit", WITHHELD: "Milestone money withheld" };
// The word of a row. Due in n days is said from 60 days before the day.
export const soonDays = 60;
export const heldWords = {
  DUE: "Due",
  GUARANTEE: "Against guarantee",
  SOON: "Due in {n} days",
  REFUNDABLE: "Refundable",
  NOT_DUE: "Not due",
  UNKNOWN: "No rule in the contract",
  LOST: "Not given back",
  RELEASED: "Released",
};
export const heldTones = { DUE: "wait", GUARANTEE: "wait", SOON: "wait", REFUNDABLE: "wait", UNKNOWN: "bad", LOST: "bad", RELEASED: "good" };
export const heldParts = { COMPLETION: "on completion", DEFECTS: "after the defects period" };
// The accounts of the money held, as the party ledgers have them (finParties.js).
export const heldAccounts = {
  client: { RETENTION: "140002", SECURITY: "140004", WITHHELD: "140005" },
  ours: { RETENTION: "230005", SECURITY: "230007" },
};
// The right to the earnest money of every tender (Step 24 of Tenders).
export const bdEmdAll = "bd.emd.view_all";
// Who sees the ledger accounts beside the papers (ERP-162).
export { partiesFlag as ledgerFlag, partiesView as ledgerRight } from "./finParties.js";
