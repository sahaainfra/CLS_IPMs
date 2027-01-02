// The events of GST: how the month, its challans and the decisions about a credit
// enter the books. Every line carries the registration.
import {
  commonEvent,
  movedEvent,
  tdsEvent,
} from "./gst/moves.js";
import { confirmedEvent, monthParts, paidEvent } from "./gst/months.js";
import { heads } from "../../../shared/gstLedgers.js";
import { definePostingCheck, definePostingEvent } from "./posting/registry.js";
const module = "fin",
  step = 23,
  // The tax of a registration belongs to the company and to no project.
  common = (gstin, more) => ({ project: null, gstin, ...more });
const moved = (sign, byHead = true) => ({ s, row }) => {
  const m = s.find("fin_gst_moves", row.doc_id),
    way = sign ?? (m.kind === "RECLAIMED" ? -1 : 1);
  return {
    common: common(m.gstin, {
      partner: m.partner_name && { code: m.partner_code, name: m.partner_name },
      reference: m.source_no,
    }),
    parts: [
      ...(byHead ? heads : []).map((h) => ({ figure: h, amountPaise: way * m[h + "_paise"] })),
      { figure: "value", amountPaise: way * heads.reduce((n, h) => n + m[h + "_paise"], 0) },
    ],
  };
};
definePostingEvent(movedEvent, {
  module,
  step,
  label: "GST credit given back or claimed again",
  read: moved(),
});
definePostingEvent(commonEvent, {
  module,
  step,
  label: "Common GST credit given back",
  read: moved(1),
});
definePostingEvent(tdsEvent, {
  module,
  step,
  label: "GST cut by a client in the cash ledger",
  // The client is owed nothing by head: one amount leaves what it cut.
  read: moved(1, false),
});
definePostingEvent(confirmedEvent, {
  module,
  step,
  label: "GST of the month confirmed",
  read({ s, row }) {
    const m = s.find("fin_gst_months", row.doc_id);
    return { common: common(m.gstin), parts: monthParts(JSON.parse(m.figures)) };
  },
});
definePostingEvent(paidEvent, {
  module,
  step,
  label: "GST challan paid",
  read({ s, row }) {
    const c = s.find("fin_gst_challans", row.doc_id),
      { tax, reverse } = JSON.parse(c.heads),
      bank = s.one(
        "SELECT a.code FROM fin_bank_accounts b JOIN fin_accounts a ON a.id=b.account_id WHERE b.company_id=? AND b.id=?",
        s.c,
        c.bank_account_id,
      );
    return {
      common: common(c.gstin, { reference: c.cin }),
      parts: [
        ...heads.map((h) => ({ figure: h, amountPaise: tax[h] })),
        { figure: "reverse", amountPaise: heads.reduce((n, h) => n + reverse[h], 0) },
        { figure: "interest", amountPaise: c.interest_paise },
        { figure: "bank", amountPaise: c.total_paise, accounts: { BANK: bank?.code ?? null } },
      ],
    };
  },
});
definePostingCheck({
  module,
  label: "GST challan paid",
  sql: `SELECT id,number no,project_id project,total_paise amount FROM fin_gst_challans WHERE company_id=?1 AND state='PAID' AND paid_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: [paidEvent],
  figures: ["bank"],
  side: "CR",
});
