// The events of Subcontracts that enter the books. A bill sends one event for
// each of its steps; together they make the one journal of the bill.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import { byPlace } from "../fin/gst/setOff.js";
import { partsOr, placed, subcontractor, total } from "../fin/posting/parts.js";
const module = "ctr",
  step = 17,
  bill = "ctr.bill";
const common = (s, payload) => ({
  partner: subcontractor(s, payload.subcontractorId),
  reference:
    (payload.workOrderId &&
      s.find("ctr_work_orders", payload.workOrderId)?.reference) ??
    null,
});
const whole = (payload) => ({
  wbs: payload.wbsCode ?? null,
  costCode: payload.costCode ?? null,
  budgetLine: payload.budgetLineId ?? null,
});
const places = (payload, figure) =>
  (payload.lines ?? []).map((l) => ({
    figure,
    amountPaise: l.amountPaise,
    ...placed(l),
  }));
// The work of the bill by WBS and cost code. The price variation of the bill has
// its own event, so it is not in this one.
const work = ({ s, payload }) => {
  const parts = places(payload, "works"),
    { cgst, sgst, igst, rcm } = payload.taxSplit;
  return {
    common: common(s, payload),
    parts: [
      ...parts,
      { figure: "value", amountPaise: total(parts) },
      { figure: "cgst", amountPaise: cgst },
      { figure: "sgst", amountPaise: sgst },
      { figure: "igst", amountPaise: igst },
      { figure: "gst", amountPaise: cgst + sgst + igst },
      { figure: "reverse", amountPaise: rcm },
    ],
  };
};
// A recovery that brings a cost back names the works it goes back to; what is
// above that cost is an income.
const recovery = ({ s, row, payload }) => {
  const cost = payload.atCost ?? 0,
    tax = payload.recoveryTaxPaise ?? 0,
    heads = byPlace(tax, payload.interstate);
  return {
    common: common(s, payload),
    parts: [
      { figure: "value", amountPaise: row.amount_paise },
      ...partsOr(places(payload, "cost"), cost, {
        figure: "cost",
        ...whole(payload),
      }),
      { figure: "above", amountPaise: row.amount_paise - cost - tax },
      // The GST of a recovery is owed to the tax office and is no income.
      ...Object.entries(heads).map(([figure, amountPaise]) => ({ figure, amountPaise })),
    ],
  };
};
const simple = ({ s, row, payload }) => ({
  common: common(s, payload),
  parts: [
    { figure: "value", amountPaise: row.amount_paise, ...whole(payload) },
  ],
});
const variation = ({ s, row, payload }) => {
  const own = JSON.parse(s.find("ctr_bills", row.doc_id)?.bill_json ?? "{}"),
    parts = (own.variation?.rows ?? []).map((r) => {
      const i = own.items.find((x) => x.id === r.itemId);
      return {
        figure: "works",
        amountPaise: r.paidPaise,
        wbs: i?.wbs,
        costCode: i?.costCode,
        budgetLine: i?.budgetLine,
      };
    });
  return {
    common: common(s, payload),
    parts: [
      ...partsOr(parts, row.amount_paise, {
        figure: "works",
        ...whole(payload),
      }),
      { figure: "value", amountPaise: row.amount_paise },
    ],
  };
};
for (const [name, label, read, more] of [
  ["bill_approved", "Subcontractor bill approved", work],
  ["final_bill", "Final bill of a subcontractor approved", work],
  ["price_variation", "Price variation of a subcontractor", variation],
  ["retention_held", "Retention held from a subcontractor", simple],
  [
    "security_deposit_held",
    "Security deposit held from a subcontractor",
    simple,
  ],
  ["advance_recovered", "Advance recovered from a subcontractor", simple],
  ["tds_deducted", "TDS deducted from a subcontractor", simple],
  ["labour_cess", "Labour cess deducted from a subcontractor", simple],
  ["material_recovered", "Free-issue excess recovered", recovery],
  ["material_on_charge", "Material on charge recovered", recovery],
  ["debit_note", "Debit note recovered", recovery],
  ["wages_on_behalf", "Wages paid for a subcontractor", simple],
  ["other_recovery", "Other recovery from a subcontractor", simple],
  [
    "net_payable",
    "Net of a subcontractor bill",
    undefined,
    { memo: "It is what the other lines of the bill leave to pay" },
  ],
])
  definePostingEvent("ctr.post." + name, {
    module,
    step,
    label,
    group: bill,
    ...(read && { read }),
    ...more,
  });
for (const [name, label] of [
  ["retention_released", "Retention of a subcontractor released"],
  ["security_deposit_released", "Security deposit of a subcontractor released"],
])
  definePostingEvent("ctr.post." + name, { module, step, label, read: simple });
// The advance that Accounts pays: fin/payment-events.js.
definePostingCheck({
  module,
  label: "Subcontractor bills approved",
  sql: `SELECT id,reference no,project_id project,gross_paise amount FROM ctr_bills WHERE company_id=?1 AND state='APPROVED' AND bill_json IS NOT NULL
   AND approved_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: [
    "ctr.post.bill_approved",
    "ctr.post.final_bill",
    "ctr.post.price_variation",
  ],
  figures: ["works"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Retention and security deposit released",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM ctr_retention_releases WHERE company_id=?1 AND state='APPROVED'
   AND approved_on BETWEEN ?2 AND ?3 AND deleted_at IS NULL`,
  events: ["ctr.post.retention_released", "ctr.post.security_deposit_released"],
  figures: ["value"],
  side: "DR",
});
