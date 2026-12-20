import { reportDocument } from "../../../platform/print/reportDocument.js";
import { runHistory } from "../api.js";
import { paySignOff } from "./paySignOff.js";
export function rupees(columns, row) {
  return Object.fromEntries(
    columns.map(({ key, type }) => [
      key,
      type === "money" && row[key] != null ? row[key] / 100 : row[key],
    ]),
  );
}
export async function payReport(data, actor, query) {
  if (data.masked) throw Error("You can't see salaries");
  const { columns, rows, from, to, docType, docId } = data;
  const history = docId ? await runHistory(docType, docId) : null;
  const report = reportDocument({
    ...data,
    chain: "payroll",
    key: "pay-" + data.key,
    kind: data.key === "payslips" && rows.length === 1 ? "slip" : "register",
    notes: data.notes || "",
    user: { name: actor.name, designation: actor.designation },
    period: from + " – " + to,
    query,
    filters: "Amounts in ₹",
    rows: rows.map((row) => rupees(columns, row)),
    totals: rupees(columns, data.totals),
  });
  report.signOff = paySignOff(report, history);
  return report;
}
