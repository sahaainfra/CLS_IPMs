import { createHash } from "node:crypto";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { materialScope, view } from "./materialIssues.js";
import { detail } from "./materialRecons.js";
import { materialType } from "../../../shared/subcontracts.js";
export function materialSheet(d, a, id) {
  const g = materialScope(d, a, id, view, true),
    b = detail(g);
  const fields = [
    "issued",
    "good",
    "net",
    "allowed",
    "inHand",
    "pending",
    "excess",
    "saving",
  ];
  const result = {
    key: "material-recon",
    logKey: "ctr-material-recon",
    projectId: b.projectId,
    asOf: g.day,
    from: b.from,
    to: b.to,
    title: "Material reconciliation " + b.reference,
    name: b.order + " · " + b.firm,
    filters: { id: b.id },
    ...(b.protocol?.instanceId && {
      single: { docType: materialType, docId: b.id },
    }),
    columns: [
      { key: "name", label: "Item / unit", width: 28 },
      ...fields.map((key, i) => ({
        key,
        label: [
          "Issued",
          "Good",
          "Net",
          "Allowed",
          "In hand",
          "Pending",
          "Excess",
          "Saving",
        ][i],
        width: 11,
      })),
      { key: "unitRate", type: "money", label: "Rate", width: 16 },
      { key: "recovery", type: "money", label: "Recovery", width: 18 },
    ],
    rows: b.rows.map((l) => ({
      name: l.name + " · " + l.unit,
      ...Object.fromEntries(fields.map((k) => [k, (l[k] / 1000).toFixed(3)])),
      unitRate: l.unitRate,
      recovery: l.recovery,
    })),
    totals: { name: "To recover", recovery: b.amount },
    notes: [
      b.state,
      b.remark,
      ...new Set(b.issues.map((i) => i.reference)),
      ...b.rows
        .filter((l) => l.replaceQty)
        .map(
          (l) =>
            l.name +
            " replacement: " +
            (l.replaceQty / 1000).toFixed(3) +
            " " +
            l.unit +
            " at INR " +
            (l.replacementRate / 100).toFixed(2),
        ),
    ]
      .filter(Boolean)
      .join(" · "),
  };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function materialPrint(d, r) {
  check(["pdf", "xlsx"].includes(r.query.format), 422, "Choose Excel or PDF");
  return reportPaper(d, r.actor, materialSheet(d, r.actor, r.params.id), {
    ...r.query,
    id: r.params.id,
  });
}
