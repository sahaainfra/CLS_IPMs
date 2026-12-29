import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { db, deps as base, actor, login } from "./helpers/catchup.js";
import { listVisits } from "../src/server/modules/plant/serviceVisits.js";
import { withPlant } from "../src/server/modules/plant/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { visitEntity } from "../src/shared/serviceVisits.js";

const deps = withPlant(base),
  projectId = "LVR-A",
  root = "plant/service-visits";
// ganesh.p is the Plant Supervisor, harish.m the operator, anitha.r the
// foreman, ramesh.p the Project Manager and mahesh.r the Project Director.
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const machine = (tag) =>
  db
    .prepare("SELECT id FROM plant_machines WHERE site_tag=? AND project_id=?")
    .get(tag, projectId).id;
const png = readFileSync("seeds/demo/meter-4612.png");
async function attach(who, id, kind, source = "CAMERA", status = 201) {
  const key = randomUUID();
  const f = files(deps).generatedSitePhoto(
    actor(who),
    { projectId, name: kind.toLowerCase() + ".png" },
    png,
    key,
  );
  return (await as(who))(
    root + "/" + id + "/files",
    "POST",
    { projectId, kind, source, fileId: f.id },
    status,
  );
}
const call = (more = {}) => ({
  projectId,
  machineId: machine("EQ-10"),
  reason: "BREAKDOWN",
  faultGroup: "HYDRAULIC",
  fault: "Oil leak at the boom",
  firmName: "Deccan Pump Service",
  engineerName: "Suresh",
  ...more,
});
const work = (more = {}) => ({
  arrivedAt: "2026-12-10T10:15:00+05:30",
  leftAt: "2026-12-10T16:40:00+05:30",
  workDone: "Hose changed",
  result: "COMPLETED",
  ...more,
});
const create = async (who, body, status = 201) =>
  (await as(who))(root, "POST", body, status);
const read = async (who, id, status = 200) =>
  (await as(who))(root + "/" + id, "GET", undefined, status);
const change = async (who, id, body, status = 200) =>
  (await as(who))(
    root + "/" + id,
    "PATCH",
    { projectId, version: (await read("ganesh.p", id)).version, ...body },
    status,
  );
const send = async (who, id, path = "submit", status = 200, body = {}) =>
  (await as(who))(
    root + "/" + id + "/" + path,
    "POST",
    { projectId, ...body },
    status,
  );
const flow = () => workflow(deps);
const act = (who, docType, docId, action = "approve", comment = undefined) =>
  flow().transition(
    actor(who),
    flow().protocol(actor(who), { docType, docId }).taskId,
    "act",
    { action, ...(comment ? { comment } : {}) },
    randomUUID(),
  );
const proof = async (who, id) => {
  for (const kind of ["BEFORE", "AFTER", "REPORT"]) await attach(who, id, kind);
};
// Recorded by the foreman, checked by the operator and certified.
async function certified(more) {
  const { id } = await create("anitha.r", call({ ...work(), ...more }));
  await proof("anitha.r", id);
  await send("harish.m", id, "operator-check", 200, { works: true });
  await send("anitha.r", id);
  act("ganesh.p", "PLANT_SERVICE_VISIT", id);
  act("ramesh.p", "PLANT_SERVICE_VISIT", id);
  return id;
}

test("a visit is recorded without any authorisation and an urgent call needs a reason", async () => {
  const saved = await create("harish.m", call(work()));
  assert.match(saved.number, /^MSV-\d{4}$/);
  const v = await read("ramesh.p", saved.id);
  assert.equal(v.callState, null);
  assert.equal(v.result, "COMPLETED");
  await create("harish.m", call({ urgent: true }), 422);
  await create("harish.m", call({ urgent: true, urgentReason: "Slab pour" }));
  await create("harish.m", call({ machineId: "missing" }), 422);
  await create("harish.m", call({ leftAt: "2026-12-10T09:00:00Z" }), 422);
  await create("ramesh.p", call(), 403);
  // The same request is saved once.
  const key = randomUUID(),
    body = call();
  const once = await (await as("harish.m"))(root, "POST", body, 201, key);
  const twice = await (await as("harish.m"))(root, "POST", body, 201, key);
  assert.equal(once.id, twice.id);
});

test("the call is authorised by the Project Manager, also after an urgent visit", async () => {
  const { id } = await create(
    "ganesh.p",
    call({ estimatePaise: 2500000, payer: "WE" }),
  );
  await send("ganesh.p", id, "call/submit");
  await change("ganesh.p", id, { estimatePaise: 9900000 }, 409);
  await change("ganesh.p", id, { engineerPhone: "9000000001" });
  act("ramesh.p", "PLANT_SERVICE_CALL", id);
  const v = await read("ramesh.p", id);
  assert.equal(v.callState, "APPROVED");
  assert.equal(v.authorisedAfter, false);
  assert.equal(v.estimatePaise, 2500000);
  // The estimate is an amount. The operator is not told it.
  const seen = await read("harish.m", id);
  assert.equal(seen.hasEstimate, true);
  assert.equal("estimatePaise" in seen, false);
  assert.doesNotMatch(
    JSON.stringify(
      flow().protocol(actor("harish.m"), {
        docType: "PLANT_SERVICE_CALL",
        docId: id,
      }),
    ),
    /2500000|25,000/,
  );

  const late = await create("ganesh.p", call(work()));
  await send("ganesh.p", late.id, "call/submit", 422);
  await change("ganesh.p", late.id, {
    urgent: true,
    urgentReason: "Concrete was waiting",
  });
  await send("ganesh.p", late.id, "call/submit");
  act("ramesh.p", "PLANT_SERVICE_CALL", late.id);
  assert.equal((await read("ramesh.p", late.id)).authorisedAfter, true);
});

test("the operator queue reads assignments once per project and profiles with visits", async () => {
  const first = await create("anitha.r", call(work()));
  const second = await create("anitha.r", call(work()));
  const viewer = actor("harish.m");
  const prepare = db.prepare;
  let assignments = 0,
    profiles = 0;
  db.prepare = function (sql) {
    if (sql.includes("JOIN iam_assignments r") && sql.includes("r.role_code=?"))
      assignments++;
    if (sql.includes("SELECT operator_name FROM plant_profiles")) profiles++;
    return prepare.call(this, sql);
  };
  try {
    const { rows } = listVisits(deps, viewer, {
      projectId,
      waiting: "OPERATOR",
    });
    for (const { id } of [first, second]) {
      const row = rows.find((r) => r.id === id);
      assert.equal(row.projectId, projectId);
      assert.equal(row.waiting.key, "OPERATOR");
      assert.ok(row.waiting.names.length);
    }
    assert.equal(assignments, 1);
    assert.equal(profiles, 0);
  } finally {
    db.prepare = prepare;
  }
});

test("the certificate waits for the result, the photos and the operator", async () => {
  const { id } = await create("anitha.r", call(work({ result: null })));
  await proof("anitha.r", id);
  await send("anitha.r", id, "submit", 409);
  await change("anitha.r", id, { result: "COMPLETED" });
  assert.deepEqual((await read("anitha.r", id)).missing, ["Operator's check"]);
  assert.equal((await read("harish.m", id)).canCheck, true);
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM ui_work_items WHERE user_id=? AND id LIKE ? AND completed_at IS NULL",
      )
      .get(actor("harish.m").userId, "plant-operator:" + id + ":%"),
  );
  await send("ganesh.p", id, "operator-check", 403, { works: true });
  await send("harish.m", id, "operator-check", 200, { works: true });
  // Changed work is checked again.
  await change("anitha.r", id, { workDone: "Hose and seal kit changed" });
  assert.deepEqual((await read("anitha.r", id)).missing, ["Operator's check"]);
  await send("harish.m", id, "operator-check", 200, { works: true });

  const bare = await create("anitha.r", call(work()));
  await send("harish.m", bare.id, "operator-check", 200, { works: false });
  await send("anitha.r", bare.id, "submit", 409);
  const wanted = (await read("anitha.r", bare.id)).missing;
  assert.deepEqual(wanted, [
    "Before photo",
    "After photo",
    "Engineer's report",
  ]);
  // Each of the three is a setting that the owner can turn off.
  const s = store(deps, actor("ganesh.p"));
  const off = s.save("ui_options", {
    code: "plant.service.need_after",
    enabled: 0,
  });
  assert.deepEqual((await read("anitha.r", bare.id)).missing, [
    "Before photo",
    "Engineer's report",
  ]);
  db.prepare("DELETE FROM ui_options WHERE id=?").run(off);
});

test("a machine without an operator needs a reason", async () => {
  const id = machine("EQ-11");
  db.prepare(
    "UPDATE plant_profiles SET operator_name=NULL WHERE machine_id=?",
  ).run(id);
  const v = await create("anitha.r", call({ ...work(), machineId: id }));
  await proof("anitha.r", v.id);
  await send("anitha.r", v.id, "submit", 409);
  await change("anitha.r", v.id, { operatorSkip: "Fixed pump, no operator" });
  await send("anitha.r", v.id);
});

test("partly completed work says what is left and plans the next visit", async () => {
  const partly = { result: "PARTLY", remaining: "Seal kit awaited" };
  await create("anitha.r", call(work({ result: "PARTLY" })), 422);
  await create("anitha.r", call(work(partly)), 422);
  const { id } = await create(
    "anitha.r",
    call(work({ ...partly, nextOn: "2026-12-26" })),
  );
  await proof("anitha.r", id);
  await send("harish.m", id, "operator-check", 200, { works: false });
  await send("anitha.r", id);
  const next = db
    .prepare("SELECT * FROM plant_service_visits WHERE previous_id=?")
    .all(id);
  assert.equal(next.length, 1);
  assert.equal(next[0].planned_on, "2026-12-26");
  assert.equal(next[0].arrived_at, null);
  assert.ok(
    db
      .prepare(
        "SELECT 1 FROM ui_work_items WHERE id=? AND completed_at IS NULL",
      )
      .get("plant-visit:" + next[0].id + ":due"),
  );
  // Sent back and finished after all: the unused draft goes away.
  act("ganesh.p", "PLANT_SERVICE_VISIT", id, "return", "Check the result");
  await change("anitha.r", id, { result: "COMPLETED" });
  await send("harish.m", id, "operator-check", 200, { works: true });
  await send("anitha.r", id);
  await read("anitha.r", next[0].id, 404);
});

test("the maker never approves and their own step is passed over", async () => {
  const { id } = await create("ganesh.p", call(work()));
  await proof("ganesh.p", id);
  await send("harish.m", id, "operator-check", 200, { works: true });
  await send("ganesh.p", id);
  const paper = () =>
    flow().protocol(actor("ramesh.p"), {
      docType: "PLANT_SERVICE_VISIT",
      docId: id,
    });
  assert.deepEqual(
    paper().steps.map((s) => s.state),
    ["SKIPPED", "WAITING", "SKIPPED"],
  );
  assert.throws(
    () => act("ganesh.p", "PLANT_SERVICE_VISIT", id),
    (e) => e.status === 403,
  );
  act("ramesh.p", "PLANT_SERVICE_VISIT", id);
  assert.ok((await read("ramesh.p", id)).certifiedAt);
  await change("ganesh.p", id, { workDone: "Something else" }, 409);
});

test("a maker who holds both steps leaves the Project Director", () => {
  const context = deps.workflowResolvers.PLANT_SERVICE_VISIT.submitContext(
    {
      roles: [
        { code: "PM", projectId },
        { code: "PMSUP", projectId },
      ],
    },
    projectId,
  );
  assert.equal(context.noApproverLeft, true);
});

test("the same fault within 30 days came again, on day 31 it did not", async () => {
  const first = await certified({ machineId: machine("EQ-12") });
  const later = async (day, more) =>
    read(
      "ramesh.p",
      (
        await create(
          "harish.m",
          call({
            machineId: machine("EQ-12"),
            arrivedAt: day + "T10:00:00+05:30",
            ...more,
          }),
        )
      ).id,
    );
  db.prepare(
    "UPDATE plant_service_visits SET arrived_at='2026-11-20T04:00:00.000Z',left_at='2026-11-20T09:00:00.000Z' WHERE id=?",
  ).run(first);
  const within = await later("2026-12-20");
  const outside = await later("2026-12-21");
  assert.equal(within.cameAgainOf.id, first);
  assert.equal(outside.cameAgain, false);
  const viewer = actor("ramesh.p");
  const prepare = db.prepare;
  let reads = 0;
  db.prepare = function (sql) {
    if (/FROM plant_service_visits/i.test(sql)) reads++;
    return prepare.call(this, sql);
  };
  try {
    const { rows } = listVisits(deps, viewer, {
      projectId,
      machineId: machine("EQ-12"),
    });
    assert.equal(rows.find((v) => v.id === within.id).cameAgain, true);
    assert.equal(rows.find((v) => v.id === outside.id).cameAgain, false);
    assert.equal(reads, 1, "use the scoped visit history for all repeat flags");
  } finally {
    db.prepare = prepare;
  }
  assert.equal(
    (await later("2026-12-20", { faultGroup: "ENGINE" })).cameAgain,
    false,
  );
});

test("another project's people are refused and files stay after submit", async () => {
  const { id } = await create("anitha.r", call(work()));
  await read("srinu.m", id, 403);
  await (
    await as("srinu.m")
  )(root + "?projectId=" + projectId, "GET", undefined, 403);
  await create("srinu.m", call(), 403);
  await (
    await as("kavitha.n")
  )(root, "GET", undefined, 403);

  await proof("anitha.r", id);
  const { linkId } = await (async () =>
    (await read("anitha.r", id)).files.find((f) => f.kind === "AFTER"))();
  files(deps).remove(actor("anitha.r"), linkId, "Blurred");
  await attach("anitha.r", id, "AFTER", "GALLERY");
  await attach("ganesh.p", id, "AFTER", "CAMERA", 403);
  await send("harish.m", id, "operator-check", 200, { works: true });
  await send("anitha.r", id);
  const after = (await read("anitha.r", id)).files.find(
    (f) => f.kind === "AFTER",
  );
  assert.equal(after.source, "GALLERY");
  assert.equal(after.canRemove, false);
  assert.throws(
    () => files(deps).remove(actor("anitha.r"), after.linkId, "Blurred"),
    (e) => e.status === 403,
  );
  await attach("anitha.r", id, "AFTER");
  assert.equal(
    files(deps).listFiles(actor("ramesh.p"), visitEntity, id).length,
    4,
  );
});

test("parts, the machine's list and the paper that covers it", async () => {
  const parts = [
    {
      name: "Hydraulic hose",
      quantityMilli: 1500,
      condition: "NEW",
      oldPart: "KEPT",
      source: "FIRM",
    },
  ];
  await create("harish.m", call({ parts: [{ name: "Hose" }] }), 422);
  const { id } = await create("harish.m", call({ parts }));
  assert.deepEqual((await read("harish.m", id)).parts, parts);
  await change("harish.m", id, { parts: [] });
  assert.deepEqual((await read("harish.m", id)).parts, []);
  const list = await (
    await as("lakshmi.v")
  )(
    "plant/equipment/" +
      encodeURIComponent(machine("EQ-10")) +
      "/service-visits",
  );
  assert.ok(list.rows.some((r) => r.id === id));
  assert.equal(list.canRecord, false);
  const waiting = await (await as("ramesh.p"))(root + "?waiting=CERTIFICATE");
  assert.ok(waiting.rows.every((r) => r.waiting.names.length));
});

test("the call queue resolves approvers in one batch per page", async () => {
  const ids = [];
  for (let i = 0; i < 2; i++) {
    const { id } = await create(
      "ganesh.p",
      call({ estimatePaise: 2500000, payer: "WE" }),
    );
    await send("ganesh.p", id, "call/submit");
    ids.push(id);
  }
  const viewer = actor("ramesh.p");
  const papers = ids.map((docId) =>
    flow().protocol(viewer, { docType: "PLANT_SERVICE_CALL", docId }),
  );
  assert.throws(
    () => flow().waitingForPage(actor("srinu.m"), papers.map((p) => p.instanceId)),
    (e) => e.status === 403,
  );
  const prepare = db.prepare;
  let taskReads = 0;
  db.prepare = function (sql) {
    if (/\b(?:FROM|JOIN)\s+wf_tasks\b/i.test(sql)) taskReads++;
    return prepare.call(this, sql);
  };
  try {
    const { rows } = listVisits(deps, viewer, { projectId, waiting: "CALL" });
    for (const id of ids) {
      const row = rows.find((v) => v.id === id);
      assert.equal(row.waiting.key, "CALL");
      const expected = papers[ids.indexOf(id)].waitingWith;
      assert.ok(row.waiting.names.includes(viewer.name));
      assert.deepEqual(row.waiting.names, expected.names);
      assert.equal(row.waiting.step, expected.step);
    }
    assert.equal(taskReads, 1);
  } finally {
    db.prepare = prepare;
  }
});
