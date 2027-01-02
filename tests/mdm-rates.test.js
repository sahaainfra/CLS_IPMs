import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
const root = "mdm/rate-analyses",
  books = "mdm/sor/books",
  p = "LVR-A",
  q = "?projectId=" + p;
test("Scoped analyses, four-group costs, record, filters and rate gates", async () => {
  const get = await login("lakshmi.k"),
    denied = await login("kiran.j"),
    pm = await login("ramesh.p");
  const list = await get(root + q);
  // The analysis of extra item EI-04 (ERP-137) is the fourth.
  assert.equal(list.rows.length, 4);
  const row = list.rows.find((r) => r.code === "RA-0231");
  assert.equal(row.status, "Released");
  assert.equal(row.newerVersionReleased, false);
  assert.deepEqual(
    [row.directPaise, row.addOnsPaise, row.unitRatePaise],
    [583470, 93355, 676825],
  );
  assert.equal(row.shares.length, 4);
  assert.equal((await get(root + "/" + row.id + q)).record.resources.length, 6);
  assert.equal(
    (await get(root + q + "&scope=Variation&status=SUBMITTED")).rows.length,
    1,
  );
  assert.equal(
    (await get(root + "?projectId=NH44-B&status=Draft")).rows[0].code,
    "RA-0244",
  );
  assert.equal((await get(root + "?projectId=all")).rows.length, 8);
  await get(root + q + "&status=unknown", "GET", undefined, 422);
  await get(root + q + "&scope=unknown", "GET", undefined, 422);
  await get(root + "/" + row.id + "?projectId=NH44-B", "GET", undefined, 404);
  await pm(root + "?projectId=NH44-B", "GET", undefined, 403);
  const hidden = (await pm(root + "/" + row.id + q)).record;
  assert.equal(hidden.directPaise, undefined);
  assert.equal(hidden.resources[0].amountPaise, undefined);
  const book = (await get(books + q)).rows[0];
  for (const url of [
    root,
    root + "/" + row.id,
    books,
    books + "/" + book.id + "/items",
    "mdm/pages/rates",
  ])
    await denied(url + q, "GET", undefined, 403);
  for (const url of [books, root + "/impact"])
    await denied(url, "POST", { projectId: p }, 403);
  assert.equal((await get(root + q + "&first=1")).record.id, row.id);
  db.exec("SAVEPOINT rates");
  try {
    db.prepare(
      "UPDATE est_documents SET source_code='RA-0231' WHERE source_code='RA-0002' AND project_id='LVR-A'",
    ).run();
    const superseded = (await get(root + "/" + row.id + q)).record;
    assert.equal(superseded.newerVersionReleased, true);
    assert.equal(superseded.status, "Superseded");
    db.prepare(
      "UPDATE mdm_catalog SET rate_paise=rate_paise+1 WHERE page='rates' AND code='MASON'",
    ).run();
    assert.equal(
      (await get(root + q + "&status=Out%20of%20date")).rows.length,
      3,
    );
    db.prepare(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.mdm.p0606' AND target='CLS'",
    ).run();
    for (const path of [root, books])
      await get(path + q, "GET", undefined, 404);
    const nav = await get("ui/navigation");
    assert.ok(!nav.paths.includes("/admin/rate-analyses"));
    assert.ok(nav.paths.includes("/admin/rate-library"));
  } finally {
    db.exec("ROLLBACK TO rates;RELEASE rates");
  }
});
test("Impact isolates an input price, includes wastage, markups and open estimates, and leaves source prices unchanged", async () => {
  const get = await login("lakshmi.k"),
    pm = await login("ramesh.p");
  const list = await get(root + q),
    item = list.items.find((i) => i.name.includes("M30"));
  const b = {
    item: item.id,
    newRatePaise: 496000,
    date: "2026-12-22",
    projectId: p,
  };
  const path = root + "/impact";
  const data = await get(path, "POST", b);
  assert.equal(data.rows.length, 1);
  const r = data.rows[0];
  assert.equal(r.oldUnitPaise, 676825);
  assert.equal(r.newUnitPaise, Math.round((583470 + 10200) * 1.16));
  assert.equal(r.differencePaise, 11832);
  assert.equal(r.direction, "Up");
  assert.equal(data.estimates.length, 1);
  assert.equal(data.estimates[0].code, "EST-0012");
  // 14% BOQ markup on direct cost. The analysis add-ons are excluded.
  const delta = (676784 - 665156) * 18640;
  assert.equal(data.totalChangePaise, delta);
  assert.equal((await pm(path, "POST", b)).estimates, undefined);
  const lower = await get(path, "POST", {
    ...b,
    item: "MASON",
    newRatePaise: 92500,
  });
  assert.equal(lower.rows.length, 3);
  assert.ok(lower.rows.every((i) => i.percent < 0 && i.direction === "Down"));
  const ex = await get(path, "POST", {
    ...b,
    projectId: "NH44-B",
    item: "EX-4",
    newRatePaise: 190000,
  });
  assert.equal(ex.rows.length, 3);
  assert.deepEqual(
    ex.estimates.map((e) => [e.code, e.count, e.differencePaise]),
    [
      ["EST-0014", 1, 6000],
      ["EST-0015", 6, 36000],
    ],
  );
  assert.equal(ex.totalChangePaise, 42000);
  for (const changes of [
    { item: "bad" },
    { date: "2025-02-29" },
    { date: "2025-01-01" },
    { newRatePaise: -1 },
    { newRatePaise: 1.1 },
    { projectId: "all" },
  ])
    await get(path, "POST", { ...b, ...changes }, 422);
  await pm(path, "POST", { ...b, projectId: "NH44-B" }, 403);
  assert.deepEqual(await get(root + q), list);
});
test("Book search, edition validation, safe retries and independent approval", async () => {
  const get = await login("lakshmi.k"),
    pm = await login("ramesh.p");
  const data = await get(books + q);
  assert.equal(data.rows.length, 3);
  assert.equal((await get(books + "?projectId=NH44-B")).rows.length, 3);
  const book = data.rows[0];
  const path = books + "/" + book.id + "/items";
  const items = (await get(path + q)).rows;
  assert.equal(items.length, book.itemCount);
  assert.equal((await get(path + q + "&search=concrete")).rows.length, 1);
  await get(path + "?projectId=NH44-B", "GET", undefined, 404);
  const b = {
    ...book,
    projectId: p,
    year_label: "2027",
    effective_from: "2027-04-01",
    effective_to: null,
    items,
  };
  await pm(books, "POST", b, 403);
  await get(books, "POST", { ...b, items: [...items, ...items] }, 422);
  await get(books, "POST", { ...b, effective_to: "2026-03-01" }, 422);
  const result = await get(books, "POST", b, 200, "edition");
  assert.deepEqual(await get(books, "POST", b, 200, "edition"), result);
  await get(books, "POST", b, 409);
  db.exec("SAVEPOINT disableEditions");
  try {
    db.prepare(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.mdm.p0606' AND target='CLS'",
    ).run();
    await get(books, "POST", b, 404, "edition");
  } finally {
    db.exec("ROLLBACK TO disableEditions;RELEASE disableEditions");
  }
  const read = async () =>
    (await get(books + "/" + result.id + "/items" + q)).book.state;
  assert.equal(await read(), "SUBMITTED");
  for (const loginId of ["anil.m", "mahesh.r"]) {
    const approver = await login(loginId);
    const task = await approver(
      "workflow/protocol?docType=MDM_SOR&docId=" + result.id,
    );
    await approver("workflow/tasks/" + task.taskId + "/act", "POST", {
      action: "approve",
    });
  }
  assert.equal(await read(), "APPROVED");
});
