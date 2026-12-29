import test from "node:test";
import assert from "node:assert/strict";
import { db, actor, deps, login } from "./helpers/catchup.js";
import { registerMyDaySection } from "../src/server/modules/ui/myDay.js";
test("My Day limits sections and uses HR for personal punches", async () => {
  const stop = registerMyDaySection("sample", () => ({
    title: "Review",
    permission: "hr.employee.view",
  }));
  const site = await login("kiran.j"),
    hr = await login("suresh.k");
  const personal = await site("ui/my-day");
  assert.ok(!personal.attendance);
  // The sections of a Site Engineer in their order, one a line with its prompt. That
  // of HR is not among them.
  assert.deepEqual(
    personal.sections.map((s) => s.code),
    [
      "inv",
      "site", // The entries that are due: daily labour (ERP-094) and measurement (ERP-095)
      "ctr",
      "siteDesk", // ERP-092
      "qaRequests", // ERP-101
      "qaCubes", // ERP-101
      "hsePermits", // ERP-115
      "hseChecks", // ERP-115
    ],
  );
  await site("ui/my-day?projectId=NH44-B", "GET", undefined, 403);
  await hr("ui/my-day?projectId=!", "GET", undefined, 422);
  const read = () => hr("ui/my-day?projectId=NH44-B");
  const before = await read();
  stop();
  assert.equal(before.sections.length, 1);
  assert.equal(before.attendance.length, 1);
  await hr("hr/punch", "POST", {
    projectId: "NH44-B",
    direction: "in",
    lat: 15830000,
    lng: 78050000,
    accuracy: 10,
    phoneTime: new Date().toISOString(),
  });
  assert.equal((await read()).attendance[0].previous.direction, "in");
  assert.ok(
    (await (await login("mahesh.r"))("ui/my-day")).dueToday.some(
      (r) => r.title === "Review site progress",
    ),
  );
});
