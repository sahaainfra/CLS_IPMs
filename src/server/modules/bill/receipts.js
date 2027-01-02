// The client's money, recorded only by Accounts from the bank statement. After
// the Accounts Manager approves it, it is allocated to the bills, stands in the
// ledger of receipts of Step 11 and goes to Accounts as a memo. The bank side is
// booked by Accounts (Step 23). ERP-138 adds the page and the follow-up.
import {
  certificationFlag as flag,
  homeView,
  receiptRecord,
  receiptType,
} from "../../../shared/bill.js";
import { adviceKinds, receiptsPath } from "../../../shared/billCert.js";
import { check } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { enterReceipt } from "../proj/billing.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { sum } from "./calc.js";
import { postMoney, tell } from "./events.js";
import { openStep } from "./followups.js";
import { closeRelease } from "./securityRequests.js";
import { invoiceAt } from "./taxInvoices.js";
import {
  billScope,
  clientPaper,
  contractOf,
  dayOf,
  linkPaper,
  listOf,
  nextNumber,
  online,
  recordScope,
  textOf,
  whole,
} from "./service.js";
const table = "bill_receipts",
  parts = "bill_receipt_allocations";
// What is still open on each certified bill: its net, less what Accounts
// approved, less what the client's advices named. The bill that was certified
// first stands first.
export const openBills = (g, exceptReceipt = "") =>
  g.s.all(
    `SELECT b.id,b.reference,b.certified_net_paise AS netPaise,b.payment_due_on AS dueOn,b.certified_on AS certifiedOn,b.ledger_bill_id AS ledgerId,b.bill_kind_detail AS kind,
      b.certified_net_paise-coalesce(sum(a.amount_paise+a.advice_paise),0) AS openPaise,coalesce(sum(a.amount_paise),0) AS receivedPaise,coalesce(sum(a.advice_paise),0) AS advicePaise
     FROM bill_bills b LEFT JOIN (SELECT a.* FROM bill_receipt_allocations a JOIN bill_receipts r ON r.id=a.receipt_id
      WHERE a.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state IN ('SUBMITTED','APPROVED') AND r.id<>?) a ON a.bill_id=b.id
     WHERE b.company_id=? AND b.project_id=? AND b.state='CERTIFIED' AND b.client_state<>'PAID' AND b.certified_net_paise IS NOT NULL AND b.deleted_at IS NULL
     GROUP BY b.id HAVING openPaise>0 ORDER BY b.certified_on,b.reference`,
    exceptReceipt,
    g.s.c,
    g.projectId,
  );
// The advice names the bills, or the oldest certified bill is paid first.
function allocate(g, b, amount, advicePaise) {
  const open = openBills(g),
    given = listOf(b.allocations, "Check the bills", 50);
  if (given.length) {
    check(
      new Set(given.map((a) => a?.billId)).size === given.length,
      422,
      "Check the amount for each bill",
    );
    const rows = given.map((a) => {
      const bill = open.find((x) => x.id === a?.billId);
      check(
        bill && whole(a.amountPaise, 1, bill.openPaise),
        422,
        "Check the amount for each bill",
      );
      check(a.advicePaise == null || whole(a.advicePaise), 422, "Check the advice");
      return { bill, amountPaise: a.amountPaise, advicePaise: a.advicePaise ?? null };
    });
    check(sum(rows) === amount, 422, "The amounts of the bills do not add up");
    // The advice says for which bill it took something off, or all of it is for the first.
    const split = rows.some((r) => r.advicePaise !== null);
    check(!split || sum(rows, "advicePaise") === advicePaise, 422, "Check the advice");
    return rows.map((r, i) => ({ ...r, advicePaise: split ? (r.advicePaise ?? 0) : i ? 0 : advicePaise }));
  }
  let left = amount;
  const rows = [];
  for (const bill of open) {
    if (!left) break;
    // What the advice took off belongs to the first bill, so less money closes it.
    const off = rows.length ? 0 : advicePaise,
      part = Math.min(left, bill.openPaise - off);
    check(part > 0, 422, "Check the amount for each bill");
    rows.push({ bill, amountPaise: part, advicePaise: off });
    left -= part;
  }
  check(!left, 422, "This is more than the open bills");
  return rows;
}
// `kept` is what the entry of Accounts adds (ERP-168): the bank account and the advice
// beside the certificate, head by head.
export function recordReceipt(deps, r, key, kept = {}) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, receiptRecord, flag),
    contract = contractOf(g),
    bankRef = textOf(b.bankRef, "Enter the bank reference (UTR)", {
      needed: true,
      most: 60,
    });
  check(whole(b.amountPaise, 1), 422, "Enter the amount");
  const advice = listOf(b.adviceDeductions, "Check the advice", 20).map((d) => {
      check(whole(d?.amountPaise, 1), 422, "Check the advice");
      // The taxes keep their code for the returns (ERP-145, Step 23).
      const code = Object.hasOwn(adviceKinds, d.kind ?? "") ? d.kind : "OTHER";
      return {
        code,
        kind:
          code === "OTHER"
            ? textOf(d.words ?? (d.kind === "OTHER" ? null : d.kind), "Say what the advice names", { needed: true, most: 60 })
            : adviceKinds[code],
        amountPaise: d.amountPaise,
      };
    }),
    file = b.adviceFileId
      ? clientPaper(g, b.adviceFileId, "Attach the payment advice")
      : null;
  check(!advice.length || file, 422, "Attach the payment advice");
  check(
    !g.s.one(
      "SELECT 1 FROM bill_receipts WHERE company_id=? AND bank_ref=? AND deleted_at IS NULL",
      g.s.c,
      bankRef,
    ),
    409,
    "This bank reference is recorded already",
  );
  return atomic(deps.db, () => {
    const rows = allocate(g, b, b.amountPaise, sum(advice)),
      reference = nextNumber(g, "BILL_RCPT", key),
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: contract.id,
        reference,
        received_on: dayOf(b.receivedOn, "Check the day", {
          needed: true,
          latest: g.day,
        }),
        amount_paise: b.amountPaise,
        bank_ref: bankRef,
        advice_file_id: file,
        advice_deductions_json: JSON.stringify(advice),
        state: "SUBMITTED",
        note: textOf(b.note, "The note is too long", { most: 500 }),
        ...kept,
      });
    if (file) linkPaper(g, table, id, file, reference, key);
    for (const row of rows) {
      check(
        row.amountPaise + row.advicePaise <= row.bill.openPaise,
        422,
        "This is more than the open bills",
      );
      g.s.save(parts, {
        project_id: g.projectId,
        receipt_id: id,
        bill_id: row.bill.id,
        amount_paise: row.amountPaise,
        advice_paise: row.advicePaise,
        short_paise: row.bill.openPaise - row.amountPaise - row.advicePaise,
      });
    }
    sendForApproval(
      g,
      { type: receiptType, id, number: reference, amount: b.amountPaise },
      key,
    );
    return readReceipt(g, id);
  });
}
export const allocationsOf = (g, receiptId) =>
  g.s.all(
    "SELECT * FROM bill_receipt_allocations WHERE company_id=? AND receipt_id=? AND deleted_at IS NULL ORDER BY rowid",
    g.s.c,
    receiptId,
  );
const approvedOn = (g, billId) =>
  g.s.one(
    `SELECT coalesce(sum(a.amount_paise+a.advice_paise),0) n FROM bill_receipt_allocations a JOIN bill_receipts r ON r.id=a.receipt_id
     WHERE a.company_id=? AND a.bill_id=? AND a.deleted_at IS NULL AND r.deleted_at IS NULL AND r.state='APPROVED'`,
    g.s.c,
    billId,
  ).n;
function settle(g, bill, on) {
  if (bill.client_state === "PAID" || approvedOn(g, bill.id) < bill.certified_net_paise) return;
  g.s.save("bill_bills", { client_state: "PAID", paid_on: on }, bill);
  openStep(g, bill, "PAID", { doneOn: on });
  tell(g, "client_bill.paid", { docId: bill.id, docNo: bill.reference, on });
}
// A credit or debit note of the tax invoice that changes what the client owes (ERP-139).
export function changeNet(g, bill, paise, on) {
  const netPaise = bill.certified_net_paise + paise;
  check(whole(bill.certified_net_paise) && whole(netPaise), 409, "Only a certified bill gets this note");
  // A paid bill is open again when more is owed now.
  g.s.save("bill_bills", { certified_net_paise: netPaise, ...(bill.client_state === "PAID" && approvedOn(g, bill.id) < netPaise && { client_state: "CERTIFIED", paid_on: null }) }, bill);
  settle(g, g.s.find("bill_bills", bill.id), on);
}
function approve(deps, x, row) {
  const g = billScope(deps, x.actor, x.projectId, homeView, flag);
  g.s.save(table, { state: "APPROVED" }, row);
  if (row.release_id) closeRelease(g, row);
  for (const a of allocationsOf(g, row.id)) {
    const bill = own(g, "bill_bills", a.bill_id);
    g.s.save(
      parts,
      {
        fin_receipt_id: enterReceipt(g, {
          billId: bill.ledger_bill_id,
          reference: row.reference + " " + bill.reference,
          on: row.received_on,
          amountPaise: a.amount_paise,
        }),
      },
      a,
    );
    // Another receipt of the same bill may still wait for approval, so only what
    // Accounts approved makes a bill paid.
    settle(g, bill, row.received_on);
    invoiceAt(g, "PAYMENT", bill.id);
  }
  // What is still short of a bill after this money, for who follows it up (ERP-140, ERP-141).
  const open = new Map(openBills(g).map((b) => [b.id, b]));
  for (const a of allocationsOf(g, row.id)) {
    const b = open.get(a.bill_id);
    if (b) tell(g, "payment.short", { docId: b.id, docNo: b.reference, receiptId: row.id, shortPaise: b.openPaise, on: row.received_on });
  }
  tell(g, "receipt.approved", { docId: row.id, docNo: row.reference, amountPaise: row.amount_paise, on: row.received_on });
  postMoney(g, "receipt_memo", {
    docType: "CLIENT_RECEIPT",
    docId: row.id,
    docNo: row.reference,
    postingDate: row.received_on,
    amountPaise: row.amount_paise,
    party: contractOf(g).client_code,
    taxSplit: {
      advice: sum(JSON.parse(row.advice_deductions_json)),
      short: sum(allocationsOf(g, row.id), "short_paise"),
    },
  });
}
export const receiptResolver = (deps) =>
  paperResolver(deps, {
    type: receiptType,
    table,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => `${receiptsPath}?project=${x.project_id}&id=${x.doc_id}`,
    approved: (g, row) => approve(deps, g, row),
    // A receipt that came back frees its bills; Accounts records it again.
    returned(g, row, remark) {
      g.s.save(
        table,
        {
          state: remark ? "RETURNED" : "WITHDRAWN",
          note: remark ?? row.note,
          bank_ref: row.bank_ref + " (" + row.reference + ")",
        },
        row,
      );
    },
    send: () => check(false, 409, "Record the receipt again"),
  });
export function readReceipt(g, id) {
  const r = g.s.find(table, id);
  return {
    id: r.id,
    reference: r.reference,
    receivedOn: r.received_on,
    amountPaise: r.amount_paise,
    bankRef: r.bank_ref,
    state: r.state,
    allocations: allocationsOf(g, id).map((a) => ({
      billId: a.bill_id,
      amountPaise: a.amount_paise,
      advicePaise: a.advice_paise,
      shortPaise: a.short_paise,
    })),
  };
}
export const readOne = (deps, actor, id) => {
  const g = recordScope(deps, actor, table, id, homeView, flag);
  return readReceipt(g, id);
};
export const routes = [
  ["post", "/bill/receipts", receiptRecord, recordReceipt, 201],
];
