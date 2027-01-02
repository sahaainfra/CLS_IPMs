// The register of the guarantees that we gave to the client (ERP-140): what each one is
// for, which term asks for it, until when it has to last, and what to do next. The words
// are worked out in guaranteeWords.js. The money that the client keeps stands beside them.
import { guaranteeFlag as flag, homeView } from "../../../shared/bill.js";
import {
  guaranteeKinds,
  guaranteeManage,
  requestKinds,
  requestOpen,
  requestType,
} from "../../../shared/billGuarantees.js";
import { check } from "../eng/validators.js";
import { photosShown } from "../qa/testFiles.js";
import { atomic } from "../updates/store.js";
import { clearedIn } from "./advances.js";
import { sum } from "./calc.js";
import "./checklist.js";
import { postMoney } from "./events.js";
import { registerGate } from "./gates.js";
import { guaranteeFacts } from "./guaranteeWords.js";
import { moneyOf } from "./moneyWithClient.js";
import { contractRules } from "./options.js";
import { canOf, draftRequest, requestsOf } from "./securityRequests.js";
import { billProjects, billScope, clientPaper, contractOf, dayOf, linkPaper, online, recordScope, textOf, whole } from "./service.js";
const table = "proj_guarantees",
  fileOf = (g, id) => (id ? (photosShown(g, [id])[0] ?? null) : null);
// The sentence of the contract that asks for a guarantee of this kind (Step 11).
function termOf(contract, kind) {
  const terms = JSON.parse(contract.terms || "{}"),
    text = {
      PERFORMANCE: terms["Performance guarantee"]?.Rule,
      ADVANCE: terms["Mobilisation advance"]?.Guarantee,
      RETENTION: contract.retention_release,
      SECURITY: terms["Security deposit"]?.Release,
    }[kind];
  return typeof text === "string" ? text : null;
}
const chargesOf = (g) =>
  new Map(
    g.s
      .all("SELECT guarantee_id id,sum(amount_paise) n FROM bill_guarantee_charges WHERE company_id=? AND project_id=? AND deleted_at IS NULL GROUP BY guarantee_id", g.s.c, g.projectId)
      .map((r) => [r.id, r.n]),
  );
// What a person can ask for now. The reduction is only a hint while its option is off.
const nextOf = (x, opt) =>
  ({
    CAN_RETURN: ["RETURN"],
    ENDED: ["RENEW"],
    EXTENSION_NEEDED: ["RENEW"],
    EXPIRING: ["RENEW"],
    NO_DATE: ["RENEW"],
    VALID: ["RENEW"],
    CAN_REDUCE: opt("bg_reduction") ? ["REDUCE", "RENEW"] : ["RENEW"],
  })[x.word].concat(x.reduceToPaise && opt("bg_reduction") && !["CAN_REDUCE", "ENDED", "CAN_RETURN"].includes(x.word) ? ["REDUCE"] : []);
function registerRows(g, { contract, terms, opt }, requests, cleared) {
  const { dates, cover, facts } = guaranteeFacts(g, contract),
    charges = chargesOf(g);
  return {
    dates,
    cover,
    rows: facts
      .map((x) => {
        const open = requests.find((r) => r.guaranteeId === x.id && Object.hasOwn(requestKinds, r.kind) && ["RENEW", "REDUCE", "RETURN"].includes(r.kind) && requestOpen.includes(r.state));
        return {
          id: x.id,
          version: x.row.version,
          kind: x.row.kind,
          number: x.row.number,
          bank: x.row.bank,
          amountPaise: x.row.amount_paise,
          issuedOn: x.row.issued_on,
          validTo: x.row.valid_to,
          claimUntil: x.row.claim_until,
          term: x.row.required_by ?? termOf(contract, x.row.kind),
          file: fileOf(g, x.row.file_id),
          chargesPaise: charges.get(x.id) ?? 0,
          word: x.word,
          daysLeft: x.daysLeft,
          before: x.before,
          reduceToPaise: x.reduceToPaise,
          reductionOn: opt("bg_reduction") === true,
          // The advance lasts longer than its guarantee, by the billing plan (Step 12).
          advanceUntil: x.row.kind === "ADVANCE" && x.word !== "CAN_RETURN" && x.row.valid_to && cleared && cleared > x.row.valid_to.slice(0, 7) ? cleared : null,
          until: x.neededUntil,
          request: open ? { id: open.id, reference: open.reference, kind: open.kind, state: open.state } : null,
          next: open ? [] : nextOf(x, opt),
        };
      })
      .sort((a, b) => order.indexOf(a.word) - order.indexOf(b.word) || (a.validTo ?? "").localeCompare(b.validTo ?? "") || a.number.localeCompare(b.number)),
    terms,
  };
}
const order = ["ENDED", "EXTENSION_NEEDED", "EXPIRING", "NO_DATE", "CAN_RETURN", "CAN_REDUCE", "VALID"];
const returnedRows = (g) =>
  g.s
    .all(
      "SELECT id,kind,number,bank,amount_paise,returned_on FROM proj_guarantees WHERE company_id=? AND project_id=? AND returned_on IS NOT NULL ORDER BY returned_on DESC,number LIMIT 100",
      g.s.c,
      g.projectId,
    )
    .map((x) => ({ id: x.id, kind: x.kind, number: x.number, bank: x.bank, amountPaise: x.amount_paise, returnedOn: x.returned_on }));
export function projectGuarantees(g) {
  const rules = contractRules(g),
    requests = requestsOf(g),
    { dates, cover, rows } = registerRows(g, rules, requests, clearedIn(g, rules.terms));
  return {
    projectId: g.projectId,
    projectName: g.projects[0].name,
    contractNo: rules.contract.contract_no,
    dates,
    advance: { outstandingPaise: cover.outstandingPaise, coverBp: cover.bp, neededPaise: cover.neededPaise },
    rows,
    returned: returnedRows(g),
    totalPaise: sum(rows),
    toActCount: rows.filter((x) => ["ENDED", "EXTENSION_NEEDED", "EXPIRING", "NO_DATE"].includes(x.word)).length,
    requests: requests.map((r) => ({ ...r, certificate: fileOf(g, r.certificateFileId), answerFile: fileOf(g, r.answerFileId) })),
    money: moneyOf(g, rules),
    can: canOf(g),
  };
}
export function listGuarantees(deps, { actor, query: q = {} }) {
  const scopes = billProjects(deps, actor, q.projectId, homeView, flag).map((p) => billScope(deps, actor, p.code, homeView, flag));
  return { today: scopes[0].day, docType: requestType, projects: scopes.map(projectGuarantees) };
}
const one = (g, id) => projectGuarantees(g).rows.find((x) => x.id === id);
// A guarantee that the bank gave: with its paper, or for an earlier row what is missing.
function facts(g, b, needed) {
  const issued = dayOf(b.issuedOn, "Check the day of the guarantee", { latest: g.day }),
    validTo = dayOf(b.validTo, "Enter the last day of the guarantee", { needed }),
    claim = dayOf(b.claimUntil, "Check the last day for a claim");
  check(!issued || !validTo || validTo > issued, 422, "The last day of the guarantee is after its first day");
  check(!claim || !validTo || claim >= validTo, 422, "The last day for a claim is not before the last day of the guarantee");
  return { issued, validTo, claim };
}
export function recordGuarantee(deps, r, key) {
  online(r.body);
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, guaranteeManage, flag),
    contract = contractOf(g),
    file = clientPaper(g, b.fileId, "Attach the guarantee of the bank"),
    { issued, validTo, claim } = facts(g, b, true),
    number = textOf(b.number, "Enter the number of the guarantee", { needed: true, most: 80 });
  check(Object.hasOwn(guaranteeKinds, b.kind ?? ""), 422, "Choose what the guarantee is for");
  check(whole(b.amountPaise, 1), 422, "Enter the amount");
  check(validTo >= g.day, 422, "This guarantee has ended already");
  check(
    !g.s.one("SELECT 1 FROM proj_guarantees WHERE company_id=? AND project_id=? AND number=?", g.s.c, g.projectId, number),
    409,
    "A guarantee with this number is recorded already",
  );
  return atomic(deps.db, () => {
    const id = g.s.save(table, {
      project_id: g.projectId,
      kind: b.kind,
      number,
      bank: textOf(b.bank, "Enter the bank", { needed: true, most: 120 }),
      amount_paise: b.amountPaise,
      issued_on: issued,
      valid_to: validTo,
      claim_until: claim,
      required_by: textOf(b.requiredBy, "Check the term", { most: 200 }) ?? termOf(contract, b.kind),
      file_id: file,
      source: "REGISTER",
    });
    linkPaper(g, table, id, file, number, key);
    return one(g, id);
  });
}
// The bank, the first day, the days for a claim and the paper of a guarantee that Step 11
// has without them. Its amount and its last day change only with a paper of the bank.
export function completeGuarantee(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag),
    { body: b = {} } = r;
  check(b.version === row.version, 409, "Record changed");
  check(!b.validTo || !row.valid_to, 422, "The last day changes with the paper of the bank, by a request");
  const { issued, validTo, claim } = facts(g, { ...b, validTo: row.valid_to ?? b.validTo }, false),
    file = b.fileId ? clientPaper(g, b.fileId, "Attach the guarantee of the bank") : row.file_id;
  return atomic(deps.db, () => {
    g.s.save(
      table,
      {
        bank: textOf(b.bank, "Enter the bank", { needed: true, most: 120 }),
        issued_on: issued ?? row.issued_on,
        claim_until: claim ?? row.claim_until,
        valid_to: validTo,
        file_id: file,
        ...(!row.valid_to && validTo && { source: "REGISTER" }),
      },
      row,
    );
    if (b.fileId) linkPaper(g, table, row.id, file, row.number, key);
    return one(g, row.id);
  });
}
// The draft of a letter for one guarantee. It goes nowhere by itself.
export function requestGuarantee(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag),
    { body: b = {} } = r;
  check(["RENEW", "REDUCE", "RETURN"].includes(b.kind), 422, "Choose what to ask for");
  return draftRequest(g, b.kind, { guaranteeId: row.id, until: b.until, note: b.note }, key);
}
// What the bank took for the guarantee. Accounts books it from the bank statement.
export function recordCharge(deps, r, key) {
  online(r.body);
  const { row, ...g } = recordScope(deps, r.actor, table, r.params.id, guaranteeManage, flag),
    { body: b = {} } = r,
    bankRef = textOf(b.bankRef, "Enter the bank reference (UTR)", { needed: true, most: 60 }),
    file = b.fileId ? clientPaper(g, b.fileId, "Attach the advice of the bank") : null;
  check(whole(b.amountPaise, 1), 422, "Enter the amount");
  check(
    !g.s.one("SELECT 1 FROM bill_guarantee_charges WHERE company_id=? AND guarantee_id=? AND bank_ref=? AND deleted_at IS NULL", g.s.c, row.id, bankRef),
    409,
    "This bank reference is recorded already",
  );
  return atomic(deps.db, () => {
    const on = dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
      id = g.s.save("bill_guarantee_charges", { project_id: g.projectId, guarantee_id: row.id, charged_on: on, amount_paise: b.amountPaise, bank_ref: bankRef, file_id: file });
    if (file) linkPaper(g, "bill_guarantee_charges", id, file, row.number, key);
    postMoney(g, "guarantee_charges", { docType: "BILL_GUARANTEE_CHARGE", docId: id, docNo: row.number + " " + bankRef, postingDate: on, amountPaise: b.amountPaise, party: row.bank ?? "" });
    return one(g, row.id);
  });
}
// ---------- the gate of a bill ----------
// A guarantee that has ended while the contract still needs it stops the bill. One that the
// contract needs no more, or that ends too early, does not.
registerGate("GUARANTEES", (g) => {
  const { facts: list } = guaranteeFacts(g),
    ended = list.filter((x) => x.word === "ENDED");
  if (!list.length) return { word: "NOT_NEEDED" };
  return ended.length
    ? { no: ended.map((x) => x.row.number).join(", "), reason: "A guarantee has ended" }
    : { word: "ELIGIBLE", evidence: [["Guarantees", list.length]] };
});
export const routes = [
  ["get", "/bill/guarantees", homeView, listGuarantees],
  ["post", "/bill/guarantees", guaranteeManage, recordGuarantee, 201],
  ["post", "/bill/guarantees/:id", guaranteeManage, completeGuarantee, 200],
  ["post", "/bill/guarantees/:id/request", guaranteeManage, requestGuarantee, 201],
  ["post", "/bill/guarantees/:id/charges", guaranteeManage, recordCharge, 201],
];
