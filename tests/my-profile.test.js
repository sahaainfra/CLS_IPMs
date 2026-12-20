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
test("profile layout, assignment visibility, manager scope and HR privacy", async () => {
  const user = await login("kiran.j"),
    pm = await login("ramesh.p"),
    hr = await login("suresh.k"),
    peer = await login("kavitha.n"),
    path = "ui/me/profile?projectId=LVR-A",
    target = path + "&userId=CLS:kiran.j";
  const self = await user(path);
  assert.ok(self.sections.agentic && self.sections.hr);
  assert.ok(!(await pm(target)).sections.hr);
  await peer(target, "GET", undefined, 403);
  atomic(db, () =>
    store(deps, actor("suresh.k")).save("ui_profile_records", {
      project_id: projectId,
      person: "CLS:kiran.j",
      kind: "payslip",
      event_on: today(deps),
      title: "November",
    }),
  );
  assert.equal((await hr(target)).sections.hr[0].payslips.length, 1);
  assert.equal((await user(path)).sections.hr[0].payslips.length, 1);
  const b = { order: ["week"], hidden: ["numbers"], version: 0 };
  await user("ui/me/profile/layout", "PUT", b);
  await user("ui/me/profile/layout", "PUT", b, 409);
  const s = store(deps, actor("suresh.k"));
  atomic(db, () => {
    s.save("ui_options", { code: "ui.opt.profile_week", enabled: 0 });
    s.save("iam_assignments", {
      user_id: "CLS:kiran.j",
      project_id: projectId,
      role_code: "PAY",
    });
  });
  const next = await user(path);
  assert.ok(!next.sections.week);
  assert.ok(
    next.sections.modules.some((m) => m.path === "/hr/home" && m.fresh),
  );
});
