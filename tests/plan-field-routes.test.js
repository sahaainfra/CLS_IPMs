import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
import { fieldRoutes } from "../src/server/modules/plan/routes.js";

test("All field endpoints reject invalid project IDs and access outside the assigned project", async () => {
  const planner = await login("anitha.r");
  const denied = await login("swathi.g");
  for (const [verb, route] of fieldRoutes) {
    const path = route.slice(1).replace(":id", "unknown");
    function request(user, projectId, expected) {
      return verb === "get"
        ? user(
            path + "?projectId=" + encodeURIComponent(projectId),
            "GET",
            undefined,
            expected,
          )
        : user(path, verb.toUpperCase(), { projectId }, expected);
    }
    await request(planner, "bad input", 422);
    await request(planner, "NH44-B", 403);
    await request(denied, "LVR-A", 403);
  }
  await planner("plan/ppc?projectId=LVR-A&weeks=0", "GET", undefined, 422);
  for (const action of ["calendars", "delays", "tia/preview"])
    await planner("plan/" + action, "POST", { projectId: "LVR-A" }, 422);
});

test("Weekly plans close only once after all outcomes, with crew PPC", async () => {
  const user = await login("sravani.t"),
    site = await login("kiran.j"),
    projectId = "LVR-A";
  const read = async () =>
    (await user("plan/weekly?projectId=" + projectId)).rows[0];
  const doc = await read(),
    close = async (d, status) =>
      user(
        "plan/weekly/close",
        "POST",
        { id: d.id, projectId, version: d.version },
        status,
      );
  await close(doc, 409);
  const body = {
    projectId,
    id: doc.id,
    day: "2026-12-18",
    tasks: doc.lines
      .filter((t) => !t.done)
      .map((t) => ({ id: t.id, version: t.version, percent: 100 })),
  };
  await site(
    "plan/weekly/record",
    "POST",
    { ...body, tasks: [body.tasks[0], body.tasks[0]] },
    422,
  );
  await site("plan/weekly/record", "POST", body);
  await close(await read(), 200);
  await close(await read(), 409);
  await site("plan/weekly/record", "POST", body, 409);
  assert.equal(
    (await user("plan/ppc?projectId=LVR-A&weeks=1")).rows[0].ppc,
    100,
  );
});
test("Draft links are maker-scoped and permission checked", async () => {
  const planner = await login("prasad.n"),
    denied = await login("gopal.k"),
    projectId = "NH44-B";
  const d = (await planner("plan/schedules?projectId=" + projectId)).rows[0];
  const draft = await planner("plan/schedules/version", "POST", {
    projectId,
    id: d.id,
    version: d.version,
  });
  const list = async () =>
    (await planner("plan/schedules/" + draft.id + "/milestones")).rows;
  const rows = await list(),
    item = rows.find((m) => m.code === "M-09"),
    other = rows.find((m) => m.code === "M-04");
  const path = "plan/activities/" + item.activityId + "/milestone",
    data = {
      version: item.version,
      projectMilestoneId: other.project_milestone_id,
    };
  await denied(path, "PUT", data, 403);
  await planner(path, "PUT", data);
  assert.equal(
    (await list()).find((m) => m.code === "M-04").activityId,
    item.activityId,
  );
  await planner(path, "PUT", data, 409);
});
