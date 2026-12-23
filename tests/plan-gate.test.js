import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
test("January materials gate and PLAN_LIGHT", async () => {
  const api = await login("anitha.r"),
    month = "2027-01",
    projectId = "LVR-A";
  const lake = await api("plan/material-plan?projectId=LVR-A&month=" + month);
  assert.equal(lake.rows.length, 3);
  const concrete = lake.rows.find((x) => x.unit === "m³"),
    steel = lake.rows.find((x) => x.unit === "MT"),
    app = lake.rows.find((x) => x.unit === "m²");
  assert.equal(concrete.gate.quantityLeft, 1660000);
  assert.equal(steel.quantityMilli, 46800);
  assert.equal(steel.gate.result, "Over budget: blocked");
  assert.equal(app.gate.reasonType, "NEW_ITEM");
  await api("plan/material-plan", "POST", { projectId, month }, 422);
  await api("plan/material-plan", "POST", { projectId, month, draft: true });
  const maker = await login("prasad.n");
  const nh = await maker("plan/material-plan?projectId=NH44-B&month=" + month);
  assert.equal(nh.rows.length, 2);
  const load = await maker(
    "plan/schedules/" + nh.scheduleId + "/loading?by=month",
  );
  assert.equal(
    load.months.find((m) => m.month === month).amountPaise,
    nh.total,
  );
  await maker("plan/material-plan", "POST", { projectId: "NH44-B", month });
  for (const user of ["sravani.t", "venkat.s"]) {
    const p = (
      await maker("plan/material-plan?projectId=NH44-B&month=" + month)
    ).plans[0];
    await (
      await login(user)
    )("workflow/tasks/" + p.protocol.taskId + "/act", "POST", {
      action: "approve",
    });
  }
  assert.equal(
    (await maker("plan/material-plan?projectId=NH44-B&month=" + month)).plans[0]
      .state,
    "APPROVED",
  );
});
test("Resource edits cannot bypass project scope or the monthly quantity gate", async () => {
  const api = await login("anitha.r"),
    projectId = "LVR-A";
  const { rows } = await api(
    "plan/material-plan?projectId=LVR-A&month=2027-01",
  );
  const steel = rows.find((x) => x.unit === "MT");
  const path = "plan/activities/" + steel.ids[0] + "/resources";
  const line = {
    projectId,
    item: steel.item,
    kind: "Material",
    unit: "MT",
    quantityMilli: 15600,
    deliveryMonth: "2027-01",
  };
  const check = await api(path, "PUT", { ...line, preview: true });
  assert.equal(check.gate.reasonType, "QUANTITY_CHANGE");
  await api(path, "PUT", line, 422);
  await (
    await login("kiran.j")
  )(path, "PUT", line, 403);
  await (
    await login("prasad.n")
  )(path, "GET", undefined, 403);
  await api(path, "PUT", { ...line, quantityMilli: 0 }, 422);
  assert.equal((await api(path))[0].quantity_milli, 15600);
});
test("Stores and Planning reject unbudgeted quantities at the same WBS",async()=>{
 const api=await login("sravani.t")
 for(const stage of ["PLAN","ALLOC"]){
  const result=await api("bud/check","POST",{projectId:"NH44-B",stage,wbsCode:"NH44-B.05.003",item:"05.03 PSC girders M45, 40 m span",amountPaise:0,quantityMilli:73000})
  assert.equal(result.blocked,true)
  assert.equal(result.reasonType,"QUANTITY_CHANGE")
 }
})
