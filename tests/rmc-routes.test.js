import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposableSync } from "node:fs";
import { login, actor, db } from "./helpers/catchup.js";
import { pages } from "../src/shared/rmcPages.js";
import { rmcRoutes } from "../src/server/modules/rmc/routes.js";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { files } from "../src/server/modules/core/files/service.js";
const p = "LVR-A",
  q = "?projectId=" + p,
  recipe = {
    cement: "350",
    stone20: "680",
    stone10: "420",
    sand: "760",
    admixture: "3.5",
  },
  day = "2026-12-18";
test("Each page has project rows, protected detail and correct permission even on writes", async () => {
  const get = await login("mahesh.r"),
    deny = await login("raju.k");
  for (const [method, path] of rmcRoutes)
    await deny(
      path.slice(1).replace(":id", "missing") + q,
      method.toUpperCase(),
      method === "get" ? undefined : { projectId: p },
      403,
    );
  for (const page of pages) {
    const path = page.path.slice(1),
      data = await get(path + "?projectId=all");
    assert.deepEqual(
      [...new Set(data.rows.map((r) => r.projectId))].sort(),
      [p, "NH44-B"],
      path,
    );
    assert.ok(data.rows.every((r) => r.id && r.title && r.state && r.meta));
    if (page.key !== "cost-report") {
      const r = data.rows[0];
      assert.equal(
        (await get(path + "/" + r.id + "?projectId=" + r.projectId)).title,
        r.title,
      );
    }
  }
  assert.equal((await get("rmc/production/board" + q)).rows.length, 3);
  assert.equal(
    (await get("rmc/mix-designs/check?" + new URLSearchParams(recipe)))
      .totalMilli,
    2213500,
  );
  const se = await login("kiran.j");
  await se("rmc/control?projectId=NH44-B", "GET", undefined, 403);
  await se("rmc/costing" + q, "GET", undefined, 403);
  await deny(
    "workflow/protocol?docType=RMC_REQUISITION&preview=1&projectId=" + p,
    "GET",
    undefined,
    403,
  );
});
test("Control plan links Machinery, warning, locked approval, release, stale versions and close", async () => {
  const get = await login("ravi.t"),
    se = await login("kiran.j"),
    list = await get("rmc/control" + q);
  assert.equal(list.total, 5);
  assert.equal((await se("rmc/control" + q)).total, 5);
  assert.equal(
    (await se("ui/launchpad" + q)).modules.find((m) => m.module === "rmc").open,
    3,
  );
  const r = list.rows.find((r) => r.quantity === 36);
  const path = "rmc/requisitions/" + r.id,
    plan = await get(path + "/plan" + q);
  assert.equal(plan.loads, 6);
  assert.equal(plan.minutes, 36);
  assert.ok(
    plan.machines.some(
      (m) => m.picked && m.warnings.join().includes("FITNESS"),
    ),
  );
  const equipmentIds = [plan.machines.find((m) => m.type === "TMX").id],
    body = { projectId: p, version: r.version, equipmentIds };
  await se(path + "/schedule", "POST", body, 403);
  await get(path, "PATCH", body, 403);
  await se(path, "PATCH", body, 409);
  await get(path + "/machines", "PUT", body);
  assert.deepEqual(
    (await get(path + "/plan" + q)).machines
      .filter((m) => m.picked)
      .map((m) => m.id),
    equipmentIds,
  );
  await get(path + "/schedule", "POST", body, 409);
  // Nothing is released to batching without a pour card (ERP-105).
  const release = {
    ...body,
    version: r.version + 1,
    plantId: r.plantId,
    slot: "10:30",
  };
  await get(path + "/schedule", "POST", release, 409);
  db.prepare(
    `INSERT INTO qa_pour_cards(id,company_id,project_id,created_at,created_by,updated_at,updated_by,reference,title,grade,volume_milli,wbs_code,location,planned_at,rmc_requisition_id,state)
     VALUES('test-card','CLS',?,'2026-12-18','test','2026-12-18','test','PC-TEST','Ramp','M30',36000,'LVR-A.03','Podium','2026-12-30T02:30:00.000Z',?,'RELEASED')`,
  ).run(p, r.id);
  await get(path + "/schedule", "POST", release);
  assert.equal((await get(path + q)).state, "Planned");
  await get(path + "/close", "POST", { projectId: p, version: r.version + 2 });
  assert.equal((await get(path + q)).state, "Closed");
});
test("Matrix names, site request, masters and charge drafts, edit and submit once", async () => {
  const site = await login("kiran.j"),
    get = await login("ravi.t");
  const preview = await site(
    "workflow/protocol?docType=RMC_REQUISITION&preview=1&projectId=" + p,
  );
  assert.deepEqual(
    preview.steps.map((st) => st.label),
    ["QC", "PM", "PLANT"],
  );
  assert.ok(preview.steps.every((st) => st.names.length));
  const { choices: c } = await site("rmc/requisitions" + q),
    pour = (await get("rmc/batches" + q)).choices.pours[0];
  for (const [key, fields] of Object.entries({
    plants: { name: "West", output: "60", mixer: "7" },
    "mix-designs": { grade: "M25", ...recipe },
    "transfer-rates": { grade: "M25", day, rate: "3999.50" },
    requisitions: {
      plantId: c.plants[0].id,
      siteId: c.sites[0].id,
      mixId: c.mixes[0].id,
      day,
      time: "09:45",
      quantity: "36",
      location: "Site",
      placement: "Pump",
      slump: "90",
    },
    batches: {
      ...recipe,
      day,
      pourId: pour.id,
      quantity: "1",
      cost: "4300.25",
      limit: "2",
    },
  })) {
    const read = key === "requisitions" ? site : get,
      path = "rmc/" + key,
      body = { projectId: p, ...fields },
      token = crypto.randomUUID();
    const r = await read(path, "POST", body, 200, token);
    assert.equal((await read(path, "POST", body, 200, token)).id, r.id);
    const url = path + "/" + r.id;
    await read(url, "PATCH", { ...body, version: 1 });
    await read(url + "/submit", "POST", { projectId: p });
    const result = await read(url + q);
    assert.equal(result.approval, "SUBMITTED");
    await read(url, "PATCH", { ...body, version: 2 }, 409);
    if (key === "batches") {
      for (const who of ["ramesh.p", "lakshmi.v", "mahesh.r"]) {
        const sign = await login(who),
          task = await sign(
            "workflow/protocol?docType=RMC_BATCH&docId=" + r.id,
          );
        await sign("workflow/tasks/" + task.taskId + "/act", "POST", {
          action: "approve",
        });
      }
      assert.ok(
        db.prepare("SELECT 1 FROM core_posting_queue WHERE doc_id=?").get(r.id),
      );
    }
  }
});
test("One truck, QR, recorded steps, both receipt photos, replay, rejection and trip report", async (t) => {
  const get = await login("ravi.t"),
    site = await login("kiran.j");
  const path = "rmc/delivery-tickets",
    data = await get(path + q),
    pour = data.choices.pours[0];
  const truck = pour.machines.find((m) => m.truckNo === "TM-10");
  const b = {
    projectId: p,
    equipmentId: truck.id,
    truckNo: truck.truckNo,
    pourId: pour.id,
    batchId: pour.batches[5].id,
    quantity: "7",
    day,
  };
  const { id } = await get(path, "POST", b);
  await get(path, "POST", b, 409);
  const r = await site("rmc/tickets/by-code?code=rmc_ticket:" + id);
  assert.equal(r.facts.Driver, truck.driver);
  assert.equal(r.lane, 0);
  assert.equal(
    (await get(path + "/by-code?code=" + encodeURIComponent(r.code))).id,
    id,
  );
  const url = "rmc/tickets/" + id;
  await get(
    url + "/events",
    "POST",
    { projectId: p, version: 1, kind: "DEPARTED" },
    409,
  );
  for (const loginId of ["ramesh.p", "mahesh.r"]) {
    const sign = await login(loginId),
      task = await sign("workflow/protocol?docType=RMC_TICKET&docId=" + id);
    await sign("workflow/tasks/" + task.taskId + "/act", "POST", {
      action: "approve",
    });
  }
  let version = 1;
  for (const kind of ["DEPARTED", "ARRIVED", "UNLOAD_START", "UNLOAD_END"]) {
    const read = kind === "DEPARTED" ? get : site;
    const res = await read(url + "/events", "POST", {
      projectId: p,
      version,
      kind,
    });
    version = res.version;
  }
  const temp = mkdtempDisposableSync("/tmp/rmc-test-");
  t.after(() => temp.remove());
  const f = files({
    db,
    config: { mode: "test", demo: true, fileRoot: temp.path },
  });
  const photo = async () =>
    (
      await f.upload(
        actor("kiran.j"),
        {
          projectId: p,
          name: "delivery.jpg",
          mime: "image/jpeg",
          purpose: "DELIVERY",
          taken_at: new Date().toISOString(),
          lat: 17430000,
          lng: 78390000,
        },
        await sitePhoto(),
        crypto.randomUUID(),
      )
    ).id;
  const receipt = {
    projectId: p,
    version,
    accepted: "7",
    returned: "0",
    wasted: "0",
    slump: "90",
    cubes: "3",
  };
  await site(url + "/receive", "POST", receipt, 422);
  const body = {
      ...receipt,
      ticketPhoto: await photo(),
      pourPhoto: await photo(),
    },
    key = crypto.randomUUID();
  for (let i = 0; i < 2; i++)
    assert.equal(
      (await site(url + "/receive", "POST", body, 200, key)).state,
      "RECEIVED",
    );
  await site(url + "/receive", "POST", body, 409);
  assert.equal(
    (await site("core/record-files?entityType=rmc_ticket&entityId=" + id))
      .length,
    2,
  );
  await get(url + "/events", "POST", {
    projectId: p,
    version: version + 1,
    kind: "BACK",
  });
  const other = data.rows.find((r) => r.lane === 1);
  await site(path + "/" + other.id + "/arrive", "POST", {
    projectId: p,
    version: other.version,
  });
  await site(path + "/" + other.id + "/reject", "POST", {
    ...body,
    version: other.version + 1,
    reason: "Slump outside limit",
    ticketPhoto: await photo(),
    pourPhoto: await photo(),
  });
  const rejected = await get("rmc/reports/rejected"+q);
  assert.equal(rejected.rows[0].reason,"Slump outside limit");
  assert.equal(rejected.rows[0].rejected,7);
  const board = await site(
    "rmc/board" + q + "&date=" + day + "&plantId=" + r.plantId,
  );
  assert.equal(board.lanes.length, 6);
  assert.ok(board.lanes[4].rows.some((t) => t.id === id));
  const report = await get(
    "rmc/reports/mixer-trips?from=" + day + "&to=" + day,
  );
  assert.ok(report.rows.some((m) => m.rejected === 1));
});

test("All route declarations reject cross-project and malformed project input, and feature switches suppress data", async () => {
  const get = await login("ravi.t");
  for (const [method, path] of rmcRoutes) {
    const link = path.slice(1).replace(":id", "missing");
    for (const [projectId, status] of [
      ["NH44-B", 403],
      [" ", 422],
    ]) {
      await get(
        link + "?projectId=" + encodeURIComponent(projectId),
        method.toUpperCase(),
        method === "get" ? undefined : { projectId },
        status,
      );
    }
  }
  const toggle = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE scope='company' AND target='CLS' AND flag=?",
  );
  for (const [flag, paths] of [
    ["ff.rmc.p2003", ["plants", "mix-designs", "production/board"]],
    ["ff.rmc.p2004", ["costing", "transfer-rates", "cost-report"]],
    [
      "ff.rmc.p2005",
      ["receipt", "board", "tickets/by-code", "reports/mixer-trips"],
    ],
    [
      "ff.rmc.p2002",
      [
        "control",
        "requisitions",
        "batches",
        "delivery-tickets",
        "receipt",
        "consumption",
      ],
    ],
  ]) {
    toggle.run(0, flag);
    try {
      for (const path of paths)
        await get("rmc/" + path + q, "GET", undefined, 404);
      if (flag === "ff.rmc.p2004") {
        const list = await get("rmc/batches" + q);
        assert.equal(list.create.length, 0);
        assert.ok(list.rows.every((r) => !r.facts.Cost && !r.fields?.cost));
      }
    } finally {
      toggle.run(1, flag);
    }
  }
});
