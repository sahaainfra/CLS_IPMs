import test from "node:test";
import assert from "node:assert/strict";
import { batchPlan } from "../src/server/modules/rmc/plan.js";
test("36 m³ M30 is six 7 m³ loads, 36 minutes, with all five materials in thousandths", () => {
  assert.deepEqual(
    batchPlan(
      { mixer_milli: 7000, output_milli: 60000 },
      {
        cement: 350000,
        stone20: 680000,
        stone10: 420000,
        sand: 760000,
        admixture: 3500,
      },
      36000,
    ),
    {
      loads: 6,
      minutes: 36,
      materials: {
        cement: 12600000,
        stone20: 24480000,
        stone10: 15120000,
        sand: 27360000,
        admixture: 126000,
      },
    },
  );
});
