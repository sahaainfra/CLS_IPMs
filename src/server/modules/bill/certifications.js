// What the client checked, recommended and certified. It is entered only from the
// client's own paper, which is attached. A certification counts after the Billing
// Manager and the Project Manager accept it: then the bill goes to the ledger of
// certified bills (Step 11) and once to Accounts. ERP-138: what the client took off
// against what we expect (clientMatch.js), the lines that are carried forward
// (carried.js), the disputes (disputes.js) and the reading side (certificationView.js).
import {
  billCheck,
  certificationAccept,
  certificationFlag as flag,
  certificationRecord,
  certificationType,
  deductionType,
  differenceReasons,
  homeView,
  ledgerKinds,
} from "../../../shared/bill.js";
import { bigDifference, certsPath } from "../../../shared/billCert.js";
import { check } from "../eng/validators.js";
import { instanceOf, paperResolver, protocolOf, sendForApproval } from "../engg/papers.js";
import { act } from "../qa/papers.js";
import { workflow } from "../../platform/workflow/service.js";
import { enterCertifiedBill } from "../proj/billing.js";
import { recoverAdvance } from "../proj/advances.js";
import { atomic, offset } from "../updates/store.js";
import { entriesOf } from "./billLines.js";
import { freeEntries, itemsOf } from "./bills.js";
import { net, priced, shareOf, sum } from "./calc.js";
import { carriedBilled, carry, ncrOf } from "./carried.js";
import { compareDeductions, enterNew, matchPenalties, netEffect, settlePenalties, taken } from "./clientMatch.js";
import { fillDeductions, lateMilestones, taxSecured } from "./deductions.js";
import { postMoney, tell } from "./events.js";
import { openStep } from "./followups.js";
import { contractRules } from "./options.js";
import { invoiceAt } from "./taxInvoices.js";
import { enterRefund, enterWithheld } from "./withheld.js";
import {
  billScope,
  clientPaper,
  dayOf,
  linkPaper,
  listOf,
  nextNumber,
  online,
  recordScope,
  textOf,
  whole,
} from "./service.js";
const table = "bill_certifications",
  bills = "bill_bills",
  order = ["NOT_SENT", "SUBMITTED", "CHECKED", "RECOMMENDED", "CERTIFIED", "PAID"],
  // The columns that say who did a step, and when.
  person = {
    CHECKED: ["checked_by_name", "checked_on"],
    RECOMMENDED: ["recommended_by_name", "recommended_on"],
    CERTIFIED: ["certified_by_name", "certified_on"],
  };
// What the client accepted of each line. A line that is not named is accepted as
// we claimed it; a smaller figure needs its reason. Amounts are worked out here.
function certifiedLines(g, bill, given) {
  const named = new Map(
    listOf(given, "Check the lines", 500).map((l) => [l?.itemId, l]),
  );
  const lines = itemsOf(g, bill.id)
    .filter((i) => !i.held)
    .map((i) => {
      const l = named.get(i.id);
      named.delete(i.id);
      if (!l) return { item: i, paise: i.amount_paise, milli: i.this_milli, bp: i.stage_pct_claimed_bp };
      // A stage by its share, a measured item by its quantity at the rate of the contract
      // or at the smaller one that the client took, and a line without a rate (escalation)
      // by the client's amount.
      const rate = l.certifiedRatePaise ?? i.rate_paise,
        [got, most, paise] =
          i.stage_pct_claimed_bp != null
            ? [l.certifiedBp, i.stage_pct_claimed_bp, () => stagePaise(g, i, got)]
            : i.rate_paise
              ? [l.certifiedMilli ?? (l.certifiedRatePaise == null ? undefined : i.this_milli), i.this_milli, () => priced(got, rate)]
              : [l.certifiedPaise, i.amount_paise, () => got];
      check(whole(got, 0, most) && (!i.rate_paise || whole(rate, 0, i.rate_paise)), 422, "The client cannot certify more than we claimed");
      const same = got === most && rate === i.rate_paise,
        ncr = same ? null : ncrOf(g, l.ncrNo);
      check(same || Object.hasOwn(differenceReasons, l.reason ?? ""), 422, "Give the reason of each difference");
      return {
        item: i,
        milli: i.rate_paise ? got : 0,
        bp: i.stage_id ? got : null,
        rate,
        paise: same ? i.amount_paise : paise(),
        // What is left at the contract rate. Another rate leaves an amount only.
        leftMilli: i.rate_paise && rate === i.rate_paise ? most - got : 0,
        reason: same ? null : l.reason,
        note: textOf(l.note, "Say it in words", { needed: !same, most: 500 }),
        ncrNo: ncr?.reference ?? null,
      };
    });
  check(!named.size, 422, "Choose the lines of this bill");
  return lines;
}
function stagePaise(g, i, bp) {
  const stage = g.s.find("proj_payment_stages", i.stage_id);
  return (
    shareOf(stage.amount_paise, i.previous_bp + bp) -
    shareOf(stage.amount_paise, i.previous_bp)
  );
}
const difference = (l) => ({
  itemId: l.item.id,
  code: l.item.item_code,
  description: l.item.description,
  claimedPaise: l.item.amount_paise,
  certifiedPaise: l.paise,
  certifiedBp: l.bp,
  certifiedMilli: l.milli,
  ...(l.rate !== l.item.rate_paise && { certifiedRatePaise: l.rate }),
  leftMilli: l.leftMilli,
  reason: l.reason,
  note: l.note,
  ncrNo: l.ncrNo,
});
// Everything that the server works out of the client's paper, before anything is saved: the
// lines, the deductions of the contract on what was certified, what the client took off
// besides, and the net. The form shows it as a preview; the record keeps the same.
export function workOut(g, bill, b) {
  const lines = certifiedLines(g, bill, b.items),
    certified = sum(lines, "paise"),
    rules = contractRules(g),
    worked = fillDeductions(g, rules, {
      id: bill.id,
      grossPaise: certified,
      kind: bill.bill_kind_detail,
      on: bill.period_to,
      materials: [],
    }),
    // Secured advance is agreed with the bill, not with its lines.
    secured = JSON.parse(bill.deductions_json).filter((l) => l.kind === "SECURED_PAID"),
    deductions = certified ? taxSecured(g, rules, [...worked.lines, ...secured], certified, bill.period_to) : [],
    workedNetPaise = certified ? net(certified, deductions) : 0,
    cuts = compareDeductions(deductions, b.deductions),
    penalties = matchPenalties(g, bill, b.clientDeductions),
    netPaise = workedNetPaise + cuts.reduce((n, d) => n + netEffect(d), 0) - taken(penalties),
    differences = lines.filter((l) => l.paise !== l.item.amount_paise).map(difference),
    gap = bill.gross_paise - certified;
  check(whole(netPaise), 422, "Check the net of the client");
  // The paper states its own net. Another one than ours means that something is not entered.
  check(b.netPaise == null || b.netPaise === netPaise, 422, "The net of the client is another one. Enter what it took off");
  return {
    lines,
    certified,
    deductions,
    workedNetPaise,
    cuts,
    penalties,
    netPaise,
    differences,
    big:
      gap > bigDifference.paise ||
      gap > shareOf(bill.gross_paise, bigDifference.bp) ||
      cuts.some((d) => Math.abs(netEffect(d)) > bigDifference.paise),
  };
}
export function recordCertification(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    { row: bill, ...g } = recordScope(
      deps,
      actor,
      bills,
      b.billId,
      certificationRecord,
      flag,
    ),
    columns = Object.hasOwn(person, b.stage ?? "") && person[b.stage];
  check(columns, 422, "Choose the step of the client");
  const file = clientPaper(g, b.fileId, "Attach the client's document"),
    on = dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
    name = textOf(b.byName, "Name who signed for the client", { needed: true });
  check(bill.state === "SUBMITTED", 409, "Only a bill with the client is certified");
  check(on >= bill.submitted_on, 422, "The client cannot answer before the bill was sent");
  // A certification that was entered wrongly, or that came back, is entered
  // again from the paper. One that waits for acceptance or is accepted is not.
  const wrong =
    b.stage === "CERTIFIED" && bill.client_state === "CERTIFIED"
      ? g.s.one(
          "SELECT * FROM bill_certifications WHERE company_id=? AND bill_id=? AND stage='CERTIFIED' AND state IN ('RECORDED','RETURNED') AND deleted_at IS NULL",
          g.s.c,
          bill.id,
        )
      : null;
  check(
    wrong ||
      order.indexOf(b.stage) > order.indexOf(bill.client_state) ||
      (b.stage !== "CERTIFIED" && b.stage === bill.client_state),
    409,
    "The client is past this step",
  );
  return atomic(deps.db, () => {
    if (wrong) withdrawNew(g, wrong, b.clientDeductions);
    const x = b.stage === "CHECKED" ? null : workOut(g, bill, b);
    if (wrong) g.s.save(table, { state: "WITHDRAWN" }, wrong);
    const id = g.s.save(table, {
      project_id: g.projectId,
      bill_id: bill.id,
      reference: nextNumber(g, "BILL_CERT", key),
      stage: b.stage,
      [columns[0]]: name,
      [columns[1]]: on,
      client_doc_ref: textOf(b.docRef, "Check the number of the document", { most: 80 }),
      client_doc_file_id: file,
      submitted_paise: bill.gross_paise,
      ...(x && {
        certified_paise: x.certified,
        deductions_json: JSON.stringify(x.deductions),
        worked_net_paise: x.workedNetPaise,
        net_paise: x.netPaise,
        differences_json: JSON.stringify(x.differences),
        deduction_differences_json: JSON.stringify(x.cuts),
        penalties_json: JSON.stringify(b.stage === "CERTIFIED" ? enterNew(g, bill, x.penalties, file, on, key) : x.penalties),
        big_difference: Number(x.big),
      }),
      note: textOf(b.note, "The note is too long", { most: 500 }),
    });
    linkPaper(g, table, id, file, bill.reference, key);
    g.s.save(
      bills,
      {
        client_state: b.stage,
        ...(b.stage === "CHECKED" && { client_check_at: on }),
        ...(b.stage === "RECOMMENDED" && { recommended_on: on }),
        ...(b.stage === "CERTIFIED" && { certified_on: on }),
      },
      bill,
    );
    openStep(g, bill, b.stage, { doneOn: on, withWhom: name });
    if (b.stage === "CERTIFIED")
      for (const l of x.lines)
        g.s.save(
          "bill_client_bill_items",
          {
            certified_paise: l.paise,
            certified_milli: l.milli,
            certified_bp: l.bp,
          },
          l.item,
        );
    tell(g, "client_bill.step", {
      docId: bill.id,
      docNo: bill.reference,
      step: b.stage,
      on,
    });
    if (b.stage === "CERTIFIED" && b.submit === true)
      return submitCertification(deps, { actor, params: { id }, body: {} }, key + "-submit");
    return readCertification(g, id);
  });
}
// A certificate that is entered again: the deductions that only it named, and that nobody
// has decided yet, go with it, unless the new one names them again.
function withdrawNew(g, row, named) {
  const again = new Set(listOf(named, "Check the deductions", 30).map((d) => d?.deductionId));
  for (const p of JSON.parse(row.penalties_json).filter((x) => x.word === "NOT_EXPECTED" && !x.expectedPaise && !again.has(x.deductionId))) {
    const d = g.s.find("bill_client_deductions", p.deductionId),
      paper = d && instanceOf(g, deductionType, d.id);
    if (paper?.status !== "SUBMITTED" || d.created_by !== g.s.me) continue;
    workflow(g.deps).transition(g.actor, paper.id, "withdraw", {}, "certificate-again-" + row.id + "-" + d.id);
  }
}
// The Quantity Surveyor sends the certification on for acceptance.
export function submitCertification(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(
    deps,
    r.actor,
    table,
    r.params.id,
    certificationRecord,
    flag,
  );
  check(
    row.stage === "CERTIFIED" && ["RECORDED", "RETURNED"].includes(row.state),
    409,
    "Only a new certification is sent for acceptance",
  );
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SUBMITTED" }, row);
    sendForApproval(
      g,
      {
        type: certificationType,
        id: row.id,
        number: row.reference,
        amount: row.certified_paise,
      },
      key,
    );
    return readCertification(g, row.id);
  });
}
// The milestone of the contract behind a line is billed once the client took all of it.
function milestoneBilled(g, recordId, on) {
  const m = g.s.one(
    "SELECT c.* FROM ctr_milestones c JOIN proj_milestone_tracking t ON t.ctr_milestone_id=c.id AND t.deleted_at IS NULL WHERE c.company_id=? AND t.record_id=? AND c.billed_on IS NULL AND c.deleted_at IS NULL",
    g.s.c,
    recordId,
  );
  if (m) g.s.save("ctr_milestones", { billed_on: on }, m);
}
const disputedOn = (g, id) =>
  g.s.one("SELECT coalesce(sum(amount_paise),0) n FROM bill_disputes WHERE company_id=? AND certification_id=? AND deleted_at IS NULL", g.s.c, id).n;
// What the client did not certify is carried forward; a slip of arithmetic is corrected.
function leaveOver(g, bill, row) {
  const cut = new Map(JSON.parse(row.differences_json).map((d) => [d.itemId, d])),
    items = itemsOf(g, bill.id).filter((i) => !i.held);
  carriedBilled(g, items.map((i) => ({ ...i, entryIds: entriesOf(g, i.id).map((e) => e.id) })));
  for (const i of items) {
    const d = cut.get(i.id),
      entryIds = i.certified_paise ? [] : entriesOf(g, i.id).map((e) => e.id);
    // What the client took nothing of can be claimed again with the same measurement.
    if (!i.certified_paise) freeEntries(g, i.id);
    if (d && d.reason !== "ARITHMETIC")
      carry(g, bill, row.id, {
        item: i,
        reason: d.reason,
        note: d.note,
        ncr: d.ncrNo && { id: ncrOf(g, d.ncrNo)?.id, no: d.ncrNo },
        paise: d.claimedPaise - d.certifiedPaise,
        milli: d.leftMilli,
        entryIds,
      });
  }
}
// The last yes: the ledger, the advance, the withheld money and Accounts, once.
function accept(deps, x, row) {
  const g = billScope(deps, x.actor, x.projectId, homeView, flag),
    bill = g.s.find(bills, row.bill_id),
    { contract, terms } = contractRules(g);
  check(bill.state === "SUBMITTED", 409, "Only a bill with the client is certified");
  const escalation = bill.bill_kind_detail === "ESCALATION",
    lines = JSON.parse(row.deductions_json),
    of = (kind) => sum(lines.filter((l) => l.kind === kind)),
    on = row.certified_on;
  let ledger = null;
  if (row.certified_paise) {
    ledger = enterCertifiedBill(g, {
      reference: bill.reference,
      on,
      kind: escalation ? "ESCALATION" : undefined,
      lines: itemsOf(g, bill.id)
        .filter((i) => !i.held && i.certified_paise)
        .map((i) =>
          i.stage_id
            ? { kind: "STAGE", stageId: i.stage_id, claimedBp: i.certified_bp }
            : {
                kind: i.item_kind === "MILESTONE" ? "MILESTONE" : "RA",
                boqLineId: i.boq_line_id,
                certifiedMilli: i.certified_milli,
                amountPaise: i.certified_paise,
              },
        ),
      deductions: Object.entries(ledgerKinds)
        .map(([kind, name]) => ({
          kind: name,
          basis: row.reference,
          amountPaise: of(kind),
        }))
        .filter((d) => d.amountPaise),
    });
    for (const i of itemsOf(g, bill.id).filter((x) => !x.held && x.milestone_id && x.certified_paise === x.amount_paise))
      milestoneBilled(g, i.milestone_id, on);
    if (of("ADVANCE")) recoverAdvance(g, of("ADVANCE"), on);
    const kept = new Set(
      lines.filter((l) => l.kind === "WITHHELD").map((l) => l.sourceId),
    );
    if (kept.size)
      for (const m of lateMilestones(g, bill.period_to).filter((m) => kept.has(m.id)))
        enterWithheld(g, contract, bill, m, on, "withheld-" + row.id + "-" + m.code);
    for (const l of lines.filter((l) => l.kind === "WITHHELD_REFUND"))
      enterRefund(g, terms, bill, l.sourceId, on);
  }
  if (!escalation) leaveOver(g, bill, row);
  settlePenalties(g, row.id, JSON.parse(row.penalties_json));
  const paidBy = offset(on, terms.paymentDays ?? 0);
  g.s.save(table, { state: "ACCEPTED", disputed_paise: disputedOn(g, row.id) }, row);
  g.s.save(
    bills,
    {
      state: "CERTIFIED",
      certified_paise: row.certified_paise,
      certified_net_paise: row.net_paise,
      payment_due_on: paidBy,
      ledger_bill_id: ledger?.id ?? null,
    },
    bill,
  );
  openStep(g, bill, "PAID", { expectedOn: paidBy });
  tell(g, "certification.accepted", {
    docId: row.id,
    docNo: row.reference,
    billId: bill.id,
    certifiedPaise: row.certified_paise,
    on,
  });
  if (row.certified_paise)
    postMoney(g, escalation ? "escalation_certified" : "client_bill_certified", {
      docType: "CLIENT_BILL",
      docId: bill.id,
      docNo: bill.reference,
      postingDate: on,
      amountPaise: row.certified_paise,
      party: terms.client,
      taxSplit: {
        ...Object.fromEntries(
          [...new Set(lines.map((l) => l.kind).filter((k) => k !== "WITHHELD_REFUND"))].map((kind) => [
            kind.toLowerCase(),
            of(kind),
          ]),
        ),
        // What the client owes by the contract. Refunded milestone money is a posting of its
        // own (enterRefund), and so is a penalty once it is decided (ERP-135, Safety).
        receivable: row.worked_net_paise - of("WITHHELD_REFUND"),
        // What it takes off beside the contract and the penalties: it stays owed until it is
        // settled. Accounts sees it.
        difference: row.net_paise + taken(JSON.parse(row.penalties_json)) - row.worked_net_paise,
      },
    });
  invoiceAt(g, "CERTIFICATION", bill.id);
}
export function certificationResolver(deps) {
  const paper = certificatePaper(deps);
  return {
    ...paper,
    beforeAction(actor, x, task, action, body) {
      paper.beforeAction(actor, x, task, action, body);
      const row = deps.db.prepare("SELECT big_difference big FROM bill_certifications WHERE id=?").get(x.doc_id);
      check(
        action !== "approve" || task.role !== "BILLMGR" || !row.big || String(body?.comment ?? "").trim().length >= 5,
        422,
        "The difference is big: write a note for the Project Manager",
      );
    },
  };
}
const certificatePaper = (deps) =>
  paperResolver(deps, {
    type: certificationType,
    table,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => `${certsPath}?project=${x.project_id}&id=${x.doc_id}`,
    approved: (g, row) => accept(deps, g, row),
    returned: (g, row, remark) =>
      g.s.save(
        table,
        { state: remark ? "RETURNED" : "RECORDED", note: remark ?? row.note },
        row,
      ),
    send: submitCertification,
  });
// The Billing Manager checks it against the paper and passes it on, with the note that a big
// difference needs. Who has it now may send it back to be entered again.
export function checkCertification(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billCheck, flag);
  check(stepOf(g, row) === "BILLMGR", 409, "Only a certification that waits for acceptance is decided");
  return atomic(deps.db, () => {
    act(g, certificationType, row.id, { action: "approve", comment: textOf(r.body?.note, "The note is too long", { most: 500 }) ?? undefined }, key);
    return readCertification(g, row.id);
  });
}
export function returnCertification(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, homeView, flag),
    reason = textOf(r.body?.reason, "Give a reason", { needed: true, most: 500 });
  check(stepOf(g, row), 409, "Only a certification that waits for acceptance is decided");
  return atomic(deps.db, () => {
    act(g, certificationType, row.id, { action: "return", comment: reason }, key);
    return readCertification(g, row.id);
  });
}
// Whose step it is now, by the role; null when nobody has it.
export const stepOf = (g, row, flow = protocolOf(g, certificationType, row.id)) =>
  row.stage === "CERTIFIED" && row.state === "SUBMITTED" ? (flow?.waitingWith?.role ?? null) : null;
// The Project Manager accepts the certificate here or in My approvals: the same step.
export function acceptCertification(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, certificationAccept, flag);
  waitsForManager(g, row);
  return atomic(deps.db, () => {
    act(g, certificationType, row.id, { action: "approve", comment: textOf(r.body?.comment, "The note is too long", { most: 500 }) ?? undefined }, key);
    return readCertification(g, row.id);
  });
}
// Only at the last step: the Billing Manager has seen it before.
export function waitsForManager(g, row) {
  const flow = protocolOf(g, certificationType, row.id),
    step = stepOf(g, row, flow);
  check(step, 409, "Only a certification that waits for acceptance is decided");
  check(step === "PM", 409, "The Billing Manager checks it first");
  check(flow.canAct.includes("approve"), 403, "Client billing access denied");
}
export function readCertification(g, id) {
  const c = g.s.find(table, id);
  return {
    id: c.id,
    version: c.version,
    projectId: c.project_id,
    billId: c.bill_id,
    reference: c.reference,
    stage: c.stage,
    state: c.state,
    source: c.source,
    byName: c.certified_by_name ?? c.recommended_by_name ?? c.checked_by_name,
    on: c.certified_on ?? c.recommended_on ?? c.checked_on,
    docRef: c.client_doc_ref,
    submittedPaise: c.submitted_paise,
    certifiedPaise: c.certified_paise,
    deductions: JSON.parse(c.deductions_json),
    workedNetPaise: c.worked_net_paise,
    netPaise: c.net_paise,
    differences: JSON.parse(c.differences_json),
    deductionDifferences: JSON.parse(c.deduction_differences_json),
    clientDeductions: JSON.parse(c.penalties_json),
    bigDifference: !!c.big_difference,
    disputedPaise: c.disputed_paise,
    note: c.note,
  };
}
export const routes = [
  ["post", "/bill/certifications", certificationRecord, recordCertification, 201],
  ["post", "/bill/certifications/:id/submit", certificationRecord, submitCertification],
  ["post", "/bill/certifications/:id/check", billCheck, checkCertification],
  ["post", "/bill/certifications/:id/return", homeView, returnCertification],
  ["post", "/bill/certifications/:id/accept", certificationAccept, acceptCertification],
];
