// The papers of Tenders that enter the books.
import { defineDocument } from "../fin/docLinks.js";
defineDocument("TDR_EMD", {
  module: "bd",
  label: "Tender deposit or fee",
  table: "tdr_emd",
  right: "bd.emd.view",
  project: (r, s) => s.find("tdr_tenders", r.tender_id)?.filed_under ?? null,
  day: (r) => r.issued_on,
  party: (s, r) =>
    r.payee ?? s.find("tdr_tenders", r.tender_id)?.client_name ?? null,
});
