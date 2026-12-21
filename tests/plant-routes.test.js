import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { operations, formKind, forms } from "../src/shared/plantPages.js";
const page = (key) => "plant/pages/" + key.replace("/", "-");
const projectId = "LVR-A";
test("Every operation, list and record enforces its permission, project and feature gate", async () => {
  const denied = await login("kiran.j"),
    both = await login("mahesh.r");
  for (const [who, p] of [
    ["ganesh.p", "LVR-A"],
    ["srinu.m", "NH44-B"],
  ]) {
    const read = await login(who);
    assert.equal((await read("plant/home")).canCreate, true);
    const paths = (await read("ui/navigation")).paths;
    for (const o of operations) {
      const path = page(o.key),
        kind = formKind(o.key);
      assert.ok(paths.includes(o.path), o.path);
      const result = await read(path + "?projectId=" + p);
      assert.deepEqual(
        result.projects.map((r) => r.code),
        [p],
      );
      await denied(path, "GET", undefined, 403);
      await denied(path + "/record?id=x", "GET", undefined, 403);
      if (kind) {
        assert.equal(result.choices[0].projectId, p);
        assert.ok(result.choices[0].day);
        await both(path, "GET", undefined, 403);
      } else {
        assert.ok(result.total > 0, o.key);
        const first = result.rows[0];
        assert.ok(first.state && first.title && first.meta, o.key);
        assert.deepEqual(
          await read(path + "/record?id=" + encodeURIComponent(first.id)),
          first,
        );
        const data = await both(path);
        assert.deepEqual(
          new Set(data.rows.map((r) => r.projectId)),
          new Set(["LVR-A", "NH44-B"]),
        );
      }
    }
    await read(
      "plant/pages/logs?projectId=" + (p === projectId ? "NH44-B" : projectId),
      "GET",
      undefined,
      403,
    );
  }
  for (const flag of ["ff.plant.p1702", "ff.plant.p1703", "ff.plant.p1704"]) {
    db.exec("SAVEPOINT disable");
    try {
      db.prepare(
        "UPDATE core_feature_flags SET enabled=0 WHERE flag=? AND scope='company'",
      ).run(flag);
      const paths = (await both("ui/navigation")).paths;
      for (const o of operations.filter(
        (o) => o.flag === flag && !formKind(o.key),
      )) {
        assert.ok(!paths.includes(o.path));
        await both(page(o.key), "GET", undefined, 404);
      }
    } finally {
      db.exec("ROLLBACK TO disable; RELEASE disable");
    }
  }
});
test("Create, replay, edit, submit and approve all forms with the shared project protocol", async () => {
  const maker = await login("ganesh.p"),
    pm = await login("ramesh.p"),
    pd = await login("mahesh.r"),
    denied = await login("kiran.j");
  const { machines, stores } = (await maker(page("fuel-issue"))).choices[0];
  const machineId = machines[2].id,
    storeId = stores[0].id;
  db.exec("SAVEPOINT entryTest");
  try {
    for (const [kind, extra] of Object.entries({
      equipment: { tag: "TC-901", ownership: "Hired" },
      requisitions: { through: "2026-12-29" },
      allocations: { machineId, through: "2026-12-27" },
      logs: {
        machineId,
        shift: "Night",
        opening: "10.5",
        closing: "14",
        available: "8",
      },
      "fuel-issue": { machineId, storeId, litres: "11.005" },
      "fuel-dip": { storeId, litres: "1410.495" },
    })) {
      const b = { projectId, note: "Site A", day: "2026-12-26", ...extra },
        path = "plant/entries/" + kind,
        key = crypto.randomUUID();
      for (const [url, method] of [
        [path, "POST"],
        [path, "PUT"],
        [path + "/submit", "POST"],
      ])
        await denied(url, method, b, 403);
      await maker(path, "POST", { ...b, day: "2026-02-30" }, 422);
      await maker(path, "POST", { ...b, projectId: "NH44-B" }, 403);
      const draft = await maker(path, "POST", b, 200, key);
      assert.deepEqual(await maker(path, "POST", b, 200, key), draft);
      await maker(path, "POST", { ...b, note: "Conflict" }, 409, key);
      const edit = { ...b, ...draft, note: "Site B" };
      const next = await maker(path, "PUT", edit);
      assert.equal(next.version, 2);
      await maker(path, "PUT", edit, 409);
      const detail = await maker(page(forms[kind]) + "/record?id=" + draft.id);
      assert.equal(detail.fields.note, "Site B");
      const sent = await maker(path + "/submit", "POST", {
        ...next,
        projectId,
      });
      assert.equal(sent.state, "SUBMITTED");
      await maker(path, "PUT", { ...edit, ...next }, 409);
      const protocol =
        "workflow/protocol?docType=PLANT_ENTRY&docId=" + draft.id;
      await denied(protocol, "GET", undefined, 403);
      for (const reviewer of [pm, pd]) {
        const task = await reviewer(protocol);
        const act = "workflow/tasks/" + task.taskId + "/act";
        await denied(act, "POST", { action: "approve" }, 403);
        await reviewer(act, "POST", { action: "approve" });
      }
      assert.equal((await maker(protocol)).status, "APPROVED");
    }
    assert.equal((await maker(page("equipment") + "?search=TC-901")).total, 1);
    assert.equal(
      (await maker(page("fuel-reports"))).rows[0].actual,
      "1,410.495 L",
    );
    assert.equal(
      (await maker(page("utilisation") + "?search=Site%20B")).rows[0].state,
      "44%",
    );
  } finally {
    db.exec("ROLLBACK TO entryTest; RELEASE entryTest");
  }
});
test("Conflicts and malformed inputs are rejected, summary and Gantt reflect approved rows", async () => {
  const a = await login("ganesh.p"),
    other = await login("srinu.m");
  const { machines, stores } = (await a(page("fuel-issue"))).choices[0];
  const machineId = machines.find((m) => m.name.includes("TC-2")).id;
  const b = {
    machineId,
    projectId,
    day: "2026-12-21",
    note: "Test",
    storeId: stores[0].id,
  };
  for (const [key, extra] of [
    ["equipment", { ownership: "Owned", tag: "TC-2" }],
    ["allocations", { through: b.day }],
    ["logs", { opening: "24", closing: "23", shift: "Day", available: "8" }],
    ["fuel-issue", { litres: "100000" }],
    ["fuel-issue", { litres: "1.2345" }],
    ["fuel-dip", { litres: "300" }],
    [
      "fuel-dip",
      {
        litres: "50",
        storeId: (await other(page("fuel-dip"))).choices[0].stores[0].id,
      },
    ],
  ])
    await a("plant/entries/" + key, "POST", { ...b, ...extra }, 422);
  assert.equal(
    (await a(page("gantt") + "?search=TC-2")).rows[0].cells.filter(Boolean)
      .length,
    4,
  );
  assert.equal((await other(page("fuel-reports"))).rows[0].variance, "-2 L");
  await a(page("equipment") + "?size=200", "GET", undefined, 422);
  await a(page("equipment") + "?page=0", "GET", undefined, 422);
  await a(page("gantt") + "?from=bad", "GET", undefined, 422);
});

test("Returned requisitions keep the number and reviewers see the updated request", async () => {
  const make = await login("ganesh.p"),
    manager = await login("ramesh.p");
  const path = "plant/entries/requisitions";
  db.exec("SAVEPOINT sendBack");
  try {
    const fields = {
      projectId,
      day: "2026-12-25",
      through: "2026-12-29",
      note: "Pump",
    };
    const draft = await make(path, "POST", fields);
    await make(path + "/submit", "POST", { ...draft, projectId });
    const protocol = "workflow/protocol?docType=PLANT_ENTRY&docId=" + draft.id;
    const first = await manager(protocol);
    await manager("workflow/tasks/" + first.taskId + "/act", "POST", {
      action: "return",
      comment: "Specify the pump size",
    });
    const changed = await make(path, "PUT", {
      ...fields,
      ...draft,
      note: "Pump 24 m",
    });
    assert.equal(changed.state, "RETURNED");
    await make(path + "/submit", "POST", { ...changed, projectId });
    const second = await manager(protocol);
    assert.equal(first.instanceId, second.instanceId);
    assert.equal(second.docNo, draft.number);
    assert.ok(second.details.plant.includes("Pump 24 m"));
    assert.notEqual(first.taskId, second.taskId);
  } finally {
    db.exec("ROLLBACK TO sendBack; RELEASE sendBack");
  }
});

test("Only approved boundary dips and reconciled quantities release the diesel close check", async () => {
  const { board } = await import("../src/server/modules/updates/close.js");
  const { withUpdates } =
    await import("../src/server/modules/updates/index.js");
  const { withPlant } = await import("../src/server/modules/plant/index.js");
  const { actor, deps } = await import("./helpers/catchup.js");
  const d = withUpdates(
    withPlant({ ...deps, clock: () => Date.parse("2027-01-03T06:00Z") }),
  );
  const checkClose = () =>
    board(d, actor("ramesh.p"), { period: "2026-12", projectId }).rows.find(
      (r) => r.code === "plant.diesel",
    );
  const make = await login("ganesh.p"),
    manager = await login("ramesh.p"),
    director = await login("mahesh.r");
  const storeId = (await make(page("fuel-dip"))).choices[0].stores[0].id;
  const path = "plant/entries/fuel-dip";
  db.exec("SAVEPOINT diesel");
  try {
    assert.ok(checkClose().checks.lines.length);
    for (const [day, litres] of [
      ["2026-11-30", "1500"],
      ["2026-12-31", "1421.5"],
    ]) {
      const draft = await make(path, "POST", {
        day,
        litres,
        projectId,
        storeId,
        note: "Month end",
      });
      await make(path + "/submit", "POST", { ...draft, projectId });
      for (const who of [manager, director]) {
        const task = await who(
          "workflow/protocol?docType=PLANT_ENTRY&docId=" + draft.id,
        );
        assert.ok(checkClose().checks.lines.length);
        await who("workflow/tasks/" + task.taskId + "/act", "POST", {
          action: "approve",
        });
      }
    }
    const final = checkClose();
    assert.equal(final.state, "Ready");
    assert.equal(final.checks.issuedMilli, 78500);
    assert.equal(final.checks.dipMilli, 78500);
  } finally {
    db.exec("ROLLBACK TO diesel; RELEASE diesel");
  }
});

test("Plant sign-offs verify the source, project, role and row count", async () => {
  const read = await login("ganesh.p"),
    denied = await login("kiran.j");
  for (const key of ["utilisation", "fuel-reports"]) {
    const reportKey = "plant-" + key;
    const body = {
      projectId,
      reportKey,
      period: "2026-12",
      fileName: reportKey + "-2026-12-21-" + projectId + ".xlsx",
      rowCount: (await read(page(key))).total,
      filters: {},
    };
    const url = "core/report-signoffs";
    await denied(url, "POST", body, 403);
    await read(url, "POST", { ...body, projectId: "NH44-B" }, 403);
    await read(url, "POST", { ...body, rowCount: body.rowCount + 1 }, 409);
    const answer = await read(url, "POST", body);
    assert.equal(answer.signOff.length, 3);
    assert.equal(answer.approved, false);
  }
});
