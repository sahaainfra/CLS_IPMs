// The papers of Accounts itself: the journals, and the older receipts and
// payments of the project ledger.
import { defineDocument, defineLinks } from "./docLinks.js";
import { clientOf } from "./docParts.js";
import { postingsView } from "../../../shared/finPostings.js";
export const journalType = "FIN_JOURNAL";
defineDocument(journalType, {
  module: "fin",
  label: "Journal",
  table: "fin_journals",
  right: postingsView,
  no: (r) => r.number,
  day: (r) => r.posting_date,
  amount: (r) => r.debit_paise,
});
defineDocument("RECEIPT", {
  module: "fin",
  label: "Receipt in the ledger",
  table: "fin_receipts",
  right: "fin.receipt.view",
  day: (r) => r.posted_on,
  party: clientOf,
});
defineDocument("PAYMENT", {
  module: "fin",
  label: "Payment in the ledger",
  table: "fin_payments",
  right: "fin.payment.view",
  day: (r) => r.posted_on,
});
defineDocument("BUD_POLICY", {
  module: "bud",
  label: "Overhead allocation",
  table: "bud_documents",
  where: "kind='RUN'",
  right: "bud.budget.view",
  amount: () => null,
});
// The posting engine writes the journal; its paper is on it.
defineLinks(
  "fin_journals",
  `SELECT j.id source_id,j.project_id,'JOURNAL' kind,j.source_type from_type,j.source_id from_id,'FIN_JOURNAL' to_type,j.id to_id,j.debit_paise amount_paise
   FROM fin_journals j WHERE j.company_id=?1 AND (?2 IS NULL OR j.id=?2) AND j.source_type<>'FIN_JOURNAL'`,
);
