import { sendPaper } from "../../platform/workflow/companyPapers.js";
import { check } from "../eng/validators.js";
import { atomic } from "../updates/store.js";
import { bdScope, seesTender } from "./access.js";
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
