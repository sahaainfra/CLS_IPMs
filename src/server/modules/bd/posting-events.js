// The events of tenders that enter the books. The cost of a bid belongs to the
// head office until the tender is won.
import {
  awaitPostingEvent,
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { partnerOf } from "../fin/posting/parts.js";
import { read as readEntry } from "../fin/guarantees/posting-events.js";
const module = "bd",
  step = 10,
  read = ({ s, row }) => ({
    common: {
      costCode: row.cost_code,
      department: "Tendering",
      partner: partnerOf(s, row.party),
    },
    parts: [{ figure: "value", amountPaise: row.amount_paise }],
  });
for (const [name, label] of [
  ["tender_fee_paid", "Tender fee paid"],
  ["emd_paid", "Earnest money paid"],
])
  definePostingEvent("bd.post." + name, { module, step, label, read });
const memo =
  "A guarantee moves no money. It stands in the register of guarantees";
definePostingEvent("bd.post.bg_issued", {
  module,
  step,
  label: "Bank guarantee given for a tender",
  memo,
});
definePostingEvent("bd.post.bg_released", {
  module,
  step,
  label: "Bank guarantee of a tender returned",
  memo,
});
// What became of the earnest money. Accounts enters it in the register of guarantees
// (ERP-171); a paper of Tenders itself (ERP-370) gives its figure as "amount" too.
const readEnd = (x) =>
  x.row.doc_type === "FIN_GUARANTEE_MONEY"
    ? readEntry(x)
    : {
        common: { partner: partnerOf(x.s, x.row.party) },
        parts: [{ figure: "amount", amountPaise: x.row.amount_paise, accounts: {} }],
      };
for (const [name, label] of [
  ["emd_refunded", "Earnest money refunded"],
  ["emd_forfeited", "Earnest money forfeited"],
  ["emd_to_security", "Earnest money kept as security deposit"],
])
  definePostingEvent("bd.post." + name, { module, step, label, read: readEnd });
awaitPostingEvent("bd.post.bid_cost", {
  module,
  step,
  label: "Cost of a bid",
  act: "Tendering enters it on the tender",
});
definePostingCheck({
  module,
  label: "Tender fees and earnest money paid",
  sql: `SELECT e.id,e.reference no,t.filed_under project,e.amount_paise amount FROM tdr_emd e JOIN tdr_tenders t ON t.id=e.tender_id WHERE e.company_id=?1
   AND e.form<>'BANK_GUARANTEE' AND e.issued_on BETWEEN ?2 AND ?3 AND e.deleted_at IS NULL`,
  events: ["bd.post.tender_fee_paid", "bd.post.emd_paid"],
  figures: ["value"],
  side: "DR",
});
