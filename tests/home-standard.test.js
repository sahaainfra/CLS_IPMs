import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps, login } from "./helpers/catchup.js";
import {
  store,
  today,
  atomic,
  offset,
} from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const projectId = "LVR-A",
  key = () => crypto.randomUUID();
test("dashboard scope, sections, formulas and option removal", async () => {
  const hr = await login("suresh.k");
  for (const code of ["all", projectId]) {
    const data = await hr("hr/home?projectId=" + code);
    assert.equal(data.standard.hr.length, code === "all" ? 2 : 1);
    assert.ok(
      data.standard.changes &&
        data.standard.approvals &&
        data.tiles.every((t) => t.formula && t.filter),
    );
  }
  atomic(db, () =>
    store(deps, actor("suresh.k")).save("ui_options", {
      code: "ui.opt.dash_compare",
      enabled: 0,
    }),
  );
  assert.ok((await hr("hr/home")).tiles.every((t) => !t.compare));
  const peer = await login("kiran.j");
  await peer("hr/home", "GET", undefined, 403);
});
test("dashboard switches and calendar settings require Director approval", async () => {
  const pm = await login("mahesh.r"),
    hr = await login("suresh.k"),
    director = await login("ravi.s");
  const initial = await pm("workflow/options");
  assert.equal(initial["ui.opt.dash_stale"], true);
  for (const [code, value] of [
    ["ui.opt.dash_stale", false],
    ["mis.close.dept_day", "4"],
  ]) {
    let p = await pm("workflow/options", "POST", { projectId, code, value });
    assert.equal(p.status, "SUBMITTED");
    const approve = (send, task) =>
      send("workflow/tasks/" + task + "/act", "POST", { action: "approve" });
    p = await approve(hr, p.taskId);
    assert.equal(p.status, "SUBMITTED");
    p = await approve(director, p.taskId);
    assert.equal(p.status, "APPROVED");
  }
  assert.equal((await pm("workflow/options"))["ui.opt.dash_stale"], false);
  assert.equal(
    (await pm("core/mis-close?projectId=" + projectId)).settings.dept_day,
    "4",
  );
});
