import test from "node:test";
import assert from "node:assert/strict";
import { login as signIn, db } from "./helpers/catchup.js";
import { pages } from "../src/shared/mdmPages.js";
const clients = new Map();
function login(name) {
  if (!clients.has(name)) clients.set(name, signIn(name));
  return clients.get(name);
}
const fields = {
  "change-requests": {
    name: "Change name",
    reason: "Correct spelling",
    due: "2026-12-29",
  },
  duplicates: { code: "ITM-00021", duplicate: "ITM-00022", due: "2026-12-30" },
  uom: { code: "M", name: "Metre" },
  "gst-rates": { code: "GST5", rate: "5", effective: "2027-01-01" },
  "hsn-sac": { code: "123456", name: "Test classification", gst: "GST18" },
  items: {
    name: "Roof tile",
    category: "Civil materials",
    unit: "NOS",
    hsn: "6810",
    gst: "GST18",
  },
};
test("six project registers enforce scope, validation, replay, edit, submit and both decisions", async () => {
  const get = await login("gopal.r"),
    no = await login("kiran.j"),
    manager = await login("lakshmi.v"),
    cfo = await login("suresh.b");
  const projectId = "LVR-A";
  for (const { key } of pages) {
    const url = "mdm/pages/" + key,
      record = url + "/record?id=",
      body = { projectId, fields: fields[key] };
    for (const p of [projectId, "NH44-B"]) {
      const list = await get(url + "?projectId=" + p);
      assert.ok(
        list.total > 0 &&
          list.rows.every((x) => x.projectId === p && x.name && x.state),
      );
      const row = await get(record + list.rows[0].id + "&projectId=" + p);
      assert.ok(row.fields && row.version);
    }
    for (const [path, method] of [
      [url, "GET"],
      [record + "x", "GET"],
      [url, "POST"],
      [url, "PUT"],
      [url + "/submit", "POST"],
    ])
      await no(path, method, method === "GET" ? undefined : body, 403);
    await get(url, "POST", { ...body, fields: {} }, 422);
    const id = crypto.randomUUID();
    const draft = await get(url, "POST", body, 200, id);
    if (key === "change-requests") assert.match(draft.code, /^MCR-\d{4}$/);
    assert.deepEqual(await get(url, "POST", body, 200, id), draft);
    const edit = await get(url, "PUT", draft);
    assert.equal(edit.version, 2);
    await get(url, "PUT", draft, 409);
    const submit = await get(url + "/submit", "POST", edit);
    if (key === "items") {
      const list = await get("mdm/pages/change-requests?filter=requests");
      assert.equal(list.total, 9);
      assert.ok(list.rows.some((r) => r.id === edit.id && r.page === "items"));
    }
    const approve = (as, task) =>
      as("workflow/tasks/" + task + "/act", "POST", { action: "approve" });
    await no(
      "workflow/tasks/" + submit.taskId + "/act",
      "POST",
      { action: "approve" },
      403,
    );
    const checked = await approve(manager, submit.taskId);
    const result = await approve(cfo, checked.taskId);
    assert.equal(result.status, "APPROVED");
    if (key === "items")
      assert.equal((await get(url + "?search=Roof")).rows[0].state, "Live");
  }
  const pm = await login("ramesh.p");
  await pm("mdm/pages/duplicates", "GET", undefined, 403);
  await pm("mdm/pages/items?projectId=NH44-B", "GET", undefined, 403);
  await pm("mdm/pages/items", "POST", { projectId, fields: fields.items }, 403);
  assert.equal(
    db.prepare("SELECT in_use FROM mdm_items WHERE code='ITM-00022'").get()
      .in_use,
    0,
  );
});
test("item and master revisions preserve the live record until final approval, then expose the comparison", async () => {
  const get = await login("gopal.r"),
    manager = await login("lakshmi.v"),
    cfo = await login("suresh.b"),
    no = await login("kiran.j");
  for (const [key, code] of [
    ["items", "CEM-00004"],
    ["uom", "NOS"],
  ]) {
    const url = "mdm/pages/" + key,
      list = url + "?projectId=LVR-A&sort=code&search=" + code;
    const live = (await get(list)).rows[0];
    const source = await get(url + "/record?id=" + live.id);
    const edit = {
      ...source,
      fields: { ...source.fields, name: "Revised " + source.name },
      reason: "Correct the catalogue spelling",
      reasonType: "CORRECTION",
    };
    const draft = await get(url, "PUT", edit);
    assert.equal(draft.history.length, 2);
    await get(url, "PUT", edit, 409);
    const submit = await get(url + "/submit", "POST", draft);
    const approve = (as, task) =>
      as("workflow/tasks/" + task + "/act", "POST", { action: "approve" });
    const checked = await approve(manager, submit.taskId);
    assert.ok((await get(list)).rows.some((r) => r.name === source.name));
    const final = await approve(cfo, checked.taskId);
    assert.equal(final.status, "APPROVED");
    const after = await get(url + "/record?id=" + draft.id);
    assert.equal(after.history[0].inForce, true);
    assert.equal(after.history[1].supersededBy, 1);
    const path =
      "core/revisions/compare?a=" +
      after.history[1].id +
      "&b=" +
      after.history[0].id;
    const diff = await get(path);
    assert.ok(JSON.stringify(diff.summary).includes(edit.fields.name));
    await no(path, "GET", undefined, 403);
    assert.equal((await get(list)).rows[0].name, edit.fields.name);
  }
});

test("the company flag blocks reads, writes and menu entries in a signed-in session", async () => {
  const get = await login("gopal.r");
  const set = db.prepare(
    "UPDATE core_feature_flags SET enabled=? WHERE company_id='CLS' AND flag='ff.mdm.p0603'",
  );
  try {
    assert.equal(set.run(0).changes, 1);
    await get("mdm/home", "GET", undefined, 404);
    await get("mdm/pages/items", "GET", undefined, 404);
    await get(
      "mdm/pages/items",
      "POST",
      { projectId: "LVR-A", fields: fields.items },
      404,
    );
    const menu = await get("ui/navigation");
    assert.ok(
      !menu.paths.includes("/mdm/home") && !menu.paths.includes("/admin/items"),
    );
  } finally {
    set.run(1);
  }
});
