import { createHash } from "node:crypto";
import { reportPaper } from "../core/reportPaper.js";
import { check } from "../eng/validators.js";
import { fullDate } from "../../../shared/longDate.js";
import { getNoDues } from "./noDues.js";
// The no-dues with the answer of every department, and who approved it.
export function noDuesSheet(d, actor, id) {
  const x = getNoDues(d, { actor, params: { id } }),
    manager = x.protocol?.steps.find((s) => s.code === "PM");
  const result = {
    key: "no-dues",
    logKey: "ctr-no-dues",
    projectId: x.projectId,
    asOf: x.madeAt.slice(0, 10),
    title: "No dues " + x.reference,
    name: x.order + " · " + x.firm,
    filters: { id: x.id },
    columns: [
      { key: "department", label: "Department", width: 24 },
      { key: "covers", label: "Answers for", width: 40 },
      { key: "by", label: "Who", width: 24 },
      { key: "at", label: "Date", width: 16 },
      { key: "answer", label: "Answer", width: 16 },
      { key: "amount", type: "money", label: "Amount", width: 18 },
      { key: "note", label: "Debit note", width: 16 },
    ],
    // The Project Manager approves between Quality and Accounts.
    rows: x.rows.flatMap((l) => [
      ...(l.code === "FIN" && manager
        ? [
            {
              department: "Project Manager",
              covers: "Approves the answers",
              by: manager.by ?? manager.names?.join(", ") ?? "",
              at: manager.at ? fullDate(manager.at.slice(0, 10)) : "",
              answer: manager.state === "APPROVED" ? "Approved" : "Pending",
              amount: null,
              note: "",
            },
          ]
        : []),
      {
        department: l.label,
        covers: l.covers,
        by: l.by || l.names.join(", "),
        at: l.at ? fullDate(l.at.slice(0, 10)) : "",
        answer: l.word,
        amount: l.amountPaise,
        note: l.note?.reference ?? "",
      },
    ]),
    totals: {
      department: "Total",
      amount: x.rows.reduce((n, l) => n + (l.amountPaise || 0), 0),
    },
    notes: [
      x.word,
      ...x.rows.filter((l) => l.words).map((l) => l.label + ": " + l.words),
    ].join(" · "),
  };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function printNoDues(d, r) {
  const q = { format: "pdf", ...r.query };
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  const data = noDuesSheet(d, r.actor, r.params.id);
  return reportPaper(d, r.actor, data, { ...q, id: data.filters.id });
}
