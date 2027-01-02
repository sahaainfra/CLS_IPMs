// The money beside a guarantee: margin money that the bank blocks, its commission, and the
// earnest money that we paid, got back or lost. Each entry names our bank account, the
// reference and the advice of the bank, is approved by a second person and makes one
// journal. The commission is a cost paid in advance; each month takes its days (ERP-182).
import {
  commissionShares,
  emdEnds,
  guaranteesCreate,
  guaranteesFlag,
  guaranteesPath,
  guaranteesView,
  isDeposit,
  letterOpen,
  moneyKinds,
  moneyType,
} from "../../../../shared/finGuarantees.js";
import { defineEvent, emit } from "../../../platform/events/index.js";
import { sum } from "../../bill/calc.js";
import { clientPaper, dayOf, linkPaper, online, textOf, whole } from "../../bill/service.js";
import { dropPaper, paperResolver, sendForApproval } from "../../engg/papers.js";
import { check } from "../../eng/validators.js";
import { atomic, store } from "../../updates/store.js";
import { accountsOf } from "../paymentRuns.js";
import { letterTable, moneyTable, numberOf, oneRow, table } from "./register.js";
// The earnest money of a tender goes by the events of Tenders; a margin and a commission are ours.
export const eventOf = (kind, source) => (source === "TENDER" && kind.startsWith("EMD_") ? "bd.post." : "fin.guarantee.") + moneyKinds[kind].event;
for (const { event } of Object.values(moneyKinds))
  defineEvent("fin.guarantee." + event, {
    module: "fin",
    money: true,
    fields: ["projectId", "docType", "docId", "docNo", "amountPaise", "postingDate"],
  });
/** Entered and not withdrawn: what waits for its approval counts too. */
const entered = (money, kinds, except = null) => sum(money.filter((m) => kinds.includes(m.kind) && m.id !== except), "amount_paise");
/** What of the earnest money is still with the client. */
export const emdLeft = (row, money, except = null) => row.amountPaise - entered(money, Object.keys(emdEnds), except);
export const marginLeft = (money) => entered(money, ["MARGIN"]) - entered(money, ["MARGIN_BACK"]);
/** What a person may enter now. */
export function kindsNow(row, money) {
  if (row.direction !== "GIVEN") return [];
  const deposit = isDeposit(row.form),
    blocked = sum(money.filter((m) => m.kind === "MARGIN" && m.state === "APPROVED"), "amount_paise") - entered(money, ["MARGIN_BACK"]);
  return [
    ...(!deposit && !row.end ? ["COMMISSION", "MARGIN"] : []),
    ...(blocked > 0 ? ["MARGIN_BACK"] : []),
    ...(deposit && !row.end && !row.paying && emdLeft(row, money) > 0 ? Object.keys(emdEnds) : []),
  ];
}
function charge(g, row, b, except) {
  if (!b.chargeId) return null;
  const c = row.source === "PROJ" ? g.s.find("bill_guarantee_charges", b.chargeId) : null;
  check(c?.guarantee_id === row.sourceId && b.kind === "COMMISSION", 422, "Choose a charge of this guarantee");
  check(
    !g.s.one(`SELECT 1 FROM ${moneyTable} WHERE charge_id=? AND state<>'WITHDRAWN' AND id<>? AND deleted_at IS NULL`, c.id, except ?? ""),
    409,
    "This charge is in the books already",
  );
  return c;
}
/** The fields of an entry. What Client billing knows of a charge is not typed again. */
export function moneyFields(g, row, money, b, old = null) {
  const { s, day } = g,
    kind = old?.kind ?? b.kind,
    spec = Object.hasOwn(moneyKinds, kind ?? "") ? moneyKinds[kind] : null,
    deposit = isDeposit(row.form);
  check(spec, 422, "Choose what the money is");
  check(row.direction === "GIVEN", 422, "Margin money, commission and EMD belong to a guarantee that we gave");
  check(!kind.startsWith("EMD") === !deposit, 422, deposit ? "This is a payment and not a guarantee of a bank" : "This is a guarantee of a bank and not a payment");
  const from = charge(g, row, { ...b, kind }, old?.id),
    amount = from?.amount_paise ?? b.amountPaise,
    on = from?.charged_on ?? dayOf(b.on, "Check the day", { needed: true, latest: day });
  check(whole(amount, 1), 422, "Enter the amount");
  if (kind === "EMD_PAID") check(amount === row.amountPaise, 422, "The payment is the amount of the earnest money");
  if (kind === "MARGIN_BACK") {
    const blocked = sum(money.filter((m) => m.kind === "MARGIN" && m.state === "APPROVED"), "amount_paise") - entered(money, ["MARGIN_BACK"], old?.id);
    check(amount <= blocked, 422, "Enter the amount, not more than the margin money that is blocked");
  }
  if (Object.hasOwn(emdEnds, kind)) {
    check(!row.paying, 409, "The payment of the earnest money is not approved yet");
    check(!row.end, 409, "This earnest money is settled already");
    check(amount <= emdLeft(row, money, old?.id), 422, "Enter the amount, not more than is still with the client");
  }
  if (["MARGIN", "COMMISSION"].includes(kind)) check(!row.end, 409, "The guarantee was returned");
  check(kind !== "EMD_TO_SECURITY" || row.partyCode, 422, "The client is not in the partner master, so no security deposit can be kept in its name");
  const bank = spec.side ? accountsOf(s).find((x) => x.id === b.bankAccountId) : null,
    bankRef = spec.side ? (from?.bank_ref ?? textOf(b.bankRef, "Enter the bank reference (UTR)", { needed: true, most: 60 })) : null;
  check(!spec.side || bank, 422, "Choose our bank account");
  check(
    !bankRef ||
      !s.one(
        `SELECT 1 FROM ${moneyTable} WHERE company_id=? AND bank_account_id=? AND bank_ref=? AND kind=? AND state<>'WITHDRAWN' AND id<>? AND deleted_at IS NULL`,
        s.c,
        bank.id,
        bankRef,
        kind,
        old?.id ?? "",
      ),
    409,
    "This bank reference is recorded already",
  );
  let first = null,
    last = null,
    rate = null;
  if (kind === "COMMISSION") {
    first = dayOf(b.firstDay, "Enter the days that the commission covers") ?? row.issuedOn ?? on;
    last = dayOf(b.lastDay, "Enter the days that the commission covers") ?? row.claimUntil ?? row.validTo;
    check(last && last >= first, 422, "Enter the days that the commission covers");
    rate = b.rateBp == null ? null : b.rateBp;
    check(rate === null || whole(rate, 1, 10000), 422, "Check the rate of the commission");
  }
  return {
    kind,
    amount_paise: amount,
    on_day: on,
    bank_account_id: bank?.id ?? null,
    bank_ref: bankRef,
    first_day: first,
    last_day: last,
    rate_bp: rate,
    note: textOf(b.note, "The note is too long", { most: 300 }),
    charge_id: from?.id ?? null,
  };
}
const send = (g, m, key) => {
  g.s.save(moneyTable, { state: "IN_APPROVAL", sent_back: null }, m);
  sendForApproval(g, { type: moneyType, id: m.id, number: m.reference, amount: m.amount_paise }, key);
};
const paperOf = (g, b, file) => {
  const id = b.fileId ?? file;
  return id && id === file ? id : clientPaper(g, id, "Attach the advice of the bank or the letter");
};
/** From the first money, claim or copy on, a new wording of the contract terms does not replace
 * a client guarantee any more (the rule of ERP-140): what hangs on it would be lost. */
export function holdHome(g, row) {
  const x = row.source === "PROJ" && g.s.find("proj_guarantees", row.sourceId);
  if (x && x.source !== "REGISTER") g.s.save("proj_guarantees", { source: "REGISTER" }, x);
}
/** Saves an entry and sends it for approval. Called inside a save. */
export function keepMoney(g, row, money, b, key) {
  const values = moneyFields(g, row, money, b),
    charged = values.charge_id && g.s.find("bill_guarantee_charges", values.charge_id).file_id,
    // The copy of a demand draft stands with its deposit already (`kept`).
    file = b.kept ?? paperOf(g, b, charged),
    reference = numberOf(g.s, "GTM", g.day),
    id = g.s.save(moneyTable, { project_id: g.projectId, guarantee_id: row.id, reference, file_id: file, ...values });
  holdHome(g, row);
  if (b.fileId) linkPaper(g, moneyTable, id, file, reference, key);
  send(g, g.s.find(moneyTable, id), key + ":send");
  return id;
}
export function enterMoney(deps, a, id, { kept: _, ...b } = {}, key) {
  online(b);
  const { g, row, money } = oneRow(deps, a, id, guaranteesCreate);
  check(b.kind !== "EMD_PAID", 422, "The payment of the earnest money is entered with it");
  return atomic(deps.db, () => ({ id: keepMoney(g, row, money, b, key), guaranteeId: row.id }));
}
function entry(deps, a, id) {
  const m = store(deps, a).find(moneyTable, String(id));
  check(m, 404, "Entry not found");
  return { m, ...oneRow(deps, a, m.guarantee_id, guaranteesCreate) };
}
/** An entry that came back is put right and goes again, by its maker. */
export function changeMoney(deps, a, id, b = {}, key) {
  online(b);
  const { m, g, row, money } = entry(deps, a, id);
  check(m.created_by === a.userId, 403, "Only the maker can change it");
  check(m.state === "DRAFT", 409, "Only an entry that came back can be changed");
  check(b.version === m.version, 409, "Record changed");
  return atomic(deps.db, () => {
    const file = paperOf(g, b, m.file_id);
    g.s.save(moneyTable, { ...moneyFields(g, row, money, { ...b, chargeId: m.charge_id }, m), file_id: file }, m);
    if (file !== m.file_id) linkPaper(g, moneyTable, m.id, file, m.reference, key);
    send(g, g.s.find(moneyTable, m.id), key + ":send");
    return { id: m.id, guaranteeId: row.id };
  });
}
export function withdrawMoney(deps, a, id, b, key) {
  const { m, g, kept } = entry(deps, a, id);
  check(m.created_by === a.userId, 403, "Only the maker can change it");
  check(m.state === "DRAFT", 409, "Only an entry that came back can be withdrawn");
  return atomic(deps.db, () => {
    dropPaper(g, moneyType, m.id, key);
    g.s.save(moneyTable, { state: "WITHDRAWN" }, m);
    // Earnest money that was never paid is no deposit.
    if (m.kind === "EMD_PAID") g.s.save(table, { deleted_at: new Date(Date.parse(g.day)).toISOString() }, g.s.find(table, kept.id));
    return { id: m.id, guaranteeId: kept.id };
  });
}
// The last approval: into the books, and a deposit that is settled leaves the open list.
function approved(g, m) {
  const { s } = g,
    kept = s.find(table, m.guarantee_id),
    emd = kept.source_type === "TENDER" ? s.find("tdr_emd", kept.source_id) : null,
    tender = emd && s.find("tdr_tenders", emd.tender_id);
  s.save(moneyTable, { state: "APPROVED" }, m);
  emit(g.deps, g.actor, eventOf(m.kind, kept.source_type), {
    projectId: m.project_id,
    docType: moneyType,
    docId: m.id,
    docNo: m.reference,
    amountPaise: m.amount_paise,
    postingDate: m.on_day,
    taxSplit: {},
    ...(tender && { tenderId: tender.id, party: emd.payee, costCode: "SOH-TDR" }),
  });
  if (!Object.hasOwn(emdEnds, m.kind)) return;
  const all = s.all(`SELECT * FROM ${moneyTable} WHERE company_id=? AND guarantee_id=? AND state='APPROVED' AND deleted_at IS NULL`, s.c, kept.id),
    amount = emd?.amount_paise ?? kept.amount_paise;
  if (entered(all, Object.keys(emdEnds)) < amount) return;
  if (emd) s.save("tdr_emd", { outcome: { EMD_BACK: "REFUNDED", EMD_FORFEITED: "FORFEITED", EMD_TO_SECURITY: "TO_SECURITY" }[m.kind], outcome_on: m.on_day }, emd);
  else s.save(table, { end_word: emdEnds[m.kind], ended_on: m.on_day }, kept);
  // The money is the answer to our letter.
  const letter = s.one(
    `SELECT * FROM ${letterTable} WHERE company_id=? AND guarantee_id=? AND kind='RETURN' AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`,
    s.c,
    kept.id,
    JSON.stringify(letterOpen.filter((x) => x !== "IN_APPROVAL")),
  );
  if (letter) s.save(letterTable, letter.state === "SENT" ? { state: "CLOSED", answered_on: m.on_day < letter.sent_on ? letter.sent_on : m.on_day, answer_ref: m.reference } : { state: "WITHDRAWN" }, letter);
}
export const moneyResolver = (deps) => {
  const base = paperResolver(deps, {
    type: moneyType,
    table: moneyTable,
    right: guaranteesView,
    flag: guaranteesFlag,
    waiting: "IN_APPROVAL",
    withdrawReturned: true,
    link: (x) => `${guaranteesPath}?id=${store(deps, { companyId: x.company_id }).find(moneyTable, x.doc_id).guarantee_id}`,
    approved,
    returned: (g, m, remark) => g.s.save(moneyTable, { state: "DRAFT", sent_back: remark ?? null }, m),
    send: (d, { actor, params }, key) => {
      const { m, g } = entry(d, actor, params.id);
      atomic(d.db, () => send(g, m, key));
    },
  });
  return {
    ...base,
    // Each approval asks for the code of the person, as every money paper of Accounts does.
    stepUp: true,
    resubmitAmount: (a, d) => store(deps, a).find(moneyTable, d.doc_id).amount_paise,
    beforeAction(a, d, task, action, body) {
      base.beforeAction(a, d, task, action, body);
      check(action !== "approve" || store(deps, a).find(moneyTable, d.doc_id).created_by !== a.userId, 403, "The maker cannot approve");
    },
    details(d) {
      const s = store(deps, { companyId: d.company_id }),
        m = s.find(moneyTable, d.doc_id),
        x = s.find(table, m.guarantee_id);
      return { guarantee: [x.number, moneyKinds[m.kind].label, m.on_day, m.bank_ref, m.note].filter(Boolean) };
    },
  };
};
// ---------- the commission, month by month ----------
/** The shares of a month that no run has taken yet, for the accruals of a month. */
export function commissionDue(s, projectId, month) {
  return s
    .all(
      `SELECT m.*,g.number guarantee,g.place FROM ${moneyTable} m JOIN ${table} g ON g.id=m.guarantee_id WHERE m.company_id=? AND m.project_id=? AND m.kind='COMMISSION' AND m.state='APPROVED' AND substr(m.first_day,1,7)<=? AND m.deleted_at IS NULL ORDER BY m.reference`,
      s.c,
      projectId,
      month,
    )
    .flatMap((m) => {
      const taken = new Set(takenMonths(s, m.id).map((x) => x.month));
      return commissionShares(m.amount_paise, m.first_day, m.last_day)
        .filter((x) => x.month <= month && x.paise && !taken.has(x.month))
        .map((x) => ({ ...x, id: m.id, reference: m.reference, guarantee: m.guarantee, project: m.place === "HO" ? null : m.project_id }));
    });
}
export const takenMonths = (s, id) =>
  s.all(
    "SELECT substr(source_id,38) month,amount_paise paise FROM fin_accruals WHERE company_id=? AND kind='SPREAD' AND source_type=? AND state='CONFIRMED' AND substr(source_id,1,36)=? AND deleted_at IS NULL ORDER BY source_id",
    s.c,
    moneyType,
    id,
  );
