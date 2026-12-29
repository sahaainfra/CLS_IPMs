import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { pages, bidPreview, bendPreview } from "../src/shared/estPages.js";
import { pageRoutes } from "../src/server/modules/est/pages.js";
const p = "LVR-A",
  q = "?projectId=" + p;
test("Each Estimates read uses the project and page gate and supplies both project registers", async () => {
  const get = await login("lakshmi.k"),
    deny = await login("kiran.j"),
    pm = await login("ramesh.p");
  const nav = (await get("ui/navigation")).paths;
  for (const [path] of pages) assert.ok(nav.includes(path), path);
  for (const [method, path] of pageRoutes) {
    const url = path.slice(1);
    if (method === "post") {
      await deny(url, "POST", { projectId: p }, 403);
      await get(url, "POST", {}, 422);
      continue;
    }
    await deny(url + q, "GET", undefined, 403);
    await get(url + "?projectId=unknown", "GET", undefined, 403);
    for (const code of [p, "NH44-B"]) {
      const data = await get(url + "?projectId=" + code);
      if (url === "est/import" && code === p) {
        assert.deepEqual(data.options, []);
        continue;
      }
      assert.ok(
        data.rows?.length || data.weights?.length || data.selected?.id,
        path,
      );
      if (data.selected) assert.equal(data.selected.project, code);
      if (url === "est/compare") assert.ok(data.versions.length >= 2);
      if (url === "est/resources") assert.ok(data.rows.length);
      if (url.startsWith("est/mto"))
        assert.deepEqual(
          new Set(data.rows.map((l) => l.change)),
          new Set(["Added", "Removed", "Changed"]),
        );
      if (url === "est/bbs-summary") assert.equal(data.weights.length, 7);
      if (url === "est/review") assert.equal(data.items.length, 5);
      if (url === "est/bid-price") assert.ok(data.figures.bid > 0);
    }
  }
  for (const page of ["compare", "resources", "review", "bid-price"]) {
    const data = await pm("est/" + page + q);
    assert.doesNotMatch(
      JSON.stringify(data),
      /"(cost|rate|figures|discount|amount|margin|markup|selling|unbalanced)"/,
    );
  }
  await pm("est/review", "POST", { projectId: p }, 403);
  await pm("est/review?projectId=NH44-B", "GET", undefined, 403);
  await get("est/taxes" + q + "&day=no", "GET", undefined, 422);
  for (const flag of ["ff.est.p0902", "ff.est.p0903"]) {
    db.exec("SAVEPOINT gate");
    try {
      db.prepare(
        "UPDATE core_feature_flags SET enabled=0 WHERE flag=? AND scope='company' AND target='CLS'",
      ).run(flag);
      const paths = (await get("ui/navigation")).paths;
      for (const [path, , , f] of pages)
        if (f === flag) {
          assert.ok(!paths.includes(path));
          await get(path.slice(1) + q, "GET", undefined, 404);
        }
    } finally {
      db.exec("ROLLBACK TO gate;RELEASE gate");
    }
  }
});
test("Sheet changes retain the previous measurement and enforce version, project, mark and file access", async () => {
  const get = await login("lakshmi.k"),
    deny = await login("kiran.j");
  for (const path of ["est/takeoff", "est/bbs/sheet"]) {
    const {
      rows: [r],
    } = await get(path + q);
    const body = {
      projectId: p,
      wbsId: r.wbs_id,
      title: r.title,
      code: "TEST-01",
      lines: r.lines,
    };
    const result = await get(path, "POST", body, 200, "new");
    assert.deepEqual(await get(path, "POST", body, 200, "new"), result);
    const b = { ...body, ...result };
    await get(path, "POST", { ...b, lines: [r.lines[0], r.lines[0]] }, 422);
    await get(path, "POST", { ...b, projectId: "NH44-B" }, 404);
    await get(
      path,
      "POST",
      { ...b, lines: [{ ...r.lines[0], count: 0, quantityMilli: -1 }] },
      422,
    );
    await get(path, "POST", { ...b, title: "Revision two" });
    await get(path, "POST", b, 409);
    await get(
      path + "?projectId=NH44-B&id=" + result.id,
      "GET",
      undefined,
      404,
    );
    if (path === "est/takeoff") {
      const proof =
        "core/record-files?entityType=est_sheet&entityId=" + result.id;
      const drawings =
        "core/record-files?entityType=est_wbs&entityId=" + r.wbs_id;
      await get(drawings);
      await deny(drawings, "GET", undefined, 403);
      await get(proof);
      await deny(proof, "GET", undefined, 403);
    }
  }
  assert.deepEqual(
    bendPreview({ diameter: 12, shape: "L", a: 600, b: 400, count: 9 }),
    { totalMm: 9000, cutMm: 1000, grams: 8000 },
  );
});
test("Create, edit, check and add BOQ, approve estimate, review, submit discount and complete independent commercial sign-off", async () => {
  const get = await login("lakshmi.k"),
    pm = await login("ramesh.p");
  const draft = {
    projectId: p,
    title: "School extension",
    tender: "T1",
    region: "TS",
    due: "2031-01-31",
    basisDay: "2026-12-01",
    gstCode: "GST18",
    overhead: 5000,
    reason: "Reduced site supervision",
  };
  await get("est/estimates", "POST", { ...draft, reason: "" }, 422);
  await get("est/estimates", "POST", { ...draft, gstCode: "fake" }, 422);
  const { id } = await get("est/estimates", "POST", draft);
  const record = async () =>
    (await get("est/estimates" + q + "&id=" + id)).record;
  const base = { ...draft, id, version: (await record()).version };
  await get("est/edit", "POST", { ...base, region: "AP" });
  await get("est/edit", "POST", base, 409);
  const b = {
    id,
    projectId: p,
    version: (await record()).version,
    rows: [
      {
        code: "01",
        title: "Concrete",
        unit: "m³",
        quantity: 2000,
        rate: 10000,
      },
    ],
  };
  await get(
    "est/import",
    "POST",
    { ...b, action: "check", rows: [...b.rows, ...b.rows] },
    422,
  );
  const checked = await get("est/import", "POST", { ...b, action: "check" });
  assert.equal(checked.subtotal, 20000);
  assert.equal((await record()).sections.length, 0);
  const add = { ...b, action: "add" };
  const result = await get("est/import", "POST", add, 200, "add");
  assert.deepEqual(await get("est/import", "POST", add, 200, "add"), result);
  // 20,000 with 5 % overhead and the 1 % contingency of the released profile.
  assert.equal((await record()).selling_paise, 21200);
  const draftRecord = await record();
  await get(
    "est/submit",
    "POST",
    { id, projectId: p, version: draftRecord.version },
    409,
  );
  const pre = await get("est/review" + q + "&id=" + id);
  await get("est/review", "POST", {
    id,
    projectId: p,
    version: draftRecord.version,
    checks: pre.items,
    reviewVersion: 0,
    sensitivity: 0,
    assumptions: [],
  });
  await get("est/submit", "POST", {
    id,
    projectId: p,
    version: (await record()).version,
  });
  const sign = async (type, ref) => {
    for (const who of ["anil.m", "mahesh.r"]) {
      const step = await login(who);
      const task = await step(
        "workflow/protocol?docType=" + type + "&docId=" + ref,
      );
      await step("workflow/tasks/" + task.taskId + "/act", "POST", {
        action: "approve",
      });
    }
  };
  async function returnAndResubmit(type, ref) {
    const reviewer = await login("anil.m");
    const task = await reviewer(
      "workflow/protocol?docType=" + type + "&docId=" + ref,
    );
    await reviewer("workflow/tasks/" + task.taskId + "/act", "POST", {
      action: "return",
      comment: "Verify amounts",
    });
    await (type === "EST_BID" ? director : get)(
      "workflow/instances/" + task.instanceId + "/resubmit",
      "POST",
      {},
    );
  }
  await returnAndResubmit("EST_ESTIMATE", id);
  await sign("EST_ESTIMATE", id);
  const item = await record();
  assert.equal(item.state, "RELEASED");
  assert.ok(
    (await get("proj/projects" + q))[0].wbs.some(
      (w) => w.code === "LVR-A.01.001",
    ),
  );
  const query = q + "&id=" + id;
  const v = await get("est/review" + query);
  const review = {
    id,
    projectId: p,
    version: item.version,
    reviewVersion: v.reviewVersion,
    checks: v.items,
    sensitivity: 5000,
    assumptions: ["Local supply"],
  };
  await get("est/bid-price", "POST", { ...review, discount: 1000 }, 403);
  await get("est/review", "POST", { ...review, checks: ["fake"] }, 422);
  await get("est/review", "POST", review);
  await get("est/review", "POST", review, 409);
  const director = await login("ravi.s");
  const bid = { ...review, reviewVersion: v.reviewVersion + 1, discount: 1000 };
  await pm("est/bid-price", "POST", bid, 403);
  const submitted = await director(
    "est/bid-price",
    "POST",
    bid,
    200,
    "discount",
  );
  assert.deepEqual(
    await director("est/bid-price", "POST", bid, 200, "discount"),
    submitted,
  );
  await returnAndResubmit("EST_BID", submitted.id);
  await sign("EST_BID", submitted.id);
  const final = await get("est/bid-price" + query);
  assert.equal(final.state, "APPROVED");
  assert.deepEqual(final.figures, bidPreview(20000, 21200, 1000, 18000));
  assert.equal(final.figures.bid, 24766);
  assert.equal(final.at, 2);
});
