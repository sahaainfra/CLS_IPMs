// Cube sets with a test for each age that is on, and the tests that a laboratory
// is asked for. The stages of a test are in testSteps.js, the tracker in
// testTracker.js, the lots of material in lots.js. The QR labels are in
// cubeLabels.js.
import {
  qualityHeads,
  sampleCreate,
  testCreate,
  testEnter,
  testFlag,
  testView,
} from "../../../shared/qa.js";
import { check } from "../eng/validators.js";
import { dayOf, partnerOf, textOf } from "../engg/service.js";
import { offlineFacts, photosOf, wbsOf, wholeOf } from "../site/service.js";
import { atomic, instant, offset } from "../updates/store.js";
import { labelsAtCasting } from "./cubeLabels.js";
import { optionOf } from "./options.js";
import {
  indiaDay,
  linkPhotos,
  momentOf,
  nextNumber,
  oneOf,
  qaRecord,
  qaScope,
} from "./service.js";
import { agesOf, cubeRule } from "./testPlans.js";
import { cubeResult } from "./testSteps.js";
export const samples = "qa_cube_samples",
  cubeTests = "qa_cube_tests",
  testRequests = "qa_test_requests";
const inProject = (g, table, id, message) => {
  if (!id) return null;
  const row = g.s.find(table, String(id));
  check(row?.project_id === g.projectId, 422, message);
  return row;
};
// One cube set, cast at the pour. Each age that is on for the project gets its
// own test with its own due date.
export function castCubes(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, sampleCreate, testFlag),
    card = inProject(g, "qa_pour_cards", b.pourCardId, "Choose a pour card of this project"),
    ticket = inProject(g, "rmc_tickets", b.ticketId, "Choose a delivery ticket of this project"),
    plant = inProject(g, "rmc_plants", b.plantId, "Choose a plant of this project"),
    grade = card?.grade ?? textOf(b.grade, "Choose the grade of the concrete", { needed: true, most: 40 }),
    location = card?.location ?? textOf(b.location, "Name the place", { needed: true }),
    cast = momentOf(b.castAt, "Check when the cubes were cast");
  check(cast <= instant(deps), 422, "Check when the cubes were cast");
  check(
    !card || ["POURING", "POURED"].includes(card.state),
    409,
    "Cubes are cast while the pour goes on",
  );
  check(!card || cast >= card.poured_from, 422, "Check when the cubes were cast");
  check(
    !card || !ticket || ticket.pour_id === card.rmc_requisition_id,
    422,
    "Choose a delivery ticket of this pour",
  );
  return atomic(deps.db, () => {
    const day = indiaDay(cast),
      rule = cubeRule(g),
      photos = photosOf(g, b.photoIds),
      id = g.s.save(samples, {
        project_id: g.projectId,
        reference: nextNumber(g, "CUB", key),
        pour_card_id: card?.id ?? null,
        ticket_id: ticket?.id ?? null,
        plant_id: plant?.id ?? null,
        grade,
        wbs_code: card?.wbs_code ?? wbsOf(g, b.wbsCode),
        location,
        cast_at: cast,
        photo_ids_json: JSON.stringify(photos),
        ...offlineFacts(g, b.offline),
      });
    linkPhotos(g, samples, id, photos);
    for (const age of agesOf(rule, grade, optionOf(g.s, g.projectId, "qa.cube_ages")))
      g.s.save(cubeTests, {
        project_id: g.projectId,
        sample_id: id,
        age_days: age,
        due_on: offset(day, age),
        last_on: offset(day, age + rule.windowDays),
      });
    labelsAtCasting(g, id);
    return samplePage(g, g.s.find(samples, id));
  });
}
export const testsOf = (g, id) =>
  g.s.all(
    "SELECT * FROM qa_cube_tests WHERE company_id=? AND sample_id=? AND deleted_at IS NULL ORDER BY age_days",
    g.s.c,
    id,
  );
export const samplePage = (g, row) => ({
  id: row.id,
  reference: row.reference,
  grade: row.grade,
  location: row.location,
  castAt: row.cast_at,
  pourCardId: row.pour_card_id,
  tests: testsOf(g, row.id).map((x) => ({
    id: x.id,
    version: x.version,
    ageDays: x.age_days,
    dueOn: x.due_on,
    state: x.state,
    meanMilli: x.mean_milli,
    passed: x.passed === null ? null : !!x.passed,
    ncrId: x.ncr_id,
  })),
});
// The three strengths of a set, by the id of its test. The rules of a result stand
// in testSteps.js.
export function enterCubeResult(deps, r, key) {
  const { id } = cubeResult(deps, r, key),
    { row, ...g } = qaRecord(deps, r.actor, cubeTests, id, testView, testFlag);
  return samplePage(g, g.s.find(samples, row.sample_id));
}
// A test that a laboratory is asked for, with its cost under the quality budget.
export function orderTest(deps, { actor, body: b }, key) {
  const g = qaScope(deps, actor, b?.projectId, testCreate, testFlag),
    laboratory = partnerOf(g, b.laboratoryId, "Choose the laboratory"),
    ncr = inProject(g, "qa_ncrs", b.ncrId, "Choose an NCR of this project"),
    order = inProject(g, "proc_orders", b.orderId, "Choose an order of this project"),
    kinds = { CORE: "Core test", CUBE: "Cube test", MATERIAL: "Material test", OTHER: "Other" };
  return atomic(deps.db, () => {
    const id = g.s.save(testRequests, {
      project_id: g.projectId,
      reference: nextNumber(g, "TRQ", key),
      title: textOf(b.title, "Write the title", { needed: true }),
      kind: oneOf(b.kind, kinds, "Choose the test"),
      samples: wholeOf(b.samples, "Check the number of samples", { needed: true, most: 1000 }),
      ncr_id: ncr?.id ?? null,
      laboratory_id: laboratory?.id ?? null,
      order_id: order?.id ?? null,
      wbs_code: wbsOf(g, b.wbsCode ?? ncr?.wbs_code),
      cost_head: oneOf(b.costHead ?? "QC-TPT", qualityHeads, "Choose the head of the budget"),
      amount_paise: wholeOf(b.amountPaise, "Check the amount") ?? 0,
      due_on: dayOf(b.dueOn, "Check the date", { needed: true }),
    });
    return g.s.find(testRequests, id);
  });
}
export function getSample(deps, { actor, params }) {
  const { row, ...g } = qaRecord(deps, actor, samples, params?.id, testView, testFlag);
  return samplePage(g, row);
}
export const routes = [
  ["post", "/qa/cubes", sampleCreate, castCubes, 201],
  ["get", "/qa/cubes/:id", testView, getSample],
  ["post", "/qa/cube-tests/:id/result", testEnter, enterCubeResult],
  ["post", "/qa/test-requests", testCreate, orderTest, 201],
];
