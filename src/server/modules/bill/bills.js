// The bill to the client: made from approved measurements and achieved stages,
// with previous, this and cumulative figures, the lines that a gate holds, and
// the deductions that the server fills in. Approved through CLIENT_BILL, sent to
// the client, and frozen from then on. ERP-134 adds the preview, the checklist
// page, the milestone and area lines and the revision of a sent bill.
import {
  billCheck,
  billFlag as flag,
  billPrefix,
  billPrepare,
  billsPath,
  billSubmit,
  billType,
  holdSources,
  homeView,
  overrideType,
} from "../../../shared/bill.js";
import { check, valid } from "../eng/validators.js";
import { paperResolver, sendForApproval } from "../engg/papers.js";
import { own, rows } from "../proj/provision.js";
import { atomic, instant, offset } from "../updates/store.js";
import { priced, shareOf, sum } from "./calc.js";
import { fillDeductions } from "./deductions.js";
import { tell } from "./events.js";
import { openStep } from "./followups.js";
import { ask, eligibility, holdSourceOf } from "./gates.js";
import { contractRules } from "./options.js";
import {
  billNumber,
  billScope,
  dayOf,
  listOf,
  online,
  recordScope,
  textOf,
} from "./service.js";
const table = "bill_bills",
  items = "bill_client_bill_items",
  log = "bill_gate_log",
  // The states in which the lines of a bill are taken.
  taken = "('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED','CERTIFIED')";
// The measurements of a line go back to the book, for another bill.
export function freeEntries(g, itemId) {
  for (const e of entriesOf(g, itemId))
    g.s.save("bill_mb_entries", { item_id: null }, e);
}
const entriesOf = (g, itemId) =>
  g.s.all(
    "SELECT * FROM bill_mb_entries WHERE company_id=? AND item_id=? AND deleted_at IS NULL",
    g.s.c,
    itemId,
  );
export const itemsOf = (g, billId) =>
  g.s.all(
    "SELECT * FROM bill_client_bill_items WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    billId,
  );
// ---------- the lines ----------
// What earlier bills took of an item, as certified where the client decided.
// The key is the item of the BOQ, or its code for a bill from before the ERP.
function earlierOf(g, { boqLineId, code }, exceptId) {
  return g.s.one(
    `SELECT coalesce(sum(coalesce(i.certified_milli,i.this_milli)),0) milli,coalesce(sum(coalesce(i.certified_paise,i.amount_paise)),0) paise
     FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
     WHERE i.company_id=? AND i.project_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>? AND b.state IN ${taken}
      AND CASE WHEN ? IS NOT NULL THEN i.boq_line_id=? ELSE i.boq_line_id IS NULL AND i.item_kind='BOQ' AND i.item_code=? END`,
    g.s.c,
    g.projectId,
    exceptId ?? "",
    boqLineId ?? null,
    boqLineId ?? null,
    code ?? null,
  );
}
const twice = (list) => new Set(list).size !== list.length;
// The approved entries of the book, one line for each item, rate and part.
function measuredLines(g, ids, exceptId) {
  const chosen = listOf(ids, "Choose the measurements", 500);
  check(!twice(chosen), 409, "This measurement is in a bill already");
  const entries = chosen.map((id) => {
    const e = own(g, "bill_mb_entries", id);
    check(!e.stage_id, 422, "A stage is claimed as a stage");
    check(e.state === "APPROVED", 422, "Only an approved measurement is billed");
    check(!e.item_id, 409, "This measurement is in a bill already");
    check(e.rate_paise, 422, "This item has no rate in the contract");
    return e;
  });
  const groups = Map.groupBy(entries, (e) =>
    JSON.stringify([e.boq_line_id ?? e.item_code, e.rate_paise, e.part_id]),
  );
  return [...groups.values()].map((group) => {
    const [e] = group,
      milli = sum(group, "quantity_milli"),
      before = earlierOf(g, { boqLineId: e.boq_line_id, code: e.item_code }, exceptId);
    return {
      entries: group,
      code: e.item_code,
      wbsCode: e.wbs_code,
      fields: {
        item_kind: e.extra_item_id ? "EXTRA" : "BOQ",
        part_id: e.part_id,
        boq_line_id: e.boq_line_id,
        extra_item_id: e.extra_item_id,
        item_code: e.item_code,
        description: e.description,
        unit: e.unit,
        rate_paise: e.rate_paise,
        previous_milli: before.milli,
        this_milli: milli,
        cumulative_milli: before.milli + milli,
        previous_paise: before.paise,
        amount_paise: priced(milli, e.rate_paise),
        wbs_code: e.wbs_code,
        drawing_refs_json: JSON.stringify([
          ...new Set(group.map((x) => x.drawing_ref).filter(Boolean)),
        ]),
        photo_ids_json: JSON.stringify(
          group.flatMap((x) => JSON.parse(x.photo_ids_json)),
        ),
      },
      extra: e.extra_item_id && g.s.find("bill_extra_items", e.extra_item_id),
    };
  });
}
// How much of a stage the ledger and the bills on their way have.
function claimedOf(g, stageId, exceptId) {
  return (
    g.s.one(
      "SELECT coalesce(sum(claimed_bp),0) n FROM bill_client_lines WHERE company_id=? AND stage_id=? AND deleted_at IS NULL",
      g.s.c,
      stageId,
    ).n +
    g.s.one(
      `SELECT coalesce(sum(i.stage_pct_claimed_bp),0) n FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id
       WHERE i.company_id=? AND i.stage_id=? AND i.held=0 AND i.deleted_at IS NULL AND b.deleted_at IS NULL AND b.id<>?
        AND b.state IN ('DRAFT','IN_APPROVAL','APPROVED','SUBMITTED')`,
      g.s.c,
      stageId,
      exceptId ?? "",
    ).n
  );
}
function stageLines(g, { opt }, claims, exceptId) {
  const parts = rows(g.s, "proj_payment_parts", g.projectId),
    stages = rows(g.s, "proj_payment_stages", g.projectId);
  const chosen = listOf(claims, "Choose the stages", 200);
  check(!twice(chosen.map((c) => c?.stageId)), 409, "This stage is in a bill already");
  return chosen.map((c) => {
    const stage = own(g, "proj_payment_stages", c?.stageId);
    check(
      stage.amount_paise > 0 && !stages.some((x) => x.parent_code === stage.code),
      422,
      "Choose a stage that is paid",
    );
    // A held line may name a stage that is still with the client in another bill.
    const before = c.hold ? 0 : claimedOf(g, stage.id, exceptId),
      claimed = c.claimedBp ?? 10000 - before,
      part = parts.find((p) => p.name === stage.part);
    check(before < 10000, 409, "This stage is in a bill already");
    check(
      Number.isSafeInteger(claimed) && claimed > 0 && before + claimed <= 10000,
      422,
      "Check the share of the stage",
    );
    check(
      stage.achieved_bp >= before + claimed,
      422,
      "Only an achieved stage is billed",
    );
    check(
      before + claimed === 10000 || opt("stage_part_claim"),
      422,
      "The contract pays a stage only when it is complete",
    );
    const paid = shareOf(stage.amount_paise, before);
    return {
      stage,
      code: stage.code,
      wbsCode: stage.wbs,
      hold: c.hold,
      fields: {
        item_kind: "STAGE",
        part_id: part?.id ?? null,
        stage_id: stage.id,
        item_code: stage.code,
        description: stage.name,
        previous_bp: before,
        stage_pct_claimed_bp: claimed,
        previous_paise: paid,
        amount_paise: shareOf(stage.amount_paise, before + claimed) - paid,
        wbs_code: stage.wbs || null,
        photo_ids_json: JSON.stringify(
          stage.proof_file_id ? [stage.proof_file_id] : [],
        ),
      },
    };
  });
}
// A hold that a person places: the source, its number and the reason in words.
function readHold(h) {
  check(Object.hasOwn(holdSources, h?.source ?? ""), 422, "Choose what holds the line");
  return {
    gate: h.source,
    id: null,
    no: textOf(h.no, "Name the record", { most: 60 }),
    reason: textOf(h.reason, "Give a reason", { needed: true, most: 300 }),
  };
}
function noteGate(g, bill, item, gate, action, state, reason) {
  return g.s.save(log, {
    project_id: g.projectId,
    bill_id: bill.id,
    item_id: item?.id ?? null,
    gate: gate.gate,
    action,
    state,
    source_id: gate.id ?? null,
    source_no: gate.no ?? null,
    amount_paise: item?.amount_paise ?? 0,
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
// The first gate that holds a line, under the source that a bill knows.
const heldBy = (gates, released = new Set()) =>
  gates
    .filter((x) => x.word === "HELD")
    .map((x) => ({ ...x, gate: holdSourceOf(x.gate) }))
    .find((x) => !released.has(x.gate));
function writeLines(g, rules, bill, b) {
  const lines = [
    ...measuredLines(g, b.mbEntryIds, bill.id),
    ...stageLines(g, rules, b.stages, bill.id),
  ];
  check(lines.length, 422, "Choose measurements or stages");
  for (const [i, line] of lines.entries()) {
    const f = line.fields,
      gates = eligibility(g, rules.opt, line),
      hold = line.hold ? readHold(line.hold) : heldBy(gates),
      id = g.s.save(items, {
        project_id: g.projectId,
        bill_id: bill.id,
        position: i + 1,
        ...f,
        cumulative_paise: f.previous_paise + f.amount_paise,
      });
    for (const e of line.entries ?? [])
      g.s.save(
        "bill_mb_entries",
        { item_id: id, eligibility_json: JSON.stringify(gates) },
        e,
      );
    if (hold) putHold(g, bill, g.s.find(items, id), hold);
  }
}
// The client may have certified an earlier bill at less since the draft was
// made: what was billed before is read again when the bill leaves.
function refreshPrevious(g, billId) {
  for (const i of itemsOf(g, billId)) {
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
    const before = earlierOf(g, { boqLineId: i.boq_line_id, code: i.item_code }, billId);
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
export function settle(g, rules, billId, materials) {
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
      materials,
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
const stageWise = (contract) => /stage payment/i.test(contract.bill_cycle ?? "");
function kindOf(g, billId, final) {
  if (final) return "FINAL";
  const kinds = new Set(itemsOf(g, billId).map((i) => i.item_kind));
  if (kinds.size > 1 && kinds.has("STAGE")) return "MIXED";
  return kinds.has("STAGE") ? "STAGE" : "RA";
}
function periodOf(g, b) {
  const from = dayOf(b.periodFrom, "Check the period", { needed: true }),
    to = dayOf(b.periodTo, "Check the period", { needed: true });
  check(from <= to, 422, "Check the period");
  return { period_from: from, period_to: to };
}
// The last bill of work of this contract. Registers go with every other bill
// where the contract says so.
export const lastBill = (g, exceptId = "") =>
  g.s.one(
    "SELECT * FROM bill_bills WHERE company_id=? AND project_id=? AND id<>? AND bill_kind_detail<>'ESCALATION' AND state NOT IN ('WITHDRAWN','SUPERSEDED') AND deleted_at IS NULL ORDER BY period_to DESC,reference DESC LIMIT 1",
    g.s.c,
    g.projectId,
    exceptId,
  );
function registersDue(g, terms) {
  if (terms.registersRule === "EVERY") return 1;
  return terms.registersRule === "ALTERNATE" &&
    lastBill(g)?.alternate_registers_due === 0
    ? 1
    : 0;
}
// Makes a draft, or makes the lines of a draft again. Whatever the request says
// of a deduction, a rate or an amount is not read.
export function saveBill(deps, r) {
  const { actor, body: b = {}, params } = r,
    old = params?.id
      ? recordScope(deps, actor, table, params.id, billPrepare, flag)
      : null,
    g = old ?? billScope(deps, actor, b.projectId, billPrepare, flag),
    rules = contractRules(g),
    period = periodOf(g, b);
  if (old) {
    check(old.row.state === "DRAFT", 409, "A bill that was sent does not change");
    check(b.version === old.row.version, 409, "Record changed");
    // An escalation bill has no measured lines.
    check(old.row.bill_kind_detail !== "ESCALATION", 409, "Choose a bill");
  }
  return atomic(deps.db, () => {
    let id = old?.row.id;
    if (old) {
      for (const i of itemsOf(g, id)) {
        freeEntries(g, i.id);
        g.s.save(items, { deleted_at: instant(deps) }, i);
      }
      closeHolds(g, id);
      g.s.save(table, { ...period, override_id: null }, old.row);
    } else {
      check(
        !g.s.one(
          "SELECT 1 FROM bill_bills WHERE company_id=? AND project_id=? AND state='DRAFT' AND bill_kind_detail<>'ESCALATION' AND deleted_at IS NULL",
          g.s.c,
          g.projectId,
        ),
        409,
        "Finish the draft of this contract first",
      );
      id = g.s.save(table, {
        project_id: g.projectId,
        contract_id: rules.contract.id,
        reference: billNumber(g, billPrefix(null, stageWise(rules.contract))),
        bill_kind_detail: "RA",
        ...period,
        alternate_registers_due: registersDue(g, rules.terms),
        note: textOf(b.note, "The note is too long", { most: 500 }),
      });
    }
    writeLines(g, rules, g.s.find(table, id), b);
    const parts = new Set(itemsOf(g, id).map((i) => i.part_id));
    g.s.save(
      table,
      {
        bill_kind_detail: kindOf(g, id, b.final === true),
        billing_part_id: parts.size === 1 ? [...parts][0] : null,
      },
      g.s.find(table, id),
    );
    return readBill(g, settle(g, rules, id).id);
  });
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
// ---------- the checklist ----------
// DONE, MISSING, NOT_NEEDED or NOT_CHECKED. A missing line stops the bill.
export function checklist(g, { terms, opt }, bill) {
  const outside = (key, label, needed) => {
    if (!needed) return { key, label, word: "NOT_NEEDED" };
    const { known, found } = ask(g, key, bill);
    return {
      key,
      label,
      word: known && !found ? "DONE" : "MISSING",
      reason: known ? found?.reason : "This register is not in the ERP yet",
    };
  };
  const least = terms.partMinimum[bill.billing_part_id] ?? terms.minimumPaise,
    minimum =
      opt("min_interim_bill") &&
      least &&
      !["FINAL", "ESCALATION"].includes(bill.bill_kind_detail);
  return [
    {
      key: "MEASURED",
      label: "Measured and approved",
      locked: true,
      word: bill.gross_paise ? "DONE" : "MISSING",
    },
    {
      key: "MIN_INTERIM_BILL",
      label: "Minimum interim bill",
      word: !minimum
        ? "NOT_NEEDED"
        : bill.gross_paise >= least
          ? "DONE"
          : "MISSING",
      ...(minimum && { minimumPaise: least }),
    },
    {
      ...outside(
        "LABOUR_DOCUMENTS",
        "Labour documents with the client",
        terms.labourDocuments && opt("labour_documents_gate"),
      ),
      locked: true,
    },
    outside(
      "REGISTERS",
      "Test, material and hindrance registers",
      opt("registers_with_bill") &&
        (bill.alternate_registers_due || bill.bill_kind_detail === "FINAL"),
    ),
    opt("consumption_check") && !ask(g, "CONSUMPTION", bill).known
      ? { key: "CONSUMPTION", label: "Material consumption check", word: "NOT_CHECKED" }
      : outside("CONSUMPTION", "Material consumption check", opt("consumption_check")),
  ];
}
// ---------- approval and sending ----------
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
    for (const i of itemsOf(g, bill.id).filter((x) => !x.held)) {
      const hold = holdLeft(g, rules, i);
      if (hold) putHold(g, bill, i, hold);
    }
    // The figures of this moment: another bill may have been certified since.
    refreshPrevious(g, bill.id);
    const fresh = settle(g, rules, bill.id),
      lines = checklist(g, rules, fresh),
      missing = lines.filter((l) => l.word === "MISSING");
    if (missing.length)
      throw Object.assign(Error("The bill checklist is not complete"), {
        status: 422,
        iamDetails: { missing },
      });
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
// The Project Manager sends the approved bill. From now on it is frozen.
export function sendToClient(deps, r) {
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
    { terms, opt } = contractRules(g);
  check(bill.state === "APPROVED", 409, "Only an approved bill goes to the client");
  check(on >= bill.period_from, 422, "Check the day");
  return atomic(deps.db, () => {
    const due = offset(on, terms.certificationDays ?? opt("certification_days"));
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
    return readBill(g, bill.id);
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
  );
  return heldBy(
    eligibility(g, opt, {
      entries: entriesOf(g, item.id),
      code: item.item_code,
      wbsCode: item.wbs_code,
      stage: item.stage_id && g.s.find("proj_payment_stages", item.stage_id),
      extra: item.extra_item_id && g.s.find("bill_extra_items", item.extra_item_id),
    }),
    released,
  );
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
      const next = holdLeft(full, rules, g.s.find(items, item.id));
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
// ---------- reading ----------
export function readBill(g, id) {
  const b = g.s.find(table, id);
  return {
    id: b.id,
    version: b.version,
    projectId: b.project_id,
    reference: b.reference,
    revision: b.revision,
    kind: b.bill_kind_detail,
    periodFrom: b.period_from,
    periodTo: b.period_to,
    state: b.state,
    clientState: b.client_state,
    sentBack: b.sent_back,
    grossPaise: b.gross_paise,
    heldPaise: b.held_paise,
    netPaise: b.net_paise,
    certifiedPaise: b.certified_paise,
    certifiedNetPaise: b.certified_net_paise,
    submittedOn: b.submitted_on,
    certificationDueOn: b.certification_due_on,
    paymentDueOn: b.payment_due_on,
    registersDue: !!b.alternate_registers_due,
    deductions: JSON.parse(b.deductions_json),
    checklist: JSON.parse(b.checklist_json),
    lines: itemsOf(g, id).map((i) => ({
      id: i.id,
      kind: i.item_kind,
      code: i.item_code,
      description: i.description,
      unit: i.unit,
      ratePaise: i.rate_paise,
      previousMilli: i.previous_milli,
      thisMilli: i.this_milli,
      cumulativeMilli: i.cumulative_milli,
      previousBp: i.previous_bp,
      claimedBp: i.stage_pct_claimed_bp,
      previousPaise: i.previous_paise,
      amountPaise: i.amount_paise,
      cumulativePaise: i.cumulative_paise,
      certifiedPaise: i.certified_paise,
      held: i.held
        ? { source: i.held_source_type, no: i.held_source_no, reason: i.held_reason }
        : null,
    })),
  };
}
export function getBill(deps, r) {
  check(valid(r.params.id), 422, "Choose a bill");
  const g = recordScope(deps, r.actor, table, r.params.id, homeView, flag);
  return readBill(g, g.row.id);
}
export const routes = [
  ["post", "/bill/client-bills", billPrepare, saveBill, 201],
  ["get", "/bill/client-bills/:id", homeView, getBill],
  ["put", "/bill/client-bills/:id", billPrepare, saveBill],
  ["post", "/bill/client-bills/:id/submit", billPrepare, submitBill],
  ["post", "/bill/client-bills/:id/submit-to-client", billSubmit, sendToClient],
  ["post", "/bill/client-bill-items/:id/hold", billPrepare, holdLine],
  ["post", "/bill/client-bill-items/:id/override", billCheck, askOverride],
];
