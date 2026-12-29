import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, login } from "./helpers/catchup.js";
import {
  openDatabase,
  migrateDown,
  migrateUp,
} from "../src/server/platform/db/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { withBd } from "../src/server/modules/bd/index.js";
import {
  costingLines,
  hoSuggestion,
  pick,
  profile,
  profiles,
} from "../src/server/modules/bd/ohp.js";
import { chainsOf } from "../src/server/modules/bd/coverage.js";
import { createCompany } from "../src/server/modules/core/demo.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import {
  financePercent,
  onDirect,
  waterfall,
  withChanges,
} from "../src/server/modules/mdm/ohpMath.js";
import {
  releasedProfile,
  saveProfile,
  submitProfile,
} from "../src/server/modules/mdm/ohpProfiles.js";
import { store } from "../src/server/modules/updates/store.js";
const base = "bd/ohp/",
  project = "LVR-A";
const at = (day) =>
  withBd(
    withMdm({
      db,
      config: { mode: "test", demo: true },
      clock: () => Date.parse(day + "T10:00:00+05:30"),
    }),
  );
const deps = at("2026-12-20");
const one = (sql, ...args) => db.prepare(sql).get(...args);
const s = () => store(deps, actor("anil.m"));
const fails = (status, run) =>
  assert.throws(run, (e) => e.status === status || assert.fail(e.message));
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const decide = (d, who, id, body = { action: "approve" }) =>
  workflow(d).transition(
    actor(who),
    workflow(d).protocol(actor(who), {
      docType: "OH_PROFIT_PROFILE",
      docId: id,
    }).taskId,
    "act",
    body,
    crypto.randomUUID(),
  );
const release = (d, body) => {
  const { id } = saveProfile(d, actor("anil.m"), body);
  submitProfile(d, actor("anil.m"), id, crypto.randomUUID());
  decide(d, "suresh.b", id);
  decide(d, "ravi.s", id);
  return id;
};
// What a test writes is taken back.
const aside = (run) => {
  db.exec("SAVEPOINT aside");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO aside;RELEASE aside");
  }
};
const line = (kind, pctMilli, basis = "RUNNING", more = {}) => ({
  kind,
  pctMilli,
  basis,
  ...more,
});
const draft = (more = {}) => ({
  code: "OHP-09",
  name: "Electrical works",
  usedFor: "Electrical tenders",
  reason: "First electrical tenders",
  appliesTo: { discipline: "ELECTRICAL" },
  lines: [line("HEAD_OFFICE", 4000, "DIRECT"), line("PROFIT", 9000)],
  ...more,
});
const found = (q, d = deps) => {
  const { profile: p } = pick(d, actor("lakshmi.k"), q);
  return p && p.code + " v" + p.revision;
};

test("the demo: ₹100.00 of direct cost becomes ₹123.49, step by step", async () => {
  const get = await as("anil.m"),
    list = await get(base + "profiles");
  assert.deepEqual(
    list.rows.map((r) => [
      r.code,
      r.name,
      r.revision,
      r.status,
      r.effectiveFrom,
      r.onDirectMilli,
    ]),
    [
      ["OHP-01", "Building works", 3, "RELEASED", "2026-12-01", 23489],
      ["OHP-02", "Roads and bridges", 1, "RELEASED", "2026-04-20", 20668],
      [
        "OHP-03",
        "Percentage tenders of central departments",
        1,
        "RELEASED",
        "2026-04-20",
        19227,
      ],
    ],
  );
  assert.equal(list.total, 3);
  const older = await get(base + "profiles?older=1");
  assert.equal(older.total, 5);
  assert.deepEqual(
    older.rows.filter((r) => r.status === "SUPERSEDED").map((r) => r.revision),
    [2, 1],
  );
  const p = await get(base + "profiles/" + list.rows[0].id);
  assert.deepEqual(
    p.waterfall.steps.map((x) => [x.kind, x.pctMilli, x.totalPaise]),
    [
      ["HEAD_OFFICE", 4000, 10400],
      ["SITE_OVERHEAD", 6500, 11076],
      ["FINANCE", 1200, 11209],
      ["CONTINGENCY", 1000, 11321],
      ["PROFIT", 8000, 12227],
      ["WATER", 1000, 12349],
    ],
  );
  assert.equal(p.waterfall.totalPaise, 12349);
  assert.deepEqual(
    p.steps.map((x) => [x.label, x.people[0], x.state]),
    [
      ["CFO", "Suresh B", "APPROVED"],
      ["Director", "Ravi S", "APPROVED"],
    ],
  );
  // The figures of the book stand beside ours and change nothing.
  assert.deepEqual(
    p.lines
      .filter((l) => l.norms.length)
      .map((l) => [
        l.kind,
        l.norms[0].book,
        l.norms[0].pctMilli,
        l.norms[0].page,
      ]),
    [
      ["PROFIT", "CPWD-DSR-CIV 2023", 14000, "12"],
      ["WATER", "CPWD-DSR-CIV 2023", 1000, "12"],
    ],
  );
  assert.ok(p.heads.length >= 8);
  assert.deepEqual(p.finished, []);
});

test("each basis is worked out on the server, and the bid value holds its own lines", async () => {
  const of = (...lines) =>
    waterfall(10000, lines).steps.map((x) => x.amountPaise);
  assert.deepEqual(
    of(line("HEAD_OFFICE", 10000, "DIRECT"), line("PROFIT", 10000, "DIRECT")),
    [1000, 1000],
  );
  assert.deepEqual(
    of(line("HEAD_OFFICE", 10000, "DIRECT"), line("PROFIT", 10000)),
    [1000, 1100],
  );
  // 10 % of the bid: 100 of cost and 10 % on it make 110, so the bid is 122.22.
  const bid = waterfall(10000, [
    line("HEAD_OFFICE", 10000, "DIRECT"),
    line("PROFIT", 10000, "BID"),
  ]);
  assert.equal(bid.totalPaise, 12222);
  assert.equal(bid.steps[1].amountPaise, 1222);
  // A line after it stands on it, and the bid value is still the last figure.
  const after = waterfall(1e9, [
    line("PROFIT", 10000, "BID"),
    line("WATER", 2000),
  ]);
  assert.ok(
    Math.abs(after.steps[0].amountPaise / after.totalPaise - 0.1) < 1e-8,
  );
  assert.throws(
    () =>
      waterfall(100, [
        line("PROFIT", 60000, "BID"),
        line("WATER", 40000, "BID"),
      ]),
    { status: 422 },
  );
  // Large amounts stay whole paise.
  assert.equal(
    waterfall(900719925474099, [line("PROFIT", 1000)]).totalPaise,
    909727124728840,
  );
  assert.equal(onDirect([line("PROFIT", 7125)]), 7125);
  const get = await as("anil.m"),
    ask = (lines, status) =>
      get(
        base + "waterfall?lines=" + encodeURIComponent(JSON.stringify(lines)),
        "GET",
        undefined,
        status,
      );
  assert.equal((await ask([line("PROFIT", 8000)])).totalPaise, 10800);
  for (const wrong of [
    [],
    [line("PROFIT", 7.5)],
    [line("PROFIT", 100001)],
    [line("PROFIT", 1000, "TURNOVER")],
    [line("PROFIT", 1000), line("PROFIT", 1000)],
    [line("TAX", 1000)],
    [line("INSURANCE", 1000)],
    [line("PROFIT", null, "RUNNING", { mode: "WORKED" })],
  ])
    await ask(wrong, 422);
  await get(base + "waterfall?lines=[", "GET", undefined, 422);
});

test("finance cost is interest only, worked from its terms", async () => {
  const terms = {
    interestMilli: 10000,
    marginMilli: 0,
    marginMonths: 0,
    retentionMilli: 5000,
    retentionMonths: 12,
    paymentDays: 73,
  };
  // 10 % for 73 of 365 days is 2 %, and 10 % on 5 % for a year is 0.5 %.
  assert.equal(financePercent(terms), 2500);
  assert.equal(financePercent({ ...terms, interestMilli: 0 }), 0);
  const p = releasedProfile(s(), "OHP-02", "2026-12-20"),
    finance = p.lines.find((l) => l.kind === "FINANCE");
  assert.deepEqual([finance.mode, finance.pctMilli], ["WORKED", 1280]);
  aside(() => {
    const save = (lines) =>
      saveProfile(deps, actor("anil.m"), draft({ lines }));
    fails(422, () =>
      save([line("FINANCE", null, "RUNNING", { mode: "WORKED" })]),
    );
    fails(422, () =>
      save([
        line("FINANCE", null, "RUNNING", {
          mode: "WORKED",
          workings: { ...terms, paymentDays: 900 },
        }),
      ]),
    );
    // Worked site overheads hold electricity and water already.
    const site = line("SITE_OVERHEAD", null, "DIRECT", { mode: "WORKED" });
    fails(422, () => save([site, line("WATER", 1000)]));
    // A percentage that was sent along is not believed.
    const { id } = save([
        site,
        line("FINANCE", 99000, "RUNNING", { mode: "WORKED", workings: terms }),
        line("WATER", 0),
      ]),
      saved = profile(deps, actor("anil.m"), id);
    assert.deepEqual(
      saved.lines.map((l) => l.pctMilli),
      [null, 2500, 0],
    );
    const row = profiles(deps, actor("anil.m")).rows.find((r) => r.id === id);
    assert.deepEqual(
      [row.status, row.worked, row.onDirectMilli],
      ["DRAFT", true, 2500],
    );
  });
});

test("pick gives the version in force by discipline, bid type, value and day", async () => {
  assert.equal(found({ discipline: "CIVIL" }), "OHP-01 v3");
  assert.equal(found({ discipline: "CIVIL", date: "2026-11-30" }), "OHP-01 v2");
  assert.equal(found({ discipline: "CIVIL", date: "2026-05-01" }), "OHP-01 v1");
  assert.equal(found({ discipline: "CIVIL", date: "2026-04-01" }), null);
  assert.equal(found({ discipline: "ROADS", bidType: "EPC" }), "OHP-02 v1");
  assert.equal(found({ discipline: "HORTICULTURE" }), null);
  // The profile that names more facts of the tender stands before the wider one.
  assert.equal(
    found({
      discipline: "CIVIL",
      bidType: "PERCENTAGE",
      authorityKind: "CENTRAL",
    }),
    "OHP-03 v1",
  );
  assert.equal(
    found({
      discipline: "CIVIL",
      bidType: "PERCENTAGE",
      authorityKind: "STATE",
    }),
    "OHP-01 v3",
  );
  aside(() => {
    release(
      deps,
      draft({
        appliesTo: {
          discipline: "CIVIL",
          valueFromPaise: 1e9,
          valueToPaise: 5e9,
        },
      }),
    );
    assert.equal(
      found({ discipline: "CIVIL", value: "1000000000" }),
      "OHP-09 v1",
    );
    assert.equal(
      found({ discipline: "CIVIL", value: "4999999999" }),
      "OHP-09 v1",
    );
    assert.equal(
      found({ discipline: "CIVIL", value: "5000000000" }),
      "OHP-01 v3",
    );
    assert.equal(found({ discipline: "CIVIL" }), "OHP-01 v3");
  });
  const get = await as("lakshmi.k");
  assert.equal(
    (await get(base + "pick?discipline=ROADS")).profile.onDirectMilli,
    20668,
  );
  await get(base + "pick?date=2026-13-01", "GET", undefined, 422);
  await get(base + "pick?value=-1", "GET", undefined, 422);
});

test("two profiles never answer for the same tenders", () =>
  aside(() => {
    const anil = actor("anil.m");
    fails(409, () =>
      saveProfile(deps, anil, draft({ appliesTo: { discipline: "CIVIL" } })),
    );
    const one = saveProfile(deps, anil, draft()),
      two = saveProfile(deps, anil, draft({ code: "OHP-10" }));
    submitProfile(deps, anil, one.id, "one");
    submitProfile(deps, anil, two.id, "two");
    for (const { id } of [one, two]) decide(deps, "suresh.b", id);
    decide(deps, "ravi.s", one.id);
    // The other one was sent before, and is refused at its last step.
    fails(409, () => decide(deps, "ravi.s", two.id));
    // A profile that starts later is seen too.
    release(
      deps,
      draft({
        code: "OHP-12",
        appliesTo: { discipline: "HORTICULTURE" },
        effectiveFrom: "2027-04-01",
      }),
    );
    fails(409, () =>
      saveProfile(
        deps,
        anil,
        draft({ code: "OHP-13", appliesTo: { discipline: "HORTICULTURE" } }),
      ),
    );
    for (const appliesTo of [
      { discipline: "WATER" },
      { bidType: "TENDER" },
      { authorityKind: "CPWD" },
      { clientKind: "FRIEND" },
      { valueFromPaise: 5, valueToPaise: 5 },
      { valueToPaise: 1.5 },
    ])
      fails(422, () =>
        saveProfile(deps, anil, draft({ code: "OHP-11", appliesTo })),
      );
  }));

test("a version starts on its day, never before its release, and a released one never changes", () =>
  aside(() => {
    const anil = actor("anil.m"),
      now = releasedProfile(s(), "OHP-01", "2026-12-20"),
      next = {
        code: "OHP-01",
        name: "Building works",
        usedFor: "Building tenders",
        reason: "Profit of the new year",
        appliesTo: { discipline: "CIVIL" },
        effectiveFrom: "2027-01-01",
        lines: [line("PROFIT", 9500)],
      };
    for (const state of ["APPROVED", "SUPERSEDED"]) {
      const row = one(
        "SELECT * FROM ra_ohp_profiles WHERE code='OHP-01' AND state=?",
        state,
      );
      fails(409, () =>
        saveProfile(deps, anil, { ...next, id: row.id, version: row.version }),
      );
      fails(409, () => submitProfile(deps, anil, row.id, "again"));
    }
    fails(422, () =>
      saveProfile(deps, anil, { ...next, effectiveFrom: "1 Jan" }),
    );
    const id = release(deps, next);
    assert.equal(releasedProfile(s(), "OHP-01", "2026-12-31").id, now.id);
    assert.equal(releasedProfile(s(), "OHP-01", "2027-01-01").id, id);
    const states = (day) =>
      profiles(at(day), anil)
        .rows.filter((r) => r.code === "OHP-01")
        .map((r) => [r.revision, r.status]);
    assert.deepEqual(states("2026-12-20"), [
      [4, "LATER"],
      [3, "RELEASED"],
    ]);
    assert.deepEqual(states("2027-01-01"), [[4, "RELEASED"]]);
    // A version may not begin before one that is released already.
    fails(409, () =>
      saveProfile(deps, anil, { ...next, effectiveFrom: "2026-12-25" }),
    );
    // The first day never lies before the last yes.
    const late = at("2027-02-10"),
      last = release(late, { ...next, effectiveFrom: "2027-01-15" });
    assert.equal(
      s().find("ra_ohp_profiles", last).effective_from,
      "2027-02-10",
    );
    assert.equal(releasedProfile(s(), "OHP-01", "2027-02-09").id, id);
    assert.equal(s().find("ra_ohp_profiles", id).state, "SUPERSEDED");
  }));

test("make, correct and send a version; two approvals; safe retries", async () => {
  const anil = await as("anil.m"),
    prasad = await as("prasad.v"),
    suresh = await as("suresh.b"),
    body = draft({
      taxes: [
        { kind: "LABOUR_CESS", treatment: "ADDED", pctMilli: 1000 },
        { kind: "ROYALTY", treatment: "OPEN", state: "TS" },
      ],
    });
  const form = await anil(base + "profiles/new");
  assert.equal(form.disciplines.length, 4);
  for (const wrong of [
    { code: "ohp 9" },
    { reason: " " },
    { lines: [] },
    { taxes: [{ kind: "GST", treatment: "ADDED", pctMilli: 18000 }] },
    { taxes: [{ kind: "ROYALTY", treatment: "OPEN", state: "ZZ" }] },
    { taxes: [{ kind: "TOLL", treatment: "OPEN" }] },
  ])
    await anil(base + "profiles", "POST", { ...body, ...wrong }, 422);
  const { id } = await anil(base + "profiles", "POST", body, 200, "make");
  assert.deepEqual(await anil(base + "profiles", "POST", body, 200, "make"), {
    id,
  });
  await anil(base + "profiles", "POST", { ...body, name: "X" }, 409, "make");
  await anil(base + "profiles", "POST", body, 409);
  const first = await anil(base + "profiles/" + id);
  assert.deepEqual(
    [first.status, first.canEdit, first.canVersion, first.revision],
    ["DRAFT", true, false, 1],
  );
  assert.deepEqual(
    first.steps.map((x) => [x.label, x.people, x.state]),
    [
      ["CFO", ["Suresh B"], "NEXT"],
      ["Director", ["Ravi S"], "NEXT"],
    ],
  );
  const change = {
    ...body,
    id,
    version: first.version,
    lines: [line("PROFIT", 9100)],
    taxes: [],
  };
  await anil(base + "profiles", "POST", change);
  await anil(base + "profiles", "POST", change, 409);
  const second = await anil(base + "profiles/" + id);
  assert.deepEqual(
    second.lines.map((l) => [l.kind, l.pctMilli]),
    [["PROFIT", 9100]],
  );
  assert.deepEqual(second.taxes, []);
  const send = base + "profiles/" + id + "/submit";
  await prasad(send, "POST", {}, 403);
  await anil(send, "POST", {}, 202, "send");
  await anil(send, "POST", {}, 202, "send");
  await anil(send, "POST", {}, 409);
  await anil(base + "profiles", "POST", { ...change, version: 3 }, 409);
  const task = async (get) =>
    (await get("workflow/protocol?docType=OH_PROFIT_PROFILE&docId=" + id))
      .taskId;
  // Sent back, corrected and sent again.
  await suresh("workflow/tasks/" + (await task(suresh)) + "/act", "POST", {
    action: "return",
    comment: "Profit is too high",
  });
  const back = await anil(base + "profiles/" + id);
  assert.deepEqual([back.status, back.canEdit], ["RETURNED", true]);
  await anil(base + "profiles", "POST", {
    ...change,
    version: back.version,
    lines: [line("PROFIT", 8500)],
  });
  await anil(send, "POST", {}, 202);
  await anil(
    "workflow/tasks/" + (await task(anil)) + "/act",
    "POST",
    { action: "approve" },
    403,
  );
  const ravi = await as("ravi.s");
  for (const get of [suresh, ravi])
    await get("workflow/tasks/" + (await task(get)) + "/act", "POST", {
      action: "approve",
    });
  const done = await anil(base + "profiles/" + id);
  assert.deepEqual(
    [done.status, done.canEdit, done.canVersion, done.lines[0].pctMilli],
    ["RELEASED", false, true, 8500],
  );
  assert.equal(
    one("SELECT final_act FROM ntf_approval_alerts WHERE doc_id=?", id)
      .final_act,
    "mdm.ohp_profile.released",
  );
  for (const table of ["ra_ohp_profiles", "ra_ohp_lines", "ra_ohp_options"])
    assert.ok(one("SELECT 1 FROM core_audit WHERE entity=?", table), table);
});

test("the percentages of an analysis and an estimate come from the profile, with its version", async () => {
  const get = await as("lakshmi.k"),
    analyses = "mdm/rate-analyses",
    start = await get(analyses + "/start", "POST", {
      projectId: project,
      template: "EARTHWORK",
      region: "TS",
      day: "2026-12-20",
    });
  assert.deepEqual([start.ohp.code, start.ohp.revision], ["OHP-01", 3]);
  assert.deepEqual(
    start.extras.map((x) => [x.label, x.pctMilli]),
    releasedProfile(s(), "OHP-01", "2026-12-20").lines.map((l) => [
      l.name,
      l.pctMilli,
    ]),
  );
  assert.equal(
    start.total,
    waterfall(start.direct, start.ohp.lines).totalPaise,
  );
  const body = {
    projectId: project,
    title: "Excavation by profile",
    region: "TS",
    day: "2026-12-20",
    lines: start.lines,
    unit: "m³",
    basisMilli: 1000,
    workItem: "Earthwork",
    scope: "Project",
    ohpId: start.ohp.profileId,
  };
  // Another percentage needs its reason, and never changes the profile.
  const other = { kind: "PROFIT", pctMilli: 6000 };
  await get(analyses, "POST", { ...body, ohpChanges: [other] }, 422);
  await get(
    analyses,
    "POST",
    {
      ...body,
      ohpChanges: [{ ...other, kind: "TAX", reason: "No such line" }],
    },
    422,
  );
  await get(analyses, "POST", { ...body, ohpId: "unknown" }, 422);
  const reason = "Low profit for the first work",
    { id } = await get(analyses, "POST", {
      ...body,
      ohpChanges: [{ ...other, reason }],
    }),
    read = () => get(analyses + "/" + id + "/builder?projectId=" + project),
    made = await read(),
    profit = made.extras.find((x) => x.kind === "PROFIT");
  assert.deepEqual(
    [profit.pctMilli, profit.fromMilli, profit.reason],
    [6000, 8000, reason],
  );
  assert.equal(
    releasedProfile(s(), "OHP-01", "2026-12-20").lines.find(
      (l) => l.kind === "PROFIT",
    ).pctMilli,
    8000,
  );
  const estimate = await get("est/estimates", "POST", {
      projectId: project,
      title: "Estimate by profile",
      region: "TS",
      due: "2030-01-01",
      basisDay: "2026-12-20",
    }),
    summary = await get(
      "est/estimates/" + estimate.id + "/summary?projectId=" + project,
    );
  assert.deepEqual(
    [summary.profileCode, summary.profileVersion],
    ["OHP-01", 3],
  );
  const tax = await get("est/taxes?projectId=" + project + "&day=2026-12-20");
  assert.deepEqual(tax.defaults, {
    overhead: 4000,
    contingency: 1000,
    escalation: 0,
    profit: 8000,
  });
  assert.equal(tax.profile, "OHP-01 v3 · Building works");
  // An analysis approved with older percentages keeps its figures.
  const old = one("SELECT * FROM est_documents WHERE source_code='RA-0231'"),
    kept = await get(analyses + "/" + old.id + "/builder?projectId=" + project);
  assert.equal(kept.unit, old.unit_paise);
  assert.deepEqual(
    [kept.ohp, kept.overhead, kept.profit],
    [undefined, 7500, 7500],
  );
  // The older setting has no say any more.
  const anil = await as("anil.m");
  await anil(
    "est/settings",
    "PUT",
    { projectId: project, code: "est.addons.default", value: {} },
    409,
  );
  // A new version lists the open work that keeps the older one, with the new rate.
  aside(() => {
    const next = release(deps, {
        code: "OHP-01",
        name: "Building works",
        usedFor: "Building tenders",
        reason: "Lower profit",
        appliesTo: { discipline: "CIVIL" },
        lines: [line("PROFIT", 5000)],
      }),
      rows = profile(deps, actor("anil.m"), next).costings;
    assert.deepEqual(
      rows.map((r) => [r.id, r.usedRevision, r.older]).sort(),
      [
        [id, 3, true],
        [estimate.id, 3, true],
      ].sort(),
    );
    const row = rows.find((r) => r.id === id);
    assert.equal(row.unitPaise, made.unit);
    assert.equal(
      row.nextPaise,
      waterfall(made.direct, [line("PROFIT", 5000)]).totalPaise,
    );
    // The CFO sees the profile, and no cost of a project.
    assert.deepEqual(profile(deps, actor("suresh.b"), next).costings, []);
  });
  assert.equal((await read()).unit, made.unit);
});

test("without a released profile, or with the page off, the older setting counts", async () => {
  const get = await as("lakshmi.k"),
    read = () => get("est/taxes?projectId=" + project),
    off = (enabled) =>
      db.exec(
        "UPDATE core_feature_flags SET enabled=" +
          enabled +
          " WHERE flag='ff.bd.p0852'",
      ),
    before = db
      .prepare(
        "SELECT id,enabled FROM core_feature_flags WHERE flag='ff.bd.p0852'",
      )
      .all();
  off(0);
  try {
    assert.equal((await read()).defaults.overhead, 7500);
    assert.equal((await read()).profile, null);
    await get(base + "profiles", "GET", undefined, 404);
  } finally {
    for (const f of before)
      db.prepare("UPDATE core_feature_flags SET enabled=? WHERE id=?").run(
        f.enabled,
        f.id,
      );
  }
  assert.equal((await read()).defaults.overhead, 4000);
});

test("a costing changes a percentage with a reason and goes through its own approval", () => {
  const kavitha = actor("kavitha.j"),
    p = releasedProfile(s(), "OHP-01", "2026-12-20"),
    water = profile(deps, kavitha, p.id).lines.find((l) => l.kind === "WATER")
      .norms[0],
    of = (changes) => costingLines(deps, kavitha, p.id, changes);
  assert.deepEqual(of().changed, []);
  fails(422, () => of([{ kind: "PROFIT", pctMilli: 5000 }]));
  fails(422, () => of([{ kind: "PROFIT", pctMilli: 5000, reason: "no" }]));
  fails(422, () =>
    of([{ kind: "PROFIT", asBook: water.id, reason: "As the book says" }]),
  );
  aside(() => {
    db.prepare("UPDATE bd_ohp_norms SET pct_milli=1500 WHERE id=?").run(
      water.id,
    );
    const made = of([
      { kind: "PROFIT", pctMilli: 5000, reason: "Three bidders last time" },
      { kind: "WATER", asBook: water.id, reason: "As the book says" },
    ]);
    assert.deepEqual(
      made.changed.map((l) => [l.kind, l.fromMilli, l.pctMilli, l.reason]),
      [
        ["PROFIT", 8000, 5000, "Three bidders last time"],
        ["WATER", 1000, 1500, "As the book says"],
      ],
    );
    assert.deepEqual(
      [made.code, made.revision, made.approval],
      ["OHP-01", 3, "TENDER_COSTING"],
    );
    const roles = chainsOf(s(), [made.approval])[0].steps.map((x) => x.role);
    assert.deepEqual(roles, ["TDRMGR", "COMMGR", "DIR", "MD"]);
  });
  assert.deepEqual(releasedProfile(s(), "OHP-01", "2026-12-20").lines, p.lines);
  // A percentage put in for a line that a tender works out is a percentage again.
  assert.equal(
    withChanges(
      [
        {
          kind: "SITE_OVERHEAD",
          mode: "WORKED",
          pctMilli: null,
          basis: "DIRECT",
        },
      ],
      [{ kind: "SITE_OVERHEAD", pctMilli: 6000, reason: "No site plan yet" }],
    )[0].mode,
    "PERCENT",
  );
});

test("the head office suggestion reads the year's figures and is never applied by itself", async () => {
  const get = await as("anil.m"),
    accounts = await as("lakshmi.v"),
    now = await get(base + "ho-suggestion");
  assert.deepEqual(
    [now.year, now.figures.headOfficePaise + now.figures.tenderingPaise],
    ["2025-26", 612_00_000_00],
  );
  assert.equal(now.figures.turnoverPaise, 152_00_00_000_00);
  assert.equal(now.pctMilli, 4026);
  const path = base + "book-years",
    body = {
      year: "2025-26",
      headOfficePaise: 70_00_000_00,
      tenderingPaise: 0,
      turnoverPaise: 1000_00_000_00,
      source: "Audited accounts",
    };
  await get(path, "POST", body, 403);
  for (const wrong of [
    { year: "2026-27" },
    { year: "1999-00" },
    { turnoverPaise: 0 },
    { turnoverPaise: 70_00_000_00 },
    { headOfficePaise: 1.5 },
    { source: "" },
  ])
    await accounts(path, "POST", { ...body, ...wrong }, 422);
  await accounts(path, "POST", body);
  assert.equal((await get(base + "ho-suggestion")).pctMilli, 7000);
  // The profile keeps what the people approved.
  assert.equal(
    releasedProfile(s(), "OHP-01", "2026-12-20").lines[0].pctMilli,
    4000,
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_audit WHERE entity='bd_ohp_book_years'",
      )
      .get().n,
    2,
  );
  aside(() => {
    // In the next year the figures of 2025-26 are not the last ones any more.
    const next = hoSuggestion(at("2027-04-02"), actor("anil.m"));
    assert.deepEqual(
      [next.year, next.figures, next.pctMilli],
      ["2026-27", null, null],
    );
    db.exec("DELETE FROM bd_ohp_book_years");
    assert.equal(hoSuggestion(deps, actor("anil.m")).figures, null);
  });
});

test("the Estimation Manager types what a book uses", async () => {
  const prasad = await as("prasad.v"),
    anil = await as("anil.m"),
    path = base + "norms",
    list = await prasad(path);
  assert.equal(list.rows.length, 3);
  assert.equal((await anil(path)).books, undefined);
  const book = list.books.find((b) => b.code === "MPPWD-SOR-BLD"),
    body = { bookId: book.id, kind: "PROFIT", pctMilli: 11000, page: "4" };
  await anil(path, "POST", body, 403);
  for (const wrong of [
    { bookId: "none" },
    { kind: "TAX" },
    { pctMilli: 0.5 },
    { page: "" },
  ])
    await prasad(path, "POST", { ...body, ...wrong }, 422);
  const { id } = await prasad(path, "POST", body);
  assert.equal((await prasad(path, "POST", { ...body, page: "5" })).id, id);
  const row = async () =>
    (await prasad(path)).rows.find((n) => n.bookId === book.id);
  assert.deepEqual(
    [(await row()).page, (await row()).pctMilli, (await row()).by],
    ["5", 11000, "Prasad V"],
  );
  await prasad(path, "POST", { bookId: book.id, kind: "PROFIT", remove: true });
  assert.equal(await row(), undefined);
  await prasad(
    path,
    "POST",
    { bookId: book.id, kind: "PROFIT", remove: true },
    404,
  );
});

test("a person without the right and another company get nothing", async () => {
  const id = releasedProfile(s(), "OHP-01", "2026-12-20").id;
  for (const who of ["raju.k", "kiran.j", "ramesh.p"])
    for (const path of [
      "profiles",
      "profiles/new",
      "profiles/" + id,
      "pick",
      "norms",
      "ho-suggestion",
      "waterfall?lines=[]",
    ])
      await (
        await as(who)
      )(base + path, "GET", undefined, 403);
  const lakshmi = await as("lakshmi.k");
  await lakshmi(base + "profiles/" + id);
  await lakshmi(base + "profiles", "POST", draft(), 403);
  await lakshmi(base + "profiles/none", "GET", undefined, 404);
  const { server } = await import("./helpers/auth.js");
  assert.equal(
    (
      await fetch(
        "http://127.0.0.1:" +
          server.address().port +
          "/api/v1/bd/ohp/profiles/" +
          id,
      )
    ).status,
    401,
  );
  aside(() => {
    createCompany(db, {
      code: "OTH",
      name: "Other",
      address: "Kochi",
      gstin: "32OTHER0000X1ZX",
    });
    const other = { ...actor("anil.m"), companyId: "OTH" };
    assert.deepEqual(profiles(deps, other).rows, []);
    fails(404, () => profile(deps, other, id));
    fails(422, () => costingLines(deps, other, id));
    assert.equal(pick(deps, other, { discipline: "CIVIL" }).profile, null);
  });
});

test("no percentage and no tax rate stands in the program", () => {
  for (const file of [
    "server/modules/mdm/ohpMath.js",
    "server/modules/mdm/ohpProfiles.js",
    "server/modules/bd/ohp.js",
    "server/modules/est/ohp.js",
    "server/modules/est/analysis.js",
    "server/modules/est/settings.js",
    "shared/ohp.js",
  ])
    assert.doesNotMatch(
      readFileSync("src/" + file, "utf8"),
      /\b(7\.5|7500|18000|18\s?%|1000 \/\/ cess)\b/,
      file,
    );
  assert.equal(
    one(
      "SELECT count(*) n FROM ra_ohp_options WHERE pct_milli IS NOT NULL AND profile_id IN (SELECT id FROM ra_ohp_profiles WHERE code IN ('OHP-01','OHP-02','OHP-03'))",
    ).n,
    0,
  );
});

test("the profiles of before keep their lines and get their first day, and the way back works", () => {
  const old = openDatabase(":memory:");
  migrateUp(old);
  const before365 = () => {
    while (
      old
        .prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_bd_ohp'")
        .get()
    )
      migrateDown(old);
  };
  before365();
  createCompany(old, {
    code: "X",
    name: "X",
    address: "Kochi",
    gstin: "32XXXXX0000X1ZX",
  });
  old.exec("PRAGMA foreign_keys=OFF");
  const stamp = "'2026-05-02T04:00:00Z','t','2026','t'";
  old.exec(
    `INSERT INTO ra_ohp_profiles(id,company_id,created_at,created_by,updated_at,updated_by,filed_under,code,name,used_for,reason,released_on,state)
     VALUES('p','X',${stamp},'P','OHP-01','A','B','C','2026-05-04','APPROVED'),('q','X',${stamp},'P','OHP-02','A','B','C',NULL,'DRAFT')`,
  );
  old.exec(
    `INSERT INTO ra_ohp_lines(id,company_id,created_at,created_by,updated_at,updated_by,profile_id,position,kind,name,basis,pct_milli)
     VALUES('l','X',${stamp},'p',1,'PROFIT','Profit','RUNNING',8000)`,
  );
  const read = () =>
    Object.values(
      old.prepare("SELECT id,kind,basis,pct_milli FROM ra_ohp_lines").get(),
    );
  const first = read();
  migrateUp(old);
  assert.deepEqual(read(), first);
  assert.deepEqual(
    old
      .prepare("SELECT effective_from d FROM ra_ohp_profiles ORDER BY id")
      .all()
      .map((r) => r.d),
    ["2026-05-04", "2026-05-02"],
  );
  before365();
  assert.deepEqual(read(), first);
  old.close();
});
