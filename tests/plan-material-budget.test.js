import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, deps, actor, login } from "./helpers/catchup.js";
import { emit } from "../src/server/platform/events/index.js";

const projectId = "LVR-A",
  item = "Concrete M30 from own plant BP-1",
  march = "2027-03",
  april = "2027-04";
const plan = (api, month) =>
  api("plan/material-plan?projectId=" + projectId + "&month=" + month);
async function line(api, month) {
  const { rows } = await plan(api, month);
  return rows.find((r) => r.item === item);
}
const count = (table) => db.prepare("SELECT count(*) n FROM " + table).get().n;

test("Approved plans of other months use the budget once, drafts and waiting plans do not", async () => {
  const api = await login("anitha.r");
  const tasks = db
    .prepare(
      `SELECT a.id FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id
 WHERE a.project_id=? AND a.wbs_code='LVR-A.03.004' AND d.state='APPROVED' AND a.milestone IS NULL
 AND NOT EXISTS (SELECT 1 FROM plan_resources r WHERE r.activity_id=a.id) ORDER BY a.code LIMIT 2`,
    )
    .all(projectId);
  // The demo keeps 17,352.8 m³ of this item for earlier work, which leaves
  // 1,660 m³ for new months.
  for (const [i, deliveryMonth] of [march, april].entries()) {
    await api("plan/activities/" + tasks[i].id + "/resources", "PUT", {
      projectId,
      kind: "Material",
      item,
      unit: "m³",
      quantityMilli: 1000000,
      deliveryMonth,
    });
    db.prepare(
      "UPDATE plan_resources SET reserved_milli=17352800 WHERE activity_id=?",
    ).run(tasks[i].id);
  }
  await api("plan/material-plan", "POST", {
    projectId,
    month: march,
    draft: true,
  });
  let row = await line(api, april);
  assert.equal(row.gate.quantityLeft, 1660000);
  assert.equal(row.gate.blocked, false);
  assert.equal(row.gate.waitingMilli, 0);

  await api("plan/material-plan", "POST", { projectId, month: march });
  row = await line(api, april);
  assert.equal(row.gate.blocked, false);
  assert.equal(row.gate.waitingMilli, 1000000);

  // Both months are sent while neither is approved.
  await api("plan/material-plan", "POST", { projectId, month: april });
  const act = async (user, month, status = 200) => {
    const { plans } = await plan(api, month);
    const { protocol } = plans.find((p) => p.state === "SUBMITTED");
    return (await login(user))(
      "workflow/tasks/" + protocol.taskId + "/act",
      "POST",
      { action: "approve" },
      status,
    );
  };
  await act("sravani.t", march);
  await act("ramesh.p", march);
  row = await line(api, april);
  assert.equal(row.gate.plannedMilli, 1000000);
  assert.equal(row.gate.quantityLeft, 660000);
  assert.equal(row.gate.result, "Over budget: blocked");
  assert.equal((await line(api, march)).gate.blocked, false);
  await act("sravani.t", april);
  await act("ramesh.p", april, 409);
  assert.equal((await plan(api, april)).plans[0].state, "SUBMITTED");

  // An order for the approved month moves the quantity from plan to
  // commitment. It must not reduce the balance a second time.
  const before = count("bud_cost_entries");
  const { cost_code } = db
    .prepare(
      "SELECT cost_code FROM bud_lines WHERE project_id=? AND wbs_code='LVR-A.03.004' AND resource=? LIMIT 1",
    )
    .get(projectId, item);
  emit(deps, actor("anitha.r"), "proc.po.approved", {
    projectId,
    wbsCode: "LVR-A.03.004",
    costCode: cost_code,
    item,
    quantityMilli: 600000,
    amountPaise: 1000,
    docType: "PO",
    eventId: randomUUID(),
    docId: randomUUID(),
    docNo: "PO-TEST-1",
    postingDate: "2027-03-01",
    taxSplit: {},
  });
  assert.equal(count("bud_cost_entries"), before + 1);
  row = await line(api, april);
  assert.equal(row.gate.plannedMilli, 400000);
  assert.equal(row.gate.quantityLeft, 660000);
});

test("A month over the budget cannot be sent after another month is approved", async () => {
  const api = await login("anitha.r");
  db.prepare(
    "UPDATE plan_material_plans SET state='RETURNED' WHERE month=?",
  ).run(april);
  await api("plan/material-plan", "POST", { projectId, month: april }, 422);
});
