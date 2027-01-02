// What a guarantee brings into the books: margin money, commission paid in advance and
// earnest money. The guarantee itself moves no money; it is the memo of the note on
// contingent liabilities (register.js).
import { moneyKinds } from "../../../../shared/finGuarantees.js";
import { definePostingCheck, definePostingEvent } from "../posting/registry.js";
const module = "fin",
  step = 23;
/** The account of our bank that the entry names, for the line of the bank. */
export const bankOf = (s, id) =>
  id
    ? s.one("SELECT b.code,a.code account FROM fin_bank_accounts b JOIN fin_accounts a ON a.id=b.account_id WHERE b.company_id=? AND b.id=?", s.c, id)
    : null;
export function read({ s, row }) {
  const m = s.find("fin_guarantee_money", row.doc_id),
    x = m && s.find("fin_guarantees", m.guarantee_id),
    bank = m && bankOf(s, m.bank_account_id),
    emd = x?.source_type === "TENDER" ? s.find("tdr_emd", x.source_id) : null,
    name = emd?.payee ?? x?.party_name,
    party = name && s.one("SELECT code,name FROM mdm_catalog WHERE company_id=? AND page='partners' AND (code=? OR name=?) AND deleted_at IS NULL ORDER BY state='APPROVED' DESC LIMIT 1", s.c, x?.party_code ?? name, name);
  return {
    common: {
      // Earnest money of a bid belongs to the head office.
      ...(x?.place === "HO" && { project: null }),
      partner: party ? { code: party.code, name: party.name } : null,
      reference: bank?.code ?? x?.number ?? null,
    },
    parts: [{ figure: "amount", amountPaise: row.amount_paise, accounts: { BANK: bank?.account ?? null } }],
  };
}
for (const { event, label } of Object.values(moneyKinds)) definePostingEvent("fin.guarantee." + event, { module, step, label, read });
definePostingCheck({
  module,
  label: "Margin money, commission and EMD",
  sql: `SELECT m.id,m.reference no,m.project_id project,m.amount_paise amount FROM fin_guarantee_money m JOIN fin_guarantees g ON g.id=m.guarantee_id
   WHERE m.company_id=?1 AND m.state='APPROVED' AND (g.source_type<>'TENDER' OR m.kind NOT LIKE 'EMD%') AND m.on_day BETWEEN ?2 AND ?3 AND m.deleted_at IS NULL`,
  events: Object.values(moneyKinds).map((k) => "fin.guarantee." + k.event),
  figures: ["amount"],
  side: "DR",
});
