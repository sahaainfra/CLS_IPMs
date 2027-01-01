// The events of payments: what one line of a released run settles, what an
// advance gives back, the TDS of an advance, and the money that leaves our bank.
import {
  releasedEvent,
  returnedEvent,
  subAdvanceEvent,
  supplierAdvanceEvent,
} from "../../../shared/payments.js";
import { sources } from "./paySources.js";
import { creditor } from "./posting-events.js";
import { definePostingCheck, definePostingEvent } from "./posting/registry.js";
// The account that the payment takes down, by the kind of paper.
function partyOf(s, l) {
  if (l.source === "FIN_AP_BILL")
    return creditor(s, s.find("fin_ap_bills", l.source_id)).accounts.PARTY;
  return (
    sources.get(l.source)?.account ??
    { PO_ADVANCE: "160001", CTR_ADVANCE: "160002" }[l.source] ??
    (l.source.startsWith("CTR_") ? "230003" : null)
  );
}
function read({ s, row }) {
  const l = s.find("fin_pay_lines", row.doc_id),
    r = s.find("fin_pay_runs", l.run_id),
    bank = s.one(
      "SELECT a.code FROM fin_bank_accounts b JOIN fin_accounts a ON a.id=b.account_id WHERE b.company_id=? AND b.id=?",
      s.c,
      r.bank_account_id,
    );
  return {
    common: {
      partner: { code: l.partner_code, name: l.partner_name },
      reference: l.source_no,
    },
    parts: [
      {
        figure: "settled",
        amountPaise: l.settled_paise,
        accounts: { PARTY: partyOf(s, l) },
      },
      { figure: "recovered", amountPaise: l.recovered_paise },
      { figure: "tds", amountPaise: l.tds_paise },
      {
        figure: "bank",
        amountPaise: l.paid_paise,
        accounts: { BANK: bank?.code ?? null },
      },
    ],
  };
}
const module = "fin",
  step = 23;
for (const [name, label] of [
  [releasedEvent, "Payment released"],
  [returnedEvent, "Payment returned by the bank"],
  [supplierAdvanceEvent, "Advance paid to a supplier"],
  [subAdvanceEvent, "Advance paid to a subcontractor"],
])
  definePostingEvent(name, { module, step, label, read });
const lines = (day, state) =>
  `SELECT l.id,l.number no,l.project_id project,l.paid_paise amount FROM fin_pay_lines l JOIN fin_pay_runs r ON r.id=l.run_id
   WHERE l.company_id=?1 AND l.state IN (${state}) AND l.paid_paise>0 AND ${day} BETWEEN ?2 AND ?3 AND l.deleted_at IS NULL`;
definePostingCheck({
  module,
  label: "Payments released",
  sql: lines("r.released_on", "'PAID','RETURNED'"),
  events: [releasedEvent, supplierAdvanceEvent, subAdvanceEvent],
  figures: ["bank"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Payments returned by the bank",
  sql: lines("l.returned_on", "'RETURNED'"),
  events: [returnedEvent],
  figures: ["bank"],
  side: "DR",
});
