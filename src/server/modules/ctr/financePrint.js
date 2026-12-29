import { createHash } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import { cash } from "../../../shared/rupees.js";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { getPaper, rtr, sad } from "./financePapers.js";
// An advance and a retention release on paper: the order it stands on, the
// amount, what covers it, and who generated, checked and approved it.
const kinds = {
  MOBILISATION: "Mobilisation advance",
  MACHINERY: "Machinery advance",
  MATERIAL: "Material advance",
  RETENTION: "Retention",
  SECURITY: "Security deposit",
};
const states = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  CANCELLED: "Cancelled",
};
const yes = (is) => (is ? "Yes" : "No");
function rowsOf(k, x) {
  const { order: o, checklist: c } = x,
    held = x.guarantees.find((b) => b.id === x.guaranteeId),
    rows = [
      ["Work order", o.reference],
      ["Subcontractor", o.party],
      ["Kind", kinds[x.kind] ?? x.kind],
      ["Amount", cash(x.amount)],
      ["Reason", x.reason],
    ];
  if (k === sad)
    rows.push(
      ["Allowed by the work order", cash(c.limit)],
      ["Recovery from each bill", c.rate / 100 + " %"],
    );
  else
    rows.push(
      ["For", c.part],
      ["Held", cash(c.held)],
      ["Released before", cash(c.released)],
      ["Due on", c.due && fullDate(c.due)],
      ["Quality reports open", yes(c.ncr)],
      ["Recovery pending", yes(c.recovery)],
      ...(c.noDues?.needed
        ? [
            [
              "No dues",
              c.noDues.reference
                ? c.noDues.reference +
                  " · " +
                  (c.noDues.approved ? "Approved" : "Not approved")
                : "Not made",
            ],
          ]
        : []),
    );
  if (k === sad || held)
    rows.push([
      "Guarantee",
      held
        ? [
            held.bank,
            held.number,
            cash(held.amount),
            "valid to " + fullDate(held.validTo),
          ].join(" · ")
        : "No guarantee",
    ]);
  return rows
    .filter(([, value]) => value)
    .map(([name, value]) => ({ name, value }));
}
function sheet(k, key, title) {
  return (deps, actor, id) => {
    const x = getPaper(k)(deps, { actor, params: { id } }),
      result = {
        key,
        logKey: "ctr-" + key,
        projectId: x.projectId,
        asOf: x.approved ?? x.madeAt.slice(0, 10),
        title: title + " " + x.reference,
        name: x.order.reference,
        filters: { id: x.id },
        ...(x.protocol?.instanceId && {
          single: { docType: k.type, docId: x.id },
        }),
        columns: [
          { key: "name", label: "Particular", width: 34 },
          { key: "value", label: "Details", width: 70 },
        ],
        rows: rowsOf(k, x),
        totals: {},
        notes: [
          states[x.state] ?? x.state,
          x.remark && "Remark: " + x.remark,
          x.protocol?.blocked,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    return {
      ...result,
      digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
    };
  };
}
export const advanceSheet = sheet(sad, "advance", "Subcontract advance"),
  releaseSheet = sheet(rtr, "retention-release", "Retention release");
const print = (make) => (d, r) => {
  const q = { format: "pdf", ...r.query };
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  const data = make(d, r.actor, r.params.id);
  return reportPaper(d, r.actor, data, { ...q, id: data.filters.id });
};
export const printAdvance = print(advanceSheet),
  printRelease = print(releaseSheet);
