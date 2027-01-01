// Hidden services: pipes, conduits and sewers are tested before they are covered. The
// step "Test before covering" of an ITP makes its own test when it is planned. The step
// is done when that test passed and is approved; until then it stops the covering.
import { coveringTest } from "../../../shared/qa.js";
import { windowOf } from "../../../shared/qaTests.js";
import { check } from "../eng/validators.js";
import { offset, today } from "../updates/store.js";
import { rulesOf } from "./contractRules.js";
import { nextNumber } from "./service.js";
import { testFollowers } from "./testFollowers.js";
export const servicesMaterial = "SERVICES";
// The steps of an ITP: a covering needs its test before it where the contract says so.
export function checkCovering(g, steps) {
  check(
    steps.every((s) => s.kind !== coveringTest || s.type === "HOLD"),
    422,
    "The test before covering is a hold point",
  );
  const covering = steps.findIndex((s) => s.kind === "COVERING");
  check(
    covering < 0 || !rulesOf(g).covering.needed || steps.slice(0, covering).some((s) => s.kind === coveringTest),
    422,
    "The contract asks for a test before covering. Add this step before it",
  );
}
// The test of a planned point, and the next one after a test that failed.
export function coveringTestFor(g, point, title = point.title) {
  if (point.kind !== coveringTest) return;
  const day = today(g.deps),
    due = point.planned_on && point.planned_on > day ? point.planned_on : day;
  g.s.save("qa_tests", {
    project_id: g.projectId,
    kind: "PERIODIC",
    reference: nextNumber(g, "PT", undefined, { byServer: true }),
    point_id: point.id,
    material: servicesMaterial,
    line_key: coveringTest,
    title,
    place: "SITE",
    contract: 1,
    due_on: due,
    last_on: offset(due, windowOf),
  });
}
testFollowers.add((g, table, id) => {
  if (table !== "qa_tests") return;
  const test = g.s.find(table, id),
    point = test?.point_id && g.s.find("qa_planned_points", test.point_id);
  if (!point || !["APPROVED", "MISSED"].includes(test.state)) return;
  if (test.state === "APPROVED" && test.passed === 1)
    g.s.save("qa_planned_points", { state: "DONE", done_at: test.approved_at }, point);
  else coveringTestFor(g, point, test.title);
});
