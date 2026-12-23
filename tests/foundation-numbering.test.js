import { test } from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  openDatabase,
  migrateUp,
  transaction,
} from "../src/server/platform/db/index.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { createCompany } from "../src/server/modules/core/demo.js";
import { createApp } from "../src/server/app.js";
import {
  issueNumber,
  ensureSeries,
  changeCategoryPrefix,
  numbering,
  validateCode,
} from "../src/server/modules/core/numbering/index.js";
import { seedDemo } from "../seeds/demo/index.js";
import { seedNumbering, numberSeries } from "../seeds/demo/numbering.js";
const companyId = "CLS",
  config = { mode: "test", demo: true, password: randomUUID() };
const actor = {
  userId: "maker",
  companyId,
  roles: [{ code: "MDSTEW", projectId: null }],
};
function setup(t, path = ":memory:") {
  const db = openDatabase(path);
  t.after(() => db.close());
  migrateUp(db);
  transaction(db, () => {
    createCompany(db, {
      code: companyId,
      name: "Test",
      address: "Test",
      gstin: "Test",
    });
    seedNumbering(db, config);
  });
  return db;
}
const item = { companyId, series: "item:CEM", actor };
test("two independent simultaneous saves commit distinct numbers", async (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), "cls-number-"));
  t.after(() => dir.remove());
  const path = join(dir.path, "test.db");
  const db = setup(t, path);
  const sync = new SharedArrayBuffer(4);
  const run = async () => {
    const worker = new Worker(
      `
 const {parentPort,workerData:{path,sync,dbUrl,numberUrl}}=require('node:worker_threads')
 const {openDatabase,transaction}=require(dbUrl)
 const {issueNumber}=require(numberUrl)
 const db=openDatabase(path)
 const barrier=new Int32Array(sync)
 Atomics.add(barrier,0,1)
 Atomics.notify(barrier,0)
 if(Atomics.wait(barrier,0,1,10000)==='timed-out')throw Error('Missing concurrent writer')
 const number=transaction(db,()=>issueNumber(db,{companyId:'CLS',series:'BUD',projectId:'LVR-A'}))
 db.close()
 parentPort.postMessage(number)
 `,
      {
        eval: true,
        workerData: {
          path,
          sync,
          dbUrl: new URL("../src/server/platform/db/index.js", import.meta.url)
            .pathname,
          numberUrl: new URL(
            "../src/server/modules/core/numbering/index.js",
            import.meta.url,
          ).pathname,
        },
      },
    );
    return (await once(worker, "message"))[0];
  };
  assert.deepEqual((await Promise.all([run(), run()])).sort(), [
    "BUD-0007",
    "BUD-0008",
  ]);
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_number_issues").get().n,
    2,
  );
  assert.ok(verifyAudit(db, companyId));
});
test("preview is read-only, rollback restores counters and request retries replay", (t) => {
  const db = setup(t),
    service = numbering({ db, config });
  const preview = () => service.preview(actor, { series: item.series }).next;
  const before = db.prepare("select total_changes() n").get().n;
  assert.equal(preview(), "CEM-00020");
  assert.equal(preview(), "CEM-00020");
  assert.equal(db.prepare("select total_changes() n").get().n, before);
  assert.throws(() => issueNumber(db, item), /transaction/);
  assert.throws(
    () =>
      transaction(db, () => {
        issueNumber(db, item);
        throw Error("save failed");
      }),
    /save failed/,
  );
  assert.equal(preview(), "CEM-00020");
  assert.equal(
    db.prepare("SELECT count(*) n FROM core_number_counters").get().n,
    0,
  );
  const send = (projectId) =>
    transaction(db, () =>
      issueNumber(db, { ...item, projectId, requestKey: "same" }),
    );
  assert.equal(send("LVR-A"), "CEM-00020");
  assert.equal(send("LVR-A"), "CEM-00020");
  assert.throws(() => send("NH44-B"), { status: 409 });
  transaction(db, () => seedNumbering(db, config));
  assert.equal(preview(), "CEM-00021");
  assert.equal(
    db.prepare("select count(*) n from core_number_series").get().n,
    numberSeries.length,
  );
  assert.ok(verifyAudit(db, companyId));
});
test("project and financial year scopes reset at April 1 IST and keep prior counters", (t) => {
  const db = setup(t);
  transaction(db, () =>
    ensureSeries(db, {
      companyId,
      series: "TEST",
      prefix: "DOC",
      format: "{PROJECT}/{FY}/{PREFIX}-{SEQ:3}",
      padding: 3,
      reset: "YEARLY",
      createPermission: "bud.budget.create",
    }),
  );
  const send = (projectId, at) =>
    transaction(db, () =>
      issueNumber(db, { companyId, series: "TEST", projectId, at }),
    );
  const before = "2026-03-31T18:29:59Z",
    after = "2026-03-31T18:30:00Z";
  assert.throws(() => send(undefined, before), { status: 422 });
  assert.equal(send("LVR-A", before), "LVR-A/2025-26/DOC-001");
  assert.equal(send("NH44-B", before), "NH44-B/2025-26/DOC-001");
  assert.equal(send("LVR-A", after), "LVR-A/2026-27/DOC-001");
  assert.equal(send("LVR-A", before), "LVR-A/2025-26/DOC-002");
});
test("server checks exact item, machine, WBS and project activity masks", () => {
  for (const type of ["item", "machine"]) {
    for (const value of ["CEM-00020", "EXC-00004"])
      assert.equal(validateCode(type, value), value);
    for (const value of [
      "X-00001",
      "exc-12345",
      "ABC-1234",
      "ABCDEFG-12345",
      "AB-000001",
    ])
      assert.throws(() => validateCode(type, value), { status: 422 });
  }
  for (const value of ["LVR-A.03", "LVR-A.03.004", "NH44-B.03.002.01"])
    assert.equal(validateCode("wbs", value), value);
  for (const value of [
    "LVR-A.3.4",
    "LVR-A.03.01",
    "LVR-A.03.004.1",
    "NH44-B.03.002.01",
  ])
    assert.throws(() => validateCode("wbs", value, { projectId: "LVR-A" }), {
      status: 422,
    });
  assert.equal(
    validateCode("activity", "AB-101", { mask: "AA-###" }),
    "AB-101",
  );
  assert.throws(() => validateCode("activity", "AB-101", { mask: "AAA-##" }), {
    status: 422,
  });
});
test("category change refuses existing items, collisions and prior issues", (t) => {
  const db = setup(t);
  const change = (prefix, next, hasItems = false) =>
    transaction(db, () =>
      changeCategoryPrefix(db, actor, { prefix, next, hasItems }),
    );
  assert.throws(() => change("CEM", "NEW", true), { status: 409 });
  assert.throws(() => change("CEM", "STL"), { status: 409 });
  assert.equal(change("STL", "MET").series, "item:MET");
  transaction(db, () => issueNumber(db, item));
  assert.throws(() => change("CEM", "NEW"), { status: 409 });
});
test("preview HTTP requires sign-in, owner create rights, flag, valid series and project scope", async (t) => {
  const db = openDatabase(":memory:");
  t.after(() => db.close());
  migrateUp(db);
  seedDemo(db, config);
  const server = createApp({ db, config }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  async function login(user) {
    const r = await fetch(base + "iam/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ user, password: config.password }),
    });
    assert.equal(r.status, 200);
    return r.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
      .join("; ");
  }
  const get = (cookie = "", query = "series=item:CEM") =>
    fetch(base + "core/numbering/preview?" + query, { headers: { cookie } });
  assert.equal((await get()).status, 401);
  const steward = await login("padma.l"),
    plant = await login("ganesh.p");
  assert.deepEqual(await (await get(steward)).json(), {
    data: {
      next: "CEM-00020",
      note: "Given when you send; may change if someone sends first",
    },
  });
  assert.equal((await get(steward, "series=bad")).status, 422);
  assert.equal((await get(steward, "series=item:XX")).status, 404);
  assert.equal((await get(plant)).status, 403);
  assert.equal(
    (await get(plant, "series=machine:EXC&projectId=NH44-B")).status,
    403,
  );
  assert.equal(
    (await (await get(plant, "series=machine:EXC&projectId=LVR-A")).json()).data
      .next,
    "EXC-00005",
  );
  assert.equal((await get(await login("sridhar.v"))).status, 403);
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.core.numbering'",
  );
  assert.equal((await get(steward)).status, 404);
});
test("company counters are independent and five-digit sequences stop before overflow", (t) => {
  const db = setup(t);
  transaction(db, () => {
    createCompany(db, {
      code: "OTHER",
      name: "Other",
      address: "Test",
      gstin: "Test2",
    });
    ensureSeries(db, {
      companyId: "OTHER",
      series: item.series,
      createPermission: "mdm.item.create",
      next_no: 99999,
    });
    assert.equal(
      issueNumber(db, { companyId: "OTHER", series: item.series }),
      "CEM-99999",
    );
    assert.throws(
      () => issueNumber(db, { companyId: "OTHER", series: item.series }),
      { status: 409 },
    );
    assert.equal(issueNumber(db, item), "CEM-00020");
    assert.throws(() => issueNumber(db, { ...item, companyId: "OTHER" }), {
      status: 403,
    });
    assert.throws(
      () =>
        ensureSeries(db, {
          companyId,
          series: "item:ERR",
          createPermission: "hr.employee.create",
        }),
      { status: 422 },
    );
    assert.throws(
      () =>
        ensureSeries(db, {
          companyId,
          series: "BAD",
          reset: "YEARLY",
          createPermission: "bud.budget.create",
        }),
      { status: 422 },
    );
  });
  assert.ok(verifyAudit(db, "OTHER"));
});
test("activity validation uses the project owner mask and denies out-of-scope projects", (t) => {
  const db = setup(t);
  const service = numbering({
    db,
    config,
    activityMaskForProject: (company, project) =>
      company === "CLS" && project === "LVR-A" ? "AA-###" : "###-AA",
  });
  const planner = { ...actor, roles: [{ code: "PLAN", projectId: "LVR-A" }] };
  assert.equal(service.validateActivity(planner, "LVR-A", "AB-001"), "AB-001");
  assert.throws(() => service.validateActivity(planner, "LVR-A", "001-AB"), {
    status: 422,
  });
  assert.throws(() => service.validateActivity(planner, "NH44-B", "001-AB"), {
    status: 403,
  });
  assert.throws(
    () =>
      numbering({ db, config }).validateActivity(planner, "LVR-A", "AB-001"),
    { status: 422 },
  );
});
test("document previews use the owning create permission, including project scope", (t) => {
  const db = setup(t);
  const service = numbering({ db, config });
  const preview = (code, series, projectId = "LVR-A") =>
    service.preview(
      { ...actor, roles: [{ code, projectId: "LVR-A" }] },
      { series, projectId },
    );
  for (const [series, creator, other] of [
    ["BCR", "PM", "QS"],
    ["BUD", "QS", "PM"],
    ["PRJ", "PD", "PM"],
    ["WBS", "PLAN", "PD"],
    ["DPR", "SE", "PLAN"],
    ["SCH", "PLAN", "SE"],
    ["EST", "EST", "QS"],
    ["BOQ", "QS", "PM"],
  ]) {
    assert.ok(preview(creator, series).next.startsWith(series + (series === "SCH" ? "/" : "-")));
    assert.throws(() => preview(other, series), { status: 403 });
    assert.throws(() => preview(creator, series, "NH44-B"), { status: 403 });
  }
});
test("upgrading seeded owners preserves issued numbers and repeat seeds are inert", (t) => {
  const db = setup(t);
  db.exec(
    "UPDATE core_number_series SET create_permission='bud.budget.create' WHERE series='BCR'",
  );
  const send = () =>
    transaction(db, () => issueNumber(db, { companyId, series: "BCR" }));
  assert.equal(send(), "BCR-0004");
  transaction(db, () => seedNumbering(db, config));
  assert.equal(
    db
      .prepare(
        "SELECT create_permission FROM core_number_series WHERE series='BCR'",
      )
      .get().create_permission,
    "bud.change.create",
  );
  const changes = () => db.prepare("SELECT total_changes() n").get().n;
  const before = changes();
  transaction(db, () => seedNumbering(db, config));
  assert.equal(changes(), before);
  assert.equal(send(), "BCR-0005");
  assert.ok(verifyAudit(db, companyId));
});
