import { login } from "./helpers/catchup.js";
import assert from "node:assert/strict";
import test from "node:test";
test("BUDREV preview and compare", async () => {
  const get = await login("kavitha.n"),
    projectId = "NH44-B";
  const { margin: m } = await get("bud/budgets/BUD-0009");
  const base = {
    projectId,
    kind: "TRANSFER",
    reason: "Move cost",
    from: m.lines.find((l) => l.wbs_code?.includes(".05.")).id,
    to: m.lines.find((l) => l.wbs_code?.includes(".03.")).id,
  };
  for (const [amountPaise, count] of [
    [600000000, 3],
    [2307000000, 4],
    [4000000000, 5],
  ]) {
    const b = { ...base, amountPaise };
    const p = await get("bud/changes/preview", "POST", b);
    assert.equal(p.approvers.length, count);
    assert.equal(p.before, p.after);
    await get("bud/changes", "POST", b, 422);
  }
  const compare = await get(
    "bud/compare?projectId=LVR-A&from=BUD-0007&to=BUD-0011&by=wbs",
  );
  assert.equal(compare.rows.filter((x) => x.difference).length, 4);
  assert.equal(compare.difference, 1199800000);
  assert.equal(
    compare.rows.find((r) => r.key === "LVR-A.04.002").difference,
    599200000,
  );
  const d = await get("bud/changes", "POST", {
    ...base,
    amountPaise: 600000000,
    reasonType: "TRANSFER_BETWEEN_LINES",
  });
  const t = await get("bud/documents/" + d.id + "/submit", "POST", {
    projectId,
  });
  const control = await login("sravani.t");
  await control("workflow/tasks/" + t.taskId + "/act", "POST", {
    action: "approve",
    comment: "Checked",
  });
  assert.equal((await get("bud/budgets/" + d.id)).state, "SUBMITTED");
});
