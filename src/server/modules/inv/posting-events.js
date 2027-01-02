// The events of Stores that enter the books, and what Stores says it posted.
import {
  definePostingCheck,
  definePostingEvent,
} from "../fin/posting/registry.js";
import {
  itemPlace,
  partnerOf,
  partsOr,
  placed,
  total,
} from "../fin/posting/parts.js";
const module = "inv",
  step = 16;
const kinds = { PLANT: "plant", MACHINE: "fuel" };
definePostingEvent("inv.grn.posted", {
  module,
  step,
  label: "Goods received into stock",
  read({ s, row }) {
    const grn = s.find("inv_grns", row.doc_id),
      common = { partner: partnerOf(s, row.party), store: grn?.store_id };
    return {
      common,
      parts: partsOr(
        s
          .all(
            "SELECT item_id,value_paise FROM inv_grn_lines WHERE company_id=? AND grn_id=? AND value_paise>0 AND deleted_at IS NULL ORDER BY position",
            s.c,
            row.doc_id,
          )
          .map((l) => ({
            figure: "value",
            amountPaise: l.value_paise,
            ...itemPlace(s, l.item_id),
          })),
        row.amount_paise,
        { figure: "value" },
      ),
    };
  },
});
// A receipt got its order, or its rate was put right. What was used already
// changes the cost of the works that used it, the rest changes the stock.
const difference = ({ s, row, payload }) => {
  const id = (payload.linkId ?? String(payload.eventId ?? "")).replace(
      /:(out|over)$/,
      "",
    ),
    undone = String(payload.eventId ?? "").endsWith(":undone"),
    used = s
      .all(
        "SELECT wbs_code,cost_code,value_paise FROM inv_rate_effects WHERE company_id=? AND correction_id=? AND deleted_at IS NULL ORDER BY rowid",
        s.c,
        undone ? id + ":undone" : id,
      )
      .map((e) => ({
        figure: "used",
        amountPaise: e.value_paise,
        wbs: e.wbs_code,
        costCode: e.cost_code,
      }));
  return {
    common: {
      partner: partnerOf(s, row.party),
      store: s.find("inv_grns", row.doc_id)?.store_id,
    },
    parts: [
      { figure: "value", amountPaise: row.amount_paise },
      { figure: "stock", amountPaise: row.amount_paise - total(used) },
      ...used,
    ],
  };
};
definePostingEvent("inv.grn.order_linked", {
  module,
  step,
  label: "Order linked to an earlier receipt",
  read: difference,
});
definePostingEvent("inv.grn.value_replaced", {
  module,
  step,
  label: "Value of a receipt put right",
  read: difference,
});
// An issue goes to the works, to the concrete plant or to a machine.
const moved =
  (find) =>
  ({ s, row, payload }) => {
    const slip = s.find(find, row.doc_id),
      figure = kinds[payload.kind] ?? "works",
      lines = payload.lines.map((l) => ({
        amountPaise: l.amountPaise,
        ...itemPlace(s, l.itemId),
        ...placed(l),
      }));
    return {
      common: {
        store: slip?.store_id,
        machine: payload.machineId ?? null,
        ...(payload.subcontractorId && {
          partner: partnerOf(
            s,
            s.find("mdm_catalog", payload.subcontractorId)?.code,
          ),
        }),
      },
      parts: lines.flatMap((l) => [
        { ...l, figure },
        { ...l, figure: "value" },
      ]),
    };
  };
definePostingEvent("inv.issue.posted", {
  module,
  step,
  label: "Stock issued",
  read: moved("inv_issue_slips"),
});
definePostingEvent("inv.return.posted", {
  module,
  step,
  label: "Stock returned to the store",
  read: moved("inv_returns"),
});
definePostingEvent("inv.adjust.posted", {
  module,
  step,
  label: "Stock adjustment and loss",
  read({ s, row, payload }) {
    const a = s.find("inv_adjustments", row.doc_id);
    return {
      common: { store: a?.store_id },
      parts: payload.lines.map((l) => {
        const own = s.find("inv_adjustment_lines", l.id);
        return {
          figure: "value",
          // The stock leaves at its whole value; its value reduction comes back
          // with an event of its own.
          amountPaise: l.amountPaise + (l.releasePaise ?? 0),
          ...itemPlace(s, l.itemId),
          wbs: own?.wbs_code,
          costCode: own?.cost_code,
        };
      }),
    };
  },
});
const reduced = ({ s, payload }) => ({
  parts: payload.lines.map((l) => ({
    figure: "value",
    amountPaise: l.amountPaise,
    ...itemPlace(s, l.itemId),
    ...placed(l),
  })),
});
definePostingEvent("inv.value_reduction.posted", {
  module,
  step,
  label: "Value reduction of slow-moving stock",
  read: reduced,
});
definePostingEvent("inv.value_reduction.released", {
  module,
  step,
  label: "Value reduction taken back",
  read: reduced,
});
// Both projects stand in the one journal, each balanced through the clearing
// account. A supply between two GST registrations carries its tax on both sides.
definePostingEvent("inv.transfer.dispatched", {
  module,
  step,
  label: "Stock sent to another project",
  read({ s, row, payload }) {
    const from = row.project_id,
      to = payload.toProjectId,
      tax = JSON.parse(row.tax_split);
    return {
      parts: [
        ...payload.lines.flatMap((l) => {
          const place = itemPlace(s, l.itemId),
            { amountPaise } = l;
          return [
            { ...place, figure: "sent", project: from, amountPaise },
            { ...place, figure: "received", project: to, amountPaise },
          ];
        }),
        ...["igst", "cgst", "sgst"].flatMap((k) =>
          tax[k + "Paise"]
            ? [
                {
                  figure: k + "_out",
                  project: from,
                  amountPaise: tax[k + "Paise"],
                },
                {
                  figure: k + "_in",
                  project: to,
                  amountPaise: tax[k + "Paise"],
                },
              ]
            : [],
        ),
      ],
    };
  },
});
const period = "BETWEEN ?2 AND ?3 AND deleted_at IS NULL";
definePostingCheck({
  module,
  label: "Goods received into stock",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM inv_grns WHERE company_id=?1 AND posted_on ${period}`,
  events: ["inv.grn.posted", "inv.grn.order_linked", "inv.grn.value_replaced"],
  figures: ["value"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Stock issued",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM inv_issue_slips WHERE company_id=?1 AND state='POSTED' AND posted_on ${period}`,
  events: ["inv.issue.posted"],
  figures: ["value"],
  side: "CR",
});
definePostingCheck({
  module,
  label: "Stock returned to the store",
  sql: `SELECT id,reference no,project_id project,amount_paise amount FROM inv_returns WHERE company_id=?1 AND state='POSTED' AND posted_on ${period}`,
  events: ["inv.return.posted"],
  figures: ["value"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Stock adjustment and loss",
  sql: `SELECT id,reference no,project_id project,(SELECT coalesce(sum(l.value_paise),0) FROM inv_adjustment_lines l WHERE l.adjustment_id=inv_adjustments.id AND l.deleted_at IS NULL) amount
   FROM inv_adjustments WHERE company_id=?1 AND state='APPROVED' AND posted_on ${period}`,
  events: ["inv.adjust.posted"],
  figures: ["value"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Value reduction of slow-moving stock",
  sql: `SELECT id,reference no,project_id project,(SELECT coalesce(sum(l.posted_paise),0) FROM inv_value_reduction_lines l WHERE l.reduction_id=inv_value_reductions.id AND l.deleted_at IS NULL) amount
   FROM inv_value_reductions WHERE company_id=?1 AND state='APPROVED' AND posted_on ${period}`,
  events: ["inv.value_reduction.posted"],
  figures: ["value"],
  side: "DR",
});
definePostingCheck({
  module,
  label: "Stock sent to another project",
  sql: `SELECT id,reference no,project_id project,(SELECT coalesce(sum(l.value_paise),0) FROM inv_transfer_lines l WHERE l.transfer_id=inv_transfers.id AND l.deleted_at IS NULL) amount
   FROM inv_transfers WHERE company_id=?1 AND project_id<>to_project_id AND dispatched_on ${period}`,
  events: ["inv.transfer.dispatched"],
  figures: ["sent"],
  side: "CR",
});
