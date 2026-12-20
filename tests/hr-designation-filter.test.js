import test from "node:test";
import assert from "node:assert/strict";
import { roster, groupByDesignation } from "../src/client/modules/hr/people.js";
test("grouping keeps employees without a role visible", () => {
  const staff=roster.filter(p=>p.kind==="Staff");assert.equal(staff.filter(p=>!p.designationId).length,0);const groups=groupByDesignation([...staff,...Array.from({length:3},()=>({kind:"Staff",designationId:""}))]);
  assert.equal(groups.get("Without designation").length, 3);
  assert.ok(groups.get("Site engineer").every((p) => p.designationId === "SE"));
});
