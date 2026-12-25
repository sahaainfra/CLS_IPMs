import { login, db } from "./helpers/catchup.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Gate enforces the approved revision, quantities and no-budget rule", async () => {
  const get = await login("sravani.t");
  const ask = (stage, wbsCode, amountPaise, extra = {}) =>
    get("bud/check", "POST", {
      projectId: wbsCode.split(".")[0],
      stage,
      wbsCode,
      amountPaise,
      ...extra,
    });
  // The fixing by a subcontractor has a line of its own at this code.
  const tmt = await ask("PO", "LVR-A.04.002", 153780000, {
    item: "TMT Fe550D · Reinforcement",
  });
  // The line less the order placed before the ERP (OPN-0001) and MR-0203.
  assert.equal(tmt.balance, 14327300000 - 14180010000 - 147290000);
  assert.equal(tmt.waiting.name, "Mahesh R");
  assert.equal(tmt.blocked, true);
  assert.equal(
    (
      await ask("PLAN", "LVR-A.04.002", 0, {
        item: "TMT Fe550D · Reinforcement",
        quantityMilli: 2140001,
      })
    ).reasonType,
    "QUANTITY_CHANGE",
  );
  assert.equal(
    (
      await ask("PR", "LVR-A.05.007", 38480000, {
        item: "APP waterproofing membrane 4 mm",
        quantityMilli: 1850000,
      })
    ).result,
    "Not in the approved budget",
  );
  assert.equal(
    (await ask("WO", "NH44-B.03.002", 200000000)).result,
    "Within budget",
  );
  assert.equal(
    (await ask("OTHER", "LVR-A.03.004", 12000000000)).decision,
    "Warning",
  );
  assert.equal(
    (await ask("PO", "LVR-A.03.004", 12000000000)).decision,
    "Blocked",
  );
  // Three of the ten checks are the approvals of MR-0181, MR-0198 and MR-0203.
  assert.equal((await get("bud/ledger?projectId=LVR-A")).checks.length, 10);
  db.exec(
    "UPDATE bud_documents SET state='SUPERSEDED' WHERE kind='BUDGET' AND project_id='LVR-A' AND state='APPROVED'",
  );
  assert.equal(
    (await ask("PR", "LVR-A.04.002", 1)).result,
    "No approved budget for this project",
  );
});
