// The bill to the client: its draft, its approval through CLIENT_BILL, the day it goes to
// the client, its revisions, and the releases of what a gate holds. billLines.js decides
// what stands in a bill, checklist.js what has to be there before it leaves, billView.js
// shows it, billPapers.js keeps what is attached.
import {
  billCheck,
  billFlag as flag,
  billPrefix,
  billPrepare,
  billsPath,
  billSubmit,
  billType,
  homeView,
  overrideType,
} from "../../../shared/bill.js";
import { writeAudit } from "../../platform/audit/index.js";
import { check } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { own } from "../proj/provision.js";
import { atomic, instant, offset } from "../updates/store.js";
import {
  chosenByHand,
  claimedOf,
  earlierOf,
  entriesOf,
  heldBy,
  lineOfItem,
  periodOf,
  planLines,
  readHold,
  seriesOf,
  seriesPart,
} from "./billLines.js";
import { keepPaper } from "./billPapers.js";
import { readBill } from "./billView.js";
import { shareOf, sum } from "./calc.js";
import { checklist, refuseMissing, releasedLines } from "./checklist.js";
import { fillDeductions } from "./deductions.js";
import { postMoney, tell } from "./events.js";
import { registersEvery } from "../qa/contractRules.js";
import { openStep } from "./followups.js";
import { eligibility } from "./gates.js";
import { contractRules } from "./options.js";
import {
  billNumber,
  billScope,
  dayOf,
  online,
  recordScope,
  textOf,
} from "./service.js";
const table = "bill_bills",
  items = "bill_client_bill_items",
  log = "bill_gate_log";
// The measurements of a line go back to the book, for another bill.
export function freeEntries(g, itemId) {
  for (const e of entriesOf(g, itemId))
    g.s.save("bill_mb_entries", { item_id: null }, e);
}
export const itemsOf = (g, billId) =>
  g.s.all(
    "SELECT * FROM bill_client_bill_items WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    billId,
  );
export function noteGate(g, bill, item, gate, action, state, reason) {
  return g.s.save(log, {
    project_id: g.projectId,
    bill_id: bill.id,
    item_id: item?.id ?? null,
    gate: gate.gate,
    action,
    state,
    source_id: gate.id ?? null,
    source_no: gate.no ?? null,
    line_key: gate.line ?? null,
    amount_paise: item?.amount_paise ?? gate.amountPaise ?? 0,
    reason,
  });
}
function putHold(g, bill, item, hold) {
  g.s.save(
    items,
    {
      held: 1,
      held_reason: hold.reason,
      held_source_type: hold.gate,
      held_source_id: hold.id ?? null,
      held_source_no: hold.no ?? null,
    },
    item,
  );
  noteGate(g, bill, item, hold, "HELD", "OPEN", hold.reason);
  tell(g, "gate.held", {
    docId: bill.id,
    docNo: bill.reference,
    gate: hold.gate,
    sourceNo: hold.no ?? null,
    amountPaise: item.amount_paise,
  });
}
// Writes the planned lines of a draft. The plan has decided and priced them.
function writeLines(g, bill, lines) {
  for (const [i, line] of lines.entries()) {
    const f = line.fields,
      id = g.s.save(items, {
        project_id: g.projectId,
        bill_id: bill.id,
        position: i + 1,
        ...f,
        gates_json: JSON.stringify(line.gates),
        cumulative_paise: f.previous_paise + f.amount_paise,
      });
    for (const e of line.entries ?? [])
      g.s.save(
        "bill_mb_entries",
        { item_id: id, eligibility_json: JSON.stringify(line.gates) },
        g.s.find("bill_mb_entries", e.id),
      );
    if (line.hold) putHold(g, bill, g.s.find(items, id), line.hold);
  }
}
// The holds that a person placed in this draft, by the item that they hold. They stay
// when the lines are made again; what Quality holds is asked anew.
export const placedHolds = (g, billId) =>
  new Map(
    (billId ? itemsOf(g, billId) : [])
      .filter((i) => i.held && !i.held_source_id)
      .map((i) => [
        i.stage_id ?? i.milestone_id ?? i.boq_line_id ?? "code:" + i.item_code,
        { gate: i.held_source_type, id: null, no: i.held_source_no, reason: i.held_reason },
      ]),
  );
// The client may have certified an earlier bill at less since the draft was
// made: what was billed before is read again when the bill leaves.
function refreshPrevious(g, billId) {
  const seen = new Map(),
    { period_to: to, reference } = g.s.find(table, billId);
  for (const i of itemsOf(g, billId)) {
    if (i.item_kind === "MILESTONE") continue;
    if (i.stage_id) {
      const before = i.held ? i.previous_bp : claimedOf(g, i.stage_id, billId);
      if (before === i.previous_bp) continue;
      const { amount_paise: whole } = g.s.find("proj_payment_stages", i.stage_id),
        paid = shareOf(whole, before),
        done = shareOf(whole, before + i.stage_pct_claimed_bp);
      g.s.save(
        items,
        {
          previous_bp: before,
          previous_paise: paid,
          amount_paise: done - paid,
          cumulative_paise: done,
        },
        i,
      );
      continue;
    }
    // A second line of the same item goes on where the first one ends.
    const item = i.boq_line_id ?? "code:" + i.item_code,
      before = seen.get(item) ?? earlierOf(g, { boqLineId: i.boq_line_id, code: i.item_code }, { id: billId, to, reference });
    if (!i.held)
      seen.set(item, { milli: before.milli + i.this_milli, paise: before.paise + i.amount_paise });
    if (before.milli === i.previous_milli && before.paise === i.previous_paise)
      continue;
    g.s.save(
      items,
      {
        previous_milli: before.milli,
        cumulative_milli: before.milli + i.this_milli,
        previous_paise: before.paise,
        cumulative_paise: before.paise + i.amount_paise,
      },
      i,
    );
  }
}
// The totals of a draft, after its lines changed.
export function settle(g, rules, billId) {
  const bill = g.s.find(table, billId),
    all = itemsOf(g, billId),
    live = all.filter((i) => !i.held),
    held = all.filter((i) => i.held),
    grossPaise = sum(live, "amount_paise"),
    { lines, netPaise } = fillDeductions(g, rules, {
      id: bill.id,
      grossPaise,
      kind: bill.bill_kind_detail,
      on: bill.period_to,
    });
  g.s.save(
    table,
    {
      gross_paise: grossPaise,
      held_paise: sum(held, "amount_paise"),
      deductions_json: JSON.stringify(lines),
      net_paise: netPaise,
      hold_reasons_json: JSON.stringify(
        held.map((i) => ({
          itemId: i.id,
          code: i.item_code,
          source: i.held_source_type,
          no: i.held_source_no,
          reason: i.held_reason,
          amountPaise: i.amount_paise,
        })),
      ),
    },
    bill,
  );
  return g.s.find(table, billId);
}
export const stageWise = (contract) => /stage payment/i.test(contract.bill_cycle ?? "");
// RA for measured items, STAGE, MILESTONE, and MIXED when a bill has more than one.
export function kindOf(list, final) {
  if (final) return "FINAL";
  const kinds = new Set(list.map((i) => (["BOQ", "EXTRA"].includes(i.item_kind) ? "RA" : i.item_kind)));
  return kinds.size > 1 ? "MIXED" : ([...kinds][0] ?? "RA");
}
// The last bill of work of this contract. Registers go with every other bill
// where the contract says so. partId: the last one of the series of this part.
export const lastBill = (g, exceptId = "", partId = null) =>
  g.s.one(
    "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND id<>? AND (? IS NULL OR billing_part_id=?) AND bill_kind_detail<>'ESCALATION' AND state NOT IN ('WITHDRAWN','SUPERSEDED') AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT 1",
    g.s.c,
    g.projectId,
    exceptId,
    partId,
    partId,
  );
// The billing terms say every or each alternate bill; the quality rules of the contract
// (ERP-109) may say every third one. The one that asks more often counts.
export function registersDue(g, terms, partId = null) {
  const every = Math.min(
    ...[{ EVERY: 1, ALTERNATE: 2 }[terms.registersRule], registersEvery(g)].filter(Boolean),
  );
  if (!Number.isFinite(every)) return 0;
  // The bills since the last one that brought its registers.
  const before = g.s.all(
      "SELECT alternate_registers_due due FROM bill_bills WHERE company_id=? AND project_id=? AND (? IS NULL OR billing_part_id=?) AND bill_kind_detail<>'ESCALATION' AND state NOT IN ('WITHDRAWN','SUPERSEDED') AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT ?",
      g.s.c,
      g.projectId,
      partId,
      partId,
      every,
    ),
    last = before.findIndex((b) => b.due);
  return Number((last < 0 ? before.length : last) >= every - 1);
}
// The draft of work of this contract, or of one part that has its own bills.
export const openDraft = (g, partId = null) =>
  g.s.one(
    "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND (? IS NULL OR billing_part_id=?) AND state='DRAFT' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL ORDER BY period_to DESC LIMIT 1",
    g.s.c,
    g.projectId,
    partId,
    partId,
  );
export const nextReference = (g, contract, part) =>
  billNumber(g, billPrefix(null, stageWise(contract)) + (part ? "-" + part.prefix : ""));
// Nobody types an amount (ERP-135). One that a request carries is not read; it stays in the
// audit trail with the person who sent it.
const typed = /(Paise|^(deductions|materials|amount|gross|net|rate))$/;
export function noteTyped(g, id, body, entity = table) {
  const sent = Object.entries(body ?? {}).filter(([key]) => typed.test(key));
  if (sent.length)
    writeAudit(
      g.deps.db,
      g.s.c,
      entity,
      id,
      null,
      { event: "typed_amount_ignored", projectId: g.projectId, sent: JSON.stringify(Object.fromEntries(sent)).slice(0, 1000) },
      g.s.me,
    );
}
// Makes a draft, or makes the lines of a draft again, from the plan of billLines.js.
// Whatever the request says of a deduction, a rate or an amount is not read.
export function saveBill(deps, r) {
  const { actor, body: b = {}, params } = r,
    old = params?.id
      ? recordScope(deps, actor, table, params.id, billPrepare, flag)
      : null,
    g = old ?? billScope(deps, actor, b.projectId, billPrepare, flag),
    rules = contractRules(g),
    period = periodOf(g, b),
    part = old ? partOfDraft(g, rules, old.row) : seriesPart(g, rules.terms, b.partId);
  if (old) {
    check(old.row.state === "DRAFT", 409, "A bill that was sent does not change");
    check(b.version === old.row.version, 409, "Record changed");
    // An escalation bill has no measured lines.
    check(old.row.bill_kind_detail !== "ESCALATION", 409, "Choose a bill");
  } else check(!openDraft(g, part?.id), 409, "Finish the draft of this contract first");
  return atomic(deps.db, () => {
    let id = old?.row.id;
    const kept = placedHolds(g, id);
    if (old) {
      for (const i of itemsOf(g, id)) {
        freeEntries(g, i.id);
        g.s.save(items, { deleted_at: instant(deps) }, i);
      }
      closeHolds(g, id);
      // A release was for the bill as it stood: the new lines ask for it again.
      for (const x of releasedLines(g, id).values())
        g.s.save(log, { action: "CLEARED" }, x);
      g.s.save(table, { ...period, override_id: null }, old.row);
    } else
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: rules.contract.id,
        billing_part_id: part?.id ?? null,
        reference: nextReference(g, rules.contract, part),
        bill_kind_detail: "RA",
        ...period,
        alternate_registers_due: registersDue(g, rules.terms, part?.id),
        note: textOf(b.note, "The note is too long", { most: 500 }),
      });
    fillLines(g, rules, id, b, { part, kept });
    noteTyped(g, id, b);
    return readBill(g, id);
  });
}
// The part of a draft that has its own series. Another bill names a part only to say that
// all its lines are of it, and one from before the series keeps all its parts.
export const partOfDraft = (g, rules, bill) =>
  seriesOf(g, rules.terms).find((p) => p.id === bill.billing_part_id && bill.reference.includes("-" + p.prefix + "-")) ?? null;
function fillLines(g, rules, id, b, { part, kept }) {
  const bill = g.s.find(table, id),
    { lines } = planLines(g, rules, b, { to: bill.period_to, part, exceptId: id, kept });
  check(lines.length, 422, chosenByHand(b) ? "Choose measurements or stages" : "Nothing is ready to be billed up to this day");
  writeLines(g, bill, lines);
  const all = itemsOf(g, id),
    parts = new Set(all.map((i) => i.part_id));
  g.s.save(
    table,
    {
      bill_kind_detail: kindOf(all, b.final === true),
      billing_part_id: part?.id ?? (parts.size === 1 ? [...parts][0] : null),
    },
    g.s.find(table, id),
  );
  settle(g, rules, id);
}
const closeHolds = (g, billId) => {
  for (const h of g.s.all(
    "SELECT * FROM bill_gate_log WHERE company_id=? AND bill_id=? AND state='OPEN' AND deleted_at IS NULL",
    g.s.c,
    billId,
  ))
    g.s.save(
      log,
      { state: "CLOSED", action: "CLEARED", closed_at: instant(g.deps), closed_by: g.s.me },
      h,
    );
};
// Holds one more line of a draft, naming the record that holds it.
export function holdLine(deps, r) {
  const { row: item, ...g } = recordScope(
      deps,
      r.actor,
      items,
      r.params.id,
      billPrepare,
      flag,
    ),
    bill = g.s.find(table, item.bill_id);
  check(bill.state === "DRAFT", 409, "A bill that was sent does not change");
  check(!item.held, 409, "This line is held already");
  const hold = readHold(r.body);
  return atomic(deps.db, () => {
    putHold(g, bill, item, hold);
    return readBill(g, settle(g, contractRules(g), bill.id).id);
  });
}
// ---------- approval and sending ----------
// Every gate of every live line is asked again. What is held since stays out from now on.
function askGates(g, rules, bill) {
  for (const i of itemsOf(g, bill.id).filter((x) => !x.held)) {
    const { gates, hold } = holdLeft(g, rules, i);
    g.s.save(items, { gates_json: JSON.stringify(gates) }, i);
    if (hold) putHold(g, bill, g.s.find(items, i.id), hold);
  }
}
export function submitBill(deps, r, key) {
  online(r.body);
  const { row: bill, ...g } = recordScope(
    deps,
    r.actor,
    table,
    r.params.id,
    billPrepare,
    flag,
  );
  check(bill.state === "DRAFT", 409, "Only a draft can be sent for approval");
  const rules = contractRules(g);
  return atomic(deps.db, () => {
    // A record that was opened after the draft was made holds its line too.
    askGates(g, rules, bill);
    // The figures of this moment: another bill may have been certified since.
    refreshPrevious(g, bill.id);
    const fresh = settle(g, rules, bill.id),
      lines = checklist(g, rules, fresh);
    refuseMissing(lines);
    g.s.save(
      table,
      {
        state: "IN_APPROVAL",
        sent_back: null,
        checklist_json: JSON.stringify(lines),
        terms_id: rules.terms.termsId,
      },
      fresh,
    );
    sendForApproval(
      g,
      {
        type: billType,
        id: bill.id,
        number: bill.reference,
        amount: fresh.gross_paise,
      },
      key,
    );
    return readBill(g, bill.id);
  });
}
const billPaper = (deps) =>
  paperResolver(deps, {
    type: billType,
    table,
    right: homeView,
    flag,
    waiting: "IN_APPROVAL",
    link: (x) => billsPath + "?id=" + x.doc_id,
    approved: (g, row) =>
      g.s.save(table, { state: "APPROVED", approved_at: instant(g.deps) }, row),
    returned: (g, row, remark) =>
      g.s.save(table, { state: "DRAFT", sent_back: remark }, row),
    send: submitBill,
  });
export function billResolver(deps) {
  const paper = billPaper(deps),
    facts = (g, id) => {
      const bill = g.s.find(table, id);
      return {
        final: bill.bill_kind_detail === "FINAL",
        override: !!bill.override_id,
      };
    };
  return {
    ...paper,
    submitContext(actor, projectId, id) {
      paper.submitContext(actor, projectId, id);
      return facts({ s: billScope(deps, actor, projectId, homeView, flag).s }, id);
    },
    resubmitContext: (actor, x) =>
      facts(recordScope(deps, actor, table, x.doc_id, homeView, flag), x.doc_id),
    resubmitAmount: (actor, x) =>
      recordScope(deps, actor, table, x.doc_id, homeView, flag).row.gross_paise,
  };
}
// The Project Manager sends the approved bill. From now on it is frozen. The gates are
// asked once more: what happened after the approval stops the bill, it is never sent
// with less than what was approved.
export function sendToClient(deps, r, key = r.params.id) {
  online(r.body);
  const { body: b = {} } = r,
    { row: bill, ...g } = recordScope(
      deps,
      r.actor,
      table,
      r.params.id,
      billSubmit,
      flag,
    ),
    on = dayOf(b.on, "Check the day", { needed: true, latest: g.day }),
    rules = contractRules(g),
    { terms, opt } = rules;
  check(bill.state === "APPROVED", 409, "Only an approved bill goes to the client");
  check(on >= bill.period_from, 422, "Check the day");
  const held = itemsOf(g, bill.id)
    .filter((i) => !i.held)
    .map((i) => ({ i, hold: holdLeft(g, rules, i).hold }))
    .filter((x) => x.hold);
  if (held.length)
    throw Object.assign(Error("A line is held since the approval. Revise the bill first"), {
      status: 422,
      iamDetails: {
        missing: held.map(({ i, hold }) => ({ key: i.item_code, label: i.description, no: hold.no, reason: hold.reason })),
      },
    });
  return atomic(deps.db, () => {
    const due = offset(on, terms.certificationDays ?? opt("certification_days")),
      lines = checklist(g, rules, bill),
      format = b.formatId ? own(g, "bill_client_formats", b.formatId) : null;
    refuseMissing(lines);
    check(!format || format.state === "APPROVED", 422, "Choose an approved format of the client");
    if (b.letterFileId)
      keepPaper(g, bill, { kind: "COVERING_LETTER", fileId: b.letterFileId, number: b.letterNo }, key + "-letter");
    g.s.save(
      table,
      {
        state: "SUBMITTED",
        client_state: "SUBMITTED",
        submitted_on: on,
        submitted_at: instant(deps),
        submitted_by: g.s.me,
        submission_ref: textOf(b.submissionRef, "Check the inward number", {
          most: 80,
        }),
        // Without a format of the client the bill goes in the format of the company.
        client_format_id: format?.id ?? null,
        checklist_json: JSON.stringify(lines),
        certification_due_on: due,
      },
      bill,
    );
    // What was held out of this bill waits for the next one.
    for (const i of itemsOf(g, bill.id)) if (i.held) freeEntries(g, i.id);
    openStep(g, bill, "SUBMITTED", { doneOn: on });
    openStep(g, bill, "CERTIFIED", { expectedOn: due });
    tell(g, "client_bill.submitted", {
      docId: bill.id,
      docNo: bill.reference,
      grossPaise: bill.gross_paise,
      on,
    });
    memo(g, bill, terms, on, bill.gross_paise);
    return readBill(g, bill.id);
  });
}
// Billed and not certified: a note for Accounts, which posts nothing by itself. The real
// posting follows the accepted certification.
const memo = (g, bill, terms, on, amountPaise) =>
  amountPaise &&
  postMoney(g, "wip_memo", {
    docType: billType,
    docId: bill.id,
    docNo: bill.reference,
    postingDate: on,
    amountPaise,
    party: terms.client,
  });
// A bill that is approved or with the client, and not certified yet, is corrected by its
// next revision. The old one stays as it was sent, with the reason.
export function reviseBill(deps, r) {
  online(r.body);
  const { row: old, ...g } = recordScope(deps, r.actor, table, r.params.id, billSubmit, flag),
    reason = textOf(r.body?.reason, "Give a reason", { needed: true, most: 300 }),
    rules = contractRules(g);
  check(old.source === "ERP", 409, "A bill from before the ERP is corrected by a credit or debit note");
  check(
    ["APPROVED", "SUBMITTED"].includes(old.state) && old.client_state !== "CERTIFIED",
    409,
    "Only a bill that the client has not certified is revised",
  );
  check(reason.length >= 5, 422, "Give a reason");
  return atomic(deps.db, () => {
    const lines = itemsOf(g, old.id).filter((i) => !i.held),
      kept = placedHolds(g, old.id),
      chosen = {
        mbEntryIds: lines.flatMap((i) => entriesOf(g, i.id).map((e) => e.id)),
        stages: lines.filter((i) => i.stage_id).map((i) => ({ stageId: i.stage_id, claimedBp: i.stage_pct_claimed_bp })),
        milestoneIds: lines.filter((i) => i.milestone_id).map((i) => i.milestone_id),
        final: old.bill_kind_detail === "FINAL",
      };
    for (const i of lines) freeEntries(g, i.id);
    closeHolds(g, old.id);
    g.s.save(table, { state: "SUPERSEDED", superseded_reason: reason }, old);
    const id = g.s.save(table, {
      project_id: g.projectId,
      contract_id: old.contract_id,
      billing_part_id: old.billing_part_id,
      reference: old.reference,
      revision: old.revision + 1,
      supersedes_id: old.id,
      bill_kind_detail: old.bill_kind_detail,
      period_from: old.period_from,
      period_to: old.period_to,
      alternate_registers_due: old.alternate_registers_due,
      note: old.note,
    });
    fillLines(g, rules, id, chosen, { part: null, kept });
    if (old.state === "SUBMITTED") memo(g, old, rules.terms, g.day, -old.gross_paise);
    tell(g, "client_bill.revised", { docId: id, docNo: old.reference, revision: old.revision + 1, reason });
    return readBill(g, id);
  });
}
// ---------- the release of a held line ----------
// A release is for the one gate that it names. When another gate holds the line
// too, the line stays held and names that one next.
function holdLeft(g, { opt }, item) {
  const released = new Set(
      g.s
        .all(
          "SELECT gate FROM bill_gate_log WHERE company_id=? AND item_id=? AND action='OVERRIDDEN' AND deleted_at IS NULL",
          g.s.c,
          item.id,
        )
        .map((r) => r.gate),
    ),
    gates = eligibility(g, opt, lineOfItem(g, item));
  return { gates, hold: heldBy(gates, released) };
}
export function askOverride(deps, r, key) {
  online(r.body);
  const { row: item, ...g } = recordScope(
      deps,
      r.actor,
      items,
      r.params.id,
      billCheck,
      flag,
    ),
    bill = g.s.find(table, item.bill_id),
    reason = textOf(r.body?.reason, "Give a reason", { most: 300 }) ?? "";
  check(bill.state === "DRAFT" && item.held, 409, "Only a held line of a draft can be released");
  check(reason.length >= 20, 422, "Give a reason of at least 20 characters");
  check(
    !g.s.one(
      "SELECT 1 FROM bill_gate_log WHERE company_id=? AND item_id=? AND action='ASKED' AND state='SUBMITTED' AND deleted_at IS NULL",
      g.s.c,
      item.id,
    ),
    409,
    "The release waits for approval already",
  );
  return atomic(deps.db, () => {
    const id = noteGate(
      g,
      bill,
      item,
      { gate: item.held_source_type, id: item.held_source_id, no: item.held_source_no },
      "ASKED",
      "SUBMITTED",
      reason,
    );
    sendForApproval(
      g,
      {
        type: overrideType,
        id,
        number: bill.reference + " · " + (item.item_code ?? item.position),
        amount: item.amount_paise,
      },
      key,
    );
    return { id, state: "SUBMITTED" };
  });
}
// A line of the checklist that is missing: the Billing Manager asks the Project Director,
// with the reason. Two lines are never released: the labour documents (clause 7A) and
// that nothing is billed that is not measured and approved.
const gateOfLine = (key) => (["MIN_INTERIM_BILL", "REGISTERS"].includes(key) ? key : "CHECKLIST");
export function askLineOverride(deps, r, key) {
  online(r.body);
  const { row: bill, ...g } = recordScope(deps, r.actor, table, r.params.id, billCheck, flag),
    rules = contractRules(g),
    reason = textOf(r.body?.reason, "Give a reason", { most: 300 }) ?? "",
    line = checklist(g, rules, bill).find((l) => l.key === r.body?.key);
  check(bill.state === "DRAFT", 409, "Only a draft can get a release");
  check(line, 422, "Choose a line of the checklist");
  check(!line.never, 422, "This line cannot be released");
  check(line.word === "MISSING", 409, "This line is not missing");
  check(reason.length >= 20, 422, "Give a reason of at least 20 characters");
  check(!openRequest(g, bill.id, line.key), 409, "The release waits for approval already");
  return atomic(deps.db, () => {
    const id = noteGate(
      g,
      bill,
      null,
      { gate: gateOfLine(line.key), line: line.key, no: line.no ?? null, amountPaise: bill.gross_paise },
      "ASKED",
      "SUBMITTED",
      reason,
    );
    sendForApproval(
      g,
      { type: overrideType, id, number: bill.reference + " · " + line.label, amount: bill.gross_paise },
      key,
    );
    return { id, state: "SUBMITTED" };
  });
}
export const openRequest = (g, billId, lineKey) =>
  g.s.one(
    "SELECT * FROM bill_gate_log WHERE company_id=? AND bill_id=? AND line_key=? AND action='ASKED' AND state='SUBMITTED' AND deleted_at IS NULL",
    g.s.c,
    billId,
    lineKey,
  );
function releaseLine(deps, g, row) {
  const full = billScope(deps, g.actor, g.projectId, homeView, flag),
    bill = g.s.find(table, row.bill_id),
    line = checklist(full, contractRules(full), bill).find((l) => l.key === row.line_key);
  check(
    bill.state === "DRAFT" && line?.word === "MISSING" && bill.gross_paise === row.amount_paise,
    409,
    "The bill changed after this request",
  );
  g.s.save(
    log,
    { state: "CLOSED", action: "OVERRIDDEN", closed_at: instant(deps), closed_by: g.s.me },
    row,
  );
  g.s.save(table, { override_id: row.id }, bill);
  tell(g, "gate.released", {
    docId: bill.id,
    docNo: bill.reference,
    gate: row.gate,
    sourceNo: row.source_no,
    amountPaise: row.amount_paise,
  });
}
export const overrideResolver = (deps) =>
  paperResolver(deps, {
    type: overrideType,
    table: log,
    right: homeView,
    flag,
    waiting: "SUBMITTED",
    link: (x) => {
      const row = deps.db
        .prepare("SELECT bill_id FROM bill_gate_log WHERE company_id=? AND id=?")
        .get(x.company_id, x.doc_id);
      return billsPath + "?id=" + row?.bill_id;
    },
    approved(g, row) {
      if (!row.item_id) return releaseLine(deps, g, row);
      const full = billScope(deps, g.actor, g.projectId, homeView, flag),
        item = g.s.find(items, row.item_id),
        bill = g.s.find(table, row.bill_id);
      check(
        bill.state === "DRAFT" && item?.held,
        409,
        "The bill changed after this request",
      );
      check(
        !item.stage_id ||
          claimedOf(g, item.stage_id, bill.id) + item.stage_pct_claimed_bp <= 10000,
        409,
        "This stage is in another bill",
      );
      const rules = contractRules(full);
      closeOne(g, item.id);
      g.s.save(items, { held: 0 }, item);
      g.s.save(
        log,
        { state: "CLOSED", action: "OVERRIDDEN", closed_at: instant(deps), closed_by: g.s.me },
        row,
      );
      g.s.save(table, { override_id: row.id }, bill);
      const { hold: next } = holdLeft(full, rules, g.s.find(items, item.id));
      if (next) putHold(full, bill, g.s.find(items, item.id), next);
      settle(full, rules, bill.id);
      tell(g, "gate.released", {
        docId: bill.id,
        docNo: bill.reference,
        gate: row.gate,
        sourceNo: row.source_no,
        amountPaise: row.amount_paise,
      });
    },
    // The line stays held, and the answer stays in the log.
    returned: (g, row, remark) =>
      g.s.save(
        log,
        {
          state: remark ? "RETURNED" : "WITHDRAWN",
          action: "REFUSED",
          closed_at: instant(deps),
          closed_by: g.s.me,
        },
        row,
      ),
    send: () => check(false, 409, "Ask for the release again"),
  });
const closeOne = (g, itemId) => {
  const h = g.s.one(
    "SELECT * FROM bill_gate_log WHERE company_id=? AND item_id=? AND action='HELD' AND state='OPEN' AND deleted_at IS NULL",
    g.s.c,
    itemId,
  );
  if (h)
    g.s.save(
      log,
      { state: "CLOSED", closed_at: instant(g.deps), closed_by: g.s.me },
      h,
    );
};
export const routes = [
  ["post", "/bill/client-bills", billPrepare, saveBill, 201],
  ["put", "/bill/client-bills/:id", billPrepare, saveBill],
  ["post", "/bill/client-bills/:id/submit", billPrepare, submitBill],
  ["post", "/bill/client-bills/:id/submit-to-client", billSubmit, sendToClient],
  ["post", "/bill/client-bills/:id/revise", billSubmit, reviseBill],
  ["post", "/bill/client-bills/:id/override", billCheck, askLineOverride],
  ["post", "/bill/client-bill-items/:id/hold", billPrepare, holdLine],
  ["post", "/bill/client-bill-items/:id/override", billCheck, askOverride],
];
