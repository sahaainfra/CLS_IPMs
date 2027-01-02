// The way of a paper of ours that the client has to answer (ERP-137): an extra item, a
// change of scope, a deviation statement. We approve it, it goes to the client on a day, and
// the answer comes back with the client's document. The answer counts after our own
// approval of it. The tables have the same columns for this.
import { billPrepare, billSubmit, certificationRecord, homeView } from "../../../shared/bill.js";
import { deviationFlag as flag } from "../../../shared/billDeviation.js";
import { check } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { atomic, instant } from "../updates/store.js";
import { clientPaper, dayOf, online, recordScope, textOf } from "./service.js";
// The state that a person reads: our yes that waits for its way to the client, and an
// answer that waits for our approval, have words of their own.
export const stateOf = (row) =>
  row.state === "SUBMITTED" && row.approved_at
    ? "TO_SEND"
    : row.state === "WITH_CLIENT" && row.answer_state === "SUBMITTED"
      ? "ANSWER"
      : row.state;
export const isOpen = (row) => ["DRAFT", "RETURNED"].includes(row.state);
// table, type, answerType; link(row); amountOf(row); readAnswer(g, row, body) gives what the
// client said as data, or refuses it; accept(g, row, answer) writes it after the approval;
// scopeOf(row): the Project Director decides too, because the contract changes.
export function answeredPaper({ table, type, answerType, link, amountOf, readAnswer, accept, scopeOf = () => false }) {
  const scope = (deps, r, right) => recordScope(deps, r.actor, table, r.params.id, right, flag),
    fresh = (g, row) => g.s.find(table, row.id);
  function submit(deps, r, key) {
    online(r.body);
    const { row, ...g } = scope(deps, r, billPrepare);
    check(isOpen(row) || row.state === "WITHDRAWN", 409, "Only a draft can be sent for approval");
    return atomic(deps.db, () => {
      g.s.save(table, { state: "SUBMITTED", sent_back: null, approved_at: null }, row);
      sendForApproval(g, { type, id: row.id, number: row.reference, amount: amountOf(row) }, key);
      return { id: row.id, state: "SUBMITTED" };
    });
  }
  function send(deps, r) {
    online(r.body);
    const { row, ...g } = scope(deps, r, billSubmit),
      b = r.body ?? {};
    check(stateOf(row) === "TO_SEND", 409, "Only an approved paper goes to the client");
    const on = dayOf(b.on, "Check the day", { needed: true, latest: g.day });
    check(on >= row.approved_at.slice(0, 10), 422, "The day cannot be before our approval");
    return atomic(deps.db, () => {
      g.s.save(table, { state: "WITH_CLIENT", sent_on: on, sent_ref: textOf(b.sentRef, "Check the inward number", { most: 80 }) }, row);
      return { id: row.id, state: "WITH_CLIENT" };
    });
  }
  function answer(deps, r, key) {
    online(r.body);
    const { row, ...g } = scope(deps, r, certificationRecord),
      b = r.body ?? {};
    check(row.state === "WITH_CLIENT", 409, "This paper is not with the client");
    check(row.answer_state !== "SUBMITTED", 409, "The answer waits for approval already");
    const fileId = clientPaper(g, b.fileId, "Attach the client's document"),
      on = dayOf(b.on, "Check the day", { needed: true, latest: g.day });
    check(on >= row.sent_on, 422, "The client cannot answer before the paper was sent");
    const said = { ...readAnswer(g, row, b), on, fileId, ref: textOf(b.ref, "Check the number", { most: 80 }) };
    return atomic(deps.db, () => {
      g.s.save(table, { answer_json: JSON.stringify(said), answer_state: "SUBMITTED", sent_back: null }, row);
      sendForApproval(g, { type: answerType, id: row.id, number: row.reference + " · Answer", amount: amountOf(row) }, key);
      return { id: row.id, state: "ANSWER" };
    });
  }
  const resolver = (deps) => ({
      ...paperResolver(deps, {
        type,
        table,
        right: homeView,
        flag,
        waiting: "SUBMITTED",
        link,
        approved: (g, row) => g.s.save(table, { approved_at: instant(deps) }, row),
        returned: (g, row, remark) => g.s.save(table, { state: remark ? "RETURNED" : "WITHDRAWN", sent_back: remark }, row),
        send: submit,
      }),
      chain: "BILL_VARIATION",
    }),
    answerResolver = (deps) => {
      const paper = paperResolver(deps, {
          type: answerType,
          table,
          stateKey: "answer_state",
          right: homeView,
          flag,
          waiting: "SUBMITTED",
          link,
          approved(g, row) {
            const said = JSON.parse(row.answer_json);
            accept(g, row, said);
            g.s.save(table, { answer_state: "APPROVED" }, fresh(g, row));
          },
          returned: (g, row, remark) => g.s.save(table, { answer_state: remark ? "RETURNED" : "WITHDRAWN", sent_back: remark }, row),
          send: () => check(false, 409, "Record the answer again"),
        }),
        facts = (g, id) => ({ scope: scopeOf(g.s.find(table, id)) });
      return {
        ...paper,
        chain: "BILL_VARIATION_ANSWER",
        submitContext(actor, projectId, id) {
          paper.submitContext(actor, projectId, id);
          return paper.factsOf(actor, id, (g) => facts(g, id));
        },
        resubmitContext: (actor, x) => paper.factsOf(actor, x.doc_id, (g) => facts(g, x.doc_id)),
      };
    };
  return { submit, send, answer, resolver, answerResolver };
}
