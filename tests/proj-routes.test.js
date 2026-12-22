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
    if (key !== "changes")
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
test("BOQ import validates decimal text, maps only the maker's draft and reports approved and current values separately", async () => {
  const maker = await login("lakshmi.k"),
    reader = await login("sravani.t"),
    deny = await login("swathi.g");
  const path = "proj/boq-import",
    mappings = "proj/boq-mapping";
  const { wbs, sites } = (await maker(path + q)).projects[0];
  const p = {
    projectId,
    title: "Floor release",
    due: "2027-01-01",
    description: "Contract drawing",
    cells: [
      [wbs.find((w) => w.title === "Tower A").reference, "m", "7.125", "21.50"],
    ],
  };
  for (const k of ["version", "boq-import", "boq-mapping"]) {
    await deny("proj/" + k, "POST", p, 403);
    await reader("proj/" + k, "POST", p, 403);
    await maker("proj/" + k, "POST", { projectId }, 422);
  }
  const invalid = {
    ...p,
    cells: [
      ...p.cells,
      ...p.cells,
      ["outside", "m", "1", "1"],
      [wbs.find((w) => w.title === "Tower B").title, "lot", "2", "1.003"],
    ],
  };
  const preview = await maker(path, "POST", { ...invalid, preview: true });
  assert.deepEqual(
    preview.preview.map((r) => r.problem),
    ["", "Duplicate WBS", "Unknown WBS", "Check unit, quantity and rate"],
  );
  await maker(path, "POST", invalid, 422);
  const saved = await maker(path, "POST", p, 200, "import-115");
  assert.deepEqual(await maker(path, "POST", p, 200, "import-115"), saved);
  const query = q + "&id=" + saved.id;
  const initial = (await maker(mappings + query)).rows[0];
  assert.equal(initial.amountPaise, 15319);
  const b = {
    projectId,
    id: initial.id,
    version: initial.version,
    mapping: [
      {
        lineId: initial.lines[0].id,
        wbsId: wbs.find((w) => w.title === "Tower B").id,
        siteId: sites[0].id,
      },
    ],
  };
  const other = (await maker(path + "?projectId=NH44-B")).projects[0].sites[0];
  await maker(
    mappings,
    "POST",
    { ...b, mapping: [{ ...b.mapping[0], siteId: other.id }] },
    422,
  );
  await maker(mappings, "POST", b);
  await maker(mappings, "POST", b, 409);
  const [line] = (await reader("proj/version" + query)).rows[0].lines;
  assert.deepEqual(
    [line.siteId, line.drawing, line.quantityMilli, line.ratePaise],
    [sites[0].id, "LVR-TB-11", 7125, 2150],
  );
  const [summary] = (await reader("proj/boq-reports" + query)).summaries;
  assert.equal(summary.mapped, 1);
  for (const format of ["pdf", "xlsx"]) {
    const request = {
      reportKey: "proj-boq",
      projectId,
      period: "2026-12-22",
      fileName: "proj-boq-2026-12-22-LVR-A." + format,
      filters: "Draft · Location",
      rowCount: 2,
    };
    const url = "core/report-signoffs";
    await deny(url, "POST", request, 403);
    const result = await maker(url, "POST", request);
    assert.equal(result.signOff.length, 3);
    assert.equal(result.fileName, request.fileName);
  }
  assert.equal(summary.groups[0].amountPaise, initial.amountPaise);
  const approved = (await maker(mappings + q)).rows.find(
    (r) => r.state === "APPROVED",
  );
  await maker(
    mappings,
    "POST",
    {
      ...b,
      id: approved.id,
      version: approved.version,
      mapping: approved.lines.map((l) => ({
        lineId: l.id,
        wbsId: l.wbsId,
        siteId: sites[0].id,
      })),
    },
    409,
  );
});
test("Meeting minutes, contacts and assigned actions enforce approval, owner scope, completion and replay", async () => {
  const get = await login("sravani.t"),
    pm = await login("ramesh.p"),
    pd = await login("mahesh.r"),
    deny = await login("swathi.g");
  const meeting = (await get("proj/meetings" + q)).rows[0];
  const risk = await get("proj/risk-dashboard" + q);
  assert.ok(risk.metrics.some(([k, n]) => k === "Opportunities" && n === 1));
  assert.ok(risk.rows.some((r) => r.score === 12));
  const bridge = await get("proj/risks?projectId=NH44-B");
  assert.equal(bridge.rows.find((r) => r.reference === "R-04").score, null);
  const opportunity = risk.rows.find((r) => r.type === "Opportunity");
  const closeRisk = {
    projectId,
    id: opportunity.id,
    version: opportunity.version,
    action: "complete",
    comment: "Reuse agreed",
  };
  await get("proj/risk", "POST", closeRisk, 403);
  await pm("proj/risk", "POST", closeRisk);
  await pm("proj/risk", "POST", closeRisk, 409);
  const closed = (await get("proj/risk" + q + "&id=" + opportunity.id)).rows[0];
  assert.equal(closed.status, "Done");
  assert.equal(closed.score, 12);
  assert.equal(closed.outcome, closeRisk.comment);
  assert.equal(meeting.items.length, 1);
  const b = {
    projectId,
    title: "Follow up review",
    description: "Minutes of site meeting",
    due: "2027-01-04",
    ownerId: "CLS:kiran.j",
    category: "Planning",
  };
  for (const [page, extra] of Object.entries({
    team: {},
    stakeholders: { organisation: "CLS", contact: "site@example.org" },
    meeting: { minutes: "Inspect slab", attendees: "Kiran", venue: "Office" },
    "action-tracker": { sourceId: meeting.id },
    risk: {
      type: "Risk",
      likelihood: 3,
      impact: 4,
      response: "Check shop drawings",
    },
  })) {
    const path = "proj/" + page,
      body = { ...b, ...extra };
    await deny(path, "POST", body, 403);
    await pm(path, "POST", body, 403);
    await get(path, "POST", { projectId }, 422);
    const { id } = await get(path, "POST", body, 200, "coord-" + page);
    assert.equal((await get(path, "POST", body, 200, "coord-" + page)).id, id);
    const row = (await get(path + q + "&id=" + id)).rows[0];
    assert.equal(row.ownerId, b.ownerId);
    await get(path, "POST", {
      ...body,
      id,
      version: row.version,
      description: "Changed",
    });
    if (page === "meeting") {
      await get("proj/action-tracker", "POST", { ...b, sourceId: id }, 422);
      for (const [person, action] of [
        [get, "submit"],
        [pm, "return"],
        [get, "submit"],
        [pm, "approve"],
        [pd, "approve"],
      ]) {
        const fresh = (await get(path + q + "&id=" + id)).rows[0];
        await person(path, "POST", {
          id,
          projectId,
          version: fresh.version,
          action,
          comment: "Checked the minutes",
        });
      }
      assert.equal(
        (await get(path + q + "&id=" + id)).rows[0].state,
        "APPROVED",
      );
    }
  }
  await get("proj/risk", "POST", { ...b, likelihood: 6 }, 422);
  await get("proj/team", "POST", { ...b, ownerId: "CLS:venkat.s" }, 422);
  const path = "proj/action-tracker",
    id = meeting.items[0].id;
  const item = (await get(path + q + "&id=" + id)).rows[0];
  const done = {
    projectId,
    id,
    version: item.version,
    action: "complete",
    comment: "Issued to vendor",
  };
  await pm(path, "POST", done, 403);
  await get(path, "POST", done);
  await get(path, "POST", done, 409);
  assert.equal((await get(path + q + "&id=" + id)).rows[0].status, "Done");
  assert.ok(
    db.prepare("SELECT completed_at FROM ui_work_items WHERE id=?").get(id)
      .completed_at,
  );
  db.exec("SAVEPOINT features");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag IN ('ff.proj.coordination','ff.proj.boq') AND scope='company'",
    );
    await get("proj/team", "GET", undefined, 404);
    await get("proj/boq-reports", "GET", undefined, 404);
    assert.ok(!(await get("ui/navigation")).paths.includes("/proj/meetings"));
  } finally {
    db.exec("ROLLBACK TO features; RELEASE features");
  }
});
test("Field boards and settings use approved site layers and role-scoped issue records", async () => {
  const get = await login("sravani.t"),
    deny = await login("kiran.j");
  for (const path of ["map", "strip-chart", "project-360", "portfolio"]) {
    const data = await get("proj/" + path + q);
    const [row] = data.rows;
    assert.equal(row.issues[0].title, "Tower B lift opening");
    assert.equal(row.layers.length, 2);
    for (const layer of row.layers) {
      const site = row.sites.find((s) => s.id === layer.siteId);
      assert.equal(site.pin.radius_m, 250);
    }
    assert.equal(row.report.done, 62);
  }
  for (const path of ["issue", "gis-config"]) {
    const b = {
      projectId,
      title: "Inspection",
      description: "Walk down",
      due: "2026-12-23",
      ownerId: "CLS:ramesh.p",
      siteId: (await get("proj/locations" + q)).rows[0].id,
      fromM: 20,
      toM: 55,
      percent: 20,
      visible: true,
    };
    await deny("proj/" + path, "POST", b, 403);
    const r = await get("proj/" + path, "POST", b, 200, path);
    assert.deepEqual(await get("proj/" + path, "POST", b, 200, path), r);
    assert.equal(
      (await get("proj/" + path + q + "&id=" + r.id)).rows[0].state,
      "DRAFT",
    );
  }
  await get(
    "proj/gis-config",
    "POST",
    {
      title: "Test",
      description: "Check",
      due: "2027-01-01",
      projectId,
      percent: 120,
    },
    422,
  );
});
test("Setup API validates milestone, contract imports and baseline ownership", async () => {
  const get = await login("sravani.t"),
    est = await login("lakshmi.k"),
    deny = await login("kiran.j");
  const path = "proj/projects/LVR-A/milestones";
  const m = await get(path, "POST", {
    code: "M-68",
    name: "Site visit",
    planned: "2026-01-15",
    contractual: true,
    paymentLinked: false,
  });
  assert.equal(m.code, "M-68");
  await deny(path + "/M-68", "PATCH", { actual: "2026-01-16" }, 403);
  assert.equal(
    (await get(path + "/M-68", "PATCH", { actual: "2026-01-16" })).actual,
    "2026-01-16",
  );
  const b = {
    projectId,
    vtype: "CONTRACT",
    commit: true,
    cells: [["LVR-A.03.004", "m³", "1.25", "20"]],
  };
  await deny("proj/versions/import", "POST", b, 403);
  const version = await est("proj/versions/import", "POST", b);
  assert.equal(
    (await est("proj/version" + q + "&id=" + version.id)).rows[0].amountPaise,
    2500,
  );
  await deny("proj/baseline-packs", "POST", { projectId, clauses: [] }, 403);
  await get("proj/baseline-packs", "POST", { projectId, clauses: [] }, 422);
});
