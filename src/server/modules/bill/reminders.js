// The reminders to the client (ERP-138). When a certification or a payment is 7, 15 or 30
// days late the ERP writes a letter in the company format. It never sends one: the Project
// Manager reads and approves it, a person sends it and enters the day and the way.
import { billSubmit, certificationAccept, certificationFlag as flag, homeView } from "../../../shared/bill.js";
import { reminderLevels, sentWays } from "../../../shared/billCert.js";
import { fullDate } from "../../../shared/longDate.js";
import { cash } from "../../../shared/rupees.js";
import { can } from "../../platform/authz/index.js";
import { printPaper } from "../core/documentFormats.js";
import { isEnabled } from "../core/flags.js";
import { check } from "../eng/validators.js";
import { partnerOf } from "../fin/posting/parts.js";
import { own } from "../proj/provision.js";
import { atomic, instant, store, today } from "../updates/store.js";
import { daysAfter } from "./followups.js";
import { openBills } from "./receipts.js";
import { billScope, contractOf, dayOf, listOf, nextNumber, online, recordScope, textOf } from "./service.js";
import { chainOf, isShort, rulesIfApproved, shortReasons } from "./tracker.js";
const table = "bill_reminders";
// What is late on a bill today: its certification, its payment, or a part of its payment.
function late(g, bill) {
  if (bill.state === "SUBMITTED" && bill.client_state !== "CERTIFIED")
    return { kind: "CERTIFICATION", dueOn: bill.certification_due_on, amountPaise: bill.gross_paise };
  const open = openBills(g).find((b) => b.id === bill.id);
  return open ? { kind: isShort(open) ? "SHORT" : "PAYMENT", dueOn: open.dueOn, amountPaise: open.openPaise, open } : null;
}
const last = (g, billId) =>
  g.s.one(
    "SELECT max(r.received_on) day FROM bill_receipt_allocations a JOIN bill_receipts r ON r.id=a.receipt_id WHERE a.company_id=? AND a.bill_id=? AND r.state IN ('SUBMITTED','APPROVED') AND r.deleted_at IS NULL AND a.deleted_at IS NULL",
    g.s.c,
    billId,
  ).day;
// The words of the letter. The figures come from the bill; nothing is claimed that the ERP
// does not have on paper.
function wordsOf(g, bill, x, days) {
  const due = fullDate(x.dueOn),
    lateBy = days > 0 ? `, ${days} days ago` : "",
    reason = shortReasons(g, [bill.id]).get(bill.id),
    sent = `${bill.reference} for the work from ${fullDate(bill.period_from)} to ${fullDate(bill.period_to)}`;
  return {
    CERTIFICATION: {
      subject: `Certification of bill ${bill.reference}`,
      paragraphs: [
        `We submitted our bill ${sent} on ${fullDate(bill.submitted_on)}${bill.submission_ref ? " (inward number " + bill.submission_ref + ")" : ""}. Its gross value is ${cash(bill.gross_paise)}.`,
        `Under the contract the certification was due on ${due}${lateBy}. We have not received the certified bill yet.`,
        "We request you to certify the bill, or to tell us in writing what is still needed from us.",
      ],
    },
    PAYMENT: {
      subject: `Payment of bill ${bill.reference}`,
      paragraphs: [
        `Our bill ${sent} was certified on ${fullDate(bill.certified_on)} for a net amount of ${cash(bill.certified_net_paise)}.`,
        `Under the contract the payment was due on ${due}${lateBy}. We have not received it yet.`,
        "We request you to release the payment, and to send us the payment advice with the bank reference and the deductions, if any.",
      ],
    },
    SHORT: {
      subject: `Short payment of bill ${bill.reference}`,
      paragraphs: [
        `Our bill ${sent} was certified on ${fullDate(bill.certified_on)} for a net amount of ${cash(bill.certified_net_paise)}, due on ${due}.`,
        `We received ${cash(x.open?.receivedPaise ?? 0)}${last(g, bill.id) ? ", the last of it on " + fullDate(last(g, bill.id)) : ""}. An amount of ${cash(x.amountPaise)} is still open${days > 0 ? " and " + days + " days late" : ""}.`,
        reason
          ? `You gave this reason on ${fullDate(reason.toldOn)}: ${reason.words.replace(/[.\s]+$/, "")}. We request you to release the amount, or to send us the deduction memo with the clause under which it is held.`
          : "We have no written reason for the difference. We request you to release the amount, or to send us the deduction memo with the clause under which it was held.",
      ],
    },
  }[x.kind];
}
function write(g, rules, bill, x, level, key) {
  const days = Math.max(0, daysAfter(g.day, x.dueOn)),
    { subject, paragraphs } = wordsOf(g, bill, x, days),
    client = partnerOf(g.s, rules.terms.client)?.name ?? rules.terms.client,
    certifier = x.kind === "CERTIFICATION" ? chainOf(rules.terms, bill, "CERTIFIED")[0] : null;
  return g.s.save(table, {
    project_id: g.projectId,
    bill_id: bill.id,
    reference: nextNumber(g, "BILL_RMD", key),
    kind: x.kind,
    level,
    due_on: x.dueOn,
    written_on: g.day,
    amount_paise: x.amountPaise,
    addressed_to: certifier ?? client ?? "The client",
    subject,
    paragraphs_json: JSON.stringify(paragraphs),
  });
}
export const readReminder = (g, row) => ({
  id: row.id,
  version: row.version,
  projectId: row.project_id,
  billId: row.bill_id,
  bill: g.s.find("bill_bills", row.bill_id).reference,
  reference: row.reference,
  kind: row.kind,
  level: row.level,
  dueOn: row.due_on,
  writtenOn: row.written_on,
  amountPaise: row.amount_paise,
  to: row.addressed_to,
  subject: row.subject,
  paragraphs: JSON.parse(row.paragraphs_json),
  state: row.state,
  approvedBy: row.approved_by ? (g.s.person(row.approved_by)?.name ?? null) : null,
  sentOn: row.sent_on,
  sentHow: row.sent_how,
  sentRef: row.sent_ref,
  droppedReason: row.dropped_reason,
  can: { decide: row.state === "DRAFT" && can(g.actor, certificationAccept, { projectId: row.project_id }), send: row.state === "APPROVED" && can(g.actor, billSubmit, { projectId: row.project_id }) },
});
const scope = (deps, r, right) => recordScope(deps, r.actor, table, r.params.id, right, flag);
export const getReminder = (deps, r) => {
  const { row, ...g } = scope(deps, r, homeView);
  return readReminder(g, row);
};
// "Ask the client": a person wants the letter today, whatever the day. The Quantity
// Surveyor, the Billing Manager and Accounts may ask for the draft; who sees the bills may.
export function askClient(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, homeView, flag),
    bill = own(g, "bill_bills", b.billId),
    rules = rulesIfApproved(g),
    x = late(g, bill);
  check(
    ["bill.client_bill.check", "bill.certification.record", "bill.receipt.record", certificationAccept].some((right) => can(actor, right, { projectId: g.projectId })),
    403,
    "Client billing access denied",
  );
  check(rules && x?.dueOn, 409, "Nothing is open with the client on this bill");
  const open = g.s.one("SELECT * FROM bill_reminders WHERE company_id=? AND bill_id=? AND kind=? AND state IN ('DRAFT','APPROVED') AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1", g.s.c, bill.id, x.kind);
  // The draft that is there is the one to go on with.
  if (open) return readReminder(g, open);
  return atomic(deps.db, () => readReminder(g, g.s.find(table, write(g, rules, bill, x, 0, key))));
}
// The Project Manager may put the words right. The figures in them stay the ones of the bill.
export function approveReminder(deps, r) {
  online(r.body);
  const { row, ...g } = scope(deps, r, certificationAccept),
    { body: b = {} } = r,
    given = listOf(b.paragraphs, "Check the letter", 10).map((p) => textOf(p, "Check the letter", { needed: true, most: 1500 }));
  check(row.state === "DRAFT", 409, "Only a draft is approved");
  check(b.version === row.version, 409, "Record changed");
  return atomic(deps.db, () => {
    g.s.save(
      table,
      { state: "APPROVED", approved_by: g.s.me, approved_at: instant(deps), ...(given.length && { paragraphs_json: JSON.stringify(given) }) },
      row,
    );
    return readReminder(g, g.s.find(table, row.id));
  });
}
export function dropReminder(deps, r) {
  online(r.body);
  const { row, ...g } = scope(deps, r, certificationAccept);
  check(["DRAFT", "APPROVED"].includes(row.state), 409, "This letter was sent already");
  return atomic(deps.db, () => {
    g.s.save(table, { state: "DROPPED", dropped_reason: textOf(r.body?.reason, "Give a reason", { needed: true, most: 300 }) }, row);
    return readReminder(g, g.s.find(table, row.id));
  });
}
// A person has sent it. The ERP only keeps the day, the way and the number.
export function reminderSent(deps, r) {
  online(r.body);
  const { row, ...g } = scope(deps, r, billSubmit),
    { body: b = {} } = r,
    on = dayOf(b.on, "Check the day", { needed: true, latest: g.day });
  check(row.state === "APPROVED", 409, "The Project Manager approves the letter first");
  check(Object.hasOwn(sentWays, b.how ?? ""), 422, "Choose how it was sent");
  check(on >= row.written_on, 422, "Check the day");
  return atomic(deps.db, () => {
    g.s.save(table, { state: "SENT", sent_on: on, sent_how: b.how, sent_ref: textOf(b.ref, "Check the number of the document", { most: 80 }) }, row);
    return readReminder(g, g.s.find(table, row.id));
  });
}
// GET /bill/reminders/:id/print, on the letter format of the company.
export function printReminder(deps, r) {
  const { row, ...g } = scope(deps, r, homeView),
    x = readReminder(g, row),
    contract = contractOf(g);
  return printPaper(deps, r.actor, {
    formatNo: "CLS/ADM/F-01",
    docType: "BILL_REMINDER",
    docId: row.id,
    projectId: g.projectId,
    issued: ["APPROVED", "SENT"].includes(row.state),
    q: r.query ?? {},
    data: {
      number: row.reference,
      date: fullDate(row.sent_on ?? row.written_on),
      to: { name: row.addressed_to, address: "", gstin: "", state: "", contact: "" },
      details: [
        ["Our number", row.reference],
        ["Date", fullDate(row.sent_on ?? row.written_on)],
        ["Contract", contract.contract_no],
        ["Project", g.projects[0].name],
      ],
      subject: row.subject,
      paras: x.paragraphs,
      people: [{ role: "Approved by", name: x.approvedBy ?? "", designation: "Project Manager", state: x.approvedBy ? "signed" : "waiting", at: row.approved_at ? fullDate(row.approved_at.slice(0, 10)) : "" }],
    },
  });
}
// ---------- the run of each day ----------
// One letter for each of the three days. A server that was off writes only the latest one.
const lastRun = new WeakMap();
export function scheduledReminders(deps) {
  const { db } = deps,
    day = today(deps);
  if (lastRun.get(db) === day) return 0;
  let made = 0;
  for (const p of db.prepare("SELECT company_id,code FROM proj_projects WHERE deleted_at IS NULL ORDER BY company_id,code").all()) {
    if (!isEnabled(db, flag, deps.config.mode, p.company_id)) continue;
    const base = store(deps, { companyId: p.company_id, userId: null }),
      actor = base.person(base.role("BILLMGR", p.code)?.id ?? base.role("QS", p.code)?.id);
    if (!actor || !can(actor, homeView, { projectId: p.code })) continue;
    const g = billScope(deps, actor, p.code, homeView, flag),
      rules = rulesIfApproved(g);
    if (!rules?.opt("followup_letters")) continue;
    for (const bill of g.s.all(
      `SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND (state='SUBMITTED' AND client_state<>'CERTIFIED' AND certification_due_on<? OR state='CERTIFIED' AND client_state<>'PAID' AND payment_due_on<?) ORDER BY reference`,
      g.s.c,
      g.projectId,
      day,
      day,
    )) {
      const x = late(g, bill),
        level = x?.dueOn && reminderLevels.find((n) => daysAfter(day, x.dueOn) >= n);
      if (
        !level ||
        g.s.one("SELECT 1 FROM bill_reminders WHERE company_id=? AND bill_id=? AND due_on=? AND level>=? AND deleted_at IS NULL", g.s.c, bill.id, x.dueOn, level)
      )
        continue;
      atomic(db, () => {
        // A draft that nobody decided gives way to the newer letter.
        for (const old of g.s.all("SELECT * FROM bill_reminders WHERE company_id=? AND bill_id=? AND due_on=? AND state='DRAFT' AND deleted_at IS NULL", g.s.c, bill.id, x.dueOn))
          g.s.save(table, { state: "DROPPED", dropped_reason: "A newer letter took its place" }, old);
        write(g, rules, bill, x, level, `reminder-${bill.id}-${x.kind}-${x.dueOn}-${level}`);
      });
      made++;
    }
  }
  lastRun.set(db, day);
  return made;
}
export const routes = [
  ["get", "/bill/reminders/:id", homeView, getReminder],
  ["get", "/bill/reminders/:id/print", homeView, printReminder],
  ["post", "/bill/reminders", homeView, askClient, 201],
  ["post", "/bill/reminders/:id/approve", certificationAccept, approveReminder],
  ["post", "/bill/reminders/:id/drop", certificationAccept, dropReminder],
  ["post", "/bill/reminders/:id/sent", billSubmit, reminderSent],
];
