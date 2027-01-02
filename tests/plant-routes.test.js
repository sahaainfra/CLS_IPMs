import test from "node:test";
import assert from "node:assert/strict";
import { db, login as signIn, startAt } from "./helpers/catchup.js";
import { liftPermit } from "./helpers/liftPermit.js";
import { operations, formKind, forms } from "../src/shared/plantPages.js";
startAt("2027-01-02T06:00:00Z");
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
  await login("harish.m");
  await login("anitha.r");
  db.exec("SAVEPOINT entryTest");
  try {
    liftPermit(db, projectId, machineId, "2026-12-26");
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
      const maker = await login(kind === "logs" ? "harish.m" : "ganesh.p");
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
      if (kind === "logs") {
        const f = await meter(actor("harish.m"), projectId);
        await maker("plant/logs/" + draft.id + "/files", "POST", {
          projectId,
          fileId: f.id,
        });
      }
      const sent = await maker(path + "/submit", "POST", {
        ...next,
        projectId,
      });
      assert.equal(sent.state, "SUBMITTED");
      await maker(path, "PUT", { ...edit, ...next }, 409);
      const protocol =
        "workflow/protocol?docType=" +
        (kind === "logs" ? "PLANT_LOG" : "PLANT_ENTRY") +
        "&docId=" +
        draft.id;
      await denied(protocol, "GET", undefined, 403);
      for (const reviewer of kind === "logs"
        ? [await login("anitha.r"), await login("ganesh.p")]
        : [pm, pd]) {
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
      if (o.key === "hire-bill") assert.equal(first.facts["Hire days"], 1);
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
  assert.equal(docs.types.length, 12);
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
    assert.equal((await user("plant/documents/due?days=30")).total, 3);
    assert.equal((await user("plant/home")).tiles[2].value, 3);
  } finally {
    db.exec("ROLLBACK TO renewal; RELEASE renewal");
  }
});
test("Hire bill derives certified paise, rejects overlaps and posts once after Finance and PD", async () => {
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
    assert.equal(row.amountPaise, 855500);
    assert.deepEqual(await user(path, "POST", body, 200, key), row);
    const edit = await user(path, "PUT", {
      ...body,
      ...row,
      through: "2026-12-25",
    });
    assert.equal(edit.amountPaise, 855500);
    await user(path + "/submit", "POST", { ...edit, projectId });
    await user(path, "POST", body, 409);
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

import { readFileSync } from "node:fs";
import { scheduledRates } from "../src/server/modules/plant/rates.js";
import { linkStoreIssue } from "../src/server/modules/plant/diesel.js";
import { store } from "../src/server/modules/updates/store.js";
import { todayIST } from "../src/shared/today.js";
const meter = (a, p) =>
  files(deps).upload(
    a,
    { projectId: p, purpose: "METER", mime: "image/png", name: "photo.png" },
    readFileSync(new URL("../seeds/demo/meter-4612.png", import.meta.url)),
    crypto.randomUUID(),
  );
test("Meter evidence, attendance and independent certification lock the log and notify the PM once", async () => {
  const maker = await login("harish.m"),
    foreman = await login("anitha.r"),
    certifier = await login("ganesh.p"),
    denied = await login("kiran.j");
  const machineId = (await maker(page("log-entry"))).choices[0].machines.find(
    (m) => m.name.includes("TC-2"),
  ).id;
  const b = {
    projectId,
    machineId,
    day: "2026-12-28",
    note: "Testing",
    shift: "Day",
    opening: "4620",
    closing: "4626",
    working: "6",
    idle: "1",
    idleReason: "Rain",
    breakdown: "1",
    available: "8",
    diesel: "64",
    idleDiesel: "1",
    slip: "D-017",
  };
  db.exec("SAVEPOINT shift");
  try {
    liftPermit(db, projectId, machineId, "2026-12-28");
    const path = "plant/entries/logs";
    for (const changes of [
      { closing: "4619" },
      { idle: "8", breakdown: "1" },
      { working: "5" },
      { idleDiesel: "90" },
    ])
      await maker(path, "POST", { ...b, ...changes }, 422);
    const d = await maker(path, "POST", b),
      base = "plant/logs/" + d.id,
      submit = { ...d, projectId };
    await maker(path + "/submit", "POST", submit, 422);
    await denied(base + "/files", "POST", submit, 403);
    await denied(base + "/history", "GET", undefined, 403);
    for (const position of ["opening", "closing"]) {
      const file = await meter(actor("harish.m"), projectId),
        key = crypto.randomUUID();
      for (let i = 0; i < 2; i++)
        await maker(
          base + "/files",
          "POST",
          { projectId, position, fileId: file.id },
          200,
          key,
        );
    }
    await maker(path + "/submit", "POST", submit);
    const read = () => foreman(base + "/history"),
      act = (h) => "workflow/tasks/" + h.taskId + "/act",
      approve = { action: "approve" };
    const start = await read();
    assert.equal(start.photos.length, 2);
    assert.deepEqual(
      start.steps.map((x) => x.code),
      ["OPERATOR", "FOREMAN", "PMSUP", "PM"],
    );
    await certifier(act(start), "POST", approve, 403);
    await foreman(act(start), "POST", approve);
    const next = await read();
    db.prepare(
      "INSERT INTO iam_assignments(id,company_id,user_id,role_code,project_id,created_at,updated_at,created_by,updated_by) VALUES('dual','CLS',?,'PMSUP',?,'now','now','test','test')",
    ).run(actor("anitha.r").userId, projectId);
    await foreman(act(next), "POST", approve, 403);
    const k = crypto.randomUUID();
    for (let i = 0; i < 2; i++)
      await certifier(act(next), "POST", approve, 200, k);
    const result = await read();
    assert.ok(
      result.steps.every((s) => s.by && s.at),
      JSON.stringify(result.steps),
    );
    assert.equal(result.steps.at(-1).by, "Ramesh P");
    assert.equal(
      db
        .prepare("SELECT count(*) n FROM ui_work_items WHERE id=?")
        .get("plant-log:" + d.id).n,
      1,
    );
    await maker(path, "PUT", { ...b, ...d }, 409);
    await maker(base + "/files", "POST", submit, 409);
  } finally {
    db.exec("ROLLBACK TO shift; RELEASE shift");
  }
});
test("Certified running and idle, tank discrepancy, captured dip and Stores line matching", async () => {
  const supervisor = await login("srinu.m"),
    denied = await login("kiran.j"),
    manager = await login("venkat.s"),
    p = "NH44-B";
  const path = "plant/fuel/",
    query = "?from=2026-12-15&to=2026-12-21&projectId=" + p;
  for (const key of ["matching", "over-limit", "reconciliation", "consumption"])
    await denied(path + key, "GET", undefined, 403);
  const ex = (await supervisor(path + "consumption" + query)).rows.find(
    (r) => r.tag === "EX-4",
  );
  assert.deepEqual(
    [ex.runningMilli, ex.litresMilli, ex.runningRate, ex.limit, ex.overLimit],
    [6000, 85200, 14200, 12000, true],
  );
  assert.equal(
    (await supervisor(path + "over-limit?days=7")).total,
    (await supervisor("plant/home")).tiles.find(
      (t) => t.key === "dieselOverLimit",
    ).value,
  );
  const tank = (await supervisor(path + "reconciliation" + query)).rows[0];
  assert.deepEqual(
    [
      tank.openingMilli,
      tank.issuedMilli,
      tank.bookMilli,
      tank.dipMilli,
      tank.differenceMilli,
      tank.differencePercent,
    ],
    [2280000, 265200, 2014800, 2012800, -2000, -0.1],
  );
  const match = async () =>
      (await supervisor(path + "matching" + query)).rows.find(
        (r) => r.slip === "NH-20",
      ),
    receipt = await match();
  assert.equal(receipt.reason, "No store issue with this slip number");
  db.exec("SAVEPOINT diesel");
  try {
    const body = {
      projectId: p,
      machineId: ex.machineId,
      from: ex.from,
      to: ex.to,
    };
    await supervisor(path + "anomalies", "POST", {
      ...body,
      action: "explain",
      explanation: "Heavy rock",
    });
    await supervisor(
      path + "anomalies",
      "POST",
      { ...body, action: "confirm" },
      403,
    );
    await manager(path + "anomalies", "POST", { ...body, action: "confirm" });
    linkStoreIssue(store(deps, actor("srinu.m")), p, receipt.id, {
      id: "S1",
      slip: receipt.slip,
      line: 1,
      litresMilli: 86000,
      certifiedBy: "Storekeeper",
      certifiedAt: "2026-12-20",
    });
    const linked = await match();
    assert.ok(linked.machineCertifiedBy && linked.storeCertifiedBy);
    assert.equal(linked.differenceMilli, -800);
    const d = await supervisor("plant/entries/fuel-dip", "POST", {
      projectId: p,
      storeId: tank.tankId,
      litres: "2000",
      day: "2026-12-22",
      note: "Closing",
    });
    const f = await meter(actor("srinu.m"), p);
    const url = path + "dips/" + d.id + "/file";
    await denied(url, "POST", { projectId: p, fileId: f.id }, 403);
    await supervisor(url, "POST", { projectId: p, fileId: f.id });
  } finally {
    db.exec("ROLLBACK TO diesel; RELEASE diesel");
  }
});
test("Library derives closed costs, keeps a single source per machine per month and schedules own rates only", async () => {
  const admin = await login("gopal.r"),
    supervisor = await login("srinu.m"),
    denied = await login("kiran.j");
  const projectId = "NH44-B",
    month = "2026-11",
    q = "?month=" + month + "&projectId=" + projectId + "&withDiesel=false";
  // The hired machine is still hired on the day of the test.
  db.prepare(
    "UPDATE plant_actions SET through_on=max(through_on,?) WHERE kind='hire-agreements' AND project_id=? AND day='2026-12-01'",
  ).run(todayIST(), projectId);
  for (const path of [
    "plant/fleet/snapshots",
    "plant/fleet/costs",
    "plant/machine-rates",
    "plant/hire-agreements",
  ]) {
    await denied(path + q, "GET", undefined, 403);
    assert.ok((await admin(path + q)).rows.length);
  }
  const { rows } = await admin("plant/machine-rates" + q);
  const ex = rows.find((r) => r.tag === "EX-4"),
    km = rows.find((r) => r.tag === "TP-08");
  assert.deepEqual(
    [ex.ratePaise, ex.dayPaise, ex.allInPaise, ex.maySend, km.unit],
    [196000, 1568000, 250000, true, "KM"],
  );
  assert.equal(rows.find((r) => r.hired).gst, 18);
  const b = {
    projectId,
    month,
    machineId: ex.machineId,
    basis: "HOUR",
    withDiesel: false,
  };
  const send = "plant/machine-rates/send-to-library",
    direct = "mdm/resource-rates";
  db.exec("SAVEPOINT rate");
  try {
    for (const path of [send, direct]) await supervisor(path, "POST", b, 403);
    const id = (await admin(send, "POST", b)).rows[0].id;
    assert.equal((await admin(direct, "POST", b)).rows[0].id, id);
    const update = "plant/resource-rates/" + id;
    await supervisor(update, "PUT", b, 403);
    await admin(update, "PUT", { ...b, basis: "DAY" });
    assert.equal(
      db.prepare("SELECT rate_paise FROM mdm_catalog WHERE id=?").get(id)
        .rate_paise,
      1568000,
    );
    assert.equal(
      db.prepare("SELECT count(*) n FROM plant_library_rates").get().n,
      1,
    );
    const tick = (day) =>
      scheduledRates({
        ...deps,
        clock: () => Date.parse("2026-12-0" + day + "T06:00Z"),
      });
    tick(1);
    assert.equal(
      db.prepare("SELECT count(*) n FROM plant_rate_runs").get().n,
      0,
    );
    tick(2);
    tick(2);
    assert.deepEqual(
      db
        .prepare("SELECT period,sent FROM plant_rate_runs")
        .all()
        .map((r) => [r.period, r.sent]),
      [[month, 3]],
    );
    assert.equal(
      db
        .prepare("SELECT count(*) n FROM plant_library_rates WHERE period=?")
        .get(month).n,
      3,
    );
  } finally {
    db.exec("ROLLBACK TO rate; RELEASE rate");
  }
});

test("Machinery date filters, project boundaries, switch and split checks precede writes", async () => {
  const user = await login("ganesh.p"),
    steward = await login("gopal.r");
  for (const path of [
    "consumption",
    "matching",
    "over-limit",
    "reconciliation",
  ]) {
    const url = "plant/fuel/" + path;
    await user(url + "?projectId=NH44-B", "GET", undefined, 403);
    await user(url + "?from=2026-12-31&to=2026-12-01", "GET", undefined, 422);
  }
  for (const path of [
    "machine-rates",
    "fleet/costs",
    "fleet/snapshots",
    "hire-agreements",
  ]) {
    await user("plant/" + path + "?projectId=NH44-B", "GET", undefined, 403);
    await user("plant/" + path + "?month=2026-13", "GET", undefined, 422);
  }
  for (const [path, method] of [
    ["plant/machine-rates/send-to-library", "POST"],
    ["mdm/resource-rates", "POST"],
    ["plant/resource-rates/unknown", "PUT"],
  ]) {
    await steward(
      path,
      method,
      { projectId, month: "2026-11", machineIds: [] },
      422,
    );
    await user(path, method, { projectId: "NH44-B" }, 403);
  }
  await user("plant/fuel/over-limit?days=0", "GET", undefined, 422);
  await user("plant/machine-rates?basis=YEAR", "GET", undefined, 422);
  await user("plant/machine-rates?month=2099-01", "GET", undefined, 422);
  const q = "plant/machine-rates?month=2026-11&projectId=NH44-B";
  const read = async () =>
    (await steward(q + "&basis=DAY&withDiesel=true")).rows.find(
      (r) => r.tag === "EX-4",
    );
  assert.equal((await read()).ratePaise, 2000000);
  db.exec("SAVEPOINT options83");
  try {
    db.exec("UPDATE plant_rate_settings SET available_hours_per_day=9");
    assert.equal((await read()).ratePaise, 2250000);
    db.exec(
      "UPDATE ui_options SET enabled=0 WHERE code='plant.rates.auto_send'",
    );
    scheduledRates({
      ...deps,
      clock: () => Date.parse("2026-12-02T00:15:00Z"),
    });
    assert.equal(
      db.prepare("SELECT count(*) n FROM plant_rate_runs").get().n,
      0,
    );
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag IN ('ff.plant.p1707','ff.plant.p1704','ff.plant.p1703') AND scope='company'",
    );
    await steward(q, "GET", undefined, 404);
    await user("plant/fuel/over-limit", "GET", undefined, 404);
    await user("plant/logs/hidden/history", "GET", undefined, 404);
  } finally {
    db.exec("ROLLBACK TO options83; RELEASE options83");
  }
});
test("Monthly rent excludes uncertified shifts, uses dated rates and reopens a unique draft", async () => {
  const user = await login("srinu.m"),
    other = await login("ganesh.p"),
    pm = await login("venkat.s");
  const b = { projectId: "NH44-B", month: "2026-12" },
    preview = "plant/hire-bills/preview",
    save = "plant/entries/hire-bill";
  for (const who of [other, pm]) await who(preview, "POST", b, 403);
  await user(preview, "POST", { ...b, month: "2026-00" }, 422);
  const [nov] = (await user(preview, "POST", { ...b, month: "2026-11" })).rows;
  assert.ok(nov.existingId);
  assert.equal(nov.certified[0].certifier, "Prasad N");
  const [q] = (await user(preview, "POST", b)).rows;
  assert.deepEqual(
    q.certified.map((c) => c.ratePaise),
    [980000, 1020000],
  );
  assert.deepEqual(
    [
      q.days,
      q.hoursMilli,
      q.idleMilli,
      q.breakdownMilli,
      q.excluded.length,
      q.rentPaise,
      q.gstPaise,
      q.totalPaise,
    ],
    [2, 12000, 2000, 2000, 1, 2000000, 373500, 2448500],
  );
  const certifier = await login("prasad.n");
  db.exec("SAVEPOINT monthly");
  try {
    const body = {
      ...b,
      agreementId: q.agreementId,
      totalPaise: 1,
      rate: "0.01",
    };
    const r = await user(save, "POST", body);
    assert.equal(r.amountPaise, q.totalPaise);
    await user(save, "POST", body, 409);
    assert.equal((await user(preview, "POST", b)).rows[0].existingId, r.id);
    assert.equal(
      db
        .prepare(
          "SELECT count(*) n FROM plant_rent_drafts WHERE agreement_id=? AND period=?",
        )
        .get(q.agreementId, b.month).n,
      1,
    );
    await user(save + "/submit", "POST", { ...b, ...r });
    const flow = await pm(
      "workflow/protocol?docType=PLANT_ACTION&docId=" + r.id,
    );
    assert.deepEqual(
      flow.steps.filter((s) => s.state !== "SKIPPED").map((s) => s.role),
      ["PM", "ACCMGR", "PD"],
    );
    const work = await pm("ui/home/needs-you?projectId=NH44-B");
    assert.ok(
      (work.items ?? work.work).some(
        (item) => item.docId === r.id && item.amount === 2448500,
      ),
    );
    await pm("workflow/tasks/" + flow.taskId + "/act", "POST", {
      action: "return",
      comment: "Certify the remaining shift",
    });
    const log = "workflow/protocol?docType=PLANT_LOG&docId=" + q.excluded[0].id;
    await approveRecord(user, log);
    await approveRecord(certifier, log);
    await user(save + "/submit", "POST", { ...b, ...r }, 409);
    const revised = await user(save, "PUT", { ...body, ...r });
    assert.equal(revised.amountPaise, 3652100);
    await user(save + "/submit", "POST", { ...b, ...revised });
    const current = await pm("ui/home/needs-you?projectId=NH44-B");
    assert.ok(
      (current.items ?? current.work).some(
        (item) => item.docId === r.id && item.amount === 3652100,
      ),
    );
  } finally {
    db.exec("ROLLBACK TO monthly;RELEASE monthly");
  }
});

test("Hire terms apply hourly idle and breakdown rules, minimum top-up and monthly proration", async () => {
  const who = await login("srinu.m");
  const read = async () =>
    (
      await who("plant/hire-bills/preview", "POST", {
        projectId: "NH44-B",
        month: "2026-12",
      })
    ).rows[0];
  const q = await read();
  db.exec("SAVEPOINT basis");
  try {
    // Isolate alternate approved policy inputs. No fixture change survives this transaction.
    db.prepare("UPDATE plant_hire_terms SET basis='HOUR' WHERE id=?").run(
      q.agreementId,
    );
    const hourly = await read();
    assert.equal(hourly.unitsMilli, 14000);
    assert.equal(hourly.rentPaise, 14000000);
    db.prepare(
      "UPDATE plant_rent_rules SET paid_breakdown=1,minimum_milli=18000 WHERE id=?",
    ).run(q.agreementId);
    const minimum = await read();
    assert.equal(minimum.unitsMilli, 16000);
    assert.equal(minimum.extraMilli, 2000);
    assert.equal(minimum.rentPaise, 17960000);
    db.prepare("UPDATE plant_hire_terms SET basis='MONTH' WHERE id=?").run(
      q.agreementId,
    );
    db.prepare("UPDATE plant_rent_rules SET minimum_milli=0 WHERE id=?").run(
      q.agreementId,
    );
    assert.equal((await read()).rentPaise, 76923);
    db.prepare(
      "UPDATE plant_entries SET deleted_at=created_at WHERE machine_id=? AND kind='logs' AND day LIKE '2026-12-%' AND day<>'2026-12-17'",
    ).run(q.machineId);
    assert.equal((await read()).totalPaise, 0);
  } finally {
    db.exec("ROLLBACK TO basis;RELEASE basis");
  }
});
