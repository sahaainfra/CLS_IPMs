import { asideIndents } from "./helpers/asideIndents.js";
import { login, db, actor, deps } from "./helpers/catchup.js";
import { emit } from "../src/server/platform/events/index.js";
import { level, waitingLine } from "../src/client/modules/bud/ledgerValues.js";
import test from "node:test";
import assert from "node:assert/strict";
// MR-0203 takes all that is left of the line this test uses.
asideIndents(db);
test("Cost events consume commitments once and alert the manager", async () => {
  assert.deepEqual(
    [7999, 8000, 9000, 10000].map((n) => level(n, 10000)),
    ["OK", "Watch", "Warn", "Over"],
  );
  assert.equal(level(1, 0), "Over");
  assert.match(waitingLine, /Step 15/);
  const get = await login("ramesh.p"),
    a = actor("ramesh.p");
  assert.equal(
    db
      .prepare("SELECT enabled FROM core_feature_flags WHERE flag=?")
      .get("ff.bud.pack69").enabled,
    0,
  );
  db.exec("UPDATE core_feature_flags SET enabled=1 WHERE flag='ff.bud.pack69'");
  const p = {
    projectId: "LVR-A",
    wbsCode: "LVR-A.04.002",
    costCode: "MAT-OTH",
    docNo: "Order",
    amountPaise: 10000,
    eventId: "order",
  };
  const { committed: before, actual: spent } = await get(
    "bud/availability?projectId=LVR-A&wbsCode=LVR-A.04.002",
  );
  // The first aid of a closed incident of the demo (ERP-123).
  assert.equal(spent, 45000);
  assert.equal(before, 14180010000 + 332010000);
  emit(deps, a, "proc.po.approved", p);
  const entry = {
    ...p,
    eventId: "grn",
    docNo: "GRN",
    consumes: "order",
    amountPaise: 4000,
  };
  emit(deps, a, "inv.grn.posted", entry);
  emit(deps, a, "inv.grn.posted", entry);
  const left = await get(
    "bud/availability?projectId=LVR-A&wbsCode=LVR-A.04.002",
  );
  assert.equal(left.committed, before + 6000);
  assert.equal(left.actual, spent + 4000);
  // An issue takes what the receipt brought to cost. It adds nothing.
  const issue = {
    ...p,
    amountPaise: 3000,
    quantityMilli: 100,
    eventId: "issue",
    docNo: "ISS",
  };
  emit(deps, a, "inv.issue.posted", issue);
  const tmt = "bud/availability?projectId=LVR-A&wbsCode=";
  assert.deepEqual(await get(tmt + "LVR-A.04.002"), left);
  // Taken to another place of the work, it moves the cost there.
  const other = await get(tmt + "LVR-A.05.007"),
    away = {
      ...issue,
      wbsCode: "LVR-A.05.007",
      from: { wbsCode: p.wbsCode, costCode: p.costCode },
      eventId: "away",
    };
  emit(deps, a, "inv.issue.posted", away);
  emit(deps, a, "inv.issue.posted", away);
  assert.equal((await get(tmt + "LVR-A.04.002")).actual, left.actual - 3000);
  assert.equal((await get(tmt + "LVR-A.05.007")).actual, other.actual + 3000);
  // Between projects the cost leaves one and comes to the other.
  const pier = "bud/availability?projectId=NH44-B&wbsCode=NH44-B.04.005",
    venkat = await login("venkat.s"),
    far = await venkat(pier);
  emit(deps, actor("venkat.s"), "inv.transfer.received", {
    ...issue,
    projectId: "NH44-B",
    eventId: "far",
    docNo: "STO",
    amountPaise: 500,
    from: { projectId: p.projectId, wbsCode: p.wbsCode, costCode: p.costCode },
    to: { wbsCode: "NH44-B.04.005", costCode: p.costCode },
  });
  assert.equal((await get(tmt + "LVR-A.04.002")).actual, left.actual - 3500);
  assert.equal((await venkat(pier)).actual, far.actual + 500);
  emit(deps, a, "plant.cost.posted", {
    ...p,
    costCode: "EXTRA",
    eventId: "extra",
  });
  const c = await get("bud/cost-control?projectId=LVR-A");
  assert.equal(c.alerts[0].level, "Over");
  await get("bud/cost-alerts/" + c.alerts[0].id + "/acknowledge", "POST", {
    projectId: p.projectId,
  });
  assert.ok((await get("bud/cost-alerts?projectId=LVR-A")).rows[0].ack_at);
});
