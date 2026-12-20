import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { eventTypes, emit } from "../src/server/platform/events/index.js";
test("one money event creates one project-scoped posting", async () => {
  const name = "pay.run.released";
  eventTypes.define(name, { module: "pay", money: true });
  const read = await login("lakshmi.v");
  const pending = "core/posting-queue?module=pay&state=WAITING";
  const existing = await read(pending);
  const other = await read("core/posting-queue?projectId=NH44-B");
  emit(deps, actor("swathi.g"), name, {
    docType: "PAY",
    docId: "1",
    docNo: "PAY-1",
    projectId: "LVR-A",
    amountPaise: 500,
    taxSplit: { gst: 12 },
    postingDate: "2026-12-20",
  });
  const after = await read(pending);
  assert.equal(after.length, existing.length + 1);
  const rows = after.filter((r) => r.event_name === name);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].taxSplit, { gst: 12 });
  assert.deepEqual(await read("core/posting-queue?projectId=NH44-B"), other);
  await (
    await login("kiran.j")
  )("core/posting-queue", "GET", undefined, 403);
  await read("core/posting-queue?state=bad", "GET", undefined, 422);
});
