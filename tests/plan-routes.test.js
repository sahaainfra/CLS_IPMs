import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { reads, writes } from "../src/server/modules/plan/routes.js";
test("Planning page permissions, calculations, replay, approvals and constraints", async () => {
  const a = await login("anitha.r"),
    b = await login("prasad.n"),
    deny = await login("swathi.g"),
    site = await login("kiran.j");
  const projectId = "LVR-A",
    url = "?projectId=" + projectId,
    body = { projectId };
  for (const [, path] of reads) {
    const d = await a(path.slice(1) + url);
    assert.ok(d.rows.length, path);
    assert.equal(d.groups[0].project, projectId);
    await deny(path.slice(1) + url, "GET", undefined, 403);
    await a(path.slice(1) + "?projectId=NH44-B", "GET", undefined, 403);
  }
  for (const [, path] of writes) await site(path.slice(1), "POST", body, 403);
  const critical = await b("plan/critical?projectId=NH44-B");
  assert.deepEqual(
    critical.rows.slice(0, 5).map((t) => t.title),
    [
      "Pile cap P7",
      "Pier shaft P7",
      "Pier cap P7",
      "Bearings P7",
      "Girder erection span P6–P7",
    ],
  );
  assert.equal(
    (await a("plan/variance" + url + "&only=slipped")).rows.length,
    1,
  );
  await a("plan/variance" + url + "&only=invalid", "GET", undefined, 422);
  const send = (path, data, status = 200, key) =>
    a("plan/" + path, "POST", { projectId, ...data }, status, key);
  const current = async () => (await a("plan/schedules" + url)).rows;
  const first = (await current())[0];
  const print = {
    reportKey: "plan-programme",
    projectId,
    period: "14 Dec 2026",
    filters: { scheduleId: first.id, version: first.version, search: "" },
    rowCount: 286,
    docType: "PLAN_SCHEDULE",
    docId: first.id,
    fileName: "plan-programme-2026-12-18-LVR-A.pdf",
  };
  assert.ok((await a("core/report-signoffs", "POST", print)).approved);
  await deny("core/report-signoffs", "POST", print, 403);
  await a("core/report-signoffs", "POST", { ...print, rowCount: 2 }, 409);
  const ref = ({ id, version }) => ({ id, version });
  const draft = await send("schedules/version", ref(first), 200, "clone");
  assert.deepEqual(
    await send("schedules/version", ref(first), 200, "clone"),
    draft,
  );
  const latest = async () =>
    ref((await current()).find((x) => x.id === draft.id));
  const tasks = async () =>
    (await a("plan/gantt" + url + "&scheduleId=" + draft.id)).rows;
  const t = (await tasks())[0],
    change = {
      ...(await latest()),
      activityId: t.id,
      start: "2025-02-01",
      duration: 4,
    };
  await send("gantt/edit", change);
  assert.equal((await tasks())[0].finish, "2025-02-04");
  await send("gantt/edit", change, 409);
  await send("gantt/undo", await latest());
  assert.equal((await tasks())[0].finish, t.finish);
  await send(
    "gantt/edit",
    { ...(await latest()), activityId: t.id, link: t.code },
    422,
  );
  await send("schedules/calculate", await latest());
  const list = await a("plan/constraints" + url);
  assert.equal(list.rows.length, 9);
  const input = {
    kind: "Drawing",
    title: "Design pending",
    activityId: list.groups[0].options[0].id,
    due: "2026-12-21",
  };
  const issue = await send("constraints", input);
  await send("constraints/clear", { ...issue, version: 1 });
  await send(
    "constraints/waive",
    ref(list.rows.find((c) => c.state === "OPEN")),
  );
  await send(
    "constraints/clear",
    ref(list.rows.find((c) => c.state === "STOPPED")),
    409,
  );
  const task = await send("schedules/submit", await latest());
  assert.ok(task.taskId);
  for (const user of ["sravani.t", "ramesh.p"]) {
    const act = await login(user);
    const r = (await current()).find((x) => x.id === draft.id);
    await act("workflow/tasks/" + r.protocol.taskId + "/act", "POST", {
      action: "approve",
      comment: "Reviewed dates",
    });
  }
  assert.equal(
    (await current()).find((x) => x.id === first.id).state,
    "SUPERSEDED",
  );
  const template = {
    projectId: "NH44-B",
    title: "Programme",
    start: "2026-12-21",
    duration: 2,
  };
  const preview = await b("plan/generate/preview", "POST", template);
  assert.ok(preview.rows.length);
  const upload = {
    ...template,
    lines: [
      {
        code: "P1",
        title: "Foundation",
        wbs: preview.rows[0].wbs_code,
        start: template.start,
        finish: "2026-12-23",
      },
    ],
  };
  await b("plan/import/preview", "POST", upload);
  await b("plan/import", "POST", upload);
  const generation = { ...template, projectId };
  await send("generate", generation);
  db.prepare(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.plan.p1302'",
  ).run();
  await a("plan/gantt" + url, "GET", undefined, 404);
});
test("Field records, previews, approval submissions and denials", async () => {
  const a = await login("anitha.r"),
    deny = await login("swathi.g"),
    projectId = "LVR-A",
    q = "?projectId=" + projectId;
  const send = async (name, b = {}) => {
    const body = { projectId, ...b };
    await deny("plan/" + name, "POST", body, 403);
    return a("plan/" + name, "POST", body);
  };
  const details = {
    title: "Checking drawings",
    from: "2026-12-21",
    to: "2026-12-22",
    cause: "Drawing",
    responsibility: "Client",
    impactDays: 1,
  };
  const delay = await send("delays", details);
  await a("plan/delays", "POST", { projectId, ...details }, 409);
  const activityId = (await a("plan/critical" + q)).rows.at(-1).id;
  assert.equal(
    (
      await send("tia/preview", {
        ...delay,
        activityId,
        fragnet: [{ title: "Wait", days: 3 }],
      })
    ).impact,
    3,
  );
  await send("delays/submit", { ...delay, version: 1 });
  await send("calendars", { name: "Weekend work", dates: [], off: 5 });
  await send("lookahead/save");
  const week = await send("weekly/create");
  assert.ok(week.count);
  await send("weekly/submit", { ...week, version: 1 });
  for (const path of ["weekly/record", "weekly/close"])
    await deny("plan/" + path, "POST", { projectId }, 403);
  for (const path of ["weekly-plans", "ppc"])
    await deny("plan/" + path + q, "GET", undefined, 403);
});
