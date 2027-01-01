// Where an NCR comes from. The rejected request or the failed test keeps what was found:
// the lines that were not OK, the values, the photos, the pour and its load. The NCR reads
// them there, so that nothing is typed twice and the finding never changes afterwards. A
// person who raises an NCR by hand starts from the same facts.
import { check, valid } from "../eng/validators.js";
import { nameOf } from "../site/service.js";
import { decisionsOf, ncrOf } from "./inspect.js";
import { foundLines } from "./inspections.js";
import { testFields } from "./ncrFields.js";
const requests = "qa_inspection_requests";
// ---------- an inspection ----------
const rejected = (g, id, ncrId) =>
  decisionsOf(g, id)
    .filter((d) => d.result === "REJECTED" && (ncrId === undefined ? !d.ncr_id : d.ncr_id === ncrId))
    .at(-1);
function inspection(g, row, decision) {
  const found = decision ? foundLines(JSON.parse(row.checklist_json), JSON.parse(decision.answers_json)) : [];
  return {
    kind: "INSPECTION",
    request: { id: row.id, reference: row.reference, title: row.title },
    elements: decision ? JSON.parse(decision.elements_json) : JSON.parse(row.elements_json),
    remark: decision?.remark ?? row.remark,
    foundBy: decision && nameOf(g.s, decision.decided_by),
    foundAt: decision?.decided_at ?? null,
    lines: found.filter((l) => l.answer === "NOT_OK"),
    photoIds: decision ? JSON.parse(decision.photo_ids_json) : [],
  };
}
// ---------- a test ----------
// The cubes name their set, the set its pour card and its load, the load its batch.
function cubes(g, t) {
  const sample = g.s.find("qa_cube_samples", t.sample_id),
    card = sample.pour_card_id && g.s.find("qa_pour_cards", sample.pour_card_id),
    ticket = sample.ticket_id && g.s.find("rmc_tickets", sample.ticket_id),
    batch = ticket?.batch_id && g.s.find("rmc_batches", ticket.batch_id);
  return {
    kind: "TEST",
    test: { reference: sample.reference, title: t.age_days + "-day cubes", testedOn: t.tested_on },
    elements: card?.element ? [card.element] : [],
    grade: sample.grade,
    pourCard: card ? { id: card.id, reference: card.reference, title: card.title } : null,
    ticket: ticket ? { number: ticket.number ?? ticket.source_code, truck: ticket.truck_no, slumpMilli: ticket.slump_milli } : null,
    batch: batch ? batch.number : null,
    meanMilli: t.mean_milli,
    lines: [],
    photoIds: JSON.parse(sample.photo_ids_json),
  };
}
const material = (g, t) => ({
  kind: "TEST",
  test: { reference: t.reference, title: t.title, testedOn: t.tested_on },
  elements: [],
  lines: [],
  photoIds: [],
});
const lot = (g, l) => ({
  kind: "TEST",
  test: { reference: l.reference, title: g.s.find("mdm_items", l.item_id)?.name ?? "", testedOn: l.decided_at?.slice(0, 10) },
  elements: [],
  remark: l.reason,
  lines: [],
  photoIds: [],
});
const tests = { qa_cube_tests: cubes, qa_tests: material, qa_material_lots: lot };
function testOf(g, id) {
  for (const table of Object.keys(tests)) {
    const row = g.s.find(table, id);
    if (row) return { table, row };
  }
  return null;
}
// What the page of an NCR shows of its source, or null for one that a person saw.
export function sourceOf(g, ncr) {
  if (!ncr.origin_id) return null;
  if (ncr.origin_kind === "INSPECTION") {
    const row = g.s.find(requests, ncr.origin_id);
    return row ? inspection(g, row, rejected(g, row.id, ncr.id)) : null;
  }
  const t = testOf(g, ncr.origin_id);
  return t && tests[t.table](g, t.row);
}
// ---------- a person raises one from a source ----------
// The sources of this project that have no NCR yet: rejected requests and failed tests.
export function openSources(g) {
  return [
    ...g.s
      .all(
        `SELECT r.id,r.reference,r.title,r.location,d.remark words FROM qa_request_decisions d JOIN qa_inspection_requests r ON r.id=d.request_id
         WHERE d.company_id=? AND d.project_id=? AND d.result='REJECTED' AND d.ncr_id IS NULL AND r.state<>'CLOSED' AND d.deleted_at IS NULL AND r.deleted_at IS NULL GROUP BY r.id ORDER BY max(d.decided_at) DESC LIMIT 50`,
        g.s.c,
        g.projectId,
      )
      .map((x) => ({ kind: "INSPECTION", ...x })),
    ...g.s
      .all(
        `SELECT t.id,c.reference,t.age_days||'-day cubes' title,c.location,NULL words FROM qa_cube_tests t JOIN qa_cube_samples c ON c.id=t.sample_id
         WHERE t.company_id=?1 AND t.project_id=?2 AND t.passed=0 AND t.ncr_id IS NULL AND t.deleted_at IS NULL
         UNION ALL SELECT id,reference,title,reference,NULL FROM qa_tests WHERE company_id=?1 AND project_id=?2 AND passed=0 AND ncr_id IS NULL AND lot_id IS NULL AND deleted_at IS NULL LIMIT 50`,
        g.s.c,
        g.projectId,
      )
      .map((x) => ({ kind: "TEST", ...x })),
  ];
}
// { fields for raiseNcr, view for the form, link(ncrId) writes the NCR on its source }
export function fromSource(g, { originKind, originId }, { severity, defect } = {}) {
  check(valid(originId), 422, "Choose the inspection or the test");
  if (originKind === "INSPECTION") {
    const row = g.s.find(requests, originId),
      decision = row?.project_id === g.projectId && rejected(g, row.id);
    check(row?.project_id === g.projectId, 422, "Choose the inspection or the test");
    check(decision, 409, "This request has no rejection without an NCR");
    const elements = JSON.parse(decision.elements_json);
    return {
      fields: ncrOf(row, elements, {
        severity,
        remark: defect ?? decision.remark,
        refs: JSON.parse(decision.drawing_refs_json ?? row.drawing_refs_json),
      }),
      view: inspection(g, row, decision),
      link: (ncr_id) => g.s.save("qa_request_decisions", { ncr_id }, decision),
    };
  }
  const t = testOf(g, originId);
  check(t && t.row.project_id === g.projectId, 422, "Choose the inspection or the test");
  check(!t.row.ncr_id, 409, "This test has an NCR already");
  check(t.table === "qa_material_lots" ? t.row.state === "REJECTED" : t.row.passed === 0, 409, "This test did not fail");
  return {
    fields: {
      origin_kind: "TEST",
      origin_id: t.row.id,
      kind: "MATERIAL",
      severity: severity ?? "MAJOR",
      defect,
      ...testFields[t.table](g, t.row),
    },
    view: tests[t.table](g, t.row),
    link: (ncr_id) => g.s.save(t.table, { ncr_id }, t.row),
  };
}
