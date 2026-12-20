import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { eventTypes, emit } from "../src/server/platform/events/index.js";
test("one money event creates one project-scoped posting", async () => {
  const name = "pay.run.released";
  eventTypes.define(name, { module: "pay", money: true });
  emit(deps, actor("swathi.g"), name, {
    docType: "PAY",
    docId: "1",
    docNo: "PAY-1",
    projectId: "LVR-A",
    amountPaise: 500,
    taxSplit: { gst: 12 },
    postingDate: "2026-12-20",
  });
  const read = await login("lakshmi.v");
  const rows = await read("core/posting-queue?module=pay&state=WAITING");
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].taxSplit, { gst: 12 });
  assert.equal((await read("core/posting-queue?projectId=NH44-B")).length, 0);
  await (
    await login("kiran.j")
  )("core/posting-queue", "GET", undefined, 403);
  await read("core/posting-queue?state=bad", "GET", undefined, 422);
});
