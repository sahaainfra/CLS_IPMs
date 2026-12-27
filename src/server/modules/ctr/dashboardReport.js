import { reportKey, sheet as abstractSheet } from "./jmsPool.js";
import { createHash } from "node:crypto";
import { dashboardReportKey } from "../../../shared/subcontractReports.js";
import { check } from "../eng/validators.js";
import { ownReport } from "../core/ownedReports.js";
import { reportPaper } from "../core/reportPaper.js";
import { comparisonReport } from "./budgetComparison.js";
import { dashboard } from "./dashboard.js";

function sheet(deps, actor, { projectId, subcontractorId }) {
  check(projectId && projectId !== "all", 422, "Choose a project");
  const {
    rows: [r],
  } = dashboard(deps, actor, subcontractorId, { projectId });
  check(r.balances, 403, "Report access denied");
  const b = r.balances;
  const rows = [
    ["Live work orders", b.value, String(r.orders.length)],
    ["Measured", b.measured],
    ["Billed", b.billed],
    ["Measured not billed", b.unbilled],
    ["Paid", null, "Not posted yet (Step 23)"],
    ["Retention held", b.retention],
    ["Security held", b.security],
    ["Advance given", b.given],
    ["Advance recovered", b.recovered],
    ["Advance left", b.left],
    ["Approved debit notes", b.approvedNotes],
    ["Disputed debit notes", b.disputedNotes],
    ["Material pending", b.materialPending],
    ["Material recovered", b.materialRecovered],
    ["On hold", b.held, r.firm.hold || ""],
    ...r.orders.map((o) => [
      o.reference,
      o.value,
      o.pace + " · " + (o.certified ?? "—") + "% certified",
    ]),
    ...r.ratings.map((x) => [x.period, null, x.score + " · " + x.band]),
  ].map(([label, value, detail = ""]) => ({ label, value, detail }));
  const result = {
    key: "sub-dashboard",
    logKey: dashboardReportKey,
    projectId,
    asOf: r.day,
    title: "Subcontractor dashboard",
    name: r.firm.name,
    filters: { subcontractorId },
    columns: [
      { key: "label", label: "Item", width: 28 },
      { key: "value", label: "Amount", type: "money", width: 22 },
      { key: "detail", label: "Detail", width: 48 },
    ],
    rows,
    totals: { label: "Net payable now", value: b.payable },
    notes: r.firm.reference + " · " + r.firm.trades.join(", "),
  };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
ownReport("ctr", (deps, actor, key, q) =>
  key===reportKey?abstractSheet(deps,actor,q):key === dashboardReportKey
    ? sheet(deps, actor, q)
    : comparisonReport(deps, actor, q),
);
export async function dashboardFile(deps, actor, id, q) {
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(
    deps,
    actor,
    sheet(deps, actor, { projectId: q.projectId, subcontractorId: id }),
    q,
  );
}
