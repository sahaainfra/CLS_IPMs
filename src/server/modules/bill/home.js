// What waits for a person in client billing: on the Home page, in My work and in
// My day. The dashboards are in dashboard.js and qsDashboard.js.
import {
  billCheck,
  billPrepare,
  billsPath,
  billSubmit,
  certificationAccept,
  certificationFlag,
  certificationRecord,
  deductionDecide,
  deductionsPath,
  guaranteeFlag,
  homeView,
  measureCreate,
  measurePath,
  receiptRecord,
  trackerPath,
} from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import { billPageBuilt } from "../../../shared/billPages.js";
import { qsFlag, qsPath, qsView } from "../../../shared/billHome.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { registerProfileSection } from "../updates/profile.js";
import { deviationFlag } from "../../../shared/billDeviation.js";
import { variationNeeds } from "./deviationNeeds.js";
import { offset, store, today } from "../updates/store.js";
import { alertLevel, certNewPath, receiptsPath } from "../../../shared/billCert.js";
import { invoiceCreate, invoiceFlag, invoicesPath } from "../../../shared/billInvoice.js";
import { daysAfter, dueSteps } from "./followups.js";
import { guaranteeNeeds } from "./guaranteeNeeds.js";
import { openBills } from "./receipts.js";
import { flagOn } from "./service.js";
const words = {
  CERTIFIED: "Certification expected",
  PAID: "Payment due",
  CHECKED: "The client checks the measurements",
  RECOMMENDED: "Recommendation expected",
};
const alertWords = { 0: "Due today", 7: "7 days late", 15: "15 days late", 30: "30 days late" };
// Until its page is built, a row opens the money page of the project (Step 11).
export const link = (path, projectId, id) =>
  billPageBuilt(path)
    ? path + "?" + new URLSearchParams({ project: projectId, id })
    : "/proj/money?" + new URLSearchParams({ project: projectId });
const scopeOf = (deps, actor, projectId) => ({
  deps,
  actor,
  s: store(deps, actor),
  projectId,
  day: today(deps),
});
export function billNeeds(deps, actor, projectId) {
  const has = (right) => can(actor, right, { projectId });
  if (!flagOn(deps, actor, certificationFlag)) return [];
  const g = scopeOf(deps, actor, projectId),
    needs = [],
    need = (d, title, detail, due, path, tab = "") =>
      needs.push({
        id: "bill-" + title.toLowerCase().replaceAll(" ", "-") + "-" + d.id,
        project: projectId,
        module: "bill",
        kind: "task",
        title: d.reference + " · " + title,
        detail,
        due,
        since: d.updated_at ?? d.submittedOn ?? null,
        updatedAt: d.updated_at ?? d.submittedOn ?? null,
        link: link(path, projectId, d.id) + tab,
      }),
    list = (sql, ...args) => g.s.all(sql, g.s.c, projectId, ...args);
  if (has(measureCreate))
    for (const e of list(
      "SELECT id,reference,description,updated_at FROM bill_mb_entries WHERE company_id=? AND project_id=? AND state='DRAFT' AND created_by=? AND deleted_at IS NULL ORDER BY updated_at LIMIT 50",
      actor.userId,
    ))
      need(e, "Measurement to finish", e.description, null, measurePath);
  if (has(billPrepare))
    for (const b of list(
      "SELECT id,reference,sent_back,updated_at FROM bill_bills WHERE company_id=? AND project_id=? AND state='DRAFT' AND deleted_at IS NULL ORDER BY updated_at LIMIT 50",
    ))
      need(b, b.sent_back ? "The bill was sent back" : "Bill to prepare", b.sent_back ?? "", null, billsPath);
  // A stage stays out of the bill until its proof is there (ERP-131).
  if (has(billPrepare))
    for (const b of list(
      `SELECT b.id,b.reference,b.updated_at,b.period_to,count(*) n FROM bill_bills b JOIN bill_client_bill_items i ON i.bill_id=b.id AND i.held=1 AND i.held_source_type='PROOF_MISSING' AND i.deleted_at IS NULL
       WHERE b.company_id=? AND b.project_id=? AND b.state='DRAFT' AND b.deleted_at IS NULL GROUP BY b.id ORDER BY b.period_to LIMIT 50`,
    ))
      need(b, "Proof of a stage is missing", "", b.period_to, billsPath);
  if (has(billSubmit))
    for (const b of list(
      "SELECT id,reference,updated_at FROM bill_bills WHERE company_id=? AND project_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY updated_at LIMIT 50",
    ))
      need(b, "Approved bill to send to the client", "", null, billsPath);
  // Money came, and less than the client certified: somebody asks why.
  if (has(billCheck))
    for (const b of openBills(g).filter((x) => x.receivedPaise > 0))
      need({ id: b.id, reference: b.reference }, "Short payment to explain", "", b.dueOn, receiptsPath);
  const steps = [billCheck, certificationAccept, certificationRecord, receiptRecord].some(has)
    ? dueSteps(g)
    : [];
  for (const x of steps) {
    const late = x.dueOn < g.day,
      // The alert comes on the day and again after 7, 15 and 30 days: each time the row is
      // new again in the bell.
      level = x.dueOn <= g.day ? alertLevel(daysAfter(g.day, x.dueOn)) : null,
      said = level === null ? "" : late && !level ? "" : alertWords[level],
      row = {
        id: x.billId,
        reference: x.reference,
        submittedOn: x.submittedOn,
        ...(level !== null && { updated_at: offset(x.dueOn, level) + "T03:30:00.000Z" }),
      };
    if (x.step === "CERTIFIED" && has(certificationRecord))
      need(row, "Certification to record", said, x.dueOn, certNewPath);
    if (x.step === "CERTIFIED" && level !== null && (has(billCheck) || has(certificationAccept)))
      need(row, late ? "Certification overdue" : "Certification expected", said, x.dueOn, trackerPath);
    if (x.step === "PAID" && (level !== null || has(receiptRecord)))
      need(
        { ...row, submittedOn: x.certifiedOn },
        late ? "Payment overdue" : "Payment due",
        said,
        x.dueOn,
        receiptsPath,
      );
  }
  if (flagOn(deps, actor, deviationFlag)) variationNeeds(g, has, need);
  // The letters that the ERP wrote: the Project Manager reads them, a person sends them.
  if (has(certificationAccept) || has(billSubmit))
    for (const r of list(
      "SELECT r.id,r.reference,r.subject,r.state,r.updated_at FROM bill_reminders r WHERE r.company_id=? AND r.project_id=? AND r.state IN ('DRAFT','APPROVED') AND r.deleted_at IS NULL ORDER BY r.written_on LIMIT 50",
    ))
      need(r, r.state === "DRAFT" ? "Reminder to approve" : "Reminder to send", r.subject, null, trackerPath, "&q=letters");
  // ERP-139: a draft of a tax invoice or a note waits for the person who sends it on.
  if (has(invoiceCreate) && flagOn(deps, actor, invoiceFlag))
    for (const i of list(
      "SELECT i.id,i.doc_kind,i.sent_back,i.updated_at,b.reference FROM bill_tax_invoices i JOIN bill_bills b ON b.id=i.bill_id WHERE i.company_id=? AND i.project_id=? AND i.state IN ('DRAFT','RETURNED') AND i.deleted_at IS NULL ORDER BY i.updated_at LIMIT 50",
    ))
      need(i, i.doc_kind === "INVOICE" ? "Tax invoice to send for approval" : "Note to the client to send for approval", i.sent_back ?? "", null, invoicesPath);
  if (has(deductionDecide))
    for (const d of list(
      "SELECT id,reference,description,updated_at FROM bill_client_deductions WHERE company_id=? AND project_id=? AND certification_id IS NOT NULL AND penalty_id IS NULL AND state='EXPECTED' AND decision IS NULL AND deleted_at IS NULL ORDER BY updated_at LIMIT 50",
    ))
      need(d, "Client deduction to decide", d.description, null, deductionsPath, "&q=client");
  if (flagOn(deps, actor, guaranteeFlag)) needs.push(...guaranteeNeeds(g, has));
  return needs;
}
// My profile of a Quantity Surveyor opens with the way to the QS dashboard.
registerProfileSection("qs", (deps, actor, target, projectId) =>
  flagOn(deps, actor, qsFlag) &&
  target.roles.some((r) => r.code === "QS" && (!r.projectId || r.projectId === projectId))
    ? {
        permission: qsView,
        data: { project: projectId, link: qsPath + "?" + new URLSearchParams({ project: projectId }) },
      }
    : null,
);
registerMyDaySection("bill", (deps, actor, projectId, day) => {
  if (
    !flagOn(deps, actor, certificationFlag) ||
    !can(actor, homeView, { projectId })
  )
    return null;
  const steps = dueSteps(scopeOf(deps, actor, projectId), day).filter(
    (x) => x.dueOn === day,
  );
  return steps.length
    ? {
        permission: homeView,
        title: "Client billing",
        rows: steps.map((x) => ({
          id: x.step + ":" + x.billId,
          title: x.reference,
          detail: words[x.step],
          project: projectId,
          link: link(trackerPath, projectId, x.billId),
        })),
      }
    : null;
});
