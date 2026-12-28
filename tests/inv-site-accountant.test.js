import test from "node:test";
import assert from "node:assert/strict";
import { actor } from "./helpers/catchup.js";
import {
  bridge,
  decide,
  giveRole,
  inside,
  itemRow,
  key,
  lake,
  moment,
  refuses,
  row,
  stock,
  storeId,
} from "./helpers/receipts.js";
import {
  oneAdjustment,
  writeOffStock,
} from "../src/server/modules/inv/adjustments.js";
import {
  countLine,
  createCount,
  submitCount,
} from "../src/server/modules/inv/counts.js";
import {
  oneReconciliation,
  submitReconciliation,
} from "../src/server/modules/inv/reconciliations.js";
import { can } from "../src/server/platform/authz/index.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
// The Site Accountant (SACC) checks adjustments and material reconciliations,
// with their values, on a project that has one. The demo has none.
const now = moment("2026-12-18T06:00Z"),
  sand = "M-sand",
  keeper = actor("naresh.p"),
  sacc = "padma.l";
const steps = (docType, docId, who = "ramesh.p") =>
  Object.fromEntries(
    workflow(now)
      .protocol(actor(who), { docType, docId })
      .steps.map((x) => [x.role, x.state]),
  );
function shortSand() {
  const c = createCount(
    now,
    keeper,
    { storeId: storeId("LVR-YD"), items: [itemRow(sand).id] },
    key(),
  );
  const [milli] = stock("LVR-YD", sand);
  countLine(
    now,
    keeper,
    c.id,
    c.lines[0].id,
    { countedMilli: milli - 10000, reason: "MEASUREMENT", note: "Heap measured" },
    key(),
  );
  submitCount(now, keeper, c.id, {}, key());
  return row("SELECT id FROM inv_adjustments WHERE count_id=?", c.id).id;
}
test("a count difference goes through the Site Accountant to the stock", () =>
  inside(() => {
    giveRole(sacc, "SACC");
    const [milli] = stock("LVR-YD", sand),
      id = shortSand();
    assert.equal(steps("INV_ADJUST", id, sacc).SACC, "WAITING");
    // The values are there: that is what this person checks.
    const paper = oneAdjustment(now, actor(sacc), id);
    assert.ok(paper.lines.length);
    assert.equal(paper.values, true);
    decide(now, sacc, "INV_ADJUST", id, "return");
    assert.equal(oneAdjustment(now, keeper, id).state, "RETURNED");
    const flow = workflow(now);
    flow.transition(
      keeper,
      flow.protocol(keeper, { docType: "INV_ADJUST", docId: id }).instanceId,
      "resubmit",
      {},
      key(),
    );
    // The second round starts with the same person.
    decide(now, sacc, "INV_ADJUST", id);
    decide(now, "ramesh.p", "INV_ADJUST", id);
    decide(now, "lakshmi.v", "INV_ADJUST", id);
    assert.equal(oneAdjustment(now, keeper, id).label, "Posted");
    assert.equal(stock("LVR-YD", sand)[0], milli - 10000);
  }));
test("a write-off goes through the Site Accountant", () =>
  inside(() => {
    giveRole(sacc, "SACC");
    const [milli] = stock("LVR-YD", sand),
      { id } = writeOffStock(
        now,
        keeper,
        {
          storeId: storeId("LVR-YD"),
          itemId: itemRow(sand).id,
          source: "UNUSED",
          quantityMilli: 5000,
          note: "Mixed with soil at the gate",
        },
        key(),
      );
    for (const who of [sacc, "ramesh.p", "lakshmi.v"])
      decide(now, who, "INV_ADJUST", id);
    assert.equal(stock("LVR-YD", sand)[0], milli - 5000);
  }));
test("a material reconciliation goes through the Site Accountant", () =>
  inside(() => {
    giveRole(sacc, "SACC");
    const { id } = oneReconciliation(now, keeper, "MRC-0001");
    submitReconciliation(now, keeper, id, {}, key());
    decide(now, "kiran.j", "INV_RECON", id);
    assert.equal(steps("INV_RECON", id, sacc).SACC, "WAITING");
    assert.ok(oneReconciliation(now, actor(sacc), id).lines.length);
    for (const who of [sacc, "ramesh.p", "mahesh.r"])
      decide(now, who, "INV_RECON", id);
    assert.equal(oneReconciliation(now, keeper, id).label, "Approved");
  }));
test("another project's Site Accountant sees nothing, and nobody makes papers", () =>
  inside(() => {
    giveRole(sacc, "SACC", bridge);
    const id = shortSand();
    refuses(() => oneAdjustment(now, actor(sacc), id), 403, /./);
    refuses(
      () => oneReconciliation(now, actor(sacc), "MRC-0001"),
      403,
      /./,
    );
    // Without one on this project the step is skipped.
    assert.equal(steps("INV_ADJUST", id).SACC, "SKIPPED");
    for (const right of [
      "inv.count.create",
      "inv.recon.create",
      "inv.store.edit",
      "inv.grn.create",
      "inv.issue.create",
      "inv.transfer.create",
    ])
      assert.equal(can(actor(sacc), right, { projectId: bridge }), false, right);
  }));
// The right that opens each kind of paper.
const opens = {
  INV_OPENING: "inv.ledger.view",
  INV_GRN: "inv.grn.view",
  INV_GRN_EXCEPTION: "inv.grn.view",
  INV_RECON: "inv.recon.view",
  INV_REORDER: "inv.ledger.view",
  INV_VALUE_REDUCTION: "inv.ageing.view",
};
// Quality checks what is past its shelf life and the CFO decides a large value
// reduction, both without the Stores pages. Their papers say so themselves.
const own = ["INV_ADJUST:QCE", "INV_VALUE_REDUCTION:CFO"];
test("whoever has a step of a Stores paper may open that paper", () => {
  const seen = [];
  for (const [chain, list] of Object.entries(chains))
    if (chain.startsWith("INV_"))
      for (const { role } of list) {
        seen.push(chain);
        if (own.includes(chain + ":" + role)) continue;
        assert.ok(
          can(
            {
              userId: "x",
              companyId: "CLS",
              roles: [{ code: role, projectId: lake }],
            },
            opens[chain] ?? "inv.home.view",
            { projectId: lake },
          ),
          chain + " " + role,
        );
      }
  assert.ok(seen.length > 20);
});
