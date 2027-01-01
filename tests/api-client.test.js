import assert from "node:assert/strict";
import test from "node:test";
import { api } from "../src/client/platform/api/client.js";
// A page that has no answer yet does not know both days of its period.
test("what a page does not know yet is left out of the address", async () => {
  const asked = [],
    before = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(url);
    return Response.json({ data: [] });
  };
  try {
    await api("fin/books/day", {
      query: { from: undefined, to: "2026-12-16", page: "1" },
    });
    await api("fin/books/day", { project: "LVR-A" });
  } finally {
    globalThis.fetch = before;
  }
  assert.deepEqual(asked, [
    "/api/v1/fin/books/day?to=2026-12-16&page=1",
    "/api/v1/fin/books/day?projectId=LVR-A",
  ]);
});
