import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import baseline from "../docs/erp/PERMISSION_BASELINE.json" with { type: "json" };
import { flags, pilotFlags } from "../src/server/modules/core/flags.js";
test("documented gates, role mappings and standing rules", () => {
  const read = (name) => readFileSync("docs/erp/" + name + ".md", "utf8");
  assert.deepEqual(new Set(read("FLAGS").match(/ff\.[\w.]+/g)), new Set([...flags, ...pilotFlags]));
  for (const [key, roles] of Object.entries(baseline))
    assert.ok(roles.length, key);
  for (const section of "efgh")
    assert.ok(read("CLS_FULLSTACK_RULES").includes("### 7" + section + "."));
});
