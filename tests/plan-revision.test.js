import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import {
  revLabel,
  bannerText,
} from "../src/client/platform/revision/labels.js";
const projectId = "LVR-A";
const read = async (api, p = projectId) =>
  (await api("plan/baselines?projectId=" + p)).groups[0];
test("Rev 0 and 1 history, both comparison directions, effect and reviewer context", async () => {
  const api = await login("sravani.t"),
    site = await login("kiran.j");
  const a = await read(api),
    b = await read(api, "NH44-B");
  assert.equal(revLabel({ baseline_no: 0, version: 34 }), "Rev 0");
  assert.equal(a.rows[1].label, "Superseded by Rev 1");
  assert.match(
    bannerText(a.banner),
    /Rev 1 in force since 14 Nov 2026 · Re-sequencing/,
  );
  assert.match(
    bannerText(b.banner),
    /Rev 0 is in force until Rev 1 \(EOT 45 days\) is approved · waiting with Lakshmi V/,
  );
  const path = (l, r, by = "milestone") =>
    "plan/baselines/compare?a=" + l.id + "&b=" + r.id + "&by=" + by;
  const [cur, old] = a.rows,
    [pending, bridge] = b.rows;
  const left = path(old, cur);
  const changes = await api(left + "&only=earlier");
  assert.equal(changes.rows.length, 1);
  const { code, oldDate, newDate, delta, word } = changes.rows[0];
  assert.deepEqual(
    [code, oldDate, newDate, delta, word],
    ["M-15", "2027-01-18", "2026-12-28", -21, "Earlier"],
  );
  assert.equal(
    (await api(path(cur, old, "activity") + "&only=changed")).rows[0].delta,
    21,
  );
  await api(left + "&only=invalid", "GET", undefined, 422);
  await api(path(old, pending), "GET", undefined, 404);
  await site(path(bridge, pending), "GET", undefined, 403);
  const result = await api(path(bridge, pending));
  for (const [key, end] of [
    ["M-13", "2027-05-15"],
    ["M-16", "2027-10-15"],
    ["M-20", "2028-02-14"],
  ]) {
    const r = result.rows.find((x) => x.code === key);
    assert.deepEqual([r.newDate, r.delta, r.word], [end, 45, "Later"]);
  }
  const context = JSON.parse(
    db
      .prepare("select context from wf_instances where doc_id=?")
      .get(pending.id).context,
  );
  for (const p of [pending.payload, context]) {
    assert.equal(p.savedPaise, 1419000000);
    assert.equal(p.overheadPaise, 250819672);
    assert.equal(
      p.payments.find((x) => x.code === "M-13").amountPaise,
      1075000000,
    );
  }
  assert.equal(context.impactDays, 45);
  const restricted = await read(await login("prasad.n"), "NH44-B");
  assert.equal(restricted.rows[0].payload.savedPaise, undefined);
  assert.equal(restricted.rows[0].payload.overheadPaise, undefined);
  const input = {
    reportKey: "plan-comparison",
    projectId,
    period: "14 Nov 2026",
    filters: {
      a: old.id,
      b: cur.id,
      by: "milestone",
      only: "earlier",
      versions: changes.versions,
    },
    rowCount: 1,
    fileName: "plan-comparison-2026-12-18-LVR-A.xlsx",
  };
  await api("core/report-signoffs", "POST", input);
  await api("core/report-signoffs", "POST", { ...input, rowCount: 2 }, 409);
});
test("Revision preview, scoped writes, replay, one open, correction, return and in-force switch", async () => {
  const maker = await login("anitha.r"),
    site = await login("kiran.j"),
    reviewer = await login("sravani.t");
  const g = await read(maker);
  const send = (name, body, status = 200, key) =>
    maker("plan/baselines" + name, "POST", { projectId, ...body }, status, key);
  const values = {
    scheduleId: g.activeSchedule,
    revisionType: "RESEQUENCE",
    reason: "Tower work rearranged",
    reference: "CL-42",
    summary: "Bring completion forward",
    finish: "2027-09-27",
  };
  const head = async () => (await read(maker)).rows[0];
  const ref = ({ id, version }) => ({ id, version });
  for (const action of [
    "",
    "/preview",
    "/amend",
    "/submit",
    "/cancel",
    "/withdraw",
  ]) {
    await site(
      "plan/baselines" + action,
      "POST",
      { ...values, projectId },
      403,
    );
    await maker(
      "plan/baselines" + action,
      "POST",
      { ...values, projectId: "NH44-B" },
      403,
    );
  }
  await send("", { ...values, reason: " " }, 422);
  await send("", { ...values, revisionType: "ORIGINAL" }, 422);
  await send("", { ...values, revisionType: "EOT" }, 422);
  const preview = await send("/preview", values);
  assert.equal(preview.oldFinish, "2027-09-30");
  assert.ok(preview.counts.changed);
  const made = await send("", values, 200, "new-revision");
  assert.deepEqual(await send("", values, 200, "new-revision"), made);
  await send("", values, 409);
  const draft = await head();
  assert.equal(draft.baseline_no, 2);
  const variance = await maker(
    "plan/variance?projectId=LVR-A&previewId=" + draft.id + "&only=changed",
  );
  assert.equal(variance.rows.length, preview.counts.changed);
  await send("", { ...values, ...ref(draft) }, 422);
  await send("/amend", {
    ...values,
    ...ref(draft),
    reason: "Earlier client handover",
  });
  await send("/submit", ref(draft), 409);
  await send("/submit", ref(await head()));
  const act = async (user, action) =>
    user("workflow/tasks/" + (await head()).protocol.taskId + "/act", "POST", {
      action,
      comment: "Please check dates",
    });
  await act(reviewer, "return");
  assert.equal((await head()).state, "RETURNED");
  await send("/amend", { ...values, ...ref(await head()) });
  await send("/submit", ref(await head()));
  assert.equal((await read(maker)).banner.live.baseline_no, 1);
  for (const user of [
    reviewer,
    await login("ramesh.p"),
    await login("mahesh.r"),
  ])
    await act(user, "approve");
  const after = await read(maker);
  assert.deepEqual(
    after.rows.map((r) => r.state),
    ["APPROVED", "SUPERSEDED", "SUPERSEDED"],
  );
  assert.equal(after.banner.live.baseline_no, 2);
  const history = db
    .prepare(
      "SELECT rev_no,status FROM core_revisions WHERE project_id=? AND entity_type='plan.baseline' ORDER BY rev_no",
    )
    .all(projectId);
  assert.deepEqual(
    history.map((r) => r.status),
    ["SUPERSEDED", "SUPERSEDED", "APPROVED_IN_FORCE"],
  );
  const diff = await maker(
    "plan/baselines/compare?a=" +
      after.rows[2].id +
      "&b=" +
      made.id +
      "&by=milestone",
  );
  assert.equal(diff.rows.find((x) => x.code === "M-25").delta, -3);
  await send("/amend", { ...values, ...ref(await head()) }, 409);
  await send("", values);
  await send("/cancel", ref(await head()));
  await send("", {
    ...values,
    revisionType: "EOT",
    finish: "2027-10-27",
    savedPaise: 1,
    overheadPaise: 1,
  });
  await send("/submit", {
    ...ref(await head()),
    savedPaise: 1,
    overheadPaise: 1,
  });
  const pending = await head();
  const fields = JSON.parse(
    db
      .prepare("SELECT context FROM wf_instances WHERE doc_id=?")
      .get(pending.id).context,
  );
  assert.equal(fields.impactDays, 30);
  assert.ok(fields.overheadPaise > 1);
  assert.notEqual(fields.savedPaise, 1);
  assert.equal(
    fields.overheadPaise,
    (await read(reviewer)).rows[0].payload.overheadPaise,
  );
  await send("/withdraw", ref(await head()));
  assert.equal((await head()).state, "WITHDRAWN");
  // A re-coded activity must not split its milestone into a deletion and an addition.
  db.prepare(
    "UPDATE plan_activities SET code='NEW-M15' WHERE schedule_id=? AND milestone='M-15'",
  ).run(g.activeSchedule);
  const changed = await send("/preview", {
    ...values,
    milestoneDates: { "M-15": "2026-12-27" },
  });
  assert.equal(changed.counts.added, 1);
  assert.equal(changed.counts.removed, 1);
  const handover = changed.milestones.filter((m) => m.code === "M-15");
  assert.equal(handover.length, 1);
  assert.equal(handover[0].oldDate, "2027-01-02");
  assert.equal(handover[0].delta, -6);
  db.prepare(
    "UPDATE plan_activities SET code='LVR-A.MS-15' WHERE schedule_id=? AND milestone='M-15'",
  ).run(g.activeSchedule);
  // Simulate a newly commissioned programme with no existing baselines.
  db.prepare(
    "UPDATE plan_documents SET deleted_at=updated_at WHERE project_id=? AND kind='BASELINE'",
  ).run(projectId);
  await send("", values, 422);
  const original = { ...values, revisionType: "ORIGINAL" };
  await send("", original);
  const first = await head();
  await send("/cancel", ref(first));
  await send("", original);
  assert.equal((await head()).baseline_no, 0);
  assert.notEqual((await head()).reference, first.reference);
  await send("/submit", ref(await head()));
  for (const user of [
    reviewer,
    await login("ramesh.p"),
    await login("mahesh.r"),
  ])
    await act(user, "approve");
  assert.equal((await read(maker)).banner.live.baseline_no, 0);
  await send("", values);
  assert.equal((await head()).baseline_no, 1);
  db.prepare(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.plan.p1303'",
  ).run();
  await maker("plan/baselines?projectId=LVR-A", "GET", undefined, 404);
  assert.equal(
    (await maker("plan/schedules?projectId=LVR-A")).groups[0].banner,
    undefined,
  );
  await reviewer("plan/home?projectId=NH44-B");
});
