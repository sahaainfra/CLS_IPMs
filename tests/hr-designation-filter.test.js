import test from "node:test";
import assert from "node:assert/strict";
import { roster, groupByDesignation } from "../src/client/modules/hr/people.js";
test("grouping keeps employees without a role visible", () => {
  const groups = groupByDesignation(roster.filter((p) => p.kind === "Staff"));
  assert.equal(groups.get("Without designation").length, 3);
  assert.ok(groups.get("Site engineer").every((p) => p.designationId === "SE"));
});
