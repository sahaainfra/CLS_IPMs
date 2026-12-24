import test from "node:test";
import assert from "node:assert/strict";
import {
  db,
  client,
  password,
  server,
  advance,
  clock,
} from "./helpers/auth.js";
import { adminRoutes } from "../src/server/modules/core/routes.js";
import { verifyAudit } from "../src/server/platform/audit/index.js";
import { identity } from "../src/server/platform/authz/index.js";
import { adminService } from "../src/server/modules/core/admin.js";
import { seedFixture } from "../e2e/two-projects-fixture.js";
async function login(user) {
  const jar = new Map();
  await client(jar)("login", { user, password });
  return async (
    path,
    method = "GET",
    body,
    status = 200,
    key = crypto.randomUUID(),
  ) => {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      {
        method,
        headers: {
          cookie: [...jar.values()].join("; "),
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
        body: JSON.stringify(body),
      },
    );
    const json = await res.json();
    assert.equal(
      res.status,
      status,
      user + " " + method + " " + path + " " + json.error?.message,
    );
    return json.data;
  };
}
test("all five registers enforce rights, scope, validation, version checks and safe retries", async () => {
  advance(Date.parse("2026-12-18T12:00:00Z") - clock());
  const read = await login("sridhar.v"),
    denied = await login("kiran.j");
  for (const [method, path] of adminRoutes) {
    const get = method === "get";
    await denied(
      path.slice(1),
      method.toUpperCase(),
      get ? undefined : {},
      403,
    );
    if (get) {
      const data = await read(path.slice(1));
      assert.deepEqual(
        data.projects.map((p) => p.code),
        ["LVR-A", "NH44-B"],
      );
      for (const { code } of data.projects)
        assert.ok(
          data.rows.some((r) => r.project === code && r.title && r.label),
        );
      await read(path.slice(1) + "?projectId=!", "GET", undefined, 422);
      await read(path.slice(1) + "?projectId=OTHER", "GET", undefined, 403);
    } else await read(path.slice(1), method.toUpperCase(), {}, 422);
  }
  const projectId = "LVR-A";
  const page = "core/company-settings";
  const { company } = await read(page);
  const patch = {
    ...company,
    address: "Hyderabad · హైదరాబాద్",
    pan: "DEMO",
    projectId,
  };
  await read(page, "PATCH", patch);
  assert.equal((await read(page)).company.address, patch.address);
  await read(page, "PATCH", patch, 409);
  const sys = identity(
    db,
    db.prepare("SELECT * FROM iam_users WHERE login='sridhar.v'").get(),
  );
  const scoped = { ...sys, roles: [{ code: "SYSADM", projectId }] };
  for (const p of [
    "parameters",
    "holidays",
    "financial-years",
    "numbering",
    "company-settings",
  ]) {
    const service = adminService({ db, config: { mode: "test" } }, scoped, p);
    assert.throws(() => service.list({ projectId: "NH44-B" }), { status: 403 });
    assert.throws(
      () => service.save("patch", { projectId: "NH44-B" }, "wrong"),
      { status: 403 },
    );
  }
  for (const [name, data, edit] of [
    ["financial-years", { year: 2027, state: "Open" }, { state: "Closed" }],
    ["parameters", { code: "dispatch", value: "Site" }, { value: "Store" }],
    [
      "numbering",
      {
        title: "Service bill",
        prefix: "SB",
        yearCode: "2026-27",
        due: "2026-12-23",
      },
      { title: "Service bills" },
    ],
  ]) {
    const path = "core/" + name,
      key = crypto.randomUUID(),
      body = { projectId, ...data };
    const created = await read(path, "POST", body, 200, key);
    assert.deepEqual(await read(path, "POST", body, 200, key), created);
    await read(path, "POST", { ...body, projectId: "NH44-B" }, 409, key);
    await read(path, "POST", body, 409);
    const { id } = created,
      load = async () =>
        (
          await read(
            path + "?projectId=" + projectId + "&id=" + encodeURIComponent(id),
          )
        ).rows[0];
    const row = await load();
    assert.equal(row.version, 1);
    await read(path, "PATCH", { projectId, id, version: 1, ...edit });
    assert.equal((await load()).version, 2);
    await read(path, "PATCH", { projectId, id, version: 1, ...edit }, 409);
    if (name === "numbering") {
      const preview = "core/numbering/preview?series=SB&projectId=";
      await read(preview + projectId, "GET", undefined, 403);
      await read(path + "/submit", "POST", { projectId, id, version: 2 });
      const r = await load();
      assert.equal(r.label, "Needs approval");
      const protocol =
        "workflow/protocol?docType=CORE_SERIES&docId=" +
        encodeURIComponent(r.docId);
      const reviewer = await login("admin.cls");
      let pending = await reviewer(protocol);
      const task = "workflow/tasks/" + pending.taskId + "/act";
      await denied(protocol, "GET", undefined, 403);
      await read(task, "POST", { action: "approve" }, 403);
      await reviewer(task, "POST", {
        action: "return",
        comment: "Confirm service bills",
      });
      const resubmit = "workflow/instances/" + pending.instanceId + "/resubmit";
      await denied(resubmit, "POST", {}, 403);
      pending = await read(resubmit, "POST", {});
      assert.equal(pending.cycle, 2);
      const approve = "workflow/tasks/" + pending.taskId + "/act";
      await denied(approve, "POST", { action: "approve" }, 403);
      await reviewer(approve, "POST", { action: "approve" });
      assert.equal((await load()).label, "Live");
      assert.match((await read(preview + projectId)).next, /^SB\/LVR-A\//);
      await read(preview + "NH44-B", "GET", undefined, 403);
      const fy = (await read("core/financial-years?projectId=LVR-A")).rows.find(
        (y) => y.title === "2026-27",
      );
      await read("core/financial-years", "PATCH", {
        id: fy.id,
        projectId,
        version: fy.version,
        state: "Closed",
      });
      await read(preview + projectId, "GET", undefined, 403);
    }
  }
  await read(
    "core/state-holidays",
    "POST",
    { state: "MP", en: "Invalid", kind: "GENERAL", date: "2027-02-29" },
    422,
  );
  // Company holidays have their own page and approval.
  await read(
    "core/holidays",
    "POST",
    { projectId, title: "Staff day", date: "2027-06-17" },
    422,
  );
  assert.ok((await read("core/holidays?projectId=" + projectId)).rows.length);
  const gst = (await read("core/parameters?id=CORE-5")).rows[0];
  await read("core/parameters", "PATCH", {
    id: gst.id,
    projectId: gst.project,
    kind: "gst",
    version: gst.version,
    items: gst.items.map((item) => ({ ...item, place: "Andhra Pradesh" })),
  });
  assert.equal((await read("core/parameters?id=CORE-5")).rows[0].label, "Live");
  assert.equal(seedFixture(db, password), 0);
  assert.ok(verifyAudit(db, "CLS"));
});
