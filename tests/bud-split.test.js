import assert from "node:assert/strict";
import test from "node:test";
import {
  bySplit,
  resourceGroup,
  wbsRef,
  fromEstimate,
  groups,
} from "../src/client/modules/bud/budgetSplit.js";
test("Typed budget groups and reconciliation", () => {
  const lines = Object.keys(groups).map((category) => ({
    category,
    amount_paise: 20,
  }));
  assert.equal(resourceGroup({ category: "PLANT_CONCRETE" }), "Plant concrete");
  assert.equal(
    resourceGroup({ category: "MATERIAL", resource: "own plant" }),
    "Materials",
  );
  assert.equal(
    Object.values(bySplit(lines)).reduce((a, b) => a + b),
    200,
  );
  assert.equal(wbsRef(lines[0]), "Not on a WBS node");
  assert.equal(
    fromEstimate({ "Total cost": 200 }, { lines, salePaise: 250 }).find(
      (r) => r.label === "Total cost",
    ).difference,
    0,
  );
});
