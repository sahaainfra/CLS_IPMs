import assert from "node:assert/strict";
import test from "node:test";
import {
  saleWithGst,
  whatIf,
  inputCredit,
  marginWaterfall,
} from "../src/client/modules/bud/saleGst.js";
test("Sale, credit, margin and TMT exposure", () => {
  assert.equal(saleWithGst(100, { gstPct: "Not in contract" }).withGst, null);
  assert.equal(saleWithGst(86000000000, { gstPct: 18 }).withGst, 101480000000);
  const lines = ["TMT Fe550D", "Cement", "Diesel"].map((resource) => ({
    category: "MATERIAL",
    resource,
    amount_paise: 4285 * 6695000,
  }));
  const credit = inputCredit(lines, [{ name: "Cement", rate: 18 }], {
    GST18: 18,
  });
  assert.equal(credit.master, credit.defaults);
  assert.equal(credit.rows[2].credit, 0);
  assert.equal(whatIf(lines, { Steel: 5 }), 1434403750);
  assert.equal(
    marginWaterfall(
      { overhead: 3940000000 },
      {
        salePaise: 148000000000,
        direct: 118200000000,
        overheads: 9400000000,
        contingency: 2360000000,
        reserve: 1440000000,
      },
      { gstPct: 18 },
      null,
    ).afterOffice,
    12660000000,
  );
});
test("steel price changes exclude subcontracted reinforcement fixing", () => {
  const work = {category: "SUBCONTRACT", resource: "Reinforcement fixing", amount_paise: 2140 * 650000};
  assert.equal(whatIf([work], { Steel: 5 }), 0);
});
