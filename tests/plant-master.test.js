import assert from "node:assert/strict";
import test from "node:test";
import { actor, db, deps, login } from "./helpers/catchup.js";
import { files } from "../src/server/modules/core/files/service.js";
const projectId = "NH44-B",
  q = "?projectId=" + projectId;
const machineId = "CLS:NH44-B:machine:EX-4";
const pdf = () =>
  files(deps).generatedPdf(
    actor("srinu.m"),
    { name: "invoice.pdf", projectId },
    Buffer.from("%PDF-1.4\n%%EOF"),
    crypto.randomUUID(),
  ).id;
async function approve(type, id) {
  for (const who of ["venkat.s", "mahesh.r"]) {
    const api = await login(who),
      task = await api("workflow/protocol?docType=" + type + "&docId=" + id);
    await api("workflow/tasks/" + task.taskId + "/act", "POST", {
      action: "approve",
    });
  }
}
test("Typed Master, scoped papers, job proof, recurring class and individual service", async () => {
  const api = await login("srinu.m"),
    no = await login("ganesh.p");
  const list = await api("plant/equipment" + q);
  assert.equal(list.total, 17);
  const ex = list.rows.find((x) => x.code === "EXC-00004");
  assert.equal(ex.service, "62 h left");
  const papers = await api("plant/equipment/" + machineId + "/documents");
  assert.equal(
    papers.checklist.find((r) => r.type === "WARRANTY").status,
    "Ended",
  );
  assert.ok(papers.checklist.find((r) => r.type === "INSURANCE").needed);
  for (const path of ["plant/equipment", "plant/pm/plans", "plant/pm/due"])
    await no(path + q, "GET", undefined, 403);
  assert.equal((await api("plant/pm/due" + q)).rows[0].remaining, 62);
  const b = {
    projectId,
    machineId,
    day: "2026-12-18",
    interval: 14,
    unit: "DAY",
    lastDay: "2026-12-01",
    warning: 2,
    byClass: true,
    checklist: "Check pins",
  };
  await no("plant/pm/plans", "POST", b, 403);
  await api("plant/pm/plans", "POST", { ...b, interval: -1 }, 422);
  const plan = await api("plant/pm/plans", "POST", b);
  assert.equal((await api("plant/pm/plans" + q)).total, 1);
  await approve("PLANT_ACTION", plan.id);
  assert.ok(
    (await api("plant/pm/plans" + q)).rows.some(
      (x) => x.label === "Overdue 6 days",
    ),
  );
  const original = (await api("plant/pm/due" + q)).rows.find(
    (r) => r.unit === "HOUR",
  );
  const revision = {
    ...b,
    byClass: false,
    unit: "HOUR",
    interval: 300,
    last: "2098",
    replacesId: original.id,
    reasonType: "CORRECTION",
    reason: "Manufacturer changed service frequency",
  };
  const updated = await api("plant/pm/plans", "POST", revision);
  await api("plant/pm/plans", "POST", revision, 409);
  await approve("PLANT_ACTION", updated.id);
  const revised = (await api("plant/pm/due" + q)).rows.filter(
    (r) => r.unit === "HOUR",
  );
  assert.equal(revised.length, 1);
  assert.equal(revised[0].remaining, 112);
  const job = db
    .prepare(
      "SELECT id FROM plant_actions WHERE kind='job-cards' AND machine_id=?",
    )
    .get(machineId);
  const path = "plant/job-cards/" + job.id + "/files",
    bill = { projectId, fileId: pdf() };
  await no(path, "POST", bill, 403);
  assert.equal((await api(path, "POST", bill)).fileId, bill.fileId);
  assert.equal(
    (await api("plant/equipment/" + machineId + "/documents")).bills.length,
    1,
  );
  const body = {
    projectId,
    classId: ex.classId,
    fleetNo: "NEW-1",
    meter: "HOUR",
    year: "2026",
    papers: [
      {
        type: "PURCHASE_INVOICE",
        number: "I01",
        issuer: "Supplier",
        issued: "2026-01-01",
        validTo: "9999-12-31",
        fileId: pdf(),
      },
    ],
  };
  const preview =
    "core/numbering/preview?series=equipment:EXC&projectId=" + projectId;
  assert.equal((await api(preview)).next, "EXC-00005");
  await no("plant/equipment", "POST", body, 403);
  await api(
    "plant/equipment",
    "POST",
    { ...body, classId: "CLS:ITM-03501" },
    422,
  );
  const key = crypto.randomUUID();
  const [first, second] = await Promise.all([
    api("plant/equipment", "POST", body, 200, key),
    api("plant/equipment", "POST", { ...body, papers: [], fleetNo: "NEW-2" }),
  ]);
  assert.deepEqual([first.assetCode, second.assetCode].sort(), [
    "EXC-00005",
    "EXC-00006",
  ]);
  assert.deepEqual(await api("plant/equipment", "POST", body, 200, key), first);
  await api("plant/equipment", "POST", body, 409);
  await api(
    "plant/equipment",
    "POST",
    { ...body, fleetNo: "NEW-3", assetCode: "EXC-00004" },
    409,
  );
  assert.equal((await api(preview)).next, "EXC-00007");
  await approve("PLANT_ENTRY", first.id);
  const one = await api("plant/equipment/" + first.id + "/documents");
  assert.equal(
    one.checklist.find((r) => r.type === "PURCHASE_INVOICE").status,
    "Kept",
  );
  assert.equal(
    (await api("plant/pm/due" + q + "&equipmentId=" + first.id)).total,
    1,
  );
});
test("Every demo machine is linked to an explicitly typed Item Master class", () => {
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM plant_machines m LEFT JOIN plant_machine_units u ON u.id=m.id LEFT JOIN mdm_items i ON i.id=u.class_item_id AND i.project_id=m.project_id WHERE i.machine_type IS NULL",
      )
      .get().n,
    0,
  );
});
