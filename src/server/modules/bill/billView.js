// One bill as the pages show it (ERP-134): its parts with their subtotals, the lines with
// previous, this and cumulative figures, what is held and by which record, the releases,
// the papers and what this person may do. planView shows a bill that is not saved yet.
import {
  billCheck,
  billFlag as flag,
  billPrepare,
  billSubmit,
  billType,
  certificationRecord,
  homeView,
  measurePath,
  measureView,
  overrideType,
} from "../../../shared/bill.js";
import { pricePath } from "../../../shared/billPrice.js";
import { requestView } from "../../../shared/qa.js";
import { check, valid } from "../eng/validators.js";
import { requestLink } from "../qa/requests.js";
import { partsOf } from "./billLines.js";
import { papersShown } from "./billPapers.js";
import { sum } from "./calc.js";
import { checklist, missingOf, withOwners } from "./checklist.js";
import { expectedOn } from "./clientDeductions.js";
import { notesOf } from "./deductionPages.js";
import { contractRules } from "./options.js";
import { invoiceLink } from "./taxInvoicePages.js";
import { carriedOf } from "./carried.js";
import { receivedOn } from "./receiptPages.js";
import { timeline } from "./tracker.js";
import { may, recordScope } from "./service.js";
const parse = JSON.parse;
const itemsOf = (g, billId) =>
  g.s.all(
    "SELECT * FROM bill_client_bill_items WHERE company_id=? AND bill_id=? AND deleted_at IS NULL ORDER BY position",
    g.s.c,
    billId,
  );
// Where the record that holds a line can be read, for a person who may read it. The page
// of an NCR comes with ERP-107; until then its number stands without a link.
const linkOf = (g, source, id) =>
  source === "RFI" && id && may(g, requestView) ? requestLink(id, g.projectId) : null;
export const lineView = (g, i) => ({
  id: i.id ?? null,
  kind: i.item_kind,
  partId: i.part_id ?? null,
  code: i.item_code ?? null,
  description: i.description,
  unit: i.unit ?? null,
  ratePaise: i.rate_paise ?? null,
  // Past the deviation limit, on account, or the balance of a rate (ERP-137).
  rateRule: i.rate_rule ?? null,
  previousMilli: i.previous_milli ?? 0,
  thisMilli: i.this_milli ?? 0,
  cumulativeMilli: i.cumulative_milli ?? 0,
  previousBp: i.previous_bp ?? 0,
  claimedBp: i.stage_pct_claimed_bp ?? null,
  previousPaise: i.previous_paise,
  amountPaise: i.amount_paise,
  cumulativePaise: i.previous_paise + i.amount_paise,
  certifiedPaise: i.certified_paise ?? null,
  photos: new Set(parse(i.photo_ids_json ?? "[]")).size,
  gates: parse(i.gates_json ?? "[]"),
  held: i.held
    ? {
        source: i.held_source_type,
        no: i.held_source_no,
        reason: i.held_reason,
        // The page of the record, for a person who may read it.
        ...(linkOf(g, i.held_source_type, i.held_source_id) && { link: linkOf(g, i.held_source_type, i.held_source_id) }),
      }
    : null,
});
// The lines of a bill by part. Each part has its own subtotal; together they are the
// gross of the bill. An item in two lines counts once in what was billed before.
export function partViews(g, lines) {
  const parts = partsOf(g),
    live = lines.filter((l) => !l.held),
    of = Map.groupBy(live, (l) => l.partId);
  return [...of.entries()]
    .map(([id, list]) => {
      const part = parts.find((p) => p.id === id),
        items = Map.groupBy(list, (l) => [l.kind, l.code, l.ratePaise, l.rateRule].join("|")),
        previousPaise = [...items.values()].reduce((n, [first]) => n + first.previousPaise, 0),
        amountPaise = sum(list);
      return {
        partId: id,
        name: part?.name ?? null,
        order: part ? parts.indexOf(part) : parts.length,
        kinds: [...new Set(list.map((l) => l.kind))],
        count: list.length,
        previousPaise,
        amountPaise,
        cumulativePaise: previousPaise + amountPaise,
      };
    })
    .sort((a, b) => a.order - b.order)
    .map(({ order: _, ...p }) => p);
}
const project = (g) => ({ projectId: g.projectId, projectName: g.projects[0].name });
// The plain record, as every call that writes answers it.
export function readBill(g, id) {
  const b = g.s.find("bill_bills", id),
    lines = itemsOf(g, id).map((i) => lineView(g, i));
  return {
    id: b.id,
    version: b.version,
    ...project(g),
    reference: b.reference,
    revision: b.revision,
    source: b.source,
    kind: b.bill_kind_detail,
    billingPartId: b.billing_part_id,
    periodFrom: b.period_from,
    periodTo: b.period_to,
    state: b.state,
    clientState: b.client_state,
    sentBack: b.sent_back,
    supersededReason: b.superseded_reason,
    note: b.note,
    grossPaise: b.gross_paise,
    heldPaise: b.held_paise,
    netPaise: b.net_paise,
    certifiedPaise: b.certified_paise,
    certifiedNetPaise: b.certified_net_paise,
    submittedOn: b.submitted_on,
    submissionRef: b.submission_ref,
    certificationDueOn: b.certification_due_on,
    certifiedOn: b.certified_on,
    paymentDueOn: b.payment_due_on,
    registersDue: !!b.alternate_registers_due,
    deductions: parse(b.deductions_json),
    checklist: parse(b.checklist_json),
    parts: partViews(g, lines),
    lines,
  };
}
// The checklist of a draft is asked anew each time; a bill on its way keeps the one that
// it left with.
export function checklistNow(g, bill) {
  const live = bill.state === "DRAFT" && bill.source === "ERP",
    lines = live ? checklist(g, contractRules(g), bill) : parse(bill.checklist_json);
  return withOwners(g, lines);
}
const requests = (g, billId) =>
  g.s
    .all(
      "SELECT l.*,i.item_code FROM bill_gate_log l LEFT JOIN bill_client_bill_items i ON i.id=l.item_id WHERE l.company_id=? AND l.bill_id=? AND l.action IN ('ASKED','OVERRIDDEN','REFUSED') AND l.deleted_at IS NULL ORDER BY l.created_at",
      g.s.c,
      billId,
    )
    .map((l) => ({
      id: l.id,
      itemId: l.item_id,
      itemCode: l.item_code,
      lineKey: l.line_key,
      gate: l.gate,
      no: l.source_no,
      action: l.action,
      reason: l.reason,
      amountPaise: l.amount_paise,
      askedBy: g.s.person(l.created_by)?.name ?? null,
      askedAt: l.created_at,
      decidedBy: l.closed_by ? (g.s.person(l.closed_by)?.name ?? null) : null,
      decidedAt: l.closed_at,
    }));
export function getBill(deps, r) {
  check(valid(r.params.id), 422, "Choose a bill");
  const { row, ...g } = recordScope(deps, r.actor, "bill_bills", r.params.id, homeView, flag),
    lines = checklistNow(g, row),
    ours = row.source === "ERP",
    draft = row.state === "DRAFT" && ours,
    // The lines of a price variation bill come from its statement (ERP-136).
    measured = row.bill_kind_detail !== "ESCALATION",
    history = g.s
      .all(
        "SELECT id,revision,state,gross_paise,superseded_reason FROM bill_bills WHERE company_id=? AND project_id=? AND reference=? AND id<>? AND deleted_at IS NULL ORDER BY revision",
        g.s.c,
        g.projectId,
        row.reference,
        row.id,
      )
      .map((b) => ({ id: b.id, revision: b.revision, state: b.state, grossPaise: b.gross_paise, reason: b.superseded_reason }));
  return {
    ...readBill(g, row.id),
    today: g.day,
    checklist: lines,
    missing: missingOf(lines).length,
    notes: notesOf(g, row),
    expected: expectedOn(g, row),
    // The client's side (ERP-138): its steps, what it left out and what it paid.
    timeline: row.submitted_on ? timeline(g, row, contractRules(g).terms) : [],
    carried: carriedOf(g, row.id).map(({ raw: _, ...x }) => x),
    receipts: receivedOn(g, row.id),
    invoice: invoiceLink(g, row),
    papers: papersShown(g, row.id),
    requests: requests(g, row.id),
    revisions: history,
    formats: g.s
      .all(
        "SELECT id,name FROM bill_client_formats WHERE company_id=? AND contract_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY name",
        g.s.c,
        row.contract_id,
      ),
    format: row.client_format_id ? g.s.find("bill_client_formats", row.client_format_id)?.name : null,
    statementLink: measured ? null : `${pricePath}?project=${g.projectId}&id=${row.id}`,
    docType: billType,
    overrideType,
    entriesLink: may(g, measureView) ? measurePath : null,
    can: {
      certify: row.state === "SUBMITTED" && row.client_state !== "CERTIFIED" && may(g, certificationRecord),
      clear: may(g, billPrepare),
      change: draft && measured && may(g, billPrepare),
      submit: draft && may(g, billPrepare),
      release: draft && may(g, billCheck),
      send: row.state === "APPROVED" && ours && may(g, billSubmit),
      revise:
        ours && ["APPROVED", "SUBMITTED"].includes(row.state) && row.client_state !== "CERTIFIED" && may(g, billSubmit),
    },
  };
}
export function getChecklist(deps, r) {
  check(valid(r.params.id), 422, "Choose a bill");
  const { row, ...g } = recordScope(deps, r.actor, "bill_bills", r.params.id, homeView, flag),
    lines = checklistNow(g, row),
    draft = row.state === "DRAFT" && row.source === "ERP";
  return {
    id: row.id,
    version: row.version,
    ...project(g),
    reference: row.reference,
    revision: row.revision,
    state: row.state,
    source: row.source,
    grossPaise: row.gross_paise,
    heldPaise: row.held_paise,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    lines,
    missing: missingOf(lines).length,
    papers: papersShown(g, row.id),
    requests: requests(g, row.id).filter((x) => x.lineKey),
    overrideType,
    can: {
      attach: draft && may(g, billPrepare),
      submit: draft && may(g, billPrepare),
      release: draft && may(g, billCheck),
    },
  };
}
export const routes = [
  ["get", "/bill/client-bills/:id", homeView, getBill],
  ["get", "/bill/client-bills/:id/checklist", homeView, getChecklist],
];
