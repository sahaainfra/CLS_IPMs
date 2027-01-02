// The bill before it is a record (ERP-134): what the server would put in it up to the last
// day of a period, what is held and by what, the deductions, the checklist, and what is
// not in it yet, so that nothing is missed. The same plan makes the draft. And the list of
// the bills of a project.
import { billFlag as flag, billPrepare, billStates, homeView } from "../../../shared/bill.js";
import { check } from "../eng/validators.js";
import { own } from "../proj/provision.js";
import { periodOf, planLines, seriesOf, seriesPart } from "./billLines.js";
import { lineView, partViews } from "./billView.js";
import { kindOf, lastBill, nextReference, openDraft, partOfDraft, placedHolds, registersDue } from "./bills.js";
import { priced, sum } from "./calc.js";
import { checklist, missingOf, withOwners } from "./checklist.js";
import { fillDeductions } from "./deductions.js";
import { contractRules } from "./options.js";
import { openSite } from "./siteBook.js";
import { billProjects, billScope, may } from "./service.js";
const size = 30,
  json = JSON.stringify;
// A month after the last bill, as the page offers it.
const nextMonth = (g, last) => {
  const d = new Date((last?.period_to ?? g.day).slice(0, 7) + "-01T00:00:00Z");
  if (last) d.setUTCMonth(d.getUTCMonth() + 1);
  const from = d.toISOString().slice(0, 10);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return { periodFrom: from, periodTo: d.toISOString().slice(0, 10) };
};
function draftNamed(g, id) {
  const bill = own(g, "bill_bills", id);
  check(bill.state === "DRAFT" && bill.bill_kind_detail !== "ESCALATION", 409, "A bill that was sent does not change");
  return bill;
}
export function previewBill(deps, { actor, body: b = {} }) {
  const g = billScope(deps, actor, b.projectId, billPrepare, flag),
    rules = contractRules(g),
    series = seriesOf(g, rules.terms),
    named = b.billId ? draftNamed(g, b.billId) : null,
    part = named
      ? partOfDraft(g, rules, named)
      : seriesPart(g, rules.terms, series.length ? (b.partId ?? series[0].id) : b.partId),
    // The draft that the page names, such as a revision, or the one that is open.
    draft = named ?? openDraft(g, part?.id),
    period =
      b.periodFrom || b.periodTo
        ? periodOf(g, b)
        : draft
          ? { period_from: draft.period_from, period_to: draft.period_to }
          : periodOf(g, nextMonth(g, lastBill(g, "", part?.id))),
    { lines, left } = planLines(g, rules, b, {
      to: period.period_to,
      part,
      exceptId: draft?.id,
      kept: placedHolds(g, draft?.id),
    }),
    items = lines.map((l) => ({
      held: l.hold ? 1 : 0,
      held_source_type: l.hold?.gate,
      held_source_id: l.hold?.id ?? null,
      held_source_no: l.hold?.no ?? null,
      held_reason: l.hold?.reason,
      gates_json: json(l.gates),
      ...l.fields,
    })),
    live = items.filter((i) => !i.held),
    grossPaise = sum(live, "amount_paise"),
    kind = kindOf(items, b.final === true),
    { lines: deductions, notes, netPaise } = fillDeductions(g, rules, {
      id: draft?.id,
      grossPaise,
      kind,
      on: period.period_to,
    }),
    partIds = new Set(items.map((i) => i.part_id)),
    bill = {
      ...(draft ?? {}),
      ...period,
      bill_kind_detail: kind,
      billing_part_id: part?.id ?? (partIds.size === 1 ? [...partIds][0] : null),
      gross_paise: grossPaise,
      deductions_json: json(deductions),
      alternate_registers_due: draft ? draft.alternate_registers_due : registersDue(g, rules.terms, part?.id),
      lines: items,
      entries: lines.filter((l) => !l.hold).flatMap((l) => l.entries ?? []),
    },
    check_ = withOwners(g, checklist(g, rules, bill)),
    views = items.map((i, n) => ({
      ...lineView(g, i),
      // What the page sends back to leave a line out.
      ids: lines[n].entries?.map((e) => e.id) ?? [i.stage_id ?? i.milestone_id ?? i.carried_id],
    }));
  return {
    projectId: g.projectId,
    projectName: g.projects[0].name,
    today: g.day,
    contractNo: rules.contract.contract_no,
    client: rules.terms.client,
    series: series.map(({ id, name }) => ({ id, name })),
    partId: part?.id ?? null,
    draft: draft && { id: draft.id, version: draft.version, reference: draft.reference, revision: draft.revision },
    reference: draft?.reference ?? nextReference(g, rules.contract, part),
    periodFrom: period.period_from,
    periodTo: period.period_to,
    kind,
    partClaim: rules.opt("stage_part_claim") === true,
    parts: partViews(g, views),
    lines: views.filter((l) => !l.held),
    held: views.filter((l) => l.held),
    grossPaise,
    heldPaise: sum(views.filter((l) => l.held)),
    deductions,
    notes,
    netPaise,
    checklist: check_,
    missing: missingOf(check_).length,
    left,
    site: openSite(g, period.period_to),
    waiting: waitingEntries(g, period.period_to),
  };
}
// Entries of the book that wait for their approval: they are not billed before it.
function waitingEntries(g, to) {
  const list = g.s.all(
    "SELECT quantity_milli,rate_paise FROM bill_mb_entries WHERE company_id=? AND project_id=? AND state IN ('DRAFT','SUBMITTED') AND measured_on<=? AND deleted_at IS NULL",
    g.s.c,
    g.projectId,
    to,
  );
  return {
    count: list.length,
    amountPaise: list.reduce((n, e) => n + (e.rate_paise ? priced(e.quantity_milli, e.rate_paise) : 0), 0),
  };
}
// ---------- the list ----------
export function listBills(deps, { actor, query: q = {} }) {
  const projects = billProjects(deps, actor, q.projectId, homeView, flag),
    scopes = projects.map((p) => billScope(deps, actor, p.code, homeView, flag)),
    [{ s }] = scopes,
    page = Math.max(1, Math.trunc(Number(q.page)) || 1),
    state = q.state || null,
    codes = json(projects.map((p) => p.code)),
    words = q.q ? "%" + String(q.q).slice(0, 60).replace(/[\\%_]/g, "\\$&") + "%" : null,
    where =
      "b.company_id=? AND b.project_id IN (SELECT value FROM json_each(?)) AND b.deleted_at IS NULL AND (? IS NULL OR b.reference LIKE ? ESCAPE '\\')",
    args = [s.c, codes, words, words];
  check(!state || Object.hasOwn(billStates, state), 422, "Choose the state");
  const counts = Object.fromEntries(
      s.all(`SELECT b.state,count(*) n FROM bill_bills b WHERE ${where} GROUP BY b.state`, ...args).map((r) => [r.state, r.n]),
    ),
    total = state ? (counts[state] ?? 0) : Object.values(counts).reduce((a, n) => a + n, 0),
    rows = s.all(
      `SELECT b.*,(SELECT count(*) FROM bill_client_bill_items i WHERE i.bill_id=b.id AND i.held=1 AND i.deleted_at IS NULL) held_lines,(SELECT count(*) FROM bill_client_bill_items i WHERE i.bill_id=b.id AND i.held=0 AND i.deleted_at IS NULL) lines
       FROM bill_bills b WHERE ${where} AND (? IS NULL OR b.state=?) ORDER BY b.period_to DESC,b.reference DESC,b.revision DESC LIMIT ? OFFSET ?`,
      ...args,
      state,
      state,
      size,
      (page - 1) * size,
    );
  return {
    page,
    size,
    total,
    counts,
    rows: rows.map((b) => ({
      id: b.id,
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
      heldLines: b.held_lines,
      lines: b.lines,
      netPaise: b.net_paise,
      certifiedPaise: b.certified_paise,
      submittedOn: b.submitted_on,
      certificationDueOn: b.certification_due_on,
    })),
    can: { prepare: scopes.filter((g) => may(g, billPrepare)).map((g) => g.projectId) },
  };
}
export const routes = [
  ["get", "/bill/client-bills", homeView, listBills],
  ["post", "/bill/client-bills/preview", billPrepare, previewBill],
];
