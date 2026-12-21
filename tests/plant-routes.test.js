import test from "node:test";
import assert from "node:assert/strict";
import { db, login as signIn } from "./helpers/catchup.js";
import { operations, formKind, forms } from "../src/shared/plantPages.js";
// Reuse real signed-in sessions across cases to respect the login rate limit.
const sessions = new Map();
function login(user) {
  if (!sessions.has(user)) sessions.set(user, signIn(user));
  return sessions.get(user);
}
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
  for (const key of [
    "utilisation",
    "fuel-reports",
    ...Object.keys(fleetReports).map((k) => k.slice(6)),
  ]) {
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

import { fleetPages, fleetReports } from "../src/shared/fleet.js";
import { files } from "../src/server/modules/core/files/service.js";
import { deps, actor } from "./helpers/catchup.js";
test("Fleet pages read both projects and require their own permissions", async () => {
  const denied = await login("kiran.j"),
    planner = await login("anitha.r");
  for (const loginId of ["ganesh.p", "srinu.m"]) {
    const user = await login(loginId),
      paths = (await user("ui/navigation")).paths;
    const repairs = await user("plant/list?filter=repairs");
    assert.ok(
      repairs.rows.some(
        (r) => r.state === "APPROVED" && r.link.startsWith("/plant/job-cards?"),
      ),
    );
    await denied("plant/list?filter=repairs", "GET", undefined, 403);
    for (const o of fleetPages) {
      assert.ok(paths.includes(o.path), o.key);
      const url = page(o.key),
        list = await user(url),
        first = list.rows[0];
      assert.ok(first?.title && first.meta && first.state, o.key);
      assert.deepEqual(
        await user(url + "/record?id=" + encodeURIComponent(first.id)),
        first,
      );
      if (o.key === "capacity")
        assert.deepEqual(
          first.cells.map((c) => c.gap),
          [-2, -2, -2, -2, -1, 1, 1],
        );
      if (o.key === "hire-bill") assert.equal(first.facts["Hire days"], 19);
      for (const path of [url, url + "/record?id=x"]) {
        await denied(path, "GET", undefined, 403);
        if (o.permission === "plant.fleet.costs")
          await planner(path, "GET", undefined, 403);
      }
      if (o.series)
        for (const [suffix, method] of [
          ["", "POST"],
          ["", "PUT"],
          ["/submit", "POST"],
        ])
          await denied(
            "plant/entries/" + o.key + suffix,
            method,
            { projectId },
            403,
          );
    }
  }
});
test("Equipment tabs, QR, consumptions and due records enforce scope", async () => {
  const read = await login("ganesh.p"),
    other = await login("srinu.m"),
    denied = await login("kiran.j"),
    plan = await login("anitha.r");
  const id = encodeURIComponent("CLS:LVR-A:machine:TC-2"),
    base = "plant/equipment/" + id;
  const detail = await read(base);
  assert.equal(detail.tabs.length, 8);
  assert.deepEqual(
    Object.values(detail.groups).map((g) => Object.keys(g).length),
    [5, 5, 5, 5, 5],
  );
  const code = (await read(base + "/tag")).code;
  const qr = "ui/qr/resolve?code=" + encodeURIComponent(code);
  assert.ok((await read(qr)).link.includes(id));
  const docs = await read(base + "/documents");
  assert.equal(docs.types.length, 11);
  assert.ok(docs.rows[0].download);
  const due = "plant/documents/due?days=30&projectId=LVR-A";
  assert.equal((await read(due)).total, 2);
  await read("plant/documents/due?days=-1", "GET", undefined, 422);
  for (const url of [
    base,
    base + "/tag",
    qr,
    base + "/documents",
    base + "/history",
    due,
    ...[
      "allocations",
      "logs",
      "issues",
      "fuel/consumption",
      "maintenance/history",
      "fleet/snapshots",
    ].map((k) => "plant/" + k + "?equipmentId=" + id),
  ]) {
    const data = await read(url);
    if (data.rows) assert.ok(data.rows[0]?.title, url);
    for (const who of [denied, other]) await who(url, "GET", undefined, 403);
  }
  assert.ok(!(await plan(base)).tabs.includes("cost"));
  await plan("plant/fleet/snapshots?equipmentId=" + id, "GET", undefined, 403);
});
async function approveRecord(user, protocol) {
  const task = await user(protocol);
  await user("workflow/tasks/" + task.taskId + "/act", "POST", {
    action: "approve",
  });
}
test("Renewal keeps the old alert until final approval and retains the signed file history", async () => {
  const user = await login("srinu.m"),
    pm = await login("venkat.s"),
    pd = await login("mahesh.r"),
    other = await login("ganesh.p");
  const id = "CLS:NH44-B:machine:TP-08",
    base = "plant/equipment/" + encodeURIComponent(id),
    url = base + "/documents";
  const current = (await user(url)).rows[0];
  assert.equal(current.state, "Expired");
  assert.match((await user(base)).alerts[0].reference, /Fitness ends 20 Dec/);
  const warning = async () =>
    (await user(page("allocations/new"))).choices[0].machines.find(
      (m) => m.id === id,
    ).warning;
  assert.ok(await warning());
  await other(url, "POST", {}, 403);
  await user(url, "POST", {}, 422);
  db.exec("SAVEPOINT renewal");
  try {
    const projectId = "NH44-B",
      key = crypto.randomUUID();
    const file = files(deps).generatedPdf(
      actor("srinu.m"),
      { name: "renew.pdf", projectId },
      Buffer.from("%PDF-1.4\n%%EOF"),
      key,
    );
    const body = {
      projectId,
      type: "FITNESS",
      number: "FIT2027",
      issuer: "Registry",
      issued: "2026-12-21",
      validTo: "2027-12-21",
      priorId: current.id,
      fileId: file.id,
    };
    const result = await user(url, "POST", body, 200, key);
    assert.deepEqual(await user(url, "POST", body, 200, key), result);
    const protocol = "workflow/protocol?docType=PLANT_PAPER&docId=" + result.id;
    await approveRecord(pm, protocol);
    assert.ok(await warning());
    await approveRecord(pd, protocol);
    assert.equal(await warning(), null);
    assert.deepEqual(
      (await user(url)).rows.map((d) => d.state),
      ["Valid", "Replaced"],
    );
    assert.equal((await user("plant/documents/due?days=30")).total, 2);
    assert.equal((await user("plant/home")).tiles[2].value, 2);
  } finally {
    db.exec("ROLLBACK TO renewal; RELEASE renewal");
  }
});
test("Hire bill derives inclusive paise, rejects overlaps and posts once after Finance and PD", async () => {
  const user = await login("ganesh.p"),
    pm = await login("ramesh.p"),
    fin = await login("lakshmi.v"),
    pd = await login("mahesh.r");
  const option = (await user(page("hire-bill"))).choices[0].agreements[0];
  const path = "plant/entries/hire-bill",
    body = {
      projectId,
      day: "2026-12-20",
      through: "2026-12-24",
      note: "Test",
      machineId: option.machineId,
      agreementId: option.id,
    };
  const postings = () =>
    db
      .prepare("SELECT count(*) n FROM core_posting_queue WHERE module='plant'")
      .get().n;
  db.exec("SAVEPOINT bill");
  try {
    const start = postings(),
      key = crypto.randomUUID();
    const row = await user(path, "POST", body, 200, key);
    assert.equal(row.amountPaise, 1625000);
    assert.deepEqual(await user(path, "POST", body, 200, key), row);
    const edit = await user(path, "PUT", {
      ...body,
      ...row,
      through: "2026-12-25",
    });
    assert.equal(edit.amountPaise, 1950000);
    await user(path + "/submit", "POST", { ...edit, projectId });
    await user(path, "POST", body, 422);
    const protocol = "workflow/protocol?docType=PLANT_ACTION&docId=" + row.id;
    for (const who of [pm, fin, pd]) {
      assert.equal(postings(), start);
      await approveRecord(who, protocol);
    }
    assert.equal(postings(), start + 1);
  } finally {
    db.exec("ROLLBACK TO bill; RELEASE bill");
  }
});
test("Fleet forms validate, return for changes, preserve their number and require both project approvers", async () => {
  const user = await login("ganesh.p"),
    pm = await login("ramesh.p"),
    pd = await login("mahesh.r"),
    other = await login("srinu.m");
  db.exec("SAVEPOINT actions");
  try {
    for (const [key, extra] of Object.entries({
      "pm-schedule": {},
      "job-cards": {},
      "hire-agreements": { through: "2027-01-31", rate: "3245.50" },
      "owning-cost": { owning: "125.25", operating: "846.15", hours: "5.125" },
      "resource-plans": { through: "2027-01-16", units: "3" },
    })) {
      const path = "plant/entries/" + key,
        list = await user(page(key));
      const body = {
        projectId,
        machineId: list.choices[0].machines[0].id,
        day: "2027-01-02",
        note: "Workshop",
        ...extra,
      };
      await user(path, "POST", { ...body, day: "invalid" }, 422);
      await user(
        path,
        "POST",
        { ...body, machineId: "CLS:NH44-B:machine:TP-08" },
        422,
      );
      await other(path, "POST", body, 403);
      const draft = await user(path, "POST", body);
      await user(path + "/submit", "POST", { ...draft, projectId });
      const protocol =
        "workflow/protocol?docType=PLANT_ACTION&docId=" + draft.id;
      const task = await pm(protocol);
      await pm("workflow/tasks/" + task.taskId + "/act", "POST", {
        action: "return",
        comment: "Include location",
      });
      const edited = await user(path, "PUT", {
        ...body,
        ...draft,
        note: "Main workshop",
      });
      assert.equal(edited.number, draft.number);
      assert.equal(edited.state, "RETURNED");
      await user(path + "/submit", "POST", { ...edited, projectId });
      await approveRecord(pm, protocol);
      await approveRecord(pd, protocol);
      const record = await user(page(key) + "/record?id=" + edited.id);
      assert.equal(record.state, "APPROVED");
      assert.equal(record.note, "Main workshop");
      if (key === "owning-cost")
        assert.equal(record.facts["Cost per hour"], "₹189.54");
    }
  } finally {
    db.exec("ROLLBACK TO actions; RELEASE actions");
  }
});
test("Page switches, validation and role restrictions apply to direct machine and fleet links", async () => {
  const maker = await login("ganesh.p"),
    finance = await login("lakshmi.v");
  const id = "CLS:LVR-A:machine:TC-2",
    base = "plant/equipment/" + encodeURIComponent(id);
  assert.equal((await finance(page("hire-bill"))).choices.length, 0);
  await finance(base, "GET", undefined, 403);
  for (const [flag, tab] of [
    ["ff.plant.p1705", "maintenance"],
    ["ff.plant.p1706", null],
    ["ff.plant.p1707", "cost"],
  ]) {
    db.exec("SAVEPOINT part");
    try {
      db.prepare(
        "UPDATE core_feature_flags SET enabled=0 WHERE flag=? AND scope='company'",
      ).run(flag);
      const paths = (await maker("ui/navigation")).paths;
      for (const p of fleetPages.filter((p) => p.flag === flag)) {
        assert.ok(!paths.includes(p.path));
        await maker(page(p.key), "GET", undefined, 404);
      }
      if (tab) {
        assert.ok(!(await maker(base)).tabs.includes(tab));
        await maker(
          (tab === "cost"
            ? "plant/fleet/snapshots"
            : "plant/maintenance/history") +
            "?equipmentId=" +
            encodeURIComponent(id),
          "GET",
          undefined,
          403,
        );
      }
    } finally {
      db.exec("ROLLBACK TO part; RELEASE part");
    }
  }
  for (const path of [
    "plant/allocations",
    "plant/logs",
    "plant/issues",
    "plant/fuel/consumption",
    "plant/maintenance/history",
    "plant/fleet/snapshots",
    base,
    base + "/tag",
    base + "/history",
    base + "/documents",
    "plant/documents/due",
  ]) {
    await maker(path + "?projectId=bad%20project", "GET", undefined, 422);
    await maker(path + "?projectId=NH44-B", "GET", undefined, 403);
  }
});
