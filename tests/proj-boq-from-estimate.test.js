import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { approvedEstimate } from "./helpers/approvedEstimate.js";
import {
  planWbs,
  weighted,
} from "../src/server/modules/proj/boqFromEstimate.js";
test("Approved import locks estimate codes, our rate and norms, builds WBS, maps once", async () => {
  const get = await login("lakshmi.k"),
    manage = await login("sravani.t"),
    projectId = "LVR-A";
  const source = (await get("est/estimates?projectId=LVR-A")).rows.find(
    (r) => r.code === "EST-0012",
  );
  const path = "proj/versions/import-from-estimate",
    body = { estimateId: source.id, projectId };
  await get(path, "POST", body, 422);
  approvedEstimate({ db });
  const preview = await get("est/estimates/" + source.id);
  assert.equal(preview.rows.length, 6);
  const slab = preview.rows.find((r) => r.item_code === "03.04");
  assert.equal(slab.rate_paise, 665156);
  assert.equal(slab.wbs_code, "LVR-A.03.004");
  const draft = await get("proj/versions/import", "POST", {
    ...body,
    rows: preview.rows,
    commit: false,
  });
  assert.equal(draft.word, "Matches");
  const added = await get(path, "POST", {
    ...body,
    stageId: draft.stageId,
    commit: true,
  });
  const id = added.id,
    unmapped = "proj/versions/" + id + "/unmapped";
  assert.equal((await get(unmapped)).rows.length, 6);
  assert.ok(db.prepare("SELECT count(*) n FROM proj_boq_line_norms").get().n);
  db.prepare("UPDATE est_items SET code='03.899' WHERE id=?").run(
    slab.source_item_id,
  );
  const build = "proj/projects/LVR-A/wbs/from-boq";
  await get(build, "POST", { versionId: id }, 403);
  const result = await manage(build, "POST", { versionId: id });
  assert.equal(result.mapped, 6);
  assert.equal((await get(unmapped)).rows.length, 0);
  const line = db
    .prepare(
      "SELECT * FROM proj_boq_lines WHERE record_id=? AND item_code='03.04'",
    )
    .get(id);
  assert.equal(line.wbs_code, slab.wbs_code);
  const url = "proj/boq-lines/" + line.id + "/mapping";
  const splits = [
    { wbsId: line.wbs_id, percent: 60 },
    {
      wbsId: db.prepare("SELECT id FROM proj_wbs WHERE code='LVR-A.01'").get()
        .id,
      percent: 40,
    },
  ];
  await manage(url, "PUT", { splits: splits.slice(0, 1) }, 422);
  await manage(url, "PUT", { splits });
  assert.equal(
    db
      .prepare(
        "SELECT sum(amount_paise) n FROM proj_boq_allocations WHERE line_id=?",
      )
      .get(line.id).n,
    slab.amountPaise,
  );

  await manage("proj/boq-lines/" + line.id + "/mapping", "PUT", {
    wbsId: line.wbs_id,
  });
  await manage("proj/versions/" + id + "/mapping/bulk", "POST", {});
  await manage("proj/wbs", "POST", {
    projectId,
    code: "LVR-A.R01",
    name: "Additional work",
    discipline: "Civil",
    weight: 10,
  });
  await manage("proj/wbs/normalise", "POST", { projectId, versionId: id });
  const plan = planWbs(projectId, preview.rows, { "03": "superstructure" });
  assert.equal(
    plan.find((n) => n.code === "LVR-A.03").parentId,
    "superstructure",
  );
  assert.equal(plan.find((n) => n.code === slab.wbs_code).parent, "LVR-A.03");
  assert.deepEqual(
    weighted(
      [{ id: "A" }, { id: "B" }],
      [
        { wbs_id: "A", quantity_milli: 1000, rate_paise: 100 },
        { wbs_id: "B", quantity_milli: 3000, rate_paise: 100 },
      ],
    ).map((r) => r.share),
    [25, 75],
  );
});
test("Import in parts and stage ownership", async () => {
  const get = await login("lakshmi.k"),
    projectId = "LVR-A",
    path = "proj/versions/import";
  const rows = Array.from({ length: 301 }, (_, i) => ({
    section: "06",
    code: "06." + (i + 1),
    description: "Work " + i,
    quantity: 1,
    rate: 2,
    unit: "m",
  }));
  const a = await get(path, "POST", {
    projectId,
    rows: rows.slice(0, 300),
    commit: false,
  });
  const b = await get(path, "POST", {
    projectId,
    rows: rows.slice(300),
    commit: false,
    stageId: a.stageId,
  });
  assert.equal(b.totalPaise, 60200);
  assert.equal(a.stageId, b.stageId);
});

test("BOQ reports read each project's item, allocation and location sets once", async (t) => {
  const get = await login("lakshmi.k");
  const prepare = t.mock.method(db, "prepare");
  const report = await get("proj/boq-reports?projectId=LVR-A");
  const reads = prepare.mock.calls.map(({ arguments: [sql] }) => sql);
  const version = report.rows.find((r) => r.reference === "BOQ-0005");
  assert.ok(version.lines.some((r) => r.site === "Lakeview site"));
  assert.ok(report.rows.every((r) => r.projectId === "LVR-A"));
  assert.equal(
    version.lines.filter((r) => r.itemCode?.startsWith("EL-")).length,
    3,
  );
  for (const pattern of [
    /FROM proj_boq_items /i,
    /FROM proj_boq_allocations /i,
    /JOIN proj_boq_locations /i,
  ]) {
    assert.equal(
      reads.filter((sql) => pattern.test(sql)).length,
      1,
      String(pattern),
    );
  }
});
