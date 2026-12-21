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
    ["items", "ITM-00024"],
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

test("project catalogues require permission, preserve legacy codes and publish through two reviews", async () => {
  const get = await login("gopal.r"),
    no = await login("kiran.j"),
    mgr = await login("lakshmi.v"),
    cfo = await login("suresh.b");
  const projectId = "LVR-A";
  const steward = db
    .prepare("SELECT id FROM iam_users WHERE login='padma.l'")
    .get().id;
  for (const [key, fields] of Object.entries({
    categories: {
      code: "TST",
      name: "Test material",
      category: "Civil materials",
      steward,
      unit: "KG",
      template: "Mass|KG||required",
    },
    rates: {
      code: "TEST",
      name: "Copper",
      price: "14.25",
      unit: "KG",
      effective: "2027-01-01",
      source: "Quotation",
    },
    migration: {
      code: "OLD-90002",
      name: "Old bolt",
      unit: "NOS",
      category: "Plant spares",
      source: "Stores",
    },
    partners: {
      code: "NEWCO",
      name: "Test supplier",
      city: "Hyderabad",
      kind: "Supplier",
    },
    approvals: {
      partner: "NEWCO",
      bank: "Demo Bank",
      lastFour: "4321",
      reason: "Verify branch change",
    },
  })) {
    const url = "mdm/pages/" + key,
      record = url + "/record?id=",
      body = { projectId, fields };
    for (const p of [projectId, "NH44-B"]) {
      const list = await get(url + "?projectId=" + p);
      assert.ok(
        list.total &&
          list.rows.every((x) => x.projectId === p && x.name && x.code),
      );
      const r = await get(record + list.rows[0].id + "&projectId=" + p);
      assert.ok(r.fields && r.version);
      await get(
        record +
          r.id +
          "&projectId=" +
          (p === projectId ? "NH44-B" : projectId),
        "GET",
        undefined,
        404,
      );
    }
    for (const [path, method] of [
      [url, "GET"],
      [record + "bad", "GET"],
      [url, "POST"],
      [url, "PUT"],
      [url + "/submit", "POST"],
    ])
      await no(path, method, method === "GET" ? undefined : body, 403);
    await get(url, "POST", { projectId, fields: {} }, 422);
    const token = crypto.randomUUID(),
      draft = await get(url, "POST", body, 200, token);
    assert.deepEqual(await get(url, "POST", body, 200, token), draft);
    const edit = await get(url, "PUT", draft);
    await get(url, "PUT", draft, 409);
    const submit = await get(url + "/submit", "POST", edit);
    if (key === "partners")
      assert.ok(
        (await get("mdm/pages/approvals")).rows.some((x) => x.id === edit.id),
      );
    const first = await mgr(
      "workflow/tasks/" + submit.taskId + "/act",
      "POST",
      { action: "approve" },
    );
    if (key === "migration")
      assert.equal((await get("mdm/pages/items?search=OLD-90002")).total, 0);
    const last = await cfo("workflow/tasks/" + first.taskId + "/act", "POST", {
      action: "approve",
    });
    assert.equal(last.status, "APPROVED");
    assert.equal((await get(record + edit.id)).state, "APPROVED");
  }
  assert.equal(
    (await get("mdm/pages/items?search=OLD-90002")).rows[0].code,
    "OLD-90002",
  );
  assert.equal(
    db.prepare("SELECT rate_paise FROM mdm_catalog WHERE code='TEST'").get()
      .rate_paise,
    1425,
  );
  const partner = (await get("mdm/pages/partners?search=NEWCO")).rows[0];
  assert.equal(
    (await get("mdm/pages/partners/record?id=" + partner.id)).bankChanges[0]
      .lastFour,
    "4321",
  );
});

test("item check, non-reserving preview, category steward, template, photo and approval-only issue", async () => {
  const get = await login("gopal.r"),
    no = await login("kiran.j"),
    pm = await login("ramesh.p"),
    steward = await login("padma.l");
  const url = "mdm/items",
    projectId = "LVR-A";
  const categoryId = (
    await get("mdm/pages/items?projectId=LVR-A")
  ).categories.find((c) => c.code === "CEM").id;
  const path = url + "/next-code?categoryId=" + categoryId;
  const b = {
    projectId,
    categoryId,
    name: "Cement OPC 53 50kg",
    itemType: "Material",
    unit: "KG",
    hsn: "2523",
    gst: "GST18",
    brands: "Demo",
    attributes: {
      Grade: { value: "53", unit: "" },
      "Pack size": { value: "50", unit: "KG" },
    },
    reason: "New supplier specification",
    reorderLevel: "1.025",
  };
  await no(path, "GET", undefined, 403);
  await get(url + "/next-code", "GET", undefined, 422);
  for (const suffix of ["", "/check"]) {
    await no(url + suffix, "POST", b, 403);
    await pm(url + suffix, "POST", { ...b, projectId: "NH44-B" }, 403);
  }
  const before = await get(path);
  assert.equal(before.next, "CEM-00020");
  assert.equal(before.reserved, false);
  const start = performance.now();
  const check = await get(url + "/check", "POST", b);
  const elapsed = performance.now() - start;
  console.log("Duplicate check ms", Math.round(elapsed));
  assert.ok(elapsed < 600);
  assert.equal(check.matches[0].name, "OPC 53 Grade Cement 50 kg");
  assert.deepEqual(check.errors, {});
  await get(url, "POST", b, 409);
  for (const attributes of [
    {},
    { ...b.attributes, Grade: { value: "80", unit: "" } },
    { ...b.attributes, "Pack size": { value: "50", unit: "NOS" } },
  ])
    await get(url, "POST", { ...b, attributes }, 422);
  await get(
    url,
    "POST",
    { ...b, conversions: [{ unit: "KG", factor: "1" }] },
    422,
  );
  const { files } = await import("../src/server/modules/core/files/service.js");
  const { actor, deps } = await import("./helpers/catchup.js");
  const sharp = (await import("sharp")).default;
  const image = await sharp({
    create: { width: 48, height: 48, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const upload = await files(deps).upload(
    actor("gopal.r"),
    { projectId, name: "cement.png", mime: "image/png", purpose: "OTHER" },
    image,
    crypto.randomUUID(),
  );
  const body = { ...b, photoId: upload.id, acknowledgeDuplicates: true };
  const token = crypto.randomUUID(),
    result = await get(url, "POST", body, 200, token);
  assert.deepEqual(await get(url, "POST", body, 200, token), result);
  assert.equal(result.status, "SUBMITTED");
  assert.equal(result.code, null);
  assert.equal(result.steward, "Padma L");
  assert.equal((await get(path)).next, before.next);
  assert.equal(
    db
      .prepare("SELECT kind FROM core_record_files WHERE entity_id=?")
      .get(result.id).kind,
    "ITEM_PHOTO",
  );
  const recordFiles =
    "core/record-files?entityType=mdm_change&entityId=" + result.id;
  assert.equal((await steward(recordFiles))[0].kind, "ITEM_PHOTO");
  await no(recordFiles, "GET", undefined, 403);
  const act = "workflow/tasks/" + result.taskId + "/act";
  await get(act, "POST", { action: "approve" }, 403);
  await (
    await login("lakshmi.v")
  )(act, "POST", { action: "approve" }, 403);
  const approved = await steward(act, "POST", { action: "approve" });
  assert.equal(approved.status, "APPROVED");
  const item = await get("mdm/pages/items/record?id=" + result.id);
  assert.equal(item.code, before.next);
  assert.equal(item.step, 4);
  const itemId = db
    .prepare("SELECT item_id FROM mdm_item_specs WHERE id=?")
    .get(result.id).item_id;
  const card = {
    reportKey: "item-card",
    projectId: "LVR-A",
    period: "2026-12",
    fileName: "item-card-2026-12-20-LVR-A.pdf",
    filters: { itemId },
    rowCount: 1,
    docType: "MDM_CHANGE",
    docId: result.id,
  };
  const print = await get("core/report-signoffs", "POST", card);
  assert.equal(print.signOff[1].name, "Padma L");
  await get("core/report-signoffs", "POST", { ...card, docId: "unknown" }, 403);
  assert.equal((await get(path)).next, "CEM-00021");
  assert.equal(
    db
      .prepare("SELECT reorder_level_milli FROM mdm_item_specs WHERE id=?")
      .get(result.id).reorder_level_milli,
    1025,
  );
  const other = await get(url + "/check", "POST", {
    ...b,
    name: "Another label",
  });
  assert.equal(other.matches[0].reason, "Same specification");
});

test("legacy imports advance the shared series and a returned request reuses its history without consuming a code", async () => {
  const get = await login("gopal.r"),
    requester = await login("ramesh.p"),
    review = await login("padma.l"),
    projectId = "LVR-A";
  const migration = "mdm/pages/migration";
  const draft = await get(migration, "POST", {
    projectId,
    fields: {
      code: "CEM-00035",
      name: "Legacy cement",
      category: "Civil materials",
      unit: "KG",
      source: "Historic register",
    },
  });
  const submit = await get(migration + "/submit", "POST", draft);
  const approve = async (loginName, id) =>
    (await login(loginName))("workflow/tasks/" + id + "/act", "POST", {
      action: "approve",
    });
  const manager = await approve("lakshmi.v", submit.taskId);
  await approve("suresh.b", manager.taskId);
  const categoryId = (await requester("mdm/pages/items")).categories.find(
    (c) => c.code === "CEM",
  ).id;
  const preview = "mdm/items/next-code?categoryId=" + categoryId;
  assert.equal((await requester(preview)).next, "CEM-00036");
  const body = {
    projectId,
    categoryId,
    name: "Rapid cement",
    itemType: "Material",
    unit: "KG",
    attributes: {
      Grade: { value: "43", unit: "" },
      "Pack size": { value: "25", unit: "KG" },
    },
    reason: "Earlier delivery",
  };
  const first = await requester("mdm/items", "POST", body);
  await review("workflow/tasks/" + first.taskId + "/act", "POST", {
    action: "return",
    comment: "Please clarify the need",
  });
  const row = await requester("mdm/pages/items/record?id=" + first.id);
  assert.equal(row.state, "RETURNED");
  assert.ok(row.editable);
  const resubmit = await requester("mdm/items", "POST", {
    ...body,
    id: first.id,
    version: row.version,
    reason: "Faster curing required for bridge repairs",
  });
  assert.equal(resubmit.requestNo, first.requestNo);
  assert.equal((await requester(preview)).next, "CEM-00036");
  const done = await approve("padma.l", resubmit.taskId);
  assert.equal(done.cycle, 2);
  const final = await get("mdm/pages/items/record?id=" + first.id);
  assert.equal(final.code, "CEM-00036");
  assert.equal(final.history[0].revNo, 0);
  assert.equal((await requester(preview)).next, "CEM-00037");
});
