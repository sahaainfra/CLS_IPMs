// What a project had before this module: bills, certifications and receipts on
// paper. They were approved outside the ERP, so no approval is made up for them,
// and what the client certified is in the opening of Step 11 already: these rows
// name it (ledger_bill_id) and add nothing to it.
import {
  billFlag as flag,
  billPrepare,
  certificationFlag,
  certificationRecord,
  receiptRecord,
} from "../../../shared/bill.js";
import { checkLine } from "../../../shared/billRa.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { atomic } from "../updates/store.js";
import { priced } from "./calc.js";
import { changed } from "./contractTerms.js";
import { fillDeductions } from "./deductions.js";
import { carry } from "./carried.js";
import { openStep } from "./followups.js";
import { stockItems } from "./materialsAtSite.js";
import { contractRules } from "./options.js";
import { asColumns } from "./termRows.js";
import {
  billScope,
  clientPaper,
  dayOf,
  linkPaper,
  listOf,
  nextNumber,
  textOf,
  whole,
} from "./service.js";
const EARLIER = "EARLIER";
// The row of the ledger that stands for all bills before the ERP.
const opening = (g) =>
  g.s.one(
    "SELECT * FROM bill_client_bills WHERE company_id=? AND project_id=? AND deleted_at IS NULL ORDER BY posted_on,created_at LIMIT 1",
    g.s.c,
    g.projectId,
  );
function beforeTheErp(g) {
  check(
    !g.s.one(
      "SELECT 1 FROM bill_bills WHERE company_id=? AND project_id=? AND source='ERP' AND deleted_at IS NULL",
      g.s.c,
      g.projectId,
    ),
    409,
    "Earlier bills come before the first one here",
  );
}
// `state` is where the bill stood: SUBMITTED, CERTIFIED or DRAFT. The lines are
// as on the paper; the deductions are filled in as for every other bill, unless
// the client's own net is given.
// The checklist as it stood on the paper file of the bill: what was there, not worked out
// again. A line that the contract did not ask for says so.
const paperChecklist = (given) =>
  given === undefined
    ? []
    : listOf(given, "Check the checklist", 40).map((l) => {
        const line = checkLine(l?.key);
        check(line && ["DONE", "NOT_NEEDED"].includes(l.word), 422, "Check the checklist");
        return {
          ...line,
          word: l.word,
          evidence: l.evidence ? [[null, textOf(l.evidence, "Check the checklist", { most: 120 })]] : [],
        };
      });
export function recordEarlierBill(deps, r) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    rules = contractRules(g),
    ledger = opening(g),
    day = (v, message) => dayOf(v, message, { latest: g.day });
  beforeTheErp(g);
  check(["DRAFT", "SUBMITTED", "CERTIFIED"].includes(b.state), 422, "Choose the state");
  check(b.state !== "CERTIFIED" || ledger, 422, "Enter the opening of the contract first");
  check(whole(b.grossPaise), 422, "Enter the amount");
  const lines = listOf(b.lines, "Check the lines", 500);
  return atomic(deps.db, () => {
    const id = g.s.save("bill_bills", {
      project_id: g.projectId,
      contract_id: rules.contract.id,
      reference: textOf(b.reference, "Enter the number", { needed: true, most: 60 }),
      bill_kind_detail: b.kind,
      source: EARLIER,
      period_from: dayOf(b.periodFrom, "Check the period", { needed: true }),
      period_to: dayOf(b.periodTo, "Check the period", { needed: true }),
      state: b.state,
      client_state: b.clientState ?? "NOT_SENT",
      gross_paise: b.grossPaise,
      submitted_on: day(b.submittedOn, "Check the day"),
      certification_due_on: dayOf(b.certificationDueOn, "Check the day"),
      certified_on: day(b.certifiedOn, "Check the day"),
      payment_due_on: dayOf(b.paymentDueOn, "Check the day"),
      paid_on: day(b.paidOn, "Check the day"),
      certified_paise: b.certifiedPaise ?? null,
      certified_net_paise: b.certifiedNetPaise ?? null,
      ledger_bill_id: b.state === "CERTIFIED" ? ledger.id : null,
      note: textOf(b.note, "The note is too long", { most: 500 }),
      terms_id: b.state === "DRAFT" ? null : rules.terms.termsId,
      checklist_json: JSON.stringify(paperChecklist(b.checklist)),
    });
    lines.forEach((l, i) => {
      const stage = l.stageId && own(g, "proj_payment_stages", l.stageId),
        amount = stage ? stage.amount_paise : (l.amountPaise ?? priced(l.milli, l.ratePaise));
      g.s.save("bill_client_bill_items", {
        project_id: g.projectId,
        bill_id: id,
        position: i + 1,
        item_kind: stage ? "STAGE" : (l.kind ?? "BOQ"),
        part_id: l.partId ?? null,
        stage_id: stage?.id ?? null,
        stage_pct_claimed_bp: stage ? 10000 : null,
        item_code: stage?.code ?? textOf(l.code, "Check the item", { most: 60 }),
        description:
          stage?.name ?? textOf(l.description, "Check the item", { needed: true }),
        unit: stage ? null : textOf(l.unit, "Check the unit", { most: 20 }),
        rate_paise: l.ratePaise ?? null,
        this_milli: l.milli ?? 0,
        cumulative_milli: l.milli ?? 0,
        amount_paise: amount,
        cumulative_paise: amount,
        wbs_code: stage?.wbs || null,
      });
    });
    check(
      !lines.length ||
        g.s.one(
          "SELECT sum(amount_paise) n FROM bill_client_bill_items WHERE bill_id=?",
          id,
        ).n === b.grossPaise,
      422,
      "The lines do not add up to the bill",
    );
    const { lines: filled, netPaise } = fillDeductions(g, rules, {
      id,
      grossPaise: b.certifiedPaise ?? b.grossPaise,
      kind: b.kind,
      on: b.periodTo,
      materials: b.materials,
    });
    g.s.save(
      "bill_bills",
      {
        deductions_json: JSON.stringify(b.deductions ?? filled),
        net_paise: b.deductions ? (b.certifiedNetPaise ?? null) : netPaise,
      },
      g.s.find("bill_bills", id),
    );
    const bill = g.s.find("bill_bills", id);
    if (b.submittedOn) {
      openStep(g, bill, "SUBMITTED", { doneOn: b.submittedOn });
      openStep(g, bill, "CERTIFIED", {
        expectedOn: b.certificationDueOn ?? null,
        doneOn: b.certifiedOn ?? null,
      });
    }
    if (b.certifiedOn)
      openStep(g, bill, "PAID", {
        expectedOn: b.paymentDueOn ?? null,
        doneOn: b.paidOn ?? null,
      });
    return { id, reference: bill.reference };
  });
}
// The client's paper of an earlier certification.
export function recordEarlierCertification(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, certificationRecord, certificationFlag),
    bill = own(g, "bill_bills", b.billId),
    file = clientPaper(g, b.fileId, "Attach the client's document");
  check(
    bill.source === EARLIER && bill.state === "CERTIFIED",
    409,
    "Only a bill from before the ERP",
  );
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_CERT", key),
      id = g.s.save("bill_certifications", {
        project_id: g.projectId,
        bill_id: bill.id,
        reference,
        stage: "CERTIFIED",
        certified_by_name: textOf(b.byName, "Name who signed for the client", {
          needed: true,
        }),
        certified_on: bill.certified_on,
        client_doc_file_id: file,
        submitted_paise: bill.gross_paise,
        certified_paise: bill.certified_paise,
        deductions_json: bill.deductions_json,
        worked_net_paise: b.workedNetPaise ?? bill.certified_net_paise,
        net_paise: bill.certified_net_paise,
        differences_json: JSON.stringify(b.differences ?? []),
        state: "ACCEPTED",
        source: EARLIER,
      });
    linkPaper(g, "bill_certifications", id, file, bill.reference, key);
    return { id, reference };
  });
}
// A line of an earlier certificate that the client put off: it is carried forward as the
// certificates of the ERP do it (ERP-138). The certificate names it by its code.
export function carryEarlierLine(deps, r) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, certificationRecord, certificationFlag),
    c = own(g, "bill_certifications", b.certificationId),
    d = JSON.parse(c.differences_json).find((x) => x.code === b.code && !x.itemId);
  check(c.source === EARLIER && d && d.reason !== "ARITHMETIC", 422, "Choose a line of a certificate from before the ERP");
  check(
    !g.s.one("SELECT 1 FROM bill_carried_lines WHERE company_id=? AND certification_id=? AND item_code=? AND deleted_at IS NULL", g.s.c, c.id, b.code),
    409,
    "This line is carried forward already",
  );
  return atomic(deps.db, () =>
    carry(g, { id: c.bill_id }, c.id, {
      item: {
        part_id: b.partId ? own(g, "proj_payment_parts", b.partId).id : null,
        item_code: b.code,
        description: textOf(b.description, "Check the item", { needed: true }),
      },
      reason: d.reason,
      note: d.note,
      paise: d.claimedPaise - d.certifiedPaise,
    }),
  );
}
// Money that the opening receipts of Step 11 hold already.
export function recordEarlierReceipt(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, receiptRecord, certificationFlag),
    bill = own(g, "bill_bills", b.billId);
  check(
    bill.source === EARLIER && whole(bill.certified_net_paise),
    409,
    "Only a bill from before the ERP",
  );
  check(whole(b.amountPaise, 1, bill.certified_net_paise), 422, "Enter the amount");
  return atomic(deps.db, () => {
    const reference = nextNumber(g, "BILL_RCPT", key),
      short = bill.certified_net_paise - b.amountPaise,
      id = g.s.save("bill_receipts", {
        project_id: g.projectId,
        contract_id: bill.contract_id,
        reference,
        received_on: dayOf(b.receivedOn, "Check the day", { needed: true, latest: g.day }),
        amount_paise: b.amountPaise,
        bank_ref: textOf(b.bankRef, "Enter the bank reference (UTR)", {
          needed: true,
          most: 60,
        }),
        state: "APPROVED",
        source: EARLIER,
        note: textOf(b.note, "The note is too long", { most: 500 }),
      });
    g.s.save("bill_receipt_allocations", {
      project_id: g.projectId,
      receipt_id: id,
      bill_id: bill.id,
      amount_paise: b.amountPaise,
      short_paise: short,
    });
    if (!short) {
      g.s.save("bill_bills", { client_state: "PAID", paid_on: b.receivedOn }, bill);
      openStep(g, bill, "PAID", { doneOn: b.receivedOn });
    }
    return { id, reference };
  });
}
// Approved lines of the paper measurement book. They have no BOQ line yet: the
// items of the contract come with ERP-147.
const wbsOf = (g, code) => {
  check(
    !code ||
      g.s.one(
        "SELECT 1 FROM proj_wbs WHERE company_id=? AND project_id=? AND code=? AND deleted_at IS NULL",
        g.s.c,
        g.projectId,
        code,
      ),
    422,
    "Check the WBS code",
  );
  return code ?? null;
};
export function recordEarlierEntries(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    { contract } = contractRules(g);
  beforeTheErp(g);
  return atomic(deps.db, () =>
    listOf(b.entries, "Check the lines", 500).map((e, i) => {
      check(whole(e.milli, 1) && whole(e.ratePaise, 1), 422, "Enter the quantity and the rate");
      return g.s.save("bill_mb_entries", {
        project_id: g.projectId,
        contract_id: contract.id,
        part_id: e.partId ? own(g, "proj_payment_parts", e.partId).id : null,
        reference: nextNumber(g, "BILL_MB", key + "-" + i),
        source: EARLIER,
        item_code: textOf(e.code, "Check the item", { needed: true, most: 60 }),
        description: textOf(e.description, "Check the item", { needed: true }),
        unit: textOf(e.unit, "Check the unit", { needed: true, most: 20 }),
        rate_paise: e.ratePaise,
        place: textOf(e.place, "Check the place"),
        wbs_code: wbsOf(g, e.wbsCode),
        measured_on: dayOf(e.measuredOn, "Check the day", { needed: true, latest: g.day }),
        template: "QTY",
        quantity_milli: e.milli,
        state: "APPROVED",
      });
    }),
  );
}
// The measurements behind some lines of a bill from before the ERP, as the paper book
// has them. They stand in that bill already, so nobody can bill them again.
export function recordEarlierBook(deps, r, key) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, billPrepare, flag),
    { contract } = contractRules(g);
  return atomic(deps.db, () =>
    listOf(b.items, "Check the lines", 200).map((x, i) => {
      const item = own(g, "bill_client_bill_items", x.billItemId),
        bill = g.s.find("bill_bills", item.bill_id);
      check(bill.source === EARLIER && !item.held, 422, "Choose a line of a bill from before the ERP");
      check(
        !g.s.one("SELECT 1 FROM bill_mb_entries WHERE company_id=? AND item_id=? AND deleted_at IS NULL", g.s.c, item.id),
        409,
        "This line has its measurement already",
      );
      return g.s.save("bill_mb_entries", {
        project_id: g.projectId,
        contract_id: contract.id,
        part_id: item.part_id,
        reference: nextNumber(g, "BILL_MB", key + "-" + i),
        source: EARLIER,
        stage_id: item.stage_id,
        item_code: item.item_code,
        description: item.description,
        unit: item.stage_id ? "%" : item.unit,
        rate_paise: item.rate_paise,
        wbs_code: item.wbs_code,
        place: textOf(x.place, "Check the place"),
        measured_on: dayOf(x.measuredOn, "Check the day", { needed: true, latest: g.day }),
        template: "QTY",
        quantity_milli: item.stage_id ? item.stage_pct_claimed_bp * 10 : item.this_milli,
        state: "APPROVED",
        item_id: item.id,
      });
    }),
  );
}
// The billing terms that the signed contract states and Step 11 has no field
// for. The first version is as signed; ERP-132 changes it with an approval.
export function recordSignedTerms(deps, r) {
  const { actor, body: b = {} } = r,
    g = billScope(deps, actor, b.projectId, "bill.terms.edit", flag),
    rules = { ...g, ...contractRules(g) },
    { contract } = rules,
    // A stock item by its code.
    stock = (code) => ({ itemId: stockItems(g).find((i) => i.code === code)?.id });
  check(
    !g.s.one(
      "SELECT 1 FROM bill_contract_terms WHERE company_id=? AND contract_id=? AND deleted_at IS NULL",
      g.s.c,
      contract.id,
    ),
    409,
    "The terms are entered already",
  );
  return g.s.save("bill_contract_terms", {
    project_id: g.projectId,
    contract_id: contract.id,
    state: "APPROVED",
    certifying_chain_json: JSON.stringify(b.certifyingChain ?? []),
    registers_rule: b.registersRule ?? null,
    stage_part_claim: b.stagePartClaim == null ? null : Number(b.stagePartClaim),
    sac_code: b.sacCode ?? null,
    labour_documents: b.labourDocuments == null ? null : Number(b.labourDocuments),
    // What Step 11 has no field for, checked as the form of the terms checks it.
    more_json: asColumns(
      changed(rules, {}, {
        ...b.values,
        ...(b.securedItems && { securedItems: b.securedItems.map(stock) }),
        ...(b.consumptionItems && {
          consumptionItems: b.consumptionItems.map(([material, code]) => ({ material, ...stock(code) })),
        }),
      }),
    ).more_json,
    source_note: textOf(b.sourceNote, "Say where it stands", { needed: true, most: 300 }),
  });
}
