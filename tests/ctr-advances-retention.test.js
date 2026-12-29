import {
  scheduledFinance,
  financeNeeds,
} from "../src/server/modules/ctr/financeAlerts.js";
import { actor } from "./helpers/catchup.js";
import {
  scope,
  advance as view,
  accounts,
  recoveryFor,
} from "../src/server/modules/ctr/financeLedger.js";
import test from "node:test";
import assert from "node:assert/strict";
import { db, deps, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedFinance } from "../seeds/demo/subFinance.js";
const nh = "?projectId=NH44-B",
  lake = "?projectId=LVR-A",
  adv = "ctr/advances",
  ret = "ctr/retention",
  rel = ret + "-releases",
  bg = "ctr/sub-guarantees",
  dlp = "ctr/defect-liability";
test("Advances, guarantee expiry, release checks and defect dates", async () => {
  advance(Date.parse("2026-12-18T06:30:00Z") - clock());
  seedFinance({ ...deps, clock });
  assert.equal(seedFinance({ ...deps, clock }), 0);
  const qs = await login("mounika.s"),
    fin = await login("lakshmi.v");
  const get = (d, ref) => d.rows.find((x) => x.reference === ref);
  const orders = await qs(adv + nh),
    krishna = get(orders, "WOP-0002");
  assert.deepEqual(
    [krishna.given, krishna.recovered, krishna.left],
    [145540000, 121219000, 24321000],
  );
  const first = get(await fin(adv + lake), "WOP-0001");
  assert.equal(first.left, 52773000);
  const cover = get(await qs(bg + nh), "WOP-0002").guarantees[0];
  assert.equal(cover.word, "Ends in 72 days");
  assert.equal(cover.number, "•••• 7720");
  const sad = await qs(adv + "/SAD-0001");
  assert.equal(sad.amount, 82800000);
  assert.equal(sad.checklist.approved, false);
  await qs(adv + "/" + sad.id + "/submit", "POST", {}, 409);
  const retention = await qs(ret + nh);
  assert.equal(get(retention, "WOP-0002").parts[0].held, 60609500);
  assert.equal(get(await fin(ret + lake), "WOP-0001").parts[0].held, 79097500);
  assert.equal(get(await qs(dlp + nh), "WOP-0003").parts[0].days, 13);
  const rtr = await qs(rel + "/RTR-0001");
  assert.equal(rtr.checklist.due, "2026-12-31");
  assert.equal(rtr.checklist.ncr, false);
  assert.equal(rtr.checklist.recovery, false);
  const se = await login("gopal.k"),
    qa = await login("deepa.s"),
    pm = await login("venkat.s"),
    pd = await login("mahesh.r"),
    acc = await login("naveen.k"),
    denied = await login("naresh.p");
  for (const url of [
    adv + nh,
    ret + nh,
    dlp + nh,
    bg + nh,
    rel + "/" + rtr.id,
    adv + "/" + sad.id,
  ])
    await denied(url, "GET", undefined, 403);
  const act = async (user, paper, status = 200, action = "approve") => {
    const type = paper.reference.startsWith("RTR")
      ? "CTR_RET_RELEASE"
      : "CTR_ADVANCE";
    const p = await user(
      "workflow/protocol?docType=" + type + "&docId=" + paper.id,
    );
    return user(
      "workflow/tasks/" + p.taskId + "/act",
      "POST",
      { action, comment: "Checked the records" },
      status,
    );
  };
  const order = sad.order.id;
  const set = (sql, ...values) => db.prepare(sql).run(...values);
  const receive = (purpose, amountPaise, validTo, workOrderId = order) =>
    qs(
      bg,
      "POST",
      {
        workOrderId,
        bank: "Test Bank",
        number: "TEST-12345678",
        purpose,
        amountPaise,
        validTo,
      },
      201,
    );
  const action = (user, record, action, extra = {}, status = 200) =>
    user(
      bg + "/" + record.id + "/actions",
      "POST",
      { action, version: record.version, ...extra },
      status,
    );
  const create = { workOrderId: order, amountPaise: 1 };
  await qs(adv, "POST", create, 422);
  await denied(adv, "POST", create, 403);
  await qs(adv, "POST", { ...create, kind: "MATERIAL" }, 422);
  const short = await receive("ADVANCE", 82800000, "2027-04-01");
  const guarantee = await receive("ADVANCE", 82800000, "2027-10-01");
  assert.equal(guarantee.number, "•••• 5678");
  const submit = (record, status) =>
    qs(
      adv + "/" + sad.id + "/submit",
      "POST",
      { guaranteeId: record.id },
      status,
    );
  await submit(guarantee, 409);
  set("UPDATE ctr_work_orders SET state='APPROVED' WHERE id=?", order);
  await submit(short, 409);
  await submit(await receive("ADVANCE", 10000, "2027-10-01"), 409);
  const actual = () =>
    db
      .prepare("SELECT count(*) n FROM bud_cost_entries WHERE kind='ACTUAL'")
      .get().n;
  const before = actual();
  const pending = await submit(guarantee, 200);
  assert.equal(pending.protocol.waitingWith.role, "ACC");
  await act(acc, pending);
  await act(pm, pending);
  await act(fin, pending);
  assert.equal((await qs(adv + "/" + pending.id)).state, "APPROVED");
  assert.equal(actual(), before);
  const g = scope({ ...deps, clock }, actor("mounika.s"), view, order);
  assert.equal(accounts(g).left, 82800000);
  assert.equal(recoveryFor(g, 1000000, g.day).recovery, 100000);
  assert.equal(recoveryFor(g, 662400000, g.day).recovery, 82800000);
  assert.equal(recoveryFor(g, 1000000000, g.day).recovery, 82800000);
  const extended = await action(qs, cover, "EXTEND");
  assert.equal(extended.decision, "Extension requested");
  await action(qs, extended, "REDUCE", { amountPaise: krishna.left }, 403);
  const reduced = await action(fin, extended, "REDUCE", {
    amountPaise: krishna.left,
  });
  assert.equal(reduced.amount, krishna.left);
  await action(fin, reduced, "INVOKE", {}, 409);
  set(
    "UPDATE ctr_sub_guarantees SET valid_to='2026-12-17' WHERE id=?",
    cover.id,
  );
  const invoked = await action(qs, reduced, "INVOKE");
  const checked = await action(fin, invoked, "ACCEPT", {
    reason: "Balance outstanding",
  });
  assert.equal(
    (await action(pd, checked, "ACCEPT", { reason: "Approved by director" }))
      .decision,
    "Invoke approved",
  );
  const list = financeNeeds({ ...deps, clock }, actor("mounika.s"), "NH44-B");
  assert.ok(
    list.some((x) => x.title.includes("WOP-0003") && x.due === "2026-12-01"),
  );
  for (const [from, due] of [
    ["2026-11-01", "2026-11-01"],
    ["2026-12-24", "2026-12-24"],
  ]) {
    for (const who of ["mounika.s", "venkat.s", "lakshmi.v"]) {
      const reminders = financeNeeds(
        { ...deps, clock: () => Date.parse(from + "T06:30:00Z") },
        actor(who),
        "NH44-B",
      );
      assert.ok(
        reminders.some((x) => x.title.includes("WOP-0003") && x.due === due),
        who + " " + due,
      );
    }
  }
  const start = rel + "/" + rtr.id + "/submit";
  await qs(
    rel,
    "POST",
    { workOrderId: rtr.order.id, partId: rtr.checklist.partId, amountPaise: 1 },
    422,
  );
  await qs(start, "POST", {});
  await act(se, rtr);
  await act(qa, rtr);
  // The order is closed: its retention waits for every department.
  assert.deepEqual((await qs(rel + "/" + rtr.id)).checklist.noDues, {
    needed: true,
    reference: "NDC-0001",
    approved: false,
  });
  await act(pm, rtr, 409);
  const dues = db
    .prepare("SELECT id FROM ctr_closures WHERE reference='NDC-0001'")
    .get().id;
  for (const user of [qa, pm, fin]) {
    const p = await user(
      "workflow/protocol?docType=CTR_NO_DUES&docId=" + dues,
    );
    await user("workflow/tasks/" + p.taskId + "/act", "POST", {
      action: "approve",
    });
  }
  await act(pm, rtr);
  await act(fin, rtr, 409);
  await act(fin, rtr, 200, "return");
  const early = await receive(
    "RETENTION",
    11240000,
    "2027-01-30",
    rtr.order.id,
  );
  await qs(start, "POST", { guaranteeId: early.id }, 409);
  await action(fin, early, "CHECK");
  await qs(start, "POST", { guaranteeId: early.id }, 409);
  set(
    "INSERT INTO ctr_options(id,company_id,project_id,key,value,reason,created_at,created_by,updated_at,updated_by) VALUES ('test-bg','CLS','NH44-B','ctr.opt.retention_against_bg','true','Allow early release','2026-12-01','manager','2026-12-01','manager')",
  );
  await qs(start, "POST", { guaranteeId: early.id });
  await act(se, rtr);
  await act(qa, rtr);
  await act(pm, rtr);
  await act(fin, rtr);
  assert.equal((await qs(rel + "/" + rtr.id)).protocol.waitingWith.role, "PD");
  set(
    "UPDATE ctr_work_orders SET advance_paid_paise=100 WHERE id=?",
    rtr.order.id,
  );
  await act(pd, rtr, 409);
  set(
    "UPDATE ctr_work_orders SET advance_paid_paise=0 WHERE id=?",
    rtr.order.id,
  );
  set(
    `INSERT INTO qa_ncrs(id,company_id,project_id,created_by,created_at,updated_by,updated_at,reference,severity,status,location,responsible_type,responsible_id,defect)
    VALUES ('new-defect','CLS','NH44-B','quality','2026-12-18','quality','2026-12-18','NCR-test','Major','OPEN','Site','WORK_ORDER',?,'Repair required')`,
    rtr.order.id,
  );
  assert.equal((await qs(rel + "/" + rtr.id)).checklist.ncr, true);
  await act(pd, rtr, 409);
  set("UPDATE qa_ncrs SET status='CLOSED' WHERE id='new-defect'");
  await act(pd, rtr);
  assert.equal(get(await qs(ret + nh), "WOP-0003").parts[0].balance, 0);
  // A separate handover reaches the end with an open recovery. Its automatic
  // document can be reviewed, but the recovery stops submission.
  set(
    "UPDATE ctr_work_orders SET retention_held_paise=80000,security_held_paise=12000,order_detail=json_set(order_detail,'$.terms.defectsMonths',6,'$.terms.extensionMonths',2) WHERE id=?",
    order,
  );
  const part = {
    workOrderId: order,
    part: "A",
    shareBp: 5000,
    certificate: "2026-06-18",
  };
  await qs(dlp, "POST", part, 403);
  const result = await pm(dlp, "POST", part);
  const a = result.parts.find((x) => x.part === "A");
  assert.equal(a.end, "2026-12-18");
  assert.equal(a.held, 40000);
  const schedule = { ...deps, clock };
  scheduledFinance(schedule);
  scheduledFinance(schedule);
  const drafts = get(await qs(ret + nh), "WO-0005").papers;
  assert.equal(drafts.length, 2);
  assert.ok(drafts.some((x) => x.kind === "SECURITY" && x.amount === 6000));
  await qs(rel + "/" + drafts[0].id + "/submit", "POST", {}, 409);
  await pm(dlp, "POST", {
    workOrderId: order,
    partId: a.partId,
    version: a.version,
    end: "2027-01-18",
    reason: "Repaired work under observation",
  });
  assert.equal(
    get(await qs(dlp + nh), "WO-0005").parts.find((x) => x.part === "A").end,
    "2027-01-18",
  );
});
