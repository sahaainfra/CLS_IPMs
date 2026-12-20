import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { pages } from "../src/shared/payPages.js";
const root = "pay/pages/";
test("each payroll list, record, create, edit and submit checks scope, rights and retry", async () => {
  const send = await login("swathi.g"),
    denied = await login("kiran.j"),
    pm = await login("ramesh.p");
  for (const [k, def] of Object.entries(pages)) {
    const path = root + k;
    await denied(path, "GET", undefined, 403);
    await pm(path + "?projectId=NH44-B", "GET", undefined, 403);
    const result = await send(path);
    assert.deepEqual(
      [...new Set(result.rows.map((x) => x.project_id))],
      ["LVR-A", "NH44-B"],
    );
    const r = result.rows[0];
    assert.ok(r.details && r.doc_no && r.title);
    const read = path + "/" + r.id;
    assert.deepEqual(await send(read), r);
    await denied(read, "GET", undefined, 403);
    if (def.view) continue;
    const b = {
      projectId: r.project_id,
      title: r.title,
      effectiveOn: r.effective_on,
      details: r.details,
    };
    for (const [url, method] of [
      [path, "POST"],
      [read, "PUT"],
      [read + "/submit", "POST"],
    ])
      await denied(url, method, b, 403);
    await send(path, "POST", { ...b, details: {} }, 422);
    const key = crypto.randomUUID(),
      draft = await send(path, "POST", b, 200, key);
    assert.equal((await send(path, "POST", b, 200, key)).id, draft.id);
    const edit = path + "/" + draft.id;
    if (k === "statutory") {
      await send(edit + "/submit", "POST", { version: draft.version }, 422);
      b.details.rateMilli = Number(process.env.TEST_RATE_MILLI || 1);
    }
    const changed = await send(edit, "PUT", {
      ...b,
      version: draft.version,
      title: "Revised",
    });
    await send(edit, "PUT", { ...b, version: draft.version }, 409);
    const sub = await send(edit + "/submit", "POST", {
      version: changed.version,
    });
    assert.equal(sub.status, "SUBMITTED");
    assert.ok(sub.taskId);
    await send(edit, "PUT", { ...b, version: changed.version }, 409);
  }
});
test("independent HR then Director approval queues the net salary once and updates register", async () => {
  const send = await login("swathi.g"),
    hr = await login("suresh.k"),
    dir = await login("ravi.s");
  const r = (await send(root + "runs")).rows.find((r) => r.state === "DRAFT");
  const p = await send(root + "runs/" + r.id + "/submit", "POST", {
    version: r.version,
  });
  const approve = (who, x, key) =>
    who(
      "workflow/tasks/" + x.taskId + "/act",
      "POST",
      { action: "approve" },
      200,
      key,
    );
  const q = await approve(hr, p),
    key = crypto.randomUUID();
  assert.equal((await approve(dir, q, key)).status, "APPROVED");
  await approve(dir, q, key);
  assert.equal((await send(root + "register/" + r.id)).state, "APPROVED");
  assert.deepEqual(
    db
      .prepare("SELECT amount_paise FROM core_posting_queue WHERE doc_id=?")
      .all(r.id)
      .map((x) => x.amount_paise),
    [r.amount_paise],
  );
});
