import { can } from "../../platform/authz/index.js";
import { sendPaper } from "../../platform/workflow/companyPapers.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { bdScope, seesTender } from "./access.js";
/** Earnest money that the client holds now, with the deposit as `d`. */
export const heldSql =
  "d.kind='EMD' AND d.state='APPROVED' AND d.issued_on IS NOT NULL AND coalesce(d.outcome,'HELD')='HELD'";
// The number of a guarantee or a payment is whole only for those who enter it.
export const maskNumber = (a, v) =>
  !v || can(a, "bd.emd.instrument")
    ? v
    : "••••" + (v.length > 6 ? v.slice(-4) : "");
// A paper of this module goes to its approvers, from its maker and once.
const editable = ["DRAFT", "RETURNED"];
export const notSent = (row) =>
  check(editable.includes(row.state), 409, "The paper is sent already");
// Opens a paper of a tender. `all` is a right that opens the papers of every
// tender, as Accounts has for the deposits.
export function paperOfTender(deps, a, { table, right, flag, words, all }, id) {
  const s = bdScope(deps, a, right, flag),
    row = s.find(table, id);
  check(row && seesTender(s, a, row.tender_id, all), 404, words);
  return { s, row, tender: s.find("tdr_tenders", row.tender_id) };
}
export function send(deps, a, { type, row, projectId, before = null }, key) {
  check(row.state === "DRAFT", 409, "The paper is sent already");
  check(row.created_by === a.userId, 403, "Only its maker sends a paper");
  return atomic(deps.db, () => {
    before?.();
    sendPaper(
      deps,
      a,
      { type, id: row.id, docNo: row.reference, projectId },
      key + ":submit",
    );
    return { id: row.id, reference: row.reference, state: "SUBMITTED" };
  });
}
