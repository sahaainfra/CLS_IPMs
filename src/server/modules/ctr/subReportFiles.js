import { createHash, randomUUID } from "node:crypto";
import { fullDate } from "../../../shared/longDate.js";
import {
  measurementType,
  moneyView,
  subBillType,
  workComparisonType,
} from "../../../shared/subcontracts.js";
import { can } from "../../platform/authz/index.js";
import { workflow } from "../../platform/workflow/service.js";
import { reportPaper } from "../core/reportPaper.js";
import { reports } from "../core/reports.js";
import { check, valid } from "../eng/validators.js";
import { comparisonPdf, oneComparison } from "../proc/comparisons.js";
import { store, today } from "../updates/store.js";
import { clientSheet } from "./dashboardReport.js";
import { sheet as abstractSheet } from "./jmsPool.js";
import { measurementSheet } from "./jmsPrint.js";
import { reviewedSheet } from "./jmsReview.js";
import { billPrint } from "./subBillPrint.js";
import { detail as billDetail, scope as billScope } from "./subBills.js";
import { chosen, subReportData } from "./subReports.js";
import { orderPaper } from "./workIssue.js";
import { readOrder } from "./workOrders.js";
// A subcontract report as a file of the print kit. With `view=pages` it is the
// preview, and the download log stays as it was. A comparison, an order, a
// sheet and a bill have a paper of their own.
const text = (key, label, width = 18) => ({ key, label, width, type: "text" }),
  money = (key, label, width = 16) => ({ key, label, width, type: "money" });
const quantity = (milli, unit = "") =>
  milli == null ? "" : ((milli / 1000).toFixed(3) + " " + unit).trim();
const tables = {
  "work-comparison": {
    table: "proc_comparisons",
    title: "Work comparison",
    pdf: comparisonPdf,
    data(deps, actor, id) {
      const d = oneComparison(deps, actor, id);
      return {
        name: d.reference,
        project: d.projectId,
        docType: workComparisonType,
        columns: [
          text("item", "Item", 34),
          text("quantity", "Quantity"),
          text("firm", "Subcontractor", 26),
          money("rate", "Rate"),
          money("budget", "Budget rate"),
          text("rank", "Rank", 12),
        ],
        rows: d.lines.flatMap((l) =>
          l.offers.map((o, i) => ({
            item: l.description,
            quantity: quantity(l.quantityMilli, l.unit),
            firm: d.vendors[i].name,
            rate: o.ratePaise,
            budget: l.budgetRatePaise,
            rank: o.rank ? String(o.rank) : "Not quoted",
          })),
        ),
        totals: { item: d.lines.length + " items" },
        notes: d.chosen ? "Chosen: " + d.chosen : "",
      };
    },
  },
  "work-order-print": {
    table: "ctr_work_orders",
    title: "Work order",
    pdf: orderPaper,
    data(deps, actor, id) {
      const d = readOrder(deps, actor, id);
      return {
        name: d.reference + " · " + d.subcontractor,
        project: d.projectId,
        docType: d.docType,
        columns: [
          text("item", "Item", 40),
          text("wbs", "WBS", 16),
          text("quantity", "Quantity"),
          money("rate", "Rate"),
          money("amount", "Amount"),
          money("certified", "Certified"),
          money("open", "Open value"),
        ],
        rows: d.items.map((i) => ({
          item: i.description,
          wbs: i.wbsCode,
          quantity: quantity(i.quantityMilli, i.unit),
          rate: i.ratePaise,
          amount: i.amountPaise,
          certified: i.certifiedPaise,
          open: i.openPaise,
        })),
        totals: {
          item: d.items.length + " items",
          amount: d.amountPaise,
          certified: d.certifiedPaise,
          open: d.openPaise,
        },
        notes: [
          d.supply,
          d.startsOn &&
            fullDate(d.startsOn) + " to " + (d.endsOn && fullDate(d.endsOn)),
          d.terms.retentionBp && "Retention " + d.terms.retentionBp / 100 + " %",
          d.terms.paymentDays && "Payment in " + d.terms.paymentDays + " days",
          d.freeIssue.length &&
            "Free issue: " + d.freeIssue.map((m) => m.name).join(", "),
        ]
          .filter(Boolean)
          .join(". "),
      };
    },
  },
  "measurement-sheet": {
    table: "ctr_measurements",
    title: "Measurement sheet",
    logged: true,
    pdf: (deps, actor, id, query) =>
      measurementSheet(deps, { actor, params: { id }, query }),
    data(deps, actor, id) {
      const d = reviewedSheet(deps, actor, id);
      return {
        name: d.reference + " · " + d.name,
        project: d.project_id,
        docType: measurementType,
        columns: [
          text("item", "Item", 42),
          text("place", "Place", 26),
          text("wbs", "WBS", 16),
          text("quantity", "Quantity"),
          money("rate", "Rate"),
          money("amount", "Amount"),
        ],
        rows: d.lines.map((l) => ({
          item: l.description,
          place: l.location || d.location,
          wbs: l.wbs_code,
          quantity: quantity(l.quantity_milli, l.unit),
          rate: l.rate_paise,
          amount: l.correction_of ? -l.amount_paise : l.amount_paise,
        })),
        totals: { item: d.lines.length + " items", amount: d.amount_paise },
        notes: [
          d.order_no,
          fullDate(d.measured_from) + " to " + fullDate(d.measured_to),
          d.signed_by && "Signed by " + d.signed_by,
          d.files.filter((f) => f.photo).length + " photos kept in the ERP",
        ]
          .filter(Boolean)
          .join(". "),
      };
    },
  },
  "ra-bill-print": {
    table: "ctr_bills",
    title: "RA bill",
    logged: true,
    pdf: (deps, actor, id, query) =>
      billPrint(deps, { actor, params: { id }, query }),
    data(deps, actor, id) {
      const d = billDetail(billScope(deps, actor, id)),
        f = d.figures,
        line = (item, previous, amount, cumulative, more = {}) => ({
          item,
          quantity: "",
          rate: null,
          previous,
          amount,
          cumulative,
          ...more,
        });
      return {
        name: d.reference + " · " + d.party,
        project: d.projectId,
        docType: subBillType,
        columns: [
          text("item", "Item", 42),
          text("quantity", "Quantity"),
          money("rate", "Rate"),
          money("previous", "Up to the last bill"),
          money("amount", "This bill"),
          money("cumulative", "Up to date"),
        ],
        rows: [
          ...f.items.map((i) =>
            line(
              i.description,
              i.previousAmount,
              i.amount,
              i.cumulativeAmount,
              { quantity: quantity(i.quantity, i.unit), rate: i.rate },
            ),
          ),
          line("Gross", f.previousGross, f.gross, f.cumulativeGross),
          line("GST", null, f.gst, null),
          ...f.rows
            .filter((r) => r.kind === "DEDUCT")
            .map((r) =>
              line("Less " + r.name, r.previous, -r.amount, r.cumulative),
            ),
        ],
        totals: { item: "Net payable", amount: f.net },
        notes: [
          d.order,
          "RA " + d.running,
          fullDate(d.day),
          d.due && "Due on " + fullDate(d.due),
          d.hold && "On hold: " + d.hold,
          d.posting,
        ]
          .filter(Boolean)
          .join(". "),
      };
    },
  },
};
// One document as a sheet, with the names of its own approval.
export function paperSheet(deps, actor, key, id) {
  const { title } = tables[key],
    d = tables[key].data(deps, actor, id),
    values = can(actor, moneyView, { projectId: d.project }),
    kept = d.columns.filter((c) => values || c.type !== "money"),
    keep = (row) =>
      Object.fromEntries(
        kept
          .filter((c) => row[c.key] !== undefined)
          .map((c) => [c.key, row[c.key]]),
      ),
    // A paper that nobody has sent for approval yet has no names.
    asked = workflow(deps).protocol(actor, {
      docType: d.docType,
      docId: id,
    }).instanceId;
  const result = {
    projectId: d.project,
    name: d.name,
    columns: kept,
    rows: d.rows.map(keep),
    totals: keep(d.totals),
    notes: d.notes,
    single: asked ? { docType: d.docType, docId: id } : null,
  };
  return {
    key,
    logKey: logKeys[key],
    title,
    asOf: today(deps),
    filters: { id },
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
const logKeys = {
  "work-comparison": "ctr-work-comparison",
  "work-order-print": "ctr-work-order",
  "measurement-sheet": "ctr-measurement-sheet",
  "ra-bill-print": "ctr-ra-bill-print",
};
const whole = { "measurement-abstract": abstractSheet, "client-vs-subcontract": clientSheet };
export async function subReportFile(deps, actor, key, q = {}) {
  // Whoever may not run reports is told so before anything is read.
  const { report, codes } = chosen(deps, actor, key, q);
  check(["xlsx", "pdf"].includes(q.format), 422, "Choose Excel or PDF");
  if (report.asks === "project") {
    check(q.projectId && q.projectId !== "all", 422, "Choose a project");
    return reportPaper(deps, actor, whole[key](deps, actor, q), q);
  }
  if (report.asks !== "one")
    // The box at the top of a paper is narrow. A long key is shorter there.
    return reportPaper(
      deps,
      actor,
      subReportData(deps, actor, key, q),
      q,
      {
        "subcontractor-performance": "sub-performance",
        "payments-due-and-holds": "payments-and-holds",
      }[key],
    );
  check(valid(q.id), 422, "Choose one document");
  const { table, pdf, logged } = tables[key],
    // The person may write its number.
    paper = store(deps, actor).one(
      `SELECT id,reference,project_id FROM ${table} WHERE company_id=? AND (id=? OR reference=?) AND deleted_at IS NULL`,
      actor.companyId,
      q.id,
      q.id,
    );
  check(paper, 404, "Record unavailable");
  check(codes.includes(paper.project_id), 403, "Report access denied");
  if (q.format === "xlsx")
    return reportPaper(
      deps,
      actor,
      paperSheet(deps, actor, key, paper.id),
      { ...q, id: paper.id },
    );
  const file = await pdf(deps, actor, paper.id, q);
  if (logged && q.view !== "pages") {
    const x = paperSheet(deps, actor, key, paper.id);
    reports(deps, actor).create(
      {
        reportKey: x.logKey,
        projectId: x.projectId,
        period: fullDate(x.asOf),
        filters: { digest: x.digest, id: paper.id },
        fileName: [x.logKey, x.asOf, x.projectId].join("-") + ".pdf",
        rowCount: x.rows.length,
        ...x.single,
      },
      randomUUID(),
    );
  }
  return file;
}
