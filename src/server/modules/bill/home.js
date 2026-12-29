// What waits for a person in client billing: on the Home page, in My work and in
// My day. ERP-131 adds the dashboard here.
import {
  billCheck,
  billPrepare,
  billsPath,
  certificationFlag,
  certificationRecord,
  deductionDecide,
  homeView,
  measureCreate,
  measurePath,
  receiptRecord,
  trackerPath,
} from "../../../shared/bill.js";
import { can } from "../../platform/authz/index.js";
import { billPageBuilt } from "../../../shared/billPages.js";
import { registerMyDaySection } from "../ui/myDaySections.js";
import { store, today } from "../updates/store.js";
import { dueSteps } from "./followups.js";
import { flagOn } from "./service.js";
const words = {
  CERTIFIED: "Certification expected",
  PAID: "Payment due",
  CHECKED: "The client checks the measurements",
  RECOMMENDED: "Recommendation expected",
};
// Until its page is built, a row opens the money page of the project (Step 11).
const link = (path, projectId, id) =>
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
    need = (d, title, detail, due, path) =>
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
        link: link(path, projectId, d.id),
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
  const steps = [billCheck, certificationRecord, receiptRecord].some(has)
    ? dueSteps(g)
    : [];
  for (const x of steps) {
    const late = x.dueOn < g.day,
      row = { id: x.billId, reference: x.reference, submittedOn: x.submittedOn };
    if (x.step === "CERTIFIED" && has(certificationRecord))
      need(row, "Certification to record", "", x.dueOn, trackerPath);
    if (x.step === "CERTIFIED" && late && has(billCheck))
      need(row, "Certification overdue", "", x.dueOn, trackerPath);
    if (x.step === "PAID" && (late || has(receiptRecord)))
      need(
        { ...row, submittedOn: x.certifiedOn },
        late ? "Payment overdue" : "Payment due",
        "",
        x.dueOn,
        trackerPath,
      );
  }
  if (has(deductionDecide))
    for (const d of list(
      "SELECT id,reference,description,updated_at FROM bill_client_deductions WHERE company_id=? AND project_id=? AND state='DEDUCTED' AND decision IS NULL AND deleted_at IS NULL ORDER BY updated_at LIMIT 50",
    ))
      need(d, "Client deduction to decide", d.description, null, "/bill/back-to-back");
  return needs;
}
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
