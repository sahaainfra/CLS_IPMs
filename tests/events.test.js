import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { defineEvent, on, emit } from "../src/server/platform/events/index.js";
test("outbox dispatch shares the caller transaction", async () => {
  const name = "site.work.saved",
    a = actor("mahesh.r");
  defineEvent(name, { module: "site", fields: ["id"] });
  assert.throws(() => defineEvent(name, { module: "site", fields: ["other"] }));
  assert.throws(() => emit(deps, a, "site.work.unknown", {}));
  const remove = on(name, () => {
    assert.ok(db.isTransaction);
    throw Error("listener failed");
  });
  assert.throws(() => emit(deps, a, name, { id: 1 }), /listener failed/);
  remove();
  emit(deps, a, name, { id: 1, projectId: "LVR-A" });
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM wf_outbox WHERE event=?").get(name).n,
    1,
  );
  assert.ok(
    db.prepare("SELECT delivered_at FROM wf_outbox WHERE event=?").get(name)
      .delivered_at,
  );
  assert.ok(
    db.prepare("SELECT id FROM wf_outbox WHERE event LIKE 'workflow.%'").get(),
  );
  const read = await login("ravi.s");
  assert.deepEqual(await read("core/events?name=" + name), [], "No record resolver, no event");
  await read("core/events?from=bad", "GET", undefined, 422);
});
