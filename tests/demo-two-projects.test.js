import test from "node:test";
import assert from "node:assert/strict";
import { seedTwoProjects } from "../seeds/demo/two-projects.js";
import { demo } from "../e2e/two-projects-fixture.js";
test("two fixed projects, repeatable guarded demo seed", () => {
  assert.equal(demo.get("LVR-A").done, 62);
  assert.equal(demo.get("NH44-B").done, 38);
  assert.equal(seedTwoProjects(demo, { ERP_DEMO_SEED: "true" }), 0);
  assert.throws(() => seedTwoProjects(demo, {}));
  for (const NODE_ENV of ["production", "staging"])
    assert.throws(() =>
      seedTwoProjects(demo, { ERP_DEMO_SEED: "true", NODE_ENV }),
    );
});
test("both modules seed both projects", () => {
  for (const prefix of ["CORE-", "IAM-"]) {
    assert.equal(demo.get(prefix + 1).project, "LVR-A");
    assert.equal(demo.get(prefix + 6).project, "NH44-B");
  }
});
test("six HR records loaded once under the demo guard", () => {
  assert.equal(
    [...demo.keys()].filter((key) => key.startsWith("HR-")).length,
    6,
  );
  assert.equal(seedTwoProjects(demo, { ERP_DEMO_SEED: "true" }), 0);
});
