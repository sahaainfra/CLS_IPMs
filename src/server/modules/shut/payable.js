// The bill of a hirer in the payment runs of Accounts: what was passed with its
// tax, less the TDS that was cut when the bill was approved.
import {
  billEntity,
  billKinds,
  billLink,
  hireType,
} from "../../../shared/shuttering.js";
import { registerPayable } from "../fin/paySources.js";
import { tdsFor } from "./hireBills.js";
function paper(s, b) {
  const { code, name } = s.find("mdm_catalog", b.vendor_id),
    approved = b.state === "APPROVED",
    tds = approved ? b.tds_paise : (tdsFor(s, b)?.tdsPaise ?? 0),
    since = b.approved_on ?? b.bill_on;
  return {
    id: b.id,
    no: b.bill_no,
    about: billKinds[b.kind] + (b.period ? " " + b.period : ""),
    project: b.project_id,
    partner: { code, name },
    totalPaise: b.total_paise - tds,
    grossPaise: b.total_paise,
    taxPaise: tds,
    otherPaise: 0,
    day: b.bill_on,
    receivedOn: since,
    // No credit days are agreed with a hirer: what is passed is due.
    dueOn: since,
    keptPaise: 0,
    holds: approved ? [] : [{ key: "APPROVAL", words: "" }],
    link: billLink({ doc_id: b.id, project_id: b.project_id }),
  };
}
registerPayable(hireType, {
  label: "Hire bill of shuttering",
  // The same account of hirers that the approved bill is credited to.
  account: "230004",
  givesBack: true,
  list: ({ s }, codes) =>
    s
      .all(
        // What is paid in full is left out.
        `SELECT * FROM ${billEntity} b WHERE company_id=? AND project_id IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL AND state IN ('SUBMITTED','APPROVED') AND total_paise-tds_paise
           >coalesce((SELECT sum(l.settled_paise) FROM fin_pay_lines l WHERE l.company_id=b.company_id AND l.source='${hireType}' AND l.source_id=b.id AND l.state='PAID' AND l.deleted_at IS NULL),0) ORDER BY bill_on,reference`,
        s.c,
        JSON.stringify(codes),
      )
      .map((b) => paper(s, b)),
  one({ s }, id) {
    const b = s.find(billEntity, id);
    return b && paper(s, b);
  },
});
