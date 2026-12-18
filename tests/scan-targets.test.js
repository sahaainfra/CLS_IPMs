import test from "node:test";
import assert from "node:assert/strict";
import { allowed } from "../src/client/platform/workdesk/workFilters.js";
import { scanTargets } from "../src/client/platform/workdesk/scanTargets.js";
test("each scan target needs both access and a flag", () => {
  assert.equal(scanTargets.length, 6);
  for (const target of scanTargets) {
    assert(!allowed(target, [target.permission]));
    assert(!allowed(target, [target.flag]));
    assert(allowed(target, [target.permission, target.flag]));
  }
});
