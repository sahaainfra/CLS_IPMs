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
import {
  propose,
  activate,
  returnCovers,
  coverBoard,
  coverAct,
} from "../src/server/modules/updates/cover.js";
import { readAgentic } from "../src/server/modules/ui/agentic.js";
test("cover acceptance, scoped duty transfer, approval delegation, return and absence", () => {
  let now = Date.parse("2026-12-21T06:00:00Z");
  const d = { ...deps, clock: () => now },
    day = today(d),
    a = actor("ramesh.p"),
    sub = actor("kiran.j"),
    s = store(d, a);
  const request = (b) =>
    atomic(db, () => propose(d, a, projectId, a.userId, "req", day, day, b));
  assert.throws(() => request({}), /cover/);
  const id = request({ cover: sub.userId });
  atomic(db, () => {
    coverAct(d, sub, { id, projectId, action: "accept" });
    activate(d, a, s.find("hr_covers", id));
  });
  assert.ok(
    readAgentic(d, sub, { projectId }).rows.some((r) => r.covering === a.name),
  );
  assert.ok(s.one("SELECT 1 FROM wf_delegations WHERE cover_id=?", id));
  now += 86400000;
  returnCovers(d, a);
  assert.ok(
    !s.one(
      "SELECT 1 FROM wf_delegations WHERE deleted_at IS NULL AND cover_id=?",
      id,
    ),
  );
  assert.ok(
    readAgentic(d, a, { projectId }).rows.some(
      (r) => r.title === "Return summary",
    ),
  );
  assert.ok(
    coverBoard(d, actor("suresh.k"), { projectId }).absent.some(
      (r) => r.id === "CLS:swathi.g",
    ),
  );
});
test("a leave draft shows the handover in the live protocol and waits for acceptance", async () => {
  const hr = await login("suresh.k"),
    pm = await login("ramesh.p"),
    pay = await login("swathi.g");
  const employee = (await hr("hr/leave?projectId=LVR-A")).employees.find(
    (r) => r.code === "E1003",
  );
  assert.ok(employee.moves.length);
  const body = {
    person: "E1003",
    projectId,
    leaveType: "Annual",
    start: "2027-02-10",
    end: "2027-02-11",
    reason: "Family visit",
  };
  await hr("hr/leave", "POST", body, 422);
  const draft = await hr("hr/leave", "POST", {
    ...body,
    cover: "CLS:ramesh.p",
    notes: { [employee.moves[0].id]: "Review before noon" },
  });
  let flow = await pay("hr/leave/" + draft.id + "/submit", "POST", {
    projectId,
    version: 1,
  });
  assert.ok(flow.details.cover.moves.includes(employee.moves[0].title));
  const act = (send, id, status = 200) =>
    send(
      "workflow/tasks/" + id + "/act",
      "POST",
      { action: "approve" },
      status,
    );
  flow = await act(pm, flow.taskId);
  await act(hr, flow.taskId, 409);
  const path = "hr/cover",
    row = (await pm(path + "?projectId=LVR-A")).rows.find(
      (x) => x.request_id === draft.id,
    );
  await pm(path, "POST", { projectId, id: row.id, action: "accept" });
  assert.equal((await act(hr, flow.taskId)).status, "APPROVED");
  assert.equal(
    (await pm(path + "?projectId=LVR-A")).rows.find((x) => x.id === row.id)
      .state,
    "Approved",
  );
});
