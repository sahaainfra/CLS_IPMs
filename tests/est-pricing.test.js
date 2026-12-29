import { inWords } from "../src/shared/rupees.js";
import test from "node:test";
import assert from "node:assert/strict";
import { login, db } from "./helpers/catchup.js";
import { wbsRefFor } from "../src/client/modules/est/wbsRef.js";
import { sourceOf, ageWord } from "../src/client/platform/rates/rateSources.js";
import { lookup } from "../src/server/modules/est/sources.js";
const p = "LVR-A",
  q = "?projectId=" + p;
test("Source ages, location priority, temporary, sub-item and duplicate codes", () => {
  assert.equal(
    inWords(174460000000),
    "One hundred seventy-four crore forty-six lakh rupees",
  );
  for (const [sourceKind, kind] of Object.entries({
    MACHINERY: "machine",
    PLANT: "plant",
    WAGE: "labour",
    MARKET: "material",
    OTHER: "other",
  }))
    assert.equal(sourceOf({ sourceKind }).kind, kind);
  assert.equal(ageWord(91), "Older than 90 days");
  const rows = ["CENTRAL", "CITY", "STATE", "PROJECT"].map((level) => ({
    level,
    projectId: p,
    stateCode: "TS",
    cityCode: "HYD",
    code: "A",
    effective: "2026-01-01",
  }));
  for (const [projectId, cityCode, stateCode, level] of [
    [p, "HYD", "TS", "PROJECT"],
    ["X", "HYD", "TS", "CITY"],
    ["X", "A", "TS", "STATE"],
    ["X", "A", "AP", "CENTRAL"],
  ])
    assert.equal(
      lookup(rows, {
        projectId,
        cityCode,
        stateCode,
        itemId: "A",
        date: "2026-11-01",
      }).level,
      level,
    );
  const row = { code: "03.04", section: "03", estimateNumber: "EST-0020" };
  assert.equal(wbsRefFor(null, row).word, "Temporary");
  assert.equal(wbsRefFor(p, { ...row, duplicate: true }).code, null);
  for (const code of ["03.04a", "03.04.1"])
    assert.equal(wbsRefFor(p, { ...row, code }).code, "LVR-A.03.004.01");
});
test("Current machine, concrete, GST and server grouping, immutable amendment and new submission", async () => {
  const get = await login("lakshmi.k");
  const { rows } = await get("est/rate-sources?date=2026-12-22");
  const ex = rows.find((r) => r.code === "EX-4");
  assert.equal(ex.current, 196000);
  assert.ok(ex.changed);
  assert.equal(ex.ratePaise, 184000);
  const lookup = await get(
    "est/resource-rates/lookup" + q + "&itemId=CURING&date=2026-12-01",
  );
  assert.equal(lookup.gross, 21240);
  assert.equal(lookup.local.total, lookup.interstate.total);
  const id = (await get("mdm/rate-analyses" + q)).rows.find(
    (x) => x.code === "RA-0231",
  ).id;
  const path = "mdm/rate-analyses/" + id;
  const a = await get(path + "/builder" + q);
  assert.equal(a.direct, 583470);
  assert.equal(a.unit, 676825);
  assert.equal(a.parts.find((x) => x.type === "PLANT_CONCRETE").amount, 495720);
  const body = { ...a, projectId: p, unit: a.unitName, gstTreatment: "LOAD" };
  assert.equal((await get(path + "/recalculate", "POST", body)).direct, 584280);
  await get(path, "PUT", body, 403);
  const b = await get(path + "/amend", "POST", body);
  const draft = "mdm/rate-analyses/" + b.id;
  await get(draft + "/submit", "POST", { projectId: p, version: 1 });
  assert.equal((await get(draft + "/builder" + q)).state, "SUBMITTED");
  const m = { projectId: "NH44-B", date: "2026-12-22" };
  await get("est/resource-rates/" + ex.id, "PUT", m);
  assert.equal(
    (
      await get(
        "est/resource-rates/lookup?projectId=NH44-B&date=2026-12-22&itemId=EX-4",
      )
    ).ratePaise,
    196000,
  );
});
test("Draft v4, 1200 row atomic check and import, WBS survives renumbering, direct cost pricing", async () => {
  const get = await login("lakshmi.k"),
    base = "est/estimates/";
  const old = (await get("est/estimates" + q)).rows.find(
    (x) => x.code === "EST-0012",
  );
  const { id } = await get(base + old.id + "/version", "POST", {
    projectId: p,
    type: "Tender",
  });
  assert.equal(
    JSON.parse(
      db.prepare("SELECT settings FROM est_documents WHERE id=?").get(id)
        .settings,
    ).type,
    "Tender",
  );
  const url = base + id + "/";
  const body = {
    projectId: p,
    version: 2,
    replace: true,
    rows: Array.from({ length: 1200 }, (_, i) => ({
      code: i ? "A-" + i : "03.04",
      title: "RCC slabs",
      unit: "m³",
      section: "03",
      quantity: 1000,
      rate: 710000,
    })),
  };
  assert.equal(
    (await get(url + "boq", "POST", { ...body, commit: false })).count,
    1200,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM est_items i JOIN est_sections e ON e.id=i.section_id WHERE e.estimate_id=?",
      )
      .get(id).n,
    412,
  );
  await get(url + "boq", "POST", { ...body, commit: true }, 200, "bulk");
  await get(url + "boq", "POST", { ...body, commit: true }, 200, "bulk");
  const imported = (await get(url + "items" + q)).sections[0].items;
  assert.equal(new Set(imported.map((i) => i.wbs)).size, 1200);
  assert.ok(
    imported.every((i) => /^LVR-A[.]03[.][0-9]{3}([.][0-9]{2})?$/.test(i.wbs)),
  );
  const item = imported[0];
  const choices = await get(
    url + "items/suggest-analysis" + q + "&itemId=" + item.id,
  );
  const analysisId = choices.rows.find((x) => x.code === "RA-0231").id;
  await get(url + "items", "PUT", {
    projectId: p,
    version: 3,
    items: [
      {
        id: item.id,
        mode: "ANALYSIS",
        analysisId,
        markup: 14000,
        code: "03.99",
      },
    ],
  });
  const result = (await get(url + "unbalanced" + q)).sections[0].items[0];
  assert.equal(result.wbs, "LVR-A.03.004");
  assert.equal(result.rate, 665156);
  assert.equal(result.percent, -6.3);
});
test("Waterfall, role masking and review gate", async () => {
  const get = await login("lakshmi.k"),
    pm = await login("ramesh.p");
  for (const [projectId, code, cost, selling] of [
    [p, "EST-0012", 131400000000, 147850000000],
    ["NH44-B", "EST-0015", 76900000000, 85950000000],
  ]) {
    const r = (await get("est/estimates?projectId=" + projectId)).rows.find(
      (x) => x.code === code && x.revision === (projectId === p ? 3 : 2),
    );
    const path = "est/estimates/" + r.id + "/",
      url = path + "summary?projectId=" + projectId;
    const data = await get(url);
    assert.equal(data.cost, cost);
    assert.equal(data.selling, selling);
    assert.equal(data.cost + data.overhead + data.profit, selling);
    assert.equal(data.gst + selling, data.bid);
    assert.equal(data.target, 12000);
    assert.equal(
      (await get(path + "review?projectId=" + projectId)).items.length,
      5,
    );
    if (projectId === p) {
      const masked = await pm(url);
      assert.equal(masked.cost, undefined);
      assert.equal(masked.bid, data.bid);
      await pm(
        path + "bid-preview",
        "POST",
        { projectId, discount: 1000 },
        403,
      );
      assert.ok(
        (await get(path + "bid-preview", "POST", { projectId, discount: 1000 }))
          .margin < data.margin,
      );
    } else
      await get(
        path + "submit",
        "POST",
        { projectId, version: r.version },
        409,
      );
  }
});
test("Connected registers, permission checks, template preview, profile and draft costing", async () => {
  const get = await login("lakshmi.k"),
    pay = await login("swathi.g"),
    maker = await login("ravi.t"),
    director = await login("ravi.s"),
    pm = await login("ramesh.p");
  assert.ok((await director("mdm/resource-rates" + q)).rows.length);
  assert.ok(
    (
      await maker(
        "rmc/cost-report" + q + "&plantId=CLS:LVR-A:rmc:plants&month=2026-11",
      )
    ).rows.length,
  );
  assert.ok((await pay("hr/labour/wage-rates")).rows.length);
  await get("hr/labour/wage-rates", "GET", undefined, 403);
  await pm("est/resource-rates/unknown", "PUT", { projectId: p }, 403);
  await pm(
    "est/resource-rates/lookup" + q + "&itemId=CURING",
    "GET",
    undefined,
    403,
  );
  await pm(
    "mdm/rate-analyses/start",
    "POST",
    { projectId: p, template: "EARTHWORK" },
    403,
  );
  const count = () =>
    db.prepare("SELECT count(*) AS n FROM est_documents").get().n;
  const fresh = await get("mdm/rate-analyses/new/builder" + q);
  assert.equal(fresh.lines.length, 0);
  // The released profile OHP-01 v3 stands in place of the older company setting.
  assert.equal(fresh.profileVersion, 3);
  assert.equal(fresh.ohp.code, "OHP-01");
  const before = count(),
    start = await get("mdm/rate-analyses/start", "POST", {
      projectId: p,
      template: "EARTHWORK",
      region: "TS",
      day: "2026-12-01",
    });
  assert.equal(count(), before);
  assert.equal(start.profileVersion, 3);
  const body = {
    projectId: p,
    title: "Excavation",
    region: "TS",
    day: start.day,
    lines: start.lines,
    unit: "m³",
    basisMilli: 1000,
    workItem: "Earthwork",
    scope: "Project",
  };
  const draft = await get("mdm/rate-analyses", "POST", body, 200, "draft");
  assert.deepEqual(
    await get("mdm/rate-analyses", "POST", body, 200, "draft"),
    draft,
  );
  assert.equal(count(), before + 1);
  const estimate = await get("est/estimates", "POST", {
    projectId: p,
    title: "Risk allowance",
    region: "TS",
    due: "2030-01-01",
  });
  const path = "est/estimates/" + estimate.id + "/";
  await get(path + "indirects", "PUT", {
    projectId: p,
    version: 1,
    rows: [{ title: "Rent", months: 3, monthly: 20000 }],
  });
  await get(path + "risks", "PUT", {
    projectId: p,
    version: 2,
    rows: [
      { title: "Delay", probability: 50000, impact: 20000, owner: "Site" },
    ],
  });
  const data = await get(path + "summary" + q);
  assert.equal(data.site, 60000);
  assert.equal(data.contingency, 10000);
  await get(
    path + "risks",
    "PUT",
    {
      projectId: p,
      version: 3,
      rows: [
        { title: "Invalid", probability: 150000, impact: 1000, owner: "Site" },
      ],
    },
    422,
  );
});
test("Only an approved, in-scope Item Master work item can be linked to an imported BOQ row", async () => {
  const maker = await login("gopal.r");
  const reviewer = await login("padma.l");
  const engineer = await login("lakshmi.k");
  const categories = (await maker("mdm/pages/items" + q)).categories;
  const request = await maker("mdm/items", "POST", {
    projectId: p,
    categoryId: categories.find((x) => x.code === "BLK").id,
    name: "Lay partition blocks",
    unit: "NOS",
    itemType: "Work item",
    attributes: { Size: { value: "600 x 200 x 150", unit: "" } },
    reason: "Rate analysis for blockwork",
    acknowledgeDuplicates: true,
  });
  const masters = async (project) =>
    (await engineer("mdm/rate-analyses/new/builder?projectId=" + project))
      .masters;
  assert.ok(!(await masters(p)).some((m) => m.name === "Lay partition blocks"));
  await reviewer("workflow/tasks/" + request.taskId + "/act", "POST", {
    action: "approve",
  });
  const master = (await masters(p)).find(
    (m) => m.name === "Lay partition blocks",
  );
  assert.ok(master);
  assert.ok(!(await masters("NH44-B")).some((m) => m.id === master.id));
  const draft = await engineer("est/estimates", "POST", {
    projectId: p,
    title: "Blockwork",
    region: "TS",
    due: "2031-01-01",
  });
  const url = "est/estimates/" + draft.id + "/boq";
  const row = {
    title: master.name,
    code: "05.01",
    unit: "NOS",
    quantity: 3000,
  };
  const body = { version: 1, projectId: p };
  const invalid = await engineer(url, "POST", {
    ...body,
    commit: false,
    rows: [{ ...row, workItemId: "not-issued" }],
  });
  assert.equal(invalid.count, 0);
  await engineer(url, "POST", {
    ...body,
    commit: true,
    rows: [{ ...row, workItemId: master.id }],
  });
  const saved = db
    .prepare(
      "SELECT i.work_item_id FROM est_items i JOIN est_sections s ON i.section_id=s.id WHERE s.estimate_id=?",
    )
    .get(draft.id);
  assert.equal(saved.work_item_id, master.id);
});
