import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login } from "./helpers/catchup.js";
import {
  store,
  today,
  atomic,
  offset,
} from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const projectId = "LVR-A",
  key = () => crypto.randomUUID();
import { withUpdates } from "../src/server/modules/updates/index.js";
import {
  runClose,
  calendar,
  board,
  closeAct,
} from "../src/server/modules/updates/close.js";
test("working days, independent finalisation, late escalation, provisional freeze and adjustment", () => {
  let day = "2026-12-01";
  const d = withUpdates({ ...deps, clock: () => Date.parse(day + "T06:00Z") }),
    a = actor("mahesh.r"),
    s = store(d, a),
    period = "2026-11";
  assert.equal(calendar(d, a, "2026-06").dept_due, "2026-07-04");
  const data = board(d, a, { period, projectId }),
    id = data.rows.find((row) => row.module === "hr").id;
  const submit = (reasons) =>
    atomic(db, () => closeAct(d, a, { reasons }, id, "finalise", key()));
  assert.throws(() => submit({}), /Reasons/);
  const reasons = Object.fromEntries(
    data.rows.flatMap((r) =>
      r.checks.lines.map((_, i) => [r.id + ":" + i, "No activity"]),
    ),
  );
  let p = submit(reasons);
  for (const user of ["swathi.g", "suresh.k", "ramesh.p"])
    p = workflow(d).transition(
      actor(user),
      p.taskId,
      "act",
      { action: "approve" },
      key(),
    );
  assert.equal(s.find("mis_close_items", id).state, "Final");
  for (const date of ["06", "07", "08"]) {
    day = "2026-12-" + date;
    runClose(d, a, period);
  }
  const row = board(d, a, { period, projectId: "NH44-B" }).rows.find(
    (item) => item.module === "hr",
  );
  assert.equal(row.state, "Closed not final");
  assert.ok(
    row.alerts.some((x) => x.stage === "Director") &&
      row.alerts.some((x) => x.stage === "Superior") &&
      row.alerts.some((x) => x.stage === "Next level"),
  );
  assert.equal(
    board(d, a, { period, projectId: "NH44-B" }).rows.find(
      (item) => item.module === "hr",
    ).hash,
    row.hash,
  );
  atomic(db, () =>
    closeAct(
      d,
      a,
      { record: "wage", reason: "correction", old: "1", new: "2" },
      id,
      "adjust",
      key(),
    ),
  );
  assert.equal(s.one("SELECT period FROM mis_adjustments").period, "2026-12");
});
