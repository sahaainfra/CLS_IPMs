import { advanceSheet, releaseSheet } from "./financePrint.js";
import {materialSheet} from "./materialReport.js";
import { noDuesSheet } from "./noDuesPrint.js";
import { clientCompare } from "./billFigures.js";
import { today } from "../updates/store.js";
import { reportKey, sheet as abstractSheet } from "./jmsPool.js";
import { createHash } from "node:crypto";
import { dashboardReportKey } from "../../../shared/subcontractReports.js";
import { statementReportKey } from "../../../shared/subStatements.js";
import { subReports } from "../../../shared/subReports.js";
import { subReportData } from "./subReports.js";
import { paperSheet } from "./subReportFiles.js";
import { letterSheet } from "./balanceLetters.js";
import { statementSheet } from "./statements.js";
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
export const clientKey = "client-vs-subcontract";
export function clientSheet(deps, actor, q) {
  const result = clientCompare(deps, {
    actor,
    query: { ...q, offset: 0 },
    exportAll: true,
  });
  check(result.enabled, 404, "Page unavailable");
  const rows = result.rows.map((x) => ({
    ...x,
    quantity: (x.quantity / 1000).toFixed(3) + " " + x.unit,
    clientQty:
      x.clientQty == null
        ? "—"
        : (x.clientQty / 1000).toFixed(3) + " " + x.clientUnit,
    word: x.margin < 0 ? "Negative margin" : x.word,
    percent: x.marginBp == null ? "—" : (x.marginBp / 100).toFixed(2) + " %",
  }));
  const data = {
    key: clientKey,
    logKey: clientKey,
    projectId: q.projectId,
    title: "Client vs subcontract",
    asOf: today(deps),
    filters: {
      subcontractorId: q.subcontractorId || "",
      boqItemId: q.boqItemId || "",
      limit: result.limit,
      offset: result.offset,
    },
    rows,
    totals: {},
    columns: [
      "wbs",
      "party",
      "workOrder",
      "clientQty",
      "clientAmount",
      "quantity",
      "amount",
      "margin",
      "percent",
      "word",
    ].map((key, i) => ({
      key,
      label: [
        "WBS",
        "Subcontractor",
        "Work order",
        "Client qty",
        "Client value",
        "Certified qty",
        "Certified value",
        "Margin",
        "Margin %",
        "Status",
      ][i],
      width: i === 1 || i === 9 ? 28 : 16,
      ...([4, 6, 7].includes(i) && { type: "money" }),
    })),
  };
  return {
    ...data,
    digest: createHash("sha256").update(JSON.stringify(data)).digest("hex"),
  };
}
export function clientFile(d, r) {
  if (!r.query.format) return clientCompare(d, r);
  check(["xlsx", "pdf"].includes(r.query.format), 422, "Choose Excel or PDF");
  return reportPaper(d, r.actor, clientSheet(d, r.actor, r.query), r.query);
}
// The papers that print as a report, each with the sign-off of its approval.
const papers = {
  "ctr-balance-confirmation": letterSheet,
  "ctr-no-dues": noDuesSheet,
  "ctr-material-recon": materialSheet,
  "ctr-advance": advanceSheet,
  "ctr-retention-release": releaseSheet,
};
const listed = new Map(
  subReports
    .filter((r) => r.asks !== "project")
    .map((r) => [r.logKey, r]),
);
ownReport("ctr", (deps, actor, key, q) =>
  listed.has(key)
    ? listed.get(key).asks === "one"
      ? paperSheet(deps, actor, listed.get(key).key, q.id)
      : subReportData(deps, actor, listed.get(key).key, q)
    : Object.hasOwn(papers, key) ? papers[key](deps, actor, q.id) : key === statementReportKey ? statementSheet(deps, actor, q) : key === clientKey
    ? clientSheet(deps, actor, q)
    : key === reportKey
      ? abstractSheet(deps, actor, q)
      : key === dashboardReportKey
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
