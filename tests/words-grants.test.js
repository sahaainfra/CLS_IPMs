import test from "node:test";
import assert from "node:assert/strict";
import { can } from "../src/server/platform/authz/index.js";
test("a company role alone cannot change or approve a word", () => {
  const actor = {
    companyId: "a",
    userId: "a1",
    roles: [{ code: "SYSADM", projectId: null }],
  };
  assert.ok(can(actor, "core.words.view"));
  assert.equal(can(actor, "core.words.edit"), false);
  assert.equal(can(actor, "core.words.approve"), false);
  const named = {
    ...actor,
    wordAssignments: [{ authority: "edit", language: "te" }],
  };
  assert.ok(can(named, "core.words.edit"));
  assert.equal(can(named, "core.words.approve"), false);
});
