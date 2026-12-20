import {advance} from "./helpers/auth.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { db, deps, actor, login } from "./helpers/catchup.js";
import { withOps } from "../src/server/modules/ops/index.js";
import { processDepartures } from "../src/server/modules/ops/requisitions.js";
const url = "iam/requisitions";
const approve = (send, r) =>
  send("workflow/tasks/" + r.taskId + "/act", "POST", { action: "approve" });
test("direct IAM mutations denied, management → independent IT with evidence → live role", async () => {
  const pm = await login("ramesh.p"),
    hr = await login("suresh.k"),
    pd = await login("mahesh.r"),
    it = await login("it.admin"),
    admin = await login("admin.cls");
  for (const path of ["users", "roles", "assignments", "limits"])
    await it("iam/" + path, "POST", {}, 403);
  await pm("admin/super/home", "GET", undefined, 403);
  const b = {
    projectId: "LVR-A",
    subjectId: "CLS:kiran.j",
    role: "SK",
    reason: "Cover store",
    kind: "role",
  };
  await pm(url, "POST", { ...b, projectId: "NH44-B" }, 403);
  const r = await pm(url, "POST", b);
  const path = url + "/" + r.id + "/fulfil",
    body = {
      checked: true,
      evidence: "Ticket 243",
      done: "Assigned store role",
    };
  await it(path, "POST", body, 409);
  await approve(pd, await approve(hr, r));
  assert.equal((await it(url)).rows[0].state, "IT");
  await admin(path, "POST", body, 403);
  await it(path, "POST", {}, 422);
  await it(path, "POST", body);
  await it(path, "POST", body, 409);
  assert.ok(actor("kiran.j").roles.some((r) => r.code === "SK"));
  assert.ok((await it("admin/super/home")).groups.length >= 8);
});
test("only Director can approve authority limits", async () => {
  const pm = await login("ramesh.p"),
    hr = await login("suresh.k"),
    pd = await login("mahesh.r"),
    dir = await login("ravi.s"),
    it = await login("it.admin");
  const r = await pm(url, "POST", {
    projectId: "LVR-A",
    subjectId: "CLS:kiran.j",
    role: "SE",
    kind: "limit",
    limitPaise: 5000,
    reason: "New authority",
  });
  const next = await approve(hr, r);
  await pd(
    "workflow/tasks/" + next.taskId + "/act",
    "POST",
    { action: "approve" },
    403,
  );
  await approve(dir, next);
  await it(url + "/" + r.id + "/fulfil", "POST", {
    checked: true,
    evidence: "Limit order",
    done: "Assigned",
  });
  assert.equal(
    db
      .prepare(
        "SELECT max_paise FROM wf_authority_limits WHERE user_id='CLS:kiran.j'",
      )
      .get().max_paise,
    5000,
  );
});
test("cleared HR exit raises once on last day and preserves due date", () => {
  const d = withOps({ ...deps, clock: () => Date.parse(day + "T10:00Z") }),
    a = { companyId: "CLS", userId: "scheduler" };
  let day = "2026-12-30";
  db.exec(
    "UPDATE hr_cases SET state='Cleared' WHERE kind='exit' AND project_id='LVR-A'",
  );
  const rows = () =>
    db
      .prepare(
        "SELECT due_on FROM iam_access_requests WHERE source_ref IS NOT NULL",
      )
      .all();
  processDepartures(d, a);
  assert.equal(rows().length, 0);
  day = "2026-12-31";
  processDepartures(d, a);
  processDepartures(d, a);
  assert.deepEqual(
    rows().map((x) => x.due_on),
    [day],
  );
});
test("new joiner provisioned once, project transfer creates a separate removal on the last day", async () => {
  advance(16*60*1000);
  const hr = await login("suresh.k"),
    head = await login("anil.m"),
    dir = await login("ravi.s"),
    it = await login("it.admin");
  const projectId = "LVR-A",
    staffId = (await hr(url)).joiners.find(
      (x) => x.project_id === projectId,
    ).id;
  const done = async (b) => {
    const r = await hr(url, "POST", { ...b, projectId, reason: "HR order" });
    await approve(dir, await approve(head, r));
    return it(url + "/" + r.id + "/fulfil", "POST", {
      checked: true,
      evidence: "HR record",
      done: "Provisioned",
    });
  };
  const { subjectId } = await done({
    kind: "account",
    staffId,
    role: "SK",
    login: "joiner.test",
    email: "joiner@example.invalid",
  });
  assert.equal(actor("joiner.test").userId, subjectId);
  const lastDay = "2030-12-17";
  await done({
    kind: "transfer",
    subjectId,
    role: "SK",
    lastDay,
    destination: "NH44-B",
  });
  const a = { companyId: "CLS", userId: "scheduler" };
  const d = withOps({ ...deps, clock: () => Date.parse(lastDay + "T07:00Z") });
  processDepartures(d, a);
  const removal = db
    .prepare(
      "SELECT * FROM iam_access_requests WHERE subject_id=? AND kind='removal'",
    )
    .get(subjectId);
  assert.equal(removal.due_on, lastDay);
  assert.equal(removal.project_id, projectId);
});
