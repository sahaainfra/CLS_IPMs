import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { projectPages } from "../src/shared/projectPages.js";
const projectId = "LVR-A",
  q = "?projectId=" + projectId;
test("Scoped project pages require permission, validate references and show real rows", async () => {
  const get = await login("sravani.t"),
    deny = await login("swathi.g"),
    site = await login("kiran.j");
  const menu = (await get("ui/navigation")).paths;
  for (const { path, key } of projectPages) {
    assert.ok(menu.includes(path), path);
    const url = path.slice(1);
    await deny(url, "GET", undefined, 403);
    await site(url + "?projectId=NH44-B", "GET", undefined, 403);
    await get(url + "?projectId=!", "GET", undefined, 422);
    if (key === "home") continue;
    const data = await get(url),
      rows = key === "projects" ? data : data.rows;
    assert.ok(rows.length > 0 && rows.every((r) => r.id || r.code), url);
    if (!["changes", "risk-dashboard"].includes(key))
      assert.equal(
        new Set(rows.map((r) => r.projectId || r.code)).size,
        2,
        url,
      );
  }
  const compare = await get("proj/baseline-compare");
  assert.deepEqual(
    compare.rows.map((r) => r.variance),
    [50000000, -25000000],
  );
  const pack = (await get("proj/baseline-pack" + q)).rows[0];
  assert.equal(pack.amountPaise, 148000000000);
  assert.equal(pack.lines.length, 2);
  assert.equal(
    (await get("proj/work-package" + q)).rows[0].drawing,
    "LVR-TB-11",
  );
  await site("proj/baseline-packs", "GET", undefined, 403);
  await get("proj/wbs" + q + "&id=unknown", "GET", undefined, 404);
});
test("Every editor validates, rejects unauthorised writes and replays audited creates", async () => {
  const get = await login("sravani.t"),
    deny = await login("swathi.g"),
    est = await login("lakshmi.k");
  const { wbs, sites } = (await get("proj/wbs" + q)).projects[0];
  const common = {
    projectId,
    title: "Concrete release",
    description: "Check existing layout",
    due: "2027-01-20",
  };
  const body = {
    "baseline-pack": {
      sourceId: (await get("proj/baseline-pack" + q)).projects[0].sources[0].id,
    },
    "work-package": {
      quantityMilli: 1000,
      unit: "m³",
      wbsId: wbs[0].id,
      siteId: sites[0].id,
    },
    "from-award": { amountPaise: 51000000 },
    wizard: {
      planned: 75,
      billed: 62,
      done: 68,
      weightMilli: 2000,
      asOf: "2026-12-22",
    },
    versions: {
      lines: [
        { wbsId: wbs[0].id, quantityMilli: 2500, unit: "m", ratePaise: 501 },
      ],
    },
    wbs: { parentId: wbs[0].id, drawing: "DWG-47" },
    locations: {},
    milestones: {},
    changes: {},
    "risk-dashboard": {},
  };
  for (const [key, extra] of Object.entries(body)) {
    const url = "proj/" + key,
      post = key === "versions" ? est : get,
      params = { ...common, ...extra };
    await deny(url, "POST", params, 403);
    await post(url, "POST", { projectId }, 422);
    const r = await post(url, "POST", params, 200, key);
    assert.ok(r.id);
    assert.deepEqual(await post(url, "POST", params, 200, key), r);
    await post(url, "POST", { ...params, title: "Changed" }, 409, key);
    const row = (await post(url + q + "&id=" + r.id)).rows[0];
    assert.equal(row.title, common.title);
    const edit = {
      ...params,
      title: "Revised release",
      version: row.version,
      id: r.id,
    };
    await post(url, "POST", edit);
    await post(url, "POST", edit, 409);
    if (key === "wbs")
      await post(
        url,
        "POST",
        { ...edit, version: row.version + 1, parentId: r.id },
        422,
      );
  }
  const wrong = (await get("proj/wbs?projectId=NH44-B")).rows[0].id;
  await get(
    "proj/work-package",
    "POST",
    { ...common, ...body["work-package"], wbsId: wrong },
    422,
  );
  const p = {
    code: "NEW-Z",
    name: "Annex",
    client: "Client",
    place: "Hyderabad",
    work: "Annex",
    site: "Annex",
    store: "Depot",
    startDate: "2026-01-01",
    endDate: "2027-01-01",
    done: 0,
    valuePaise: 1000,
    wbs: ["Tower"],
  };
  await deny("proj/projects", "POST", p, 403);
  await get("proj/projects", "POST", { ...p, code: "!" }, 422);
  await get("proj/projects", "POST", p, 403);
  db.exec("SAVEPOINT company_create");
  try {
    db.exec(
      "UPDATE iam_assignments SET project_id=NULL WHERE user_id='CLS:sravani.t' AND project_id='LVR-A'",
    );
    const org = get;
    const r = await org("proj/projects", "POST", p, 200, "new-project");
    assert.equal(r.id, "CLS:NEW-Z");
    assert.deepEqual(
      await org("proj/projects", "POST", p, 200, "new-project"),
      r,
    );
  } finally {
    db.exec("ROLLBACK TO company_create; RELEASE company_create");
  }
});
test("Package submission, independent approval, return, resubmission and lock", async () => {
  const get = await login("sravani.t"),
    pm = await login("ramesh.p"),
    pd = await login("mahesh.r");
  const path = "proj/work-package",
    id = (await get(path + q)).rows.find((r) => r.reference === "WP-01").id;
  async function decide(user, action, status = 200) {
    const r = (await user(path + q + "&id=" + id)).rows[0];
    return user(
      path,
      "POST",
      {
        action,
        id,
        projectId,
        version: r.version,
        comment: "Check drawing and quantities",
      },
      status,
    );
  }
  assert.equal((await decide(get, "submit")).state, "SUBMITTED");
  await decide(get, "approve", 403);
  assert.equal((await decide(pm, "return")).state, "RETURNED");
  await decide(get, "submit");
  await decide(pm, "approve");
  assert.equal((await decide(pd, "approve")).state, "APPROVED");
  await decide(get, "submit", 409);
});
