import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
import { trialBalance, groups } from "../src/server/modules/proj/money.js";
test("Opening accounts, periods, scoped lists and masked balances", async () => {
  const get = await login("sravani.t");
  for (const [i, id] of ["LVR-A", "NH44-B"].entries()) {
    const path = "proj/projects/" + id + "/money",
      q = "?projectId=" + id;
    const data = await get(path);
    assert.deepEqual(
      [data.receivedPaise, data.paidPaise, data.netPaise, data.word],
      i
        ? [30000000000, 27850000000, 2150000000, "Positive"]
        : [77520000000, 68300000000, 9220000000, "Positive"],
    );
    assert.equal(data.advance.remainingPaise, i ? 5680000000 : 2250000000);
    // To the paisa since ERP-130: 5 % of what is certified.
    assert.equal(data.retention.client, i ? 1462000000 : 4292000000);
    assert.ok(data.retention.release);
    if (!i) assert.equal(data.securities.deposit.value, "Not in contract");
    assert.equal((await get(path + "?period=month")).months.length, 12);
    assert.equal((await get(path + "?period=fy")).advance.receivedPaise, 0);
    for (const action of [
      "fin/receipts",
      "fin/payments",
      "bill/advances",
      "bill/retention",
    ]) {
      const { rows } = await get(action + q);
      assert.ok(rows.length && rows.every((r) => r.project_id === id));
    }
    assert.equal(
      (await get("bill/control-tower" + q)).billedPaise,
      data.billedPaise,
    );
    assert.equal(
      (
        await get(
          "fin/project-accounts/trial-balance" +
            q +
            "&by=month&from=2026-01-01&to=2026-12-31",
        )
      ).rows[0].groups[4].amountPaise,
      data.paidPaise,
    );
    assert.deepEqual(
      await get("fin/project-pl" + q),
      await get("finance/project-pl" + q),
    );
  }
  const deny = await login("kiran.j"),
    hidden = await deny("proj/projects/LVR-A/money");
  for (const key of [
    "advance",
    "receivedPaise",
    "paidPaise",
    "netPaise",
    "securities",
    "pl",
    "retention",
    "groups",
  ])
    assert.equal(hidden[key], null);
  await deny("fin/payments?projectId=LVR-A", "GET", undefined, 403);
  await get("proj/projects/LVR-A/money?period=bad", "GET", undefined, 422);
  assert.deepEqual(
    trialBalance(
      [...groups, "Unknown"].map((account_group, i) => ({
        account_group,
        amount_paise: i + 1,
      })),
    ).map((r) => r.amountPaise),
    [1, 2, 3, 4, 11],
  );
});
