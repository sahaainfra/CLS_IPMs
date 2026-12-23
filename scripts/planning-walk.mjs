import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setupPlanning, seedPlanRows } from "../seeds/demo/plan.js";
const projectId = "NH44-B",
  scope = "?projectId=" + projectId;
const ref = ({ id, version }) => ({ id, version, projectId });
const act = (user, doc, comment = "") =>
  user("workflow/tasks/" + doc.protocol.taskId + "/act", {
    action: comment ? "return" : "approve",
    comment,
  });
export async function freshPlan(login, db, config) {
  assert.equal(db.prepare("select count(*) n from plan_documents").get().n, 0);
  setupPlanning(db, config);
  const maker = await login("prasad.n"),
    controls = await login("sravani.t"),
    pm = await login("venkat.s"),
    pd = await login("mahesh.r");
  const wbs = "NH44-B.04.001",
    title = "Pier shaft programme";
  const draft = await maker("plan/import", {
    title,
    projectId,
    lines: ["13", "20"].map((n, i) => ({
      code: "NH44-B.MS-" + n,
      title: "M-" + n,
      wbs,
      start: i ? "2027-12-31" : "2027-04-22",
      finish: i ? "2027-12-31" : "2027-04-22",
    })),
  });
  const d = await maker("plan/generate", {
    projectId,
    title,
    wbs,
    scheduleId: draft.id,
    mode: "BOQ",
    chain: true,
    start: "2026-12-21",
    duration: 8,
  });
  assert.equal(d.created, 8);
  const tasks = (await maker("plan/activities" + scope)).rows;
  const resource =
    "plan/activities/" +
    tasks.find((t) => t.code.endsWith("-P7")).id +
    "/resources";
  await maker(
    resource,
    {
      projectId,
      kind: "Material",
      item: "04.01 RCC M35 in pier shafts",
      quantityMilli: 192000,
      unit: "m³",
    },
    { method: "PUT" },
  );
  assert.equal((await maker(resource))[0].gate.result, "Within budget");
  const schedule = async () => (await maker("plan/schedules" + scope)).rows[0];
  await maker("plan/schedules/calculate", ref(await schedule()));
  const m = (await controls("plan/milestones" + scope)).rows.find(
    (x) => x.code === "M-13",
  );
  assert.equal(m.status, "22 days late · At risk");
  assert.equal(m.payment, 1075000000);
  await maker("plan/schedules/submit", ref(await schedule()));
  assert.ok(!(await schedule()).protocol.steps.some((s) => s.code === "FIN"));
  for (const u of [controls, pm]) await act(u, await schedule());
  await maker("plan/baselines", {
    projectId,
    scheduleId: d.id,
    revisionType: "ORIGINAL",
    finish: "2027-12-31",
    reference: "Approved programme",
    reason: "Initial programme",
    summary: "First approved baseline",
  });
  const base = async () => (await maker("plan/baselines" + scope)).rows[0];
  await maker("plan/baselines/submit", ref(await base()));
  for (const u of [controls, pm, pd]) await act(u, await base());
  assert.equal(
    (await base()).protocol.steps.find((s) => s.code === "FIN").state,
    "SKIPPED",
  );
  assert.equal((await base()).state, "APPROVED");
  seedPlanRows(db, config);
  assert.equal((await schedule()).id, d.id);
  console.log(
    "PASS BOQ generation, payment risk, schedule and original baseline. Existing NH44-B skipped by demo seed.",
  );
}
export async function reviewPlan(login) {
  const maker = await login("prasad.n"),
    controls = await login("sravani.t"),
    pm = await login("venkat.s"),
    pd = await login("mahesh.r"),
    fin = await login("lakshmi.v");
  const base = async () => (await maker("plan/baselines" + scope)).rows[0];
  const d = (await fin("plan/baselines" + scope)).rows[0];
  assert.equal(d.payload.savedPaise, 1419000000);
  assert.equal(d.payload.overheadPaise, 250819672);
  await act(fin, d, "Attach the client's acknowledgement");
  assert.equal((await base()).state, "RETURNED");
  const proof = new FormData();
  const record = { entityType: "plan_documents", entityId: d.id };
  for (const [k, v] of Object.entries({
    ...record,
    projectId,
    purpose: "OTHER",
  }))
    proof.append(k, v);
  proof.append(
    "file",
    new Blob(["%PDF-1.4\nClient acknowledgement\n%%EOF"], {
      type: "application/pdf",
    }),
    "acknowledgement.pdf",
  );
  const file = await maker("core/files", proof);
  await maker("core/record-files", {
    ...record,
    fileId: file.id,
    kind: "PROOF",
    caption: "Client acknowledgement",
  });
  await maker("plan/baselines/submit", ref(await base()));
  assert.equal((await base()).protocol.cycle, 3);
  for (const u of [controls, pm, fin]) await act(u, await base());
  const print = async (key, type) => {
    const r = await controls("plan/reports/" + key + scope);
    return controls("core/report-signoffs", {
      reportKey: "planning-" + key,
      projectId,
      period: "Since start",
      filters: { digest: r.digest },
      fileName: "planning-" + key + "-2026-12-18-NH44-B." + type,
      rowCount: r.rows.length,
      ...r.single,
    });
  };
  assert.equal(
    (await controls("plan/reports/milestones" + scope)).stamp,
    "WAITING",
  );
  await print("milestones", "pdf");
  await act(pd, await base());
  assert.equal((await base()).finish_date, "2028-02-14");
  const home = await controls("plan/home" + scope);
  assert.equal(home.groups[0].days, -12);
  assert.equal(home.groups[0].forecast, "2028-02-02");
  const signed = await print("milestones", "pdf");
  assert.ok(signed.approved);
  assert.deepEqual(
    signed.signOff.map((x) => x.name),
    ["Prasad N", "Venkat S / Lakshmi V", "Mahesh R"],
  );
  await print("revisions", "xlsx");
  await print("material-plan", "pdf");
  const lvr = "?projectId=LVR-A";
  const lake = (await controls("plan/material-plan" + lvr + "&month=2027-01"))
    .rows;
  assert.equal(lake.filter((l) => l.gate.blocked).length, 2);
  const result = await controls("plan/weekly/create", { projectId: "LVR-A" });
  assert.ok(result.count > 0);
  const site = await login("kiran.j"),
    week = (await site("plan/weekly" + lvr)).rows.find(
      (d) => d.state === "APPROVED" && !d.payload.closed,
    );
  await site("plan/weekly/record", {
    projectId: "LVR-A",
    id: week.id,
    day: "2026-12-18",
    tasks: week.lines
      .slice(0, 3)
      .map((l) => ({ id: l.id, version: l.version, percent: 100 })),
  });
  const photo = new FormData();
  const target = { entityType: "plan_documents", entityId: week.id };
  for (const [k, v] of Object.entries({
    ...target,
    projectId: "LVR-A",
    purpose: "PROGRESS",
    activity_code: week.lines[0].code,
    lat: 17000000,
    lng: 78000000,
    taken_at: "2026-12-18T04:00:00Z",
  }))
    photo.append(k, v);
  photo.append(
    "file",
    new Blob([readFileSync("seeds/demo/plan-images/slab-1.png")], {
      type: "image/png",
    }),
    "work.png",
  );
  const saved = await site("core/files", photo);
  await site("core/record-files", {
    ...target,
    fileId: saved.id,
    kind: "PROOF",
    caption: "Recorded task",
  });
  assert.ok(
    (
      await site(
        "core/photos" + lvr + "&activityId=" + week.lines[0].activity_id,
      )
    ).some((f) => f.id === saved.id && f.meta.lat === 17000000),
  );
  console.log(
    "PASS cycle 3, acknowledgement, financial impact, sign-offs, weekly tasks and GPS proof",
  );
}
