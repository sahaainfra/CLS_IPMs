// The reading side of a certification (ERP-138): the list, one certificate with its lines,
// what the form needs, and the preview that works the paper out before it is saved.
import { billCheck, billsPath, certificationAccept, certificationFlag as flag, certificationRecord, certificationType, homeView } from "../../../shared/bill.js";
import { files } from "../core/files/service.js";
import { check, valid } from "../eng/validators.js";
import { protocolOf } from "../engg/papers.js";
import { registerCommentRecord } from "../ui/comments.js";
import { itemsOf } from "./bills.js";
import { lineView, readBill } from "./billView.js";
import { carriedOf } from "./carried.js";
import { readCertification, stepOf, workOut } from "./certifications.js";
import { deductionKey, expectedFor } from "./clientMatch.js";
import { cutsOf, disputeClause, readDispute } from "./disputes.js";
import { fillDeductions } from "./deductions.js";
import { contractRules } from "./options.js";
import { billProjects, billScope, may, recordScope } from "./service.js";
import { invoiceLink } from "./taxInvoicePages.js";
import { chainOf, timeline } from "./tracker.js";
const page = 50,
  stages = ["CHECKED", "RECOMMENDED", "CERTIFIED"];
// The paper itself, for a person who may open files.
const fileOf = (g, id) => {
  if (!id || !may(g, "core.file.view")) return null;
  const f = files(g.deps).get(g.actor, id);
  return { name: f.name, url: f.downloadUrl };
};
export function listCertifications(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag)),
    at = Math.max(1, Number.parseInt(q.page, 10) || 1),
    { s } = scopes[0],
    codes = JSON.stringify(scopes.map((g) => g.projectId)),
    where = "c.company_id=? AND c.project_id IN (SELECT value FROM json_each(?)) AND (? IS NULL OR c.bill_id=?) AND c.state<>'WITHDRAWN' AND c.deleted_at IS NULL",
    args = [s.c, codes, q.billId ?? null, q.billId ?? null];
  return {
    today: scopes[0].day,
    page: at,
    size: page,
    total: s.one(`SELECT count(*) n FROM bill_certifications c WHERE ${where}`, ...args).n,
    rows: s
      .all(
        `SELECT c.*,b.reference bill,coalesce(c.certified_on,c.recommended_on,c.checked_on) on_day,coalesce(c.certified_by_name,c.recommended_by_name,c.checked_by_name) by_name FROM bill_certifications c JOIN bill_bills b ON b.id=c.bill_id
         WHERE ${where} ORDER BY on_day DESC,c.reference DESC LIMIT ? OFFSET ?`,
        ...args,
        page,
        (at - 1) * page,
      )
      .map((c) => ({
        id: c.id,
        projectId: c.project_id,
        reference: c.reference,
        billId: c.bill_id,
        bill: c.bill,
        stage: c.stage,
        state: c.state,
        on: c.on_day,
        byName: c.by_name,
        submittedPaise: c.submitted_paise,
        certifiedPaise: c.certified_paise,
        netPaise: c.net_paise,
        disputedPaise: c.disputed_paise,
      })),
    // The bills that wait for a paper of the client.
    waiting: scopes.flatMap((g) =>
      may(g, certificationRecord)
        ? g.s
            .all("SELECT id,reference,client_state,certification_due_on,gross_paise FROM bill_bills WHERE company_id=? AND project_id=? AND state='SUBMITTED' AND client_state<>'CERTIFIED' AND deleted_at IS NULL ORDER BY certification_due_on,reference", g.s.c, g.projectId)
            .map((b) => ({ id: b.id, projectId: g.projectId, reference: b.reference, clientState: b.client_state, dueOn: b.certification_due_on, grossPaise: b.gross_paise }))
        : [],
    ),
  };
}
// One certificate with every line of its bill, the differences and what was decided.
export function getCertification(deps, r) {
  check(valid(r.params.id), 422, "Choose a certification");
  const { row, ...g } = recordScope(deps, r.actor, "bill_certifications", r.params.id, homeView, flag),
    bill = g.s.find("bill_bills", row.bill_id),
    { terms } = contractRules(g),
    c = readCertification(g, row.id),
    cut = new Map(c.differences.map((d) => [d.itemId, d])),
    dispute = g.s.one("SELECT * FROM bill_disputes WHERE company_id=? AND certification_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1", g.s.c, row.id),
    flow = row.stage === "CERTIFIED" ? protocolOf(g, certificationType, row.id) : null,
    step = flow?.canAct.length ? stepOf(g, row, flow) : null,
    mine = step === "PM" && may(g, certificationAccept);
  return {
    ...c,
    today: g.day,
    projectName: g.projects[0].name,
    bill: { id: bill.id, reference: bill.reference, state: bill.state, grossPaise: bill.gross_paise },
    billLink: `${billsPath}?${new URLSearchParams({ project: g.projectId, id: bill.id })}`,
    file: fileOf(g, row.client_doc_file_id),
    timeline: timeline(g, bill, terms),
    // A bill from before the ERP may have no lines: then its differences say what was cut.
    lines: itemsOf(g, bill.id)
      .filter((i) => !i.held)
      .map((i) => ({ ...lineView(g, i), certifiedPaise: row.certified_paise === null ? null : (cut.get(i.id)?.certifiedPaise ?? i.amount_paise), difference: cut.get(i.id) ?? null })),
    earlier: row.source === "EARLIER" ? c.differences.filter((d) => !d.itemId) : [],
    carried: carriedOf(g, bill.id)
      .filter((x) => x.raw.certification_id === row.id)
      .map(({ raw: _, ...x }) => x),
    cuts: cutsOf(row),
    dispute: dispute ? readDispute(g, dispute) : null,
    clause: mine ? disputeClause(g, bill.contract_id) : null,
    invoice: invoiceLink(g, bill),
    docType: certificationType,
    can: {
      submit: row.stage === "CERTIFIED" && ["RECORDED", "RETURNED"].includes(row.state) && may(g, certificationRecord),
      again: row.stage === "CERTIFIED" && ["RECORDED", "RETURNED"].includes(row.state) && may(g, certificationRecord),
      check: step === "BILLMGR" && may(g, billCheck),
      giveBack: !!step,
      accept: mine,
      decide: dispute?.state === "OPEN" && may(g, certificationAccept),
      clear: may(g, "bill.client_bill.prepare"),
    },
  };
}
// The bill as the form of a certification needs it: its lines, the steps that can come now,
// our own working, and what we expect the client to take off.
export function certificationForm(deps, { actor, query: q = {} }) {
  // A person without the right gets the same answer with and without a bill.
  billProjects(deps, actor, null, certificationRecord, flag);
  const { row: bill, ...g } = recordScope(deps, actor, "bill_bills", q.billId, certificationRecord, flag),
    rules = contractRules(g),
    order = ["NOT_SENT", "SUBMITTED", ...stages, "PAID"],
    at = order.indexOf(bill.client_state),
    again = g.s.one("SELECT id FROM bill_certifications WHERE company_id=? AND bill_id=? AND stage='CERTIFIED' AND state IN ('RECORDED','RETURNED') AND deleted_at IS NULL", g.s.c, bill.id),
    last = g.s.one("SELECT * FROM bill_certifications WHERE company_id=? AND bill_id=? AND stage IN ('RECOMMENDED','CERTIFIED') AND state NOT IN ('WITHDRAWN') AND deleted_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1", g.s.c, bill.id),
    { lines } = fillDeductions(g, rules, { id: bill.id, grossPaise: bill.gross_paise, kind: bill.bill_kind_detail, on: bill.period_to, materials: [] });
  check(bill.state === "SUBMITTED", 409, "Only a bill with the client is certified");
  return {
    today: g.day,
    bill: readBill(g, bill.id),
    timeline: timeline(g, bill, rules.terms),
    // A later paper counts also when the ones before it never came to us.
    steps: stages
      .filter((s) => (s === "CERTIFIED" ? bill.client_state !== "CERTIFIED" || again : order.indexOf(s) >= at))
      .filter((s) => s !== "RECOMMENDED" || chainOf(rules.terms, bill, s).length)
      .map((s) => ({ step: s, by: chainOf(rules.terms, bill, s) })),
    // What the paper before this one said, as the first figures of the form.
    before: last ? { stage: last.stage, reference: last.reference, differences: JSON.parse(last.differences_json), deductions: JSON.parse(last.deduction_differences_json) } : null,
    deductions: [...lines, ...JSON.parse(bill.deductions_json).filter((l) => l.kind === "SECURED_PAID")].map((l) => ({ ...l, key: deductionKey(l) })),
    expected: expectedFor(g, bill).map((d) => ({ id: d.id, reference: d.reference, kind: d.kind, sourceNo: d.source_no, description: d.description, amountPaise: d.amount_paise })),
    ncrs: g.s
      .all("SELECT reference,status FROM qa_ncrs WHERE company_id=? AND project_id=? AND status NOT IN ('CLOSED','CONCESSION_APPROVED') AND deleted_at IS NULL ORDER BY reference", g.s.c, g.projectId)
      .map((n) => n.reference),
  };
}
export function previewCertification(deps, { actor, body: b = {} }) {
  const { row: bill, ...g } = recordScope(deps, actor, "bill_bills", b.billId, certificationRecord, flag);
  check(bill.state === "SUBMITTED", 409, "Only a bill with the client is certified");
  const x = workOut(g, bill, b);
  return {
    submittedPaise: bill.gross_paise,
    certifiedPaise: x.certified,
    deductions: x.deductions.map((l) => ({ ...l, key: deductionKey(l) })),
    workedNetPaise: x.workedNetPaise,
    deductionDifferences: x.cuts,
    clientDeductions: x.penalties,
    netPaise: x.netPaise,
    bigDifference: x.big,
  };
}
// People write on a bill itself: the questions to the client and the answers, next to the
// papers. Only a paper moves a step.
registerCommentRecord("bill_bills", (deps, actor, id) => {
  const { row, ...g } = recordScope(deps, actor, "bill_bills", id, homeView, flag);
  return {
    projectId: g.projectId,
    module: "bill",
    permission: homeView,
    title: row.reference,
    link: `${billsPath}?${new URLSearchParams({ project: g.projectId, id: row.id })}`,
    closed: ["SUPERSEDED", "WITHDRAWN"].includes(row.state),
  };
});
export const routes = [
  ["get", "/bill/certifications", homeView, listCertifications],
  ["get", "/bill/certification-form", certificationRecord, certificationForm],
  ["get", "/bill/certifications/:id", homeView, getCertification],
  ["post", "/bill/certifications/preview", certificationRecord, previewCertification],
];
