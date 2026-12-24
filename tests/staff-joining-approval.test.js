import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, deps as base, actor, login } from "./helpers/catchup.js";
import { withHr } from "../src/server/modules/hr/index.js";
import { withPay } from "../src/server/modules/pay/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { readStaff, writeStaff } from "../src/server/modules/hr/staff.js";
import {
  readPage,
  saveDocument,
  submitDocument,
} from "../src/server/modules/pay/documents.js";
import { paymentCheck } from "../src/server/modules/pay/bank.js";
import { provisionRun } from "../src/server/modules/pay/reportRuns.js";
import { atomic, store } from "../src/server/modules/updates/store.js";

const projectId = "LVR-A";
const deps = withPay(withHr(base));
const flow = () => workflow(deps);
const act = (who, taskId, action = "approve", comment = undefined) =>
  flow().transition(
    actor(who),
    taskId,
    "act",
    { action, ...(comment ? { comment } : {}) },
    randomUUID(),
  );
const parts = (basic) => [
  { code: "BASIC", amountPaise: basic },
  { code: "HRA", amountPaise: 1000000 },
];
const pay = (grossPaise, effectiveOn = "2026-12-01") => ({
  grossPaise,
  effectiveOn,
  parts: parts(grossPaise - 1000000),
});
const entry = (name, more = {}) => ({
  projectId,
  name,
  designationId: "SE",
  joined: "2026-12-01",
  pay: pay(4500000),
  ...more,
});
const write = (who, action, body, id, key = randomUUID()) =>
  writeStaff(deps, actor(who), action, body, key, id);
const read = (who, id) =>
  readStaff(deps, actor(who), "employee", { projectId }, id).data;
const joining = (id) =>
  db
    .prepare(
      "SELECT j.* FROM hr_staff_pay j JOIN hr_people p ON p.id=j.person_id WHERE p.code=? AND j.kind='JOINING'",
    )
    .get(id);
const paper = (who, id, docType = "HR_JOINING") =>
  flow().protocol(actor(who), {
    docType,
    docId: read("suresh.k", id).person.papers.find((p) => p.docType === docType)
      .id,
  });
const enter = (who, name) =>
  write(who, "createEmployee", entry(name, { submit: true })).id;
const run = (employee, monthlyPaise, day = "2026-12-31") =>
  atomic(db, () => save(employee, monthlyPaise, day));
const save = (employee, monthlyPaise, day) =>
  saveDocument(deps, actor("swathi.g"), "runs", {
    projectId,
    title: "December salary",
    effectiveOn: day,
    details: {
      employee,
      monthlyPaise,
      paidDaysMilli: 31000,
      periodDays: 31,
      extrasPaise: 0,
      deductionsPaise: 0,
    },
  });
const waiting409 = { status: 409, message: "Waiting for approval" };

test("a new person is entered, checked by HR and approved by any one of management", () => {
  for (const [i, approver] of ["ravi.s", "mahesh.r", "suresh.b"].entries()) {
    const id = enter("swathi.g", "New person " + i);
    let { person } = read("suresh.k", id);
    assert.equal(person.approval.word, "Waiting for approval");
    assert.deepEqual(person.approval.steps, [
      "Entry",
      "HR check",
      "Management",
    ]);
    assert.equal(person.approval.at, 1);
    let p = paper("suresh.k", id);
    assert.deepEqual(p.canAct, ["approve", "return", "reject"]);
    // The details and the pay are on one card.
    assert.equal(p.details.staff.grossPaise, 4500000);
    assert.equal(p.details.staff.designation, "Site engineer");
    assert.deepEqual(paper(approver, id).canAct, []);
    p = act("suresh.k", p.taskId);
    assert.equal(read("suresh.k", id).person.approval.at, 2);
    const inbox = flow().mine(actor(approver), { status: "waiting" });
    assert.equal(inbox.data.filter((d) => d.docNo.startsWith(id)).length, 1);
    p = act(approver, p.taskId);
    assert.equal(p.status, "APPROVED");
    const last = p.history.at(-1);
    assert.equal(last.role, ["DIR", "PD", "CFO"][i]);
    assert.ok(last.at && last.by);
    person = read("suresh.k", id).person;
    assert.equal(person.approval, null);
    assert.equal(person.pay.current.grossPaise, 4500000);
    assert.ok(run(id, 4500000).id);
  }
});
test("the HR check is left out when the HR Manager made the entry", () => {
  const id = enter("suresh.k", "Entered by HR");
  const p = paper("mahesh.r", id);
  assert.deepEqual(
    p.steps.map((s) => s.state),
    ["SKIPPED", "WAITING"],
  );
  assert.equal(act("mahesh.r", p.taskId).status, "APPROVED");
});
test("send back with a remark, correct and submit again", () => {
  const id = enter("swathi.g", "Sent back");
  const entered = read("swathi.g", id).person.version;
  let p = paper("suresh.k", id);
  assert.throws(
    () =>
      write(
        "swathi.g",
        "editEmployee",
        { ...entry("Changed"), version: entered },
        id,
      ),
    waiting409,
  );
  p = act("suresh.k", p.taskId);
  p = act("ravi.s", p.taskId, "return", "Check the basic pay");
  assert.equal(read("swathi.g", id).person.approval.state, "RETURNED");
  assert.throws(
    () =>
      write(
        "suresh.k",
        "editEmployee",
        { ...entry("Changed"), version: entered },
        id,
      ),
    { status: 403 },
  );
  write(
    "swathi.g",
    "editEmployee",
    {
      ...entry("Sent back"),
      version: entered,
      pay: pay(4200000),
      submit: true,
    },
    id,
  );
  p = paper("suresh.k", id);
  assert.equal(p.cycle, 2);
  assert.equal(p.details.staff.grossPaise, 4200000);
  p = act("suresh.k", p.taskId);
  p = act("suresh.b", p.taskId);
  assert.equal(p.status, "APPROVED");
  const back = p.history.find((h) => h.action === "return");
  assert.equal(back.remark, "Check the basic pay");
  assert.equal(back.role, "DIR");
  assert.equal(joining(id).gross_paise, 4200000);
});
test("a withdrawn entry can be made again and the old one stays in the history", () => {
  const id = enter("suresh.k", "Withdrawn");
  const p = paper("suresh.k", id);
  flow().transition(
    actor("suresh.k"),
    p.instanceId,
    "withdraw",
    {},
    randomUUID(),
  );
  const { version } = read("suresh.k", id).person;
  assert.throws(() => run(id, 4500000), waiting409);
  write(
    "suresh.k",
    "editEmployee",
    { ...entry("Withdrawn"), version, submit: true },
    id,
  );
  assert.deepEqual(
    read("suresh.k", id).person.papers.map((x) => x.state),
    ["SUBMITTED", "WITHDRAWN"],
  );
});
test("the maker cannot approve", async () => {
  const hr = await login("suresh.k"),
    maker = await login("swathi.g");
  const made = await maker(
    "hr/employees",
    "POST",
    entry("Maker", { submit: true }),
  );
  const p = paper("swathi.g", made.id);
  assert.deepEqual(p.canAct, []);
  await maker(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action: "approve" },
    403,
  );
  const own = await hr("hr/employees", "POST", entry("Own", { submit: true }));
  await hr(
    "workflow/tasks/" + paper("suresh.k", own.id).taskId + "/act",
    "POST",
    { action: "approve" },
    403,
  );
});
test("nobody is paid before the approval, but attendance may be recorded", async () => {
  const id = enter("swathi.g", "Not yet approved"),
    maker = await login("swathi.g");
  assert.throws(() => run(id, 4500000), waiting409);
  await maker(
    "pay/pages/runs",
    "POST",
    {
      projectId,
      title: "Salary",
      effectiveOn: "2026-12-31",
      details: {
        employee: id,
        monthlyPaise: 4500000,
        paidDaysMilli: 31000,
        periodDays: 31,
        extrasPaise: 0,
        deductionsPaise: 0,
      },
    },
    409,
  );
  const page = readPage(deps, actor("swathi.g"), "runs", { projectId });
  assert.ok(!page.people.some((p) => p.code === id));
  assert.ok(page.people.some((p) => p.code === "E1001"));
  const s = store(deps, actor("swathi.g"));
  assert.throws(
    () =>
      paymentCheck(
        s,
        projectId,
        {
          state: "APPROVED",
          project_id: projectId,
          details: JSON.stringify({ employee: id }),
        },
        "Bank transfer",
      ),
    waiting409,
  );
  const person = s.one("SELECT id FROM hr_people WHERE code=?", id);
  db.exec("BEGIN");
  assert.throws(
    () =>
      provisionRun(deps, actor("swathi.g"), {
        kind: "PAY_RUN",
        projectId,
        period: "2030-01",
        lines: [
          {
            personId: person.id,
            gross: 1,
            deductions: 0,
            pf: 0,
            esi: 0,
            other: 0,
            days: 1,
            lop: 0,
            ot: 0,
            components: {},
            allocation: [],
          },
        ],
      }),
    waiting409,
  );
  db.exec("ROLLBACK");
  const { rows } = readStaff(deps, actor("suresh.k"), "employees", {
    projectId,
    q: "Not yet approved",
  }).data;
  assert.equal(rows[0].approval.word, "Waiting for approval");
  // The shared attendance register takes the new person.
  const register = readStaff(deps, actor("suresh.k"), "workforce", {
    projectId,
    q: "Not yet approved",
  }).data;
  assert.equal(register.total, 1);
});
test("a pay change keeps the old pay until it is approved", () => {
  const id = enter("suresh.k", "Pay change");
  act("ravi.s", paper("ravi.s", id).taskId);
  const body = {
    projectId,
    pay: pay(5000000, "2027-01-01"),
    reason: "Annual review",
  };
  assert.throws(
    () => write("suresh.k", "changePay", { ...body, reason: "" }, id),
    { status: 422 },
  );
  const key = randomUUID();
  write("suresh.k", "changePay", body, id, key);
  write("suresh.k", "changePay", body, id, key);
  assert.throws(() => write("suresh.k", "changePay", body, id), {
    status: 409,
  });
  const { person } = read("suresh.k", id);
  assert.equal(person.approval, null);
  assert.equal(person.pay.current.grossPaise, 4500000);
  assert.equal(person.pay.open.grossPaise, 5000000);
  assert.throws(() => run(id, 5000000, "2027-01-31"), { status: 422 });
  const draft = run(id, 4500000, "2027-01-31");
  const p = paper("suresh.b", id, "HR_PAY_CHANGE");
  assert.equal(p.details.staff.presentPaise, 4500000);
  assert.deepEqual(paper("suresh.k", id, "HR_PAY_CHANGE").canAct, []);
  act("suresh.b", p.taskId);
  assert.ok(run(id, 5000000, "2027-01-31").id);
  assert.throws(
    () =>
      submitDocument(
        deps,
        actor("swathi.g"),
        "runs",
        { version: draft.version },
        draft.id,
        randomUUID(),
      ),
    { status: 422 },
  );
  // December keeps the pay that was in force.
  assert.ok(run(id, 4500000, "2026-12-31").id);
});
test("a storekeeper sees no amount and lists carry the status only", async () => {
  const id = enter("swathi.g", "Private pay"),
    keeper = await login("raju.k"),
    q = "?projectId=" + projectId;
  await keeper("hr/employees/" + id + q, "GET", undefined, 403);
  await keeper(
    "workflow/protocol?docType=HR_JOINING&docId=" + joining(id).id,
    "GET",
    undefined,
    403,
  );
  // The list carries the name and the status, never an amount.
  const director = actor("ravi.s");
  const row = readStaff(deps, director, "employees", {
    projectId,
    q: "Private pay",
  }).data.rows[0];
  assert.doesNotMatch(JSON.stringify(row), /4500000|Paise/);
  const alerts = await keeper("ui/approval-alerts");
  assert.doesNotMatch(JSON.stringify(alerts), /4500000/);
});
test("the parts come from the pay components master and add up", () => {
  for (const wrong of [
    { ...pay(4500000), parts: [] },
    { ...pay(4500000), parts: parts(1) },
    { ...pay(4500000), parts: [{ code: "PF", amountPaise: 4500000 }] },
    { ...pay(0), parts: [] },
    { ...pay(4500000), effectiveOn: "2026-02-30" },
  ])
    assert.throws(
      () => write("swathi.g", "createEmployee", entry("Wrong", { pay: wrong })),
      { status: 422 },
    );
  assert.throws(
    () =>
      write(
        "swathi.g",
        "createEmployee",
        entry("Early", { pay: pay(4500000, "2026-11-01"), submit: true }),
      ),
    { status: 422 },
  );
  const id = write(
    "swathi.g",
    "createEmployee",
    entry("Draft", { pay: undefined }),
  ).id;
  assert.equal(joining(id).state, "DRAFT");
  assert.throws(
    () =>
      write(
        "swathi.g",
        "editEmployee",
        { ...entry("Draft"), pay: undefined, version: 1, submit: true },
        id,
      ),
    { status: 422 },
  );
});
test("people already on the rolls stay approved and unchanged", () => {
  assert.equal(
    db
      .prepare(
        "SELECT count(*) AS n FROM hr_staff_pay WHERE person_id LIKE '%:E1001'",
      )
      .get().n,
    0,
  );
  const { person } = read("suresh.k", "E1001");
  assert.equal(person.approval, null);
  assert.equal(person.pay.current, null);
  assert.equal(person.canEdit, true);
  assert.equal(read("swathi.g", "E1001").person.canEdit, false);
  assert.ok(run("E1001", 3300000).id);
  assert.throws(
    () =>
      write(
        "swathi.g",
        "editEmployee",
        { ...entry("Harish M"), pay: undefined, version: person.version },
        "E1001",
      ),
    { status: 403 },
  );
});
