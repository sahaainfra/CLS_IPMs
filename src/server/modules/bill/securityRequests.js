// The requests about our guarantees and about the money that the client keeps (ERP-140):
// extend, reduce or return a guarantee, release retention or the security deposit. The ERP
// drafts the letter, the Project Manager approves it, a person sends it outside the ERP and
// records the day; the answer on paper closes it. Released money becomes a receivable with
// the client's letter, and Accounts records its receipt.
import {
  billSubmit,
  guaranteeFlag as flag,
  homeView,
  receiptRecord,
  receiptType,
} from "../../../shared/bill.js";
import {
  guaranteeManage,
  guaranteesPath,
  isRelease,
  requestOpen,
  requestStates,
  requestType,
} from "../../../shared/billGuarantees.js";
import { dropPaper, paperResolver, sendForApproval } from "../engg/papers.js";
import { check } from "../eng/validators.js";
import { enterReceipt } from "../proj/billing.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { clearedIn } from "./advances.js";
import { sum } from "./calc.js";
import { postMoney } from "./events.js";
import { printLetter, writeLetter } from "./guaranteeLetters.js";
import { guaranteeFacts, releasedPaise, releasePlan } from "./guaranteeWords.js";
import { contractRules } from "./options.js";
import {
  billScope,
  clientPaper,
  contractOf,
  dayOf,
  linkPaper,
  may,
  nextNumber,
  online,
  recordScope,
  textOf,
  whole,
} from "./service.js";
const table = "bill_security_requests";
// ---------- what may be asked for ----------
const ledgerName = { RETENTION: "Retention", SECURITY: "Security deposit" };
// Taken from the bills that the client certified, whatever came back since.
export const deductedPaise = (g, kind) =>
  g.s.one(
    "SELECT coalesce(sum(amount_paise),0) n FROM bill_deductions WHERE company_id=? AND project_id=? AND kind=? AND party_type='CLIENT' AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    ledgerName[kind],
  ).n;
export const releaseText = (contract, kind) =>
  kind === "RETENTION"
    ? contract.retention_release
    : (JSON.parse(contract.terms || "{}")["Security deposit"]?.Release ?? null);
export const planOf = (g, contract, dates, kind) =>
  releasePlan(releaseText(contract, kind), dates, deductedPaise(g, kind), releasedPaise(g, kind));
const lastOf = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
// The day that an extension asks for when nobody names one: the end of the defects period,
// or for an advance the month in which the billing plan clears it.
export function proposedUntil(g, terms, fact, dates) {
  if (fact.neededUntil) return fact.neededUntil;
  const month = clearedIn(g, terms);
  return month ? lastOf(month) : dates.completionOn;
}
function guaranteeRequest(g, kind, x, b, { opt, terms, contract }) {
  const { facts, dates, cover } = guaranteeFacts(g, contract),
    fact = facts.find((f) => f.id === x.id),
    out = { kind, guaranteeId: x.id, amountPaise: null, untilOn: null, part: null };
  check(fact, 409, "This guarantee is returned already");
  if (kind === "RENEW") {
    check(fact.word !== "CAN_RETURN", 409, "The purpose of this guarantee is over. Ask for its return");
    out.untilOn = dayOf(b.until, "Check the day") ?? proposedUntil(g, terms, fact, dates);
    check(out.untilOn > g.day && (!x.valid_to || out.untilOn > x.valid_to), 422, "Choose a day after the last day of the guarantee");
  }
  if (kind === "REDUCE") {
    check(opt("bg_reduction"), 409, "The reduction of the advance guarantee is switched off for this contract");
    check(fact.reduceToPaise && !["ENDED", "CAN_RETURN"].includes(fact.word), 409, "This guarantee cannot be reduced now");
    out.amountPaise = fact.reduceToPaise;
  }
  if (kind === "RETURN") check(fact.word === "CAN_RETURN", 409, "The purpose of this guarantee is not over yet");
  return { ...out, facts: { guarantee: x, before: fact.before, outstandingPaise: cover.outstandingPaise } };
}
// What a guarantee covers already of other releases.
const usedOf = (g, guaranteeId, except = "") =>
  g.s.one(
    "SELECT coalesce(sum(coalesce(released_paise,amount_paise)),0) n FROM bill_security_requests WHERE company_id=? AND guarantee_id=? AND kind IN ('RETENTION','SECURITY') AND state<>'WITHDRAWN' AND id<>? AND deleted_at IS NULL",
    g.s.c,
    guaranteeId,
    except,
  ).n;
// In a draft the guarantee in exchange and the certificate may still be missing; the letter
// does not go for approval without them.
function releaseRequest(g, kind, b, { contract }, complete) {
  const { dates } = guaranteeFacts(g, contract),
    plan = planOf(g, contract, dates, kind);
  check(plan.known, 422, "The contract does not say when this money comes back. Enter the release rule in the terms of the contract");
  check(plan.duePaise > 0, 409, "By the contract this money does not come back yet");
  const given = b.guaranteeId ? own(g, "proj_guarantees", b.guaranteeId) : null;
  check(!given || given.kind === kind, 422, "Choose a guarantee that was given for this release");
  if (plan.inExchange && (complete || given)) {
    check(given, 422, "The contract asks for a bank guarantee in exchange. Enter it first and choose it");
    check(!given.valid_to || given.valid_to >= g.day, 422, "Choose a bank guarantee that is in force");
    check(given.amount_paise - usedOf(g, given.id, b.requestId) >= plan.duePaise, 422, "The bank guarantee is smaller than the money to release");
  }
  check(!complete || b.certificateFileId, 422, "Attach the completion certificate of the client");
  return {
    kind,
    guaranteeId: given?.id ?? null,
    amountPaise: plan.duePaise,
    untilOn: null,
    part: plan.duePart,
    facts: { given },
  };
}
const shape = (g, kind, b, rules, complete) =>
  isRelease(kind)
    ? releaseRequest(g, kind, b, rules, complete)
    : guaranteeRequest(g, kind, own(g, "proj_guarantees", b.guaranteeId), b, rules);
function fields(g, kind, b, rules, complete = false) {
  const { facts, ...r } = shape(g, kind, b, rules, complete),
    note = textOf(b.note, "The note is too long", { most: 500 }),
    x = facts.guarantee;
  return {
    kind,
    guarantee_id: r.guaranteeId,
    part: r.part,
    amount_paise: r.amountPaise,
    until_on: r.untilOn,
    before_json: x ? JSON.stringify({ number: x.number, amountPaise: x.amount_paise, validTo: x.valid_to }) : null,
    certificate_file_id: b.certificateFileId ?? null,
    letter_json: JSON.stringify({ ...writeLetter(g, rules.contract, { ...r, note }, facts), note }),
  };
}
const running = (g, kind, guaranteeId) =>
  g.s.one(
    `SELECT id FROM bill_security_requests WHERE company_id=? AND project_id=? AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL
     AND ${isRelease(kind) ? "kind=?" : "guarantee_id=? AND kind IN ('RENEW','REDUCE','RETURN')"}`,
    g.s.c,
    g.projectId,
    JSON.stringify(requestOpen),
    isRelease(kind) ? kind : guaranteeId,
  );
// The draft. `b` is what a person chose, or what the daily review found.
export function draftRequest(g, kind, b, key) {
  const rules = contractRules(g);
  check(!running(g, kind, b.guaranteeId), 409, "A request is on its way already");
  return atomic(g.deps.db, () => {
    const file = b.certificateFileId ? clientPaper(g, b.certificateFileId, "Attach the completion certificate of the client") : null,
      values = fields(g, kind, b, rules),
      reference = nextNumber(g, "BILL_GRQ", key),
      id = g.s.save(table, { project_id: g.projectId, contract_id: rules.contract.id, reference, ...values });
    if (file) linkPaper(g, table, id, file, reference, key + "-certificate");
    return readRequest(g, id);
  });
}
export function editRequest(deps, r, key) {
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag),
    { body: b = {} } = r;
  check(row.state === "DRAFT", 409, "Only a draft can be changed");
  check(b.version === row.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const file = b.certificateFileId ? clientPaper(g, b.certificateFileId, "Attach the completion certificate of the client") : row.certificate_file_id;
    g.s.save(
      table,
      fields(
        g,
        row.kind,
        {
          note: b.note,
          until: b.until ?? row.until_on,
          guaranteeId: isRelease(row.kind) ? (b.guaranteeId ?? row.guarantee_id) : row.guarantee_id,
          certificateFileId: file,
          requestId: row.id,
        },
        contractRules(g),
      ),
      row,
    );
    if (b.certificateFileId) linkPaper(g, table, row.id, file, row.reference, key + "-certificate");
    return readRequest(g, row.id);
  });
}
// The figures are worked out again on the day the letter goes for approval.
export function submitRequest(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag);
  check(row.state === "DRAFT", 409, "Only a draft can go for approval");
  return atomic(deps.db, () => {
    const values = fields(
      g,
      row.kind,
      {
        note: JSON.parse(row.letter_json).note,
        until: row.until_on,
        guaranteeId: row.guarantee_id,
        certificateFileId: row.certificate_file_id,
        requestId: row.id,
      },
      contractRules(g),
      true,
    );
    g.s.save(table, { ...values, state: "IN_APPROVAL", sent_back: null }, row);
    sendForApproval(g, { type: requestType, id: row.id, number: row.reference, amount: values.amount_paise ?? 0 }, key);
    return readRequest(g, row.id);
  });
}
export function withdrawRequest(deps, r, key) {
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag);
  check(["DRAFT", "APPROVED"].includes(row.state), 409, "Only a letter that did not leave can be withdrawn");
  return atomic(deps.db, () => {
    if (row.state === "DRAFT") dropPaper(g, requestType, row.id, key);
    g.s.save(table, { state: "WITHDRAWN" }, row);
    return readRequest(g, row.id);
  });
}
export const requestResolver = (deps) =>
  paperResolver(deps, {
    type: requestType,
    table,
    right: homeView,
    flag,
    waiting: "IN_APPROVAL",
    link: (x) => `${guaranteesPath}?project=${x.project_id}&id=${x.doc_id}&q=requests`,
    approved: (g, row) => g.s.save(table, { state: "APPROVED" }, row),
    returned: (g, row, remark) => g.s.save(table, { state: "DRAFT", sent_back: remark ?? null }, row),
    send: submitRequest,
  });
// ---------- outside the ERP ----------
// The Project Manager sent the letter. Nothing is sent from here.
export function recordSent(deps, r) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, billSubmit, flag),
    { body: b = {} } = r;
  check(row.state === "APPROVED", 409, "The letter is not approved yet, or is sent already");
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        state: "SENT",
        sent_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
        sent_ref: textOf(b.letterNo, "Enter the number of our letter", { needed: true, most: 80 }),
      },
      row,
    );
    return readRequest(g, row.id);
  });
}
// What the paper of the bank says from now on. The register keeps this guarantee from here
// on: a change of the contract terms does not undo it.
function changeGuarantee(g, row, b, file) {
  const x = own(g, "proj_guarantees", row.guarantee_id);
  if (row.kind === "RETURN") {
    const on = dayOf(b.on, "Check the day", { needed: true, latest: g.day });
    return g.s.save("proj_guarantees", { source: "REGISTER", returned_on: on, deleted_at: new Date(Date.parse(g.day)).toISOString() }, x);
  }
  const validTo = dayOf(b.validTo, "Enter the last day of the guarantee", { needed: row.kind === "RENEW" }) ?? x.valid_to,
    amount = row.kind === "REDUCE" ? b.amountPaise : x.amount_paise,
    claimUntil = dayOf(b.claimUntil, "Check the last day for a claim") ?? x.claim_until;
  check(row.kind !== "RENEW" || !x.valid_to || validTo > x.valid_to, 422, "The new last day has to be after the old one");
  check(row.kind !== "REDUCE" || (whole(amount, 1) && amount < x.amount_paise), 422, "The new amount has to be smaller than the old one");
  check(!claimUntil || !validTo || claimUntil >= validTo, 422, "The last day for a claim is not before the last day of the guarantee");
  return g.s.save("proj_guarantees", { source: "REGISTER", valid_to: validTo, amount_paise: amount, claim_until: claimUntil, file_id: file }, x);
}
const releaseEvent = { RETENTION: "retention_release", SECURITY: "sd_release" };
export function recordAnswer(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag),
    { body: b = {} } = r,
    release = isRelease(row.kind);
  check(row.state === "SENT", 409, "Record first that the letter was sent");
  const file = clientPaper(g, b.fileId, release ? "Attach the release letter of the client" : "Attach the paper of the bank or the client"),
    on = dayOf(b.on, "Check the day", { needed: true, latest: g.day });
  check(on >= row.sent_on, 422, "The answer is not before our letter");
  check(!release || whole(b.releasedPaise, 1, row.amount_paise), 422, "Enter the amount that the client releases, not more than we asked for");
  return atomic(deps.db, () => {
    if (!release) changeGuarantee(g, row, b, file);
    g.s.save(
      table,
      {
        state: release ? "RELEASED" : "CLOSED",
        answered_on: on,
        answer_ref: textOf(b.letterNo, "Enter the number of the letter", { needed: true, most: 80 }),
        answer_file_id: file,
        released_paise: release ? b.releasedPaise : null,
      },
      row,
    );
    linkPaper(g, table, row.id, file, row.reference, key);
    if (release)
      postMoney(g, releaseEvent[row.kind], {
        docType: "BILL_RELEASE",
        docId: row.id,
        docNo: row.reference,
        postingDate: on,
        amountPaise: b.releasedPaise,
        party: g.s.find("proj_contracts", row.contract_id).client_code,
      });
    return readRequest(g, row.id);
  });
}
// ---------- the money itself ----------
const receiptsOf = (g, id) =>
  g.s.all(
    "SELECT id,reference,received_on,amount_paise,bank_ref,state FROM bill_receipts WHERE company_id=? AND release_id=? AND state IN ('SUBMITTED','APPROVED') AND deleted_at IS NULL ORDER BY received_on,reference",
    g.s.c,
    id,
  );
// Accounts records it from the bank statement and the Accounts Manager approves it, as
// every receipt (receipts.js). It names the release and no bill.
export function recordReleaseReceipt(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, receiptRecord, flag),
    { body: b = {} } = r,
    open = (row.released_paise ?? 0) - sum(receiptsOf(g, row.id), "amount_paise"),
    bankRef = textOf(b.bankRef, "Enter the bank reference (UTR)", { needed: true, most: 60 });
  check(row.state === "RELEASED", 409, "The client has not released this money yet");
  check(whole(b.amountPaise, 1, open), 422, "Enter the amount, not more than is still open");
  check(!g.s.one("SELECT 1 FROM bill_receipts WHERE company_id=? AND bank_ref=? AND deleted_at IS NULL", g.s.c, bankRef), 409, "This bank reference is recorded already");
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_RCPT", key),
      id = g.s.save("bill_receipts", {
        project_id: g.projectId,
        contract_id: row.contract_id,
        reference,
        received_on: dayOf(b.receivedOn, "Check the day", { needed: true, latest: g.day }),
        amount_paise: b.amountPaise,
        bank_ref: bankRef,
        release_id: row.id,
        state: "SUBMITTED",
      });
    sendForApproval(g, { type: receiptType, id, number: reference, amount: b.amountPaise }, key);
    return readRequest(g, row.id);
  });
}
// Called by the approval of the receipt. In the ledger of Step 11 the money stands against
// the bill that carried the deduction last.
export function closeRelease(g, receipt) {
  const row = own(g, table, receipt.release_id),
    bill = g.s.one(
      `SELECT b.id FROM bill_deductions d JOIN bill_client_bills b ON b.id=d.bill_id WHERE d.company_id=? AND d.project_id=? AND d.kind=? AND d.party_type='CLIENT' AND d.amount_paise>0
       AND d.deleted_at IS NULL AND b.deleted_at IS NULL ORDER BY b.posted_on DESC,b.reference DESC LIMIT 1`,
      g.s.c,
      g.projectId,
      ledgerName[row.kind],
    );
  enterReceipt(g, {
    billId: bill.id,
    reference: receipt.reference + " " + row.reference,
    on: receipt.received_on,
    amountPaise: receipt.amount_paise,
  });
  if (sum(receiptsOf(g, row.id).filter((x) => x.state === "APPROVED"), "amount_paise") >= row.released_paise) g.s.save(table, { state: "CLOSED" }, row);
}
// ---------- reading ----------
const select = `SELECT r.*,x.number guarantee,x.kind guarantee_kind FROM bill_security_requests r LEFT JOIN proj_guarantees x ON x.id=r.guarantee_id WHERE r.company_id=? AND r.project_id=? AND r.deleted_at IS NULL`;
function view(g, r) {
  const { note, ...letter } = JSON.parse(r.letter_json),
    receipts = isRelease(r.kind) ? receiptsOf(g, r.id) : [];
  return {
    id: r.id,
    version: r.version,
    projectId: r.project_id,
    reference: r.reference,
    kind: r.kind,
    guaranteeId: r.guarantee_id,
    guarantee: r.guarantee,
    guaranteeKind: r.guarantee_kind,
    part: r.part,
    amountPaise: r.amount_paise,
    until: r.until_on,
    before: r.before_json ? JSON.parse(r.before_json) : null,
    letter,
    note: note ?? null,
    certificateFileId: r.certificate_file_id,
    state: r.state,
    stateWord: requestStates[r.state],
    sentBack: r.sent_back,
    madeBy: g.s.person(r.created_by)?.name ?? null,
    sentOn: r.sent_on,
    sentRef: r.sent_ref,
    answeredOn: r.answered_on,
    answerRef: r.answer_ref,
    answerFileId: r.answer_file_id,
    releasedPaise: r.released_paise,
    receipts: receipts.map((x) => ({
      id: x.id,
      reference: x.reference,
      receivedOn: x.received_on,
      amountPaise: x.amount_paise,
      state: x.state,
    })),
    openPaise: r.state === "RELEASED" ? r.released_paise - sum(receipts, "amount_paise") : 0,
  };
}
export const readRequest = (g, id) => view(g, g.s.one(select + " AND r.id=?", g.s.c, g.projectId, id));
export const requestsOf = (g) =>
  g.s
    .all(select + " ORDER BY r.state IN ('CLOSED','WITHDRAWN'),r.created_at DESC,r.reference DESC LIMIT 200", g.s.c, g.projectId)
    .map((r) => view(g, r));
export const canOf = (g) => ({
  manage: may(g, guaranteeManage),
  send: may(g, billSubmit),
  receive: may(g, receiptRecord),
});
export function printRequest(deps, r) {
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, homeView, flag);
  return printLetter(deps, r, { g, row, contract: contractOf(billScope(deps, r.actor, row.project_id, homeView, flag)) });
}
export const routes = [
  ["post", "/bill/guarantee-requests/:id", guaranteeManage, editRequest, 200],
  ["post", "/bill/guarantee-requests/:id/submit", guaranteeManage, submitRequest, 200],
  ["post", "/bill/guarantee-requests/:id/withdraw", guaranteeManage, withdrawRequest, 200],
  ["post", "/bill/guarantee-requests/:id/sent", billSubmit, recordSent, 200],
  ["post", "/bill/guarantee-requests/:id/answer", guaranteeManage, recordAnswer, 200],
  ["post", "/bill/guarantee-requests/:id/receipt", receiptRecord, recordReleaseReceipt, 201],
  ["get", "/bill/guarantee-requests/:id/print", homeView, printRequest],
];
