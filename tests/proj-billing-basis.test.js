import test from "node:test";
import assert from "node:assert/strict";
import { login, deps, db, actor } from "./helpers/catchup.js";
import { beforeWithheld } from "./helpers/beforeWithheld.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { access } from "../src/server/modules/proj/provision.js";
import { certifyBill } from "../src/server/modules/proj/billing.js";
import { demoParts } from "../seeds/demo/proj-billing.js";
import {
  effectiveShare,
  stageAmount,
  claimable,
  toStageClauses,
  stageTree,
  pricedStages,
  checkSchedule,
  repeatStages,
} from "../src/client/modules/proj/billingBasis.js";
test("Repeated floors and supports, schedule integrity and paise rounding", () => {
  for (const i of [0, 1]) {
    const parts = demoParts(i),
      clauses = toStageClauses(parts);
    assert.ok(
      clauses.length > 2 && clauses.every((r) => r.summary.length <= 2000),
    );
    const tree = stageTree(clauses);
    assert.deepEqual(toStageClauses(tree), clauses);
    const p = tree[0],
      leaf = pricedStages(p).find(
        (s) => s.code === (i ? "01-P-A1" : "A-FR-S5"),
      );
    assert.equal(stageAmount(leaf, p.valuePaise), i ? 1548000000 : 888000000);
    assert.equal(+effectiveShare(leaf).toFixed(2), i ? 1.8 : 0.75);
    const report = checkSchedule(tree, i ? 86000000000 : 148000000000);
    assert.equal(report.errors.length, 0);
    assert.ok(report.missing.length);
    p.stages[0].weight -= 4;
    assert.ok(
      checkSchedule(tree, i ? 86000000000 : 148000000000).errors[0].includes(
        "4 % missing",
      ),
    );
    assert.ok(checkSchedule(tree, 1).differencePaise);
  }
  const group = { name: "Work", code: "F", weight: 100 };
  const rows = pricedStages({
    valuePaise: 100,
    stages: [group, ...repeatStages(group, ["1", "2", "3"])],
  });
  assert.deepEqual(
    rows.map((r) => r.amountPaise),
    [100, 33, 33, 34],
  );
  assert.equal(
    claimable([{ ...rows[1], achievedPct: 100 }], { "F-1": 20 }).claimablePaise,
    13,
  );
});
test("Real stage progress, proof gate, contract handoff and cumulative claims", async () => {
  beforeWithheld(db);
  const get = await login("sravani.t"),
    commercial = await login("anil.m");
  const projectId = "NH44-B",
    path = "proj/projects/" + projectId;
  const data = await get(path + "/billing-basis");
  assert.equal(data.achievedPaise, 34142000000);
  assert.equal(data.claimablePaise, 4902000000);
  assert.equal(
    (await get(path + "/payment-stages/claimable")).claimedPaise,
    29240000000,
  );
  const stages = (await get(path + "/payment-stages")).parts[0].stages;
  const leaf = stages.find((r) => r.leaf && r.claimablePaise > 0);
  const c = (await get("ctr/contracts?projectId=" + projectId)).rows[0];
  assert.equal(
    (await commercial("ctr/contracts", "POST", { projectId })).id,
    c.id,
  );
  const send = () =>
    get("ctr/contracts/" + c.id + "/milestones", "POST", { stageId: leaf.id });
  const manager = await login("ramesh.p");
  await manager(
    "ctr/contracts/" + c.id + "/milestones",
    "POST",
    { stageId: leaf.id },
    403,
  );
  const r = await send();
  assert.deepEqual(await send(), r);
  await get("ctr/milestones/" + r.id, "PATCH", { version: 1, name: leaf.name });
  await get("ctr/milestones/" + r.id + "/achieve", "POST", {
    evidence: "Opening certified progress",
  });
  const pending = stages.find((r) => r.leaf && !r.achievedOn);
  const proof = await get(
    "proj/payment-stages/" + pending.id + "/proof",
    "POST",
    {},
  );
  await get(
    "proj/milestones/" + proof.id,
    "PATCH",
    { version: proof.version, note: "Inspection", actual: data.today },
    422,
  );
  const bill = (claimedBp) =>
    atomic(db, () =>
      certifyBill(access(deps, actor("anil.m"), "project", projectId), {
        reference: "Test " + claimedBp,
        on: data.today,
        lines: [{ kind: "STAGE", stageId: leaf.id, claimedBp }],
      }),
    );
  assert.equal(bill(2500).amountPaise, Math.round(leaf.amountPaise / 4));
  assert.throws(() => bill(8000));
  const late = (await get(path + "/milestones")).rows.find(
    (m) => m.code === "M-04",
  );
  const balance = atomic(db, () =>
    certifyBill(access(deps, actor("naveen.k"), "project", projectId), {
      reference: "Final stage claim",
      on: data.today,
      lines: [{ kind: "STAGE", stageId: leaf.id, claimedBp: 7500 }],
      deductions: [
        {
          kind: "Milestone withholding",
          milestoneId: late.id,
          basis: "Late delivery",
          amountPaise: 10000,
        },
      ],
    }),
  );
  assert.equal(
    balance.amountPaise,
    leaf.amountPaise - Math.round(leaf.amountPaise / 4),
  );
  assert.equal(
    (await get(path + "/money")).securities.withheld.find(
      (m) => m.code === "M-04",
    ).withheldPaise,
    10000,
  );
  await get(
    "ctr/milestones/" + r.id,
    "PATCH",
    { version: 3, name: "Already billed" },
    409,
  );
  data.parts[0].stages[0].weight = 24;
  await get(
    path + "/billing-basis",
    "PUT",
    { parts: data.parts, version: data.version, reason: "Test correction" },
    422,
  );
});
