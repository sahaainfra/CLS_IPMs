// What the client deducts, or says that it will (ERP-130, ERP-135): penalties, recoveries
// and the compensation for delay. We never work one out ourselves. It is entered from the
// client's paper, shows as expected on the bill that it will fall in, and the Project
// Manager decides what we do: accept, dispute or ask for more time. A safety penalty is
// decided and posted in Safety (Step 21) and only read here. ERP-138 compares the list
// with the certification, ERP-141 passes a deduction on to a subcontractor.
import {
  billPrepare,
  clientDeductionKinds,
  deductionDecide,
  deductionFlag as flag,
  deductionsPath,
  deductionType,
  homeView,
} from "../../../shared/bill.js";
import { clientDeductionStates, decisions } from "../../../shared/billDeductions.js";
import { penaltyView } from "../../../shared/hse.js";
import { hsePageBuilt } from "../../../shared/hsePages.js";
import { delayCauses, onceDays, sumDays } from "../../../shared/siteHindrance.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { act } from "../qa/papers.js";
import { daysOf } from "../site/hindrances.js";
import { atomic, instant } from "../updates/store.js";
import { noteTyped } from "./bills.js";
import { sum } from "./calc.js";
import { postMoney } from "./events.js";
import { contractRules } from "./options.js";
import {
  billProjects,
  billScope,
  clientPaper,
  dayOf,
  linkPaper,
  may,
  nextNumber,
  online,
  recordScope,
  textOf,
  whole,
} from "./service.js";
const table = "bill_client_deductions",
  open = ["DRAFT", "IN_APPROVAL", "APPROVED", "SUBMITTED"],
  delay = "COMPENSATION_FOR_DELAY";
// ---------- what our own records say about the time ----------
// The days lost by causes that can ask for more time, up to a day. Two stops on one day
// count once. Nothing is decided here: the Project Manager reads it.
export function hindranceDays(g, on) {
  const rows = g.s
      .all(
        "SELECT * FROM site_hindrances WHERE company_id=? AND project_id=? AND state IN ('OPEN','CLOSED') AND cause IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY from_at",
        g.s.c,
        g.projectId,
        JSON.stringify(Object.keys(delayCauses)),
      )
      .map((h) => ({ cause: h.cause, no: h.reference, days: daysOf(g, h).days.filter(([d]) => d <= on) }))
      .filter((h) => h.days.length),
    total = (list) => sumDays(onceDays(list.map((h) => h.days)));
  return {
    on,
    daysMilli: total(rows),
    causes: Object.keys(delayCauses)
      .map((cause) => ({ cause, rows: rows.filter((h) => h.cause === cause) }))
      .filter((x) => x.rows.length)
      .map((x) => ({ cause: x.cause, daysMilli: total(x.rows), nos: x.rows.map((h) => h.no) })),
  };
}
// The extensions of time that we asked for (Step 13).
const extensionsOf = (g) =>
  g.s
    .all(
      `SELECT id,reference,title,state,json_extract(payload,'$.days') days,json_extract(payload,'$.reference') source FROM plan_documents
       WHERE company_id=? AND project_id=? AND kind='BASELINE' AND json_extract(payload,'$.revisionType')='EOT' AND state IN ('DRAFT','SUBMITTED','RETURNED','APPROVED','SUPERSEDED') AND deleted_at IS NULL ORDER BY baseline_no DESC`,
      g.s.c,
      g.projectId,
    )
    .map((d) => ({ id: d.id, reference: d.reference, title: d.title, state: d.state, days: d.days, source: d.source }));
// ---------- reading ----------
const penaltyStates = { OPEN: "Not decided yet", WAITING: "Pass on to the subcontractor, in approval", RECOVERED: "Passed on", OURS: "Accepted, our cost" };
function view(g, r) {
  // A penalty that the client took back is not expected any more.
  const state =
    r.state !== "EXPECTED" ? r.state : r.certification_id ? "DEDUCTED" : r.penalty_state === "WAIVED" ? "NOT_DEDUCTED" : "EXPECTED";
  return {
    id: r.id,
    version: r.version,
    projectId: r.project_id,
    reference: r.reference,
    kind: r.kind,
    description: r.description,
    sourceNo: r.source_no,
    noticeOn: r.notice_on,
    clause: r.clause,
    leviedBy: r.levied_by,
    orderNo: r.order_no,
    amountPaise: r.amount_paise,
    fileId: r.document_file_id,
    billId: r.expected_bill_id,
    bill: r.bill,
    state,
    stateWord: clientDeductionStates[state],
    decision: r.decision,
    decisionReason: r.decision_reason,
    decidedBy: r.decided_by ? (g.s.person(r.decided_by)?.name ?? null) : null,
    decidedAt: r.decided_at,
    recordedBy: g.s.person(r.created_by)?.name ?? null,
    hindrance: r.hindrance_json ? JSON.parse(r.hindrance_json) : null,
    extension: r.extension_id ? { reference: r.extension, state: r.extension_state, days: r.extension_days } : null,
    // A safety penalty: its decision stands in Safety.
    penalty: r.penalty_id ? { id: hsePageBuilt("/hse/penalties") && may(g, penaltyView) ? r.penalty_id : null, no: r.penalty_no, word: penaltyStates[r.back_state] } : null,
    waits: r.state === "EXPECTED" && !r.decision && !r.penalty_id,
  };
}
const select = `SELECT d.*,b.reference bill,x.reference extension,x.state extension_state,json_extract(x.payload,'$.days') extension_days,p.reference penalty_no,p.back_state,p.state penalty_state
  FROM bill_client_deductions d LEFT JOIN bill_bills b ON b.id=d.expected_bill_id LEFT JOIN plan_documents x ON x.id=d.extension_id LEFT JOIN hse_client_penalties p ON p.id=d.penalty_id
  WHERE d.company_id=? AND d.project_id=? AND d.deleted_at IS NULL`;
const readOne = (g, id) => view(g, g.s.one(select + " AND d.id=?", g.s.c, g.projectId, id));
// What the client is expected to take from this bill. A revision of the bill keeps it.
export const expectedOn = (g, bill) =>
  g.s
    .all(select + " AND b.reference=? AND d.state IN ('EXPECTED','DEDUCTED','DISPUTED') ORDER BY d.notice_on,d.reference", g.s.c, g.projectId, bill.reference)
    .map((r) => view(g, r))
    .filter((d) => d.state !== "NOT_DEDUCTED");
// What a person who enters one can choose from.
function choices(g) {
  const { opt } = contractRules(g);
  return {
    bills: g.s
      .all(
        "SELECT id,reference,state FROM bill_bills WHERE company_id=? AND project_id=? AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL ORDER BY period_to,reference",
        g.s.c,
        g.projectId,
        JSON.stringify(open),
      )
      .map((b) => ({ id: b.id, reference: b.reference, state: b.state })),
    penalties: penaltiesOpen(g).map((p) => ({
      id: p.id,
      reference: p.reference,
      noticeOn: p.notice_on,
      words: p.words,
      amountPaise: p.amount_paise,
    })),
    extensions: extensionsOf(g),
    hindrance: hindranceDays(g, g.day),
    delay: opt("compensation_for_delay"),
  };
}
const penaltiesOpen = (g) =>
  g.s.all(
    `SELECT * FROM hse_client_penalties p WHERE p.company_id=? AND p.project_id=? AND p.state NOT IN ('WAIVED','DEDUCTED') AND p.deleted_at IS NULL
     AND NOT EXISTS(SELECT 1 FROM bill_client_deductions d WHERE d.penalty_id=p.id AND d.state<>'CLOSED' AND d.deleted_at IS NULL) ORDER BY p.notice_on DESC`,
    g.s.c,
    g.projectId,
  );
export function listClientDeductions(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag));
  return {
    today: scopes[0].day,
    docType: deductionType,
    projects: scopes.map((g) => {
      const rows = g.s.all(select + " ORDER BY d.notice_on DESC,d.reference DESC LIMIT 300", g.s.c, g.projectId).map((r) => view(g, r)),
        record = may(g, billPrepare);
      return {
        projectId: g.projectId,
        projectName: g.projects[0].name,
        rows,
        expectedPaise: sum(rows.filter((r) => ["EXPECTED", "DISPUTED"].includes(r.state))),
        ...(record && { choices: choices(g) }),
        can: { record, decide: may(g, deductionDecide) },
      };
    }),
  };
}
// ---------- entering one ----------
// `attach` is false for a deduction that came with a certificate: the paper is already there.
export function recordClientDeduction(deps, r, key, { attach = true } = {}) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    file = clientPaper(g, b.fileId, "Attach the client's document"),
    { contract, opt } = contractRules(g),
    penalty = b.penaltyId ? penaltiesOpen(g).find((p) => p.id === b.penaltyId) : null,
    kind = penalty ? "SAFETY_PENALTY" : b.kind,
    late = kind === delay,
    amount = penalty ? penalty.amount_paise : b.amountPaise,
    bill = b.expectedBillId ? own(g, "bill_bills", b.expectedBillId) : null;
  check(!b.penaltyId || penalty, 409, "This safety penalty is entered already");
  check(Object.hasOwn(clientDeductionKinds, kind ?? ""), 422, "Choose what the client deducts");
  check(!late || opt("compensation_for_delay"), 409, "Compensation for delay is switched off for this contract");
  check(whole(amount, 1), 422, "Enter the amount");
  check(
    !bill || open.includes(bill.state),
    422,
    "Choose a bill that is not certified yet",
  );
  check(!b.extensionId || (late && extensionsOf(g).some((x) => x.id === b.extensionId)), 422, "Choose an extension of time of this project");
  const notice = penalty ? penalty.notice_on : dayOf(b.noticeOn, "Check the day", { needed: true, latest: g.day });
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_CLD", key),
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        kind,
        description: textOf(b.description ?? penalty?.words, "Say what it is for", {
          needed: true,
          most: 500,
        }),
        source_no: penalty?.reference ?? textOf(b.sourceNo, "Check the number", { most: 60 }),
        penalty_id: penalty?.id ?? null,
        notice_on: notice,
        // The client levies it under a clause and by an order of its authority.
        clause: textOf(b.clause, late ? "Enter the clause of the contract" : "Check the clause", { needed: late, most: 80 }),
        order_no: textOf(b.orderNo, "Enter the number of the authority's order", { needed: late, most: 80 }),
        levied_by: textOf(b.leviedBy, "Name the authority that levied it", { needed: late }),
        extension_id: b.extensionId || null,
        hindrance_json: late ? JSON.stringify(hindranceDays(g, notice)) : null,
        amount_paise: amount,
        document_file_id: file,
        expected_bill_id: bill?.id ?? null,
      });
    if (attach) linkPaper(g, table, id, file, reference, key);
    if (!penalty) sendForApproval(g, { type: deductionType, id, number: reference, amount }, key);
    return readOne(g, id);
  });
}
// ---------- the decision of the Project Manager ----------
// The record keeps what was decided in the same save as the approval, or not at all.
export function decideClientDeduction(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, deductionDecide, flag),
    { body: b = {} } = r,
    reason = textOf(b.reason, "Give a reason", { most: 500 }) ?? "";
  check(!row.penalty_id, 409, "A safety penalty is decided in Safety");
  check(row.state === "EXPECTED" && !row.decision, 409, "This deduction is decided already");
  check(b.version === row.version, 409, "Record changed");
  check(Object.hasOwn(decisions, b.decision ?? ""), 422, "Choose Accept, Dispute or Ask for extension of time");
  check(b.decision !== "ASK_EXTENSION" || row.kind === delay, 422, "More time answers a compensation for delay only");
  check(reason.length >= 5, 422, "Give a reason");
  return atomic(deps.db, () => {
    g.s.save(
      table,
      { decision: decisions[b.decision].stored, decision_reason: reason, decided_by: g.s.me, decided_at: instant(deps) },
      row,
    );
    act(g, deductionType, row.id, { action: "approve", comment: reason }, key);
    return readOne(g, row.id);
  });
}
// The kind of cost that an accepted deduction is.
const costs = { QUALITY: "quality", REJECTED_WORK: "quality", TESTING: "testing", WATER_POWER: "services" };
export const clientDeductionResolver = (deps) => {
  const paper = paperResolver(deps, {
    type: deductionType,
    table,
    right: homeView,
    flag,
    waiting: "EXPECTED",
    link: (x) => `${deductionsPath}?project=${x.project_id}&id=${x.doc_id}&q=client`,
    approved(g, row) {
      if (row.decision === "DISPUTE") g.s.save(table, { state: "DISPUTED" }, row);
      // The client took it already with a certificate (ERP-138).
      else if (row.certification_id) g.s.save(table, { state: "DEDUCTED" }, row);
      if (row.decision !== "OUR_COST") return;
      postMoney(g, "client_deduction", {
        docType: "BILL_CLIENT_DEDUCTION",
        docId: row.id,
        docNo: row.reference,
        postingDate: billScope(deps, g.actor, g.projectId, homeView, flag).day,
        amountPaise: row.amount_paise,
        party: g.s.find("proj_contracts", row.contract_id).client_code,
        taxSplit: { [costs[row.kind] ?? "penalty"]: row.amount_paise },
      });
    },
    // It was entered wrongly: nothing is expected any more, and it can be entered again.
    returned: (g, row, remark) =>
      g.s.save(table, { state: "CLOSED", decision: null, decision_reason: remark ?? null }, row),
    send: () => check(false, 409, "Enter the deduction again"),
  });
  return {
    ...paper,
    beforeAction(actor, x, task, action, body) {
      paper.beforeAction(actor, x, task, action, body);
      const row = deps.db.prepare("SELECT decision FROM bill_client_deductions WHERE id=?").get(x.doc_id);
      check(action !== "approve" || row.decision, 422, "Choose Accept, Dispute or Ask for extension of time");
    },
  };
};
export const routes = [
  ["get", "/bill/client-deductions", homeView, listClientDeductions],
  ["post", "/bill/client-deductions", billPrepare, recordClientDeduction, 201],
  ["post", "/bill/client-deductions/:id/decide", deductionDecide, decideClientDeduction],
];
