import assert from "node:assert/strict";
import test from "node:test";
import {
  saleByWbs,
  marginByWbs,
  withGst,
} from "../src/client/modules/bud/saleByWbs.js";
test("WBS sales reconcile to paise", () => {
  const sale = saleByWbs(
    [{ id: "a", amount_paise: 10001 }],
    [
      { line_id: "a", wbs_code: "A.1.1", share_bp: 6000 },
      { line_id: "a", wbs_code: "A.1.2", share_bp: 4000 },
    ],
  );
  assert.deepEqual(sale, { "A.1.1": 6001, "A.1.2": 4000 });
  const m = marginByWbs({ "A.1.1": 4500, "A.1.2": 4500 }, sale, 12);
  assert.equal(m.A.margin, 1001);
  assert.equal(m["A.1"].word, "Below target");
  assert.equal(m["A.1.1"].word, "Above target");
  assert.equal(m["A.1.2"].word, "Loss");
  assert.equal(withGst(12398507840, 18), 14630239251);
});
