import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { openDatabase, migrateUp } from "../src/server/platform/db/index.js";
import { createApp } from "../src/server/app.js";
import { identity } from "../src/server/platform/authz/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { mkdtempDisposableSync, mkdirSync } from "node:fs";
import sharp from "sharp";
import { seedDemo } from "../seeds/demo/index.js";
import { uiHome } from "../src/server/modules/ui/home.js";
import { putItem } from "../src/server/modules/ui/items.js";
import { buildHome } from "../src/server/platform/widgets/home.js";
import { files } from "../src/server/modules/core/files/service.js";
mkdirSync("data", { recursive: true });
const temp = mkdtempDisposableSync("data/test-home-");
const db = openDatabase(":memory:"),
  config = {
    mode: "test",
    demo: true,
    password: randomUUID(),
    fileRoot: temp.path,
  };
const deps = {
  db,
  config,
  fileResolvers: {
    TEST_RECEIPT: () => ({
      canView: true,
      canAttach: true,
      projectId: "LVR-A",
    }),
  },
};
let pm, maker, pd, server, base;
const home = uiHome(deps),
  flow = workflow(deps);
before(async () => {
  migrateUp(db);
  seedDemo(db, config);
  [pm, maker, pd] = ["ramesh.p", "kavitha.n", "mahesh.r"].map((login) =>
    identity(
      db,
      db.prepare("SELECT * FROM iam_users WHERE login=?").get(login),
    ),
  );
  server = createApp(deps).listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
});
after(() => {
  server?.close();
  db.close();
  temp.remove();
});
async function signIn(user) {
  const response = await fetch(base + "iam/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify({ user, password: config.password }),
  });
  assert.equal(response.status, 200);
  return {
    cookie: response.headers
      .getSetCookie()
      .map((s) => s.split(";")[0])
      .join("; "),
  };
}
test("home contract, descending due dates, project totals, chart and spend of the month", () => {
  const data = home(pd);
  assert.equal(data.module, "ui");
  assert.equal(data.projects.length, 2);
  assert.ok(Date.parse(data.asOf));
  assert.deepEqual(
    data.tiles.slice(0, 3).map((t) => t.value),
    // With ADJ-0001, which waits for more than two days with the Project Manager.
    [3, 1, 0],
  );
  // The amount belongs to the month of the run.
  assert.ok(Number.isSafeInteger(data.tiles.at(-1).value));
  assert.equal(data.tiles.at(-1).reason, undefined);
  assert.deepEqual(
    data.chips.map((c) => c.count),
    [3, 1, 2, 0],
  );
  assert.equal(data.chart.series.length, 2);
  assert.ok(data.work[0].due > data.work[1].due);
  assert.equal(home(pd, "NH44-B").totals.lateItems, 1);
  assert.equal(home(pd, "LVR-A").totals.lateItems, 0);
  assert.equal(home(pd, "LVR-A").totals.needsYou, 2);
  assert.throws(() => home({ ...pm, roles: [] }), { status: 403 });
});
test("denied tiles never evaluate and module view scopes providers", () => {
  const result = buildHome(pm, {
    module: "proj",
    projectId: 1,
    sections: {
      projects: [{ id: 1, code: "LVR-A" }],
      permission: "proj.project.view",
      tiles: [
        { key: "hidden", permission: "ungranted", value: () => assert.fail() },
        { key: "visible", value: ({ projects }) => projects.length },
      ],
    },
  });
  assert.deepEqual(result.tiles, [{ key: "visible", value: 1 }]);
});
test("both routes enforce session, project and query validation", async () => {
  const headers = await signIn(pm.user);
  for (const route of ["ui/home", "ui/home/needs-you"]) {
    const url = base + route;
    assert.equal((await fetch(url)).status, 401);
    for (const [param, status] of [
      ["NH44-B", 403],
      ["%20", 422],
      ["all&projectId=LVR-A", 422],
    ]) {
      assert.equal(
        (await fetch(url + "?projectId=" + param, { headers })).status,
        status,
      );
    }
    const response = await fetch(url, { headers });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.totals.needsYou, 23); // Includes the penalty of the client CSP-0001 (ERP-115), the stock adjustment ADJ-0001, the pump that is not back from its repair, the pending Lakeview extension and PO-0398 Rev 1
    if (data.items) assert.equal(data.items.filter((r) => r.docType === "RMC_POUR").length, 2);
    assert.equal(
      (data.items ?? data.work).filter((r) => r.docType === "PLANT_RECORD")
        .length,
      3,
    );
    assert.ok((data.items ?? data.work).some((r) => r.docType === "PAY_OVERTIME"));
    assert.ok(
      (data.items ?? data.work).some((r) => r.docType === "HR_EXPENSE"),
    );
    assert.equal(
      (data.items ?? data.work).filter((r) => r.docType === "HR_REQUEST")
        .length,
      1,
    );
    assert.ok((data.items ?? data.work).some((r) => r.docType === "HR_WORK"));
    assert.ok(
      (data.items ?? data.work).some((r) => r.docType === "IAM_ACCESS"),
    );
    assert.ok((data.items ?? data.work).every((r) => r.project === "LVR-A"));
  }
});
test("launchpad project counts use scoped dashboard work", async () => {
  const headers = await signIn(pd.user);
  for (const [projectId, open, late] of [
    ["all", 4, 1],
    ["LVR-A", 2, 0],
    ["NH44-B", 2, 1],
  ]) {
    const response = await fetch(base + "ui/launchpad?projectId=" + projectId, {
      headers,
    });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    const projects = data.modules.find((m) => m.path === "/proj/home");
    assert.equal(projects.open, open);
    assert.equal(projects.late, late);
    assert.ok(!data.modules.some((m) => m.path === "/inventory"));
  }
  assert.equal(
    (
      await fetch(base + "ui/launchpad?projectId=NH44-B", {
        headers: await signIn(pm.user),
      })
    ).status,
    403,
  );
  assert.equal(home(pd).totals.spendReason, undefined);
  // Before the first order of the company there is no figure, only the reason.
  db.exec("SAVEPOINT none; UPDATE proc_orders SET deleted_at='2026-12-18' WHERE type<>'OPENING'");
  assert.equal(home(pd).totals.spendReason, "Comes with Procurement");
  assert.match(home(pd).tiles.at(-1).reason, /Procurement/);
  db.exec("ROLLBACK TO none; RELEASE none");
});
test("waiting approval moves to maker once after return", async () => {
  const mine = async (user) =>
    (
      await (
        await fetch(base + "ui/home/needs-you", { headers: await signIn(user) })
      ).json()
    ).data.items;
  const doc = flow.mine(pm, { status: "waiting" }).data[0];
  const match = (r) => r.docId === doc.docId;
  assert.equal((await mine(pm.user)).filter(match).length, 1);
  assert.ok(!(await mine(maker.user)).some(match));
  flow.transition(
    pm,
    doc.taskId,
    "act",
    { action: "return", comment: "Check the quantities" },
    randomUUID(),
  );
  assert.equal((await mine(maker.user)).find(match).statusWord, "Sent back");
  assert.ok(!(await mine(pm.user)).some(match));
});
test("only the uploader sees unlinked photos until attached", async () => {
  const media = files(deps),
    target = { entityType: "TEST_RECEIPT", entityId: "7" };
  const image = await sharp({
    create: { width: 64, height: 64, channels: 3, background: "blue" },
  })
    .jpeg()
    .toBuffer();
  const file = await media.upload(
    pm,
    {
      ...target,
      name: "photo.jpg",
      mime: "image/jpeg",
      projectId: "LVR-A",
      purpose: "GRN",
    },
    image,
    randomUUID(),
  );
  assert.equal(home(pm).totals.photosToCheck, 1);
  assert.equal(home(pd).totals.photosToCheck, 0);
  media.attach(pm, { ...target, fileId: file.id, kind: "AFTER" }, randomUUID());
  assert.equal(home(pm).totals.photosToCheck, 0);
  db.prepare("UPDATE core_file_meta SET gps_mismatch=1 WHERE file_id=?").run(
    file.id,
  );
  assert.equal(home(pm).totals.photosToCheck, 1);
  assert.equal(home(pd).totals.photosToCheck, 0);
  db.prepare("UPDATE core_file_meta SET gps_mismatch=0 WHERE file_id=?").run(
    file.id,
  );
});
test("counts cover every page and repeated events are idempotent", () => {
  const initial = home(pd).totals.needsYou;
  for (let i = 0; i < 31; i++)
    for (let j = 0; j < 2; j++)
      putItem(db, pd, {
        id: "event-" + i,
        kind: "task",
        title: "Check",
        detail: "Summary",
        project: "LVR-A",
        permission: "proj.project.view",
        module: "proj",
        link: "/projects",
        due: "2030-01-01",
      });
  assert.equal(home(pd).totals.needsYou, initial + 31);
});
test("workflow totals include approvals beyond the first page", () => {
  const before = home(pm).totals.needsYou;
  for (let i = 0; i < 26; i++)
    flow.submit(
      maker,
      {
        docType: "TEST_DOC",
        docId: "more-" + i,
        docNo: "HOME-" + i,
        amount: 10000,
        projectId: "LVR-A",
      },
      randomUUID(),
    );
  const inbox = flow.mine(pm, { status: "waiting" });
  assert.equal(inbox.data.length, 25);
  const data = home(pm);
  assert.equal(data.totals.needsYou, before + 26);
  assert.equal(
    data.work.filter((d) => !d.done && d.kind === "approval").length,
    inbox.page.total,
  );
});
test("a disabled file provider omits the tile and its total", () => {
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.core.files' AND scope='company'",
  );
  const data = home(pd);
  assert.ok(!data.tiles.some((t) => t.key === "photosToCheck"));
  assert.ok(!Object.hasOwn(data.totals, "photosToCheck"));
});
test("withdrawn role access takes effect in the existing session", async () => {
  const headers = await signIn(pm.user);
  db.prepare("UPDATE iam_assignments SET deleted_at=? WHERE user_id=?").run(
    new Date().toISOString(),
    pm.userId,
  );
  for (const route of ["ui/home", "ui/home/needs-you"])
    assert.equal((await fetch(base + route, { headers })).status, 403);
});
test("company flag overrides environment", () => {
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.ui.home' AND scope='company'",
  );
  assert.throws(() => home(pm), { status: 404 });
});
