// The letters about a guarantee that is not of a client contract: an extension, the return
// of our guarantee or of our earnest money, and the hand-back of a guarantee that we hold.
// The CFO approves (chain FIN_BANK_LETTER of the protocol). The ERP writes and prints the
// letter and sends nothing. A guarantee of a client contract has its letters in Client
// billing (ERP-140); the same button opens one there.
import { guaranteesCreate, guaranteesFlag, guaranteesPath, guaranteesView, isDeposit, letterOpen, letterType } from "../../../../shared/finGuarantees.js";
import { guaranteesPath as clientPath } from "../../../../shared/billGuarantees.js";
import { rupees } from "../../../../shared/billDeductions.js";
import { longDay, printPaper } from "../../core/documentFormats.js";
import { emit } from "../../../platform/events/index.js";
import { requestGuarantee } from "../../bill/guarantees.js";
import { clientPaper, dayOf, linkPaper, online, textOf } from "../../bill/service.js";
import { extendGuarantee, guaranteeAction } from "../../ctr/guarantees.js";
import { dropPaper, paperResolver, sendForApproval } from "../../engg/papers.js";
import { check } from "../../eng/validators.js";
import { atomic, store } from "../../updates/store.js";
import { letterTable, numberOf, oneRow, table } from "./register.js";
/** What may be written now: an extension while the guarantee is needed, its return after. */
export function lettersNow(row) {
  if (row.end || row.paying || row.claimOpen) return [];
  if (row.over) return [row.direction === "GIVEN" ? "RETURN" : "HANDBACK"];
  return isDeposit(row.form) ? [] : ["EXTEND"];
}
const named = (x) =>
  (isDeposit(x.form) ? "earnest money" + (x.instrument ? ", paid by " + x.instrument : "") : (x.form === "LC" ? "letter of credit " : "bank guarantee ") + (x.instrument ?? x.number)) +
  (x.bank && !isDeposit(x.form) ? " of " + x.bank : "") +
  " for " +
  rupees(x.amountPaise);
function write(row, { kind, until, note }) {
  const given = row.direction === "GIVEN",
    about = row.about ? ` for ${row.about}` : "",
    bank = { name: row.bank ? "The Branch Manager, " + row.bank : "The Branch Manager" },
    party = { name: row.party };
  const letter = {
    EXTEND: () => ({
      to: given ? bank : party,
      subject: "Extension of " + named(row),
      paras: [
        given ? `We gave ${row.party} the ${named(row)}${about}.` : `We hold your ${named(row)}${about}.`,
        row.validTo && `It is valid to ${longDay(row.validTo)}.`,
        given ? `Please extend it to ${longDay(until)} for the same amount and send us the amendment.` : `Please have it extended to ${longDay(until)} for the same amount and send us the amendment of your bank before it ends.`,
      ],
    }),
    RETURN: () => ({
      to: party,
      subject: (isDeposit(row.form) ? "Refund of " : "Return of ") + named(row),
      paras: isDeposit(row.form)
        ? [`You hold our ${named(row)}${about}.`, "Its purpose is over.", "Please refund it to our bank account and send us the advice of the payment."]
        : [`You hold our ${named(row)}${about}.`, "Its purpose is over.", "Please return the original with your letter of discharge."],
    }),
    HANDBACK: () => ({
      to: party,
      subject: "Return of your " + named(row),
      paras: [`We hold your ${named(row)}${about}.`, "Its purpose is over. We return the original with this letter and have no claim under it.", "Please confirm that you received it."],
    }),
  }[kind]();
  return { ...letter, paras: [...letter.paras, note].filter(Boolean) };
}
function fields(g, row, kind, b) {
  const until = kind === "EXTEND" ? dayOf(b.until ?? row.neededUntil, "Enter until when it is extended", { needed: true }) : null,
    note = textOf(b.note, "The note is too long", { most: 500 });
  check(!until || (until > g.day && (!row.validTo || until > row.validTo)), 422, "Choose a day after the last day of the guarantee");
  return { kind, until_on: until, letter_json: JSON.stringify({ ...write(row, { kind, until, note }), note }) };
}
const answerOf = (id, row) => ({ id, guaranteeId: row.id });
export function draftLetter(deps, a, id, b = {}, key) {
  online(b);
  const { g, row } = oneRow(deps, a, id, guaranteesCreate);
  check(lettersNow(row).includes(b.kind), 422, "This letter does not fit the guarantee now");
  if (row.source === "PROJ") {
    const r = requestGuarantee(deps, { actor: a, params: { id: row.sourceId }, body: { kind: b.kind === "EXTEND" ? "RENEW" : "RETURN", until: b.until, note: b.note } }, key);
    return { ...answerOf(r.id, row), link: clientPath + "?" + new URLSearchParams({ project: row.projectId, id: r.id, q: "requests" }) };
  }
  check(
    !g.s.one(`SELECT 1 FROM ${letterTable} WHERE company_id=? AND guarantee_id=? AND state IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL`, g.s.c, row.id, JSON.stringify(letterOpen)),
    409,
    "A letter is on its way already",
  );
  return atomic(deps.db, () =>
    answerOf(g.s.save(letterTable, { project_id: g.projectId, guarantee_id: row.id, reference: numberOf(g.s, "GTL", g.day), ...fields(g, row, b.kind, b) }), row),
  );
}
function letter(deps, a, id, right = guaranteesCreate) {
  const l = store(deps, a).find(letterTable, String(id));
  check(l, 404, "Letter not found");
  return { l, ...oneRow(deps, a, l.guarantee_id, right) };
}
export function changeLetter(deps, a, id, b = {}) {
  const { l, g, row } = letter(deps, a, id);
  check(l.state === "DRAFT", 409, "Only a draft can be changed");
  check(b.version === l.version, 409, "Record changed");
  return atomic(deps.db, () => answerOf(g.s.save(letterTable, fields(g, row, l.kind, { until: b.until ?? l.until_on, note: b.note }), l), row));
}
/** The letter is written again on the day it goes for approval. */
export function submitLetter(deps, a, id, b, key) {
  online(b);
  const { l, g, row } = letter(deps, a, id);
  check(l.state === "DRAFT", 409, "Only a draft can go for approval");
  check(lettersNow(row).includes(l.kind), 409, "This letter does not fit the guarantee now");
  return atomic(deps.db, () => {
    g.s.save(letterTable, { ...fields(g, row, l.kind, { until: l.until_on, note: JSON.parse(l.letter_json).note }), state: "IN_APPROVAL", sent_back: null }, l);
    sendForApproval(g, { type: letterType, id: l.id, number: l.reference }, key);
    return answerOf(l.id, row);
  });
}
export function withdrawLetter(deps, a, id, b, key) {
  const { l, g, row } = letter(deps, a, id);
  check(["DRAFT", "APPROVED"].includes(l.state), 409, "Only a letter that did not leave can be withdrawn");
  return atomic(deps.db, () => {
    if (l.state === "DRAFT") dropPaper(g, letterType, l.id, key);
    return answerOf(g.s.save(letterTable, { state: "WITHDRAWN" }, l), row);
  });
}
/** A person sent the letter outside the ERP. */
export function letterSent(deps, a, id, b = {}) {
  online(b);
  const { l, g, row } = letter(deps, a, id);
  check(l.state === "APPROVED", 409, "The letter is not approved yet, or is sent already");
  return atomic(deps.db, () =>
    answerOf(
      g.s.save(letterTable, { state: "SENT", sent_on: dayOf(b.on, "Check the day", { needed: true, latest: g.day }), sent_ref: textOf(b.letterNo, "Enter the number of our letter", { needed: true, most: 80 }) }, l),
      row,
    ),
  );
}
// The paper that came back changes the guarantee in its own home.
function change(g, l, row, kept, b, on, file) {
  const { deps, s, actor } = g,
    source = s.find({ SUB: "ctr_sub_guarantees", TENDER: "tdr_emd" }[row.source] ?? table, row.sourceId ?? row.id);
  if (l.kind === "EXTEND") {
    const validTo = dayOf(b.validTo, "Enter the last day of the guarantee", { needed: true }),
      claim = dayOf(b.claimUntil, "Check the last day for a claim");
    check(!row.validTo || validTo > row.validTo, 422, "The new last day has to be after the old one");
    check(!claim || claim >= validTo, 422, "The last day for a claim is not before the last day of the guarantee");
    if (row.source === "SUB") extendGuarantee(deps, actor, source.id, validTo, l.reference);
    if (row.source === "TENDER") s.save("tdr_emd", { valid_to: validTo }, source);
    s.save(table, { file_id: file, ...(row.source === "OWN" && { valid_to: validTo, claim_until: claim ?? kept.claim_until }) }, kept);
  } else if (row.source === "SUB") guaranteeAction(deps, { actor, params: { id: source.id }, body: { version: source.version, action: "RETURN" } });
  else if (row.source === "TENDER") {
    const tender = s.find("tdr_tenders", source.tender_id);
    s.save("tdr_emd", { outcome: "REFUNDED", outcome_on: on }, source);
    emit(deps, actor, "bd.post.bg_released", {
      docType: "TDR_EMD",
      docId: source.id,
      docNo: source.reference,
      projectId: tender.filed_under,
      tenderId: tender.id,
      party: source.payee,
      costCode: "SOH-TDR",
      amountPaise: source.amount_paise,
      postingDate: on,
    });
  } else s.save(table, { end_word: "RETURNED", ended_on: on }, kept);
}
export function letterAnswer(deps, a, id, b = {}, key) {
  online(b);
  const { l, g, row, kept } = letter(deps, a, id);
  check(l.state === "SENT", 409, "Record first that the letter was sent");
  check(!isDeposit(row.form), 409, "Enter the money that came back. It closes the letter");
  const file = clientPaper(g, b.fileId, "Attach the paper of the bank or the client"),
    on = dayOf(b.on, "Check the day", { needed: true, latest: g.day });
  check(on >= l.sent_on, 422, "The answer is not before our letter");
  return atomic(deps.db, () => {
    change(g, l, row, kept, b, on, file);
    g.s.save(letterTable, { state: "CLOSED", answered_on: on, answer_ref: textOf(b.letterNo, "Enter the number of the letter", { needed: true, most: 80 }), answer_file_id: file }, l);
    linkPaper(g, letterTable, l.id, file, l.reference, key);
    return answerOf(l.id, row);
  });
}
export async function printLetter(deps, a, id, q) {
  const { l, g } = letter(deps, a, id, guaranteesView),
    // Loaded with the first print: the boxes of the signatures belong to Subcontracts.
    { signPeople } = await import("../../ctr/protocolPrint.js"),
    text = JSON.parse(l.letter_json),
    issued = ["APPROVED", "SENT", "CLOSED"].includes(l.state),
    day = longDay(l.sent_on ?? g.day);
  return printPaper(deps, a, {
    formatNo: "CLS/ADM/F-01",
    docType: letterType,
    docId: l.id,
    projectId: l.project_id,
    issued,
    q,
    data: {
      number: l.reference,
      date: day,
      to: text.to,
      details: [
        ["Number", l.reference],
        ["Date", day],
      ],
      subject: text.subject,
      paras: text.paras,
      people: issued || l.state === "IN_APPROVAL" ? signPeople(deps, a, letterType, l.id) : [],
    },
  });
}
export const letterResolver = (deps) => {
  const base = paperResolver(deps, {
    type: letterType,
    table: letterTable,
    right: guaranteesView,
    flag: guaranteesFlag,
    waiting: "IN_APPROVAL",
    withdrawReturned: true,
    link: (x) => `${guaranteesPath}?id=${store(deps, { companyId: x.company_id }).find(letterTable, x.doc_id).guarantee_id}`,
    approved: (g, l) => g.s.save(letterTable, { state: "APPROVED" }, l),
    returned: (g, l, remark) => g.s.save(letterTable, { state: "DRAFT", sent_back: remark ?? null }, l),
    send: (d, { actor, params, body }, key) => submitLetter(d, actor, params.id, body, key),
  });
  return {
    ...base,
    // Each approval asks for the code of the person, as every money paper of Accounts does.
    stepUp: true,
    beforeAction(a, d, task, action, body) {
      base.beforeAction(a, d, task, action, body);
      check(action !== "approve" || store(deps, a).find(letterTable, d.doc_id).created_by !== a.userId, 403, "The maker cannot approve");
    },
    details: (d) => ({ letter: [JSON.parse(store(deps, { companyId: d.company_id }).find(letterTable, d.doc_id).letter_json).subject] }),
  };
};
