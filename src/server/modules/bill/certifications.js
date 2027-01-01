// What the client checked, recommended and certified. It is entered only from the
// client's own paper, which is attached. A certification counts after the Billing
// Manager and the Project Manager accept it: then the bill goes to the ledger of
// certified bills (Step 11) and once to Accounts. ERP-138 adds the dispute, the
// deductions of the client against the expected ones and the page.
import {
  certificationFlag as flag,
  certificationRecord,
  certificationType,
  differenceReasons,
  homeView,
  ledgerKinds,
  trackerPath,
} from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { enterCertifiedBill } from "../proj/billing.js";
import { recoverAdvance } from "../proj/advances.js";
import { atomic, offset } from "../updates/store.js";
import { freeEntries, itemsOf } from "./bills.js";
import { priced, shareOf, sum } from "./calc.js";
import { fillDeductions, lateMilestones } from "./deductions.js";
import { postMoney, tell } from "./events.js";
import { openStep } from "./followups.js";
import { contractRules } from "./options.js";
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
      // A stage by its share, a measured item by its quantity at the contract
      // rate, and a line without a rate (escalation) by the client's amount.
      const [got, most, paise] =
        i.stage_pct_claimed_bp != null
          ? [l.certifiedBp, i.stage_pct_claimed_bp, () => stagePaise(g, i, got)]
          : i.rate_paise
            ? [l.certifiedMilli, i.this_milli, () => priced(got, i.rate_paise)]
            : [l.certifiedPaise, i.amount_paise, () => got];
      check(whole(got, 0, most), 422, "The client cannot certify more than we claimed");
      check(
        got === most || Object.hasOwn(differenceReasons, l.reason ?? ""),
        422,
        "Give the reason of each difference",
      );
      return {
        item: i,
        milli: i.rate_paise ? got : 0,
        bp: i.stage_id ? got : null,
        paise: got === most ? i.amount_paise : paise(),
        reason: l.reason ?? null,
        note: textOf(l.note, "The note is too long", { most: 500 }),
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
export function recordCertification(deps, r, key) {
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
  const rules = contractRules(g),
    money = b.stage !== "CHECKED",
    lines = money ? certifiedLines(g, bill, b.items) : [],
    certified = sum(lines, "paise"),
    worked = money
      ? fillDeductions(g, rules, {
          id: bill.id,
          grossPaise: certified,
          kind: bill.bill_kind_detail,
          on: bill.period_to,
          materials: [],
        })
      : null,
    // Secured advance is agreed with the bill, not with its lines.
    secured = JSON.parse(bill.deductions_json).filter(
      (l) => l.kind === "SECURED_PAID",
    ),
    deductions = worked ? [...worked.lines, ...secured] : [],
    workedNet = worked && certified ? worked.netPaise + sum(secured) : 0,
    netPaise = b.netPaise ?? workedNet;
  check(!money || whole(netPaise), 422, "Check the net of the client");
  return atomic(deps.db, () => {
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
      ...(money && {
        certified_paise: certified,
        deductions_json: JSON.stringify(deductions),
        worked_net_paise: workedNet,
        net_paise: netPaise,
        differences_json: JSON.stringify(
          lines
            .filter((l) => l.paise !== l.item.amount_paise)
            .map((l) => ({
              itemId: l.item.id,
              code: l.item.item_code,
              claimedPaise: l.item.amount_paise,
              certifiedPaise: l.paise,
              reason: l.reason,
              note: l.note,
            })),
        ),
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
      for (const l of lines)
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
    return readCertification(g, id);
  });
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
  // What the client took nothing of, such as a line that is paid on testing, can
  // be claimed again with the same measurement.
  for (const i of itemsOf(g, bill.id))
    if (!i.held && !i.certified_paise) freeEntries(g, i.id);
  const paidBy = offset(on, terms.paymentDays ?? 0);
  g.s.save(table, { state: "ACCEPTED" }, row);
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
    certifiedPaise: row.certified_paise,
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
        // Refunded milestone money is a posting of its own (enterRefund).
        receivable: row.net_paise - of("WITHHELD_REFUND"),
        // What the client's own net differs from ours. Accounts sees it.
        difference: row.net_paise - row.worked_net_paise,
      },
    });
}
export const certificationResolver = (deps) =>
  paperResolver(deps, {
    type: certificationType,
    table,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => trackerPath + "?certification=" + x.doc_id,
    approved: (g, row) => accept(deps, g, row),
    returned: (g, row, remark) =>
      g.s.save(
        table,
        { state: remark ? "RETURNED" : "RECORDED", note: remark ?? row.note },
        row,
      ),
    send: submitCertification,
  });
export function readCertification(g, id) {
  const c = g.s.find(table, id);
  return {
    id: c.id,
    version: c.version,
    billId: c.bill_id,
    reference: c.reference,
    stage: c.stage,
    state: c.state,
    submittedPaise: c.submitted_paise,
    certifiedPaise: c.certified_paise,
    deductions: JSON.parse(c.deductions_json),
    workedNetPaise: c.worked_net_paise,
    netPaise: c.net_paise,
    differences: JSON.parse(c.differences_json),
  };
}
export const routes = [
  ["post", "/bill/certifications", certificationRecord, recordCertification, 201],
  ["post", "/bill/certifications/:id/submit", certificationRecord, submitCertification],
];
