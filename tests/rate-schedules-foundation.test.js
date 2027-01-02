import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, login } from "./helpers/catchup.js";
import { matrix10 } from "../seeds/base/approval-matrix-10.js";
import { alerts10 } from "../seeds/base/approval-alert-catalogue-10.js";
import { bdOptions } from "../src/shared/bdOptions.js";
import { bdPapers } from "../src/shared/bd.js";
import {
  openDatabase,
  migrateDown,
  migrateUp,
} from "../src/server/platform/db/index.js";
import { emit } from "../src/server/platform/events/index.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import {
  companyPaper,
  filedUnder,
  sendPaper,
} from "../src/server/platform/workflow/companyPapers.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { openTender, tenderFilter } from "../src/server/modules/bd/access.js";
import { coverage } from "../src/server/modules/bd/coverage.js";
import { postings } from "../src/server/modules/bd/events.js";
import { withBd } from "../src/server/modules/bd/index.js";
import { createCompany } from "../src/server/modules/core/demo.js";
import { bdOption, rateSetup } from "../src/server/modules/bd/options.js";
import {
  editions,
  saveBook,
  submitBook,
} from "../src/server/modules/mdm/books.js";
import { saveCostIndex } from "../src/server/modules/mdm/costIndexes.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import { authorities } from "../src/server/modules/mdm/masters.js";
import {
  releasedProfile,
  saveProfile,
  submitProfile,
} from "../src/server/modules/mdm/ohpProfiles.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
const page = "bd/settings/rate-schedules",
  change = "bd/options/changes";
const deps = withBd(withMdm({ db, config: { mode: "test", demo: true } }));
const one = (sql, ...args) => db.prepare(sql).get(...args);
const s = () => store(deps, actor("lakshmi.k"));
const fails = (status, run) =>
  assert.throws(run, (e) => e.status === status || assert.fail(e.message));
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const taskOf = (who, docType, docId) =>
  workflow(deps).protocol(actor(who), { docType, docId });
const decide = (who, docType, docId, body = { action: "approve" }) =>
  workflow(deps).transition(
    actor(who),
    taskOf(who, docType, docId).taskId,
    "act",
    body,
    crypto.randomUUID(),
  );
// What a test writes is taken back.
const aside = (run) => {
  db.exec("SAVEPOINT aside");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO aside;RELEASE aside");
  }
};
const people = {
  ESTMGR: "prasad.v",
  TDRMGR: "kavitha.j",
  COMMGR: "anil.m",
  ACCMGR: "lakshmi.v",
  CFO: "suresh.b",
  DIR: "ravi.s",
};

test("the authorities and the disciplines come from the masters", async () => {
  const get = await as("lakshmi.k"),
    { rows } = await get("mdm/sor/authorities");
  assert.deepEqual(
    rows.map((r) => r.code),
    [
      "CPWD",
      "MORTH",
      "MES",
      "STATE-PWD-MP",
      "STATE-RB-AP",
      "STATE-RB-TS",
      "STATE-PWD-TS",
      "STATE-PWD-AP",
      "CLIENT-LDL",
    ],
  );
  assert.equal(rows.find((r) => r.code === "STATE-PWD-MP").state, "MP");
  assert.deepEqual(
    (await get("mdm/sor/disciplines")).rows.map((r) => r.code),
    ["CIVIL", "ELECTRICAL", "HORTICULTURE", "ROADS"],
  );
  aside(() => {
    db.exec(
      "UPDATE ra_disciplines SET name='Gardens' WHERE code='HORTICULTURE'",
    );
    db.exec(
      "INSERT INTO ra_disciplines(id,company_id,code,name,created_at,created_by,updated_at,updated_by) VALUES('CLS:WATER','CLS','WATER','Water supply','2026','t','2026','t')",
    );
    assert.ok(
      saveBook(deps, actor("lakshmi.k"), {
        ...edition,
        discipline: "WATER",
      }).id,
    );
  });
  fails(422, () =>
    saveBook(deps, actor("lakshmi.k"), { ...edition, discipline: "WATER" }),
  );
  for (const path of ["mdm/sor/authorities", "mdm/sor/disciplines"])
    await (
      await as("raju.k")
    )(path, "GET", undefined, 403);
  // No service names an authority, a discipline or a percentage of its own.
  for (const file of [
    "mdm/masters.js",
    "mdm/schedules.js",
    "mdm/books.js",
    "mdm/ohpProfiles.js",
    "bd/options.js",
  ])
    assert.doesNotMatch(
      readFileSync("src/server/modules/" + file, "utf8"),
      /"(CPWD|MORTH|MES|CIVIL|ELECTRICAL|HORTICULTURE|ROADS)"|7\.5|\b7500\b(?! is)/,
      file,
    );
});
const item = {
  code: "1.01",
  unit: "cum",
  level: 1,
  chapter_id: "1",
  full_description: "Test item",
  rate_paise: 12345,
};
const edition = {
  code: "TEST-BOOK",
  authority_id: "STATE-RB-TS",
  book_kind: "SSR",
  discipline: "ROADS",
  region_label: "Telangana",
  state_code: "TS",
  year_label: "2025-26",
  effective_from: "2025-06-01",
  source_note: "Test",
  items: [item],
};

test("a new book keeps the older list at OTHER and points to its authority; one edition is open, one in force", () =>
  aside(() => {
    const maker = actor("lakshmi.k"),
      { id } = saveBook(deps, maker, edition),
      book = one("SELECT * FROM ra_sor_books WHERE id=?", id);
    assert.deepEqual(
      [book.authority, book.authority_id, book.company_wide, book.state],
      ["OTHER", "STATE-RB-TS", 1, "DRAFT"],
    );
    fails(409, () =>
      saveBook(deps, maker, { ...edition, year_label: "2026-27" }),
    );
    submitBook(deps, maker, id, "one");
    // The authority has no released book yet, so the Director joins.
    fails(403, () => decide("lakshmi.k", "SOR_EDITION", id));
    for (const role of ["ESTMGR", "COMMGR", "DIR"])
      decide(people[role], "SOR_EDITION", id);
    assert.equal(s().find("ra_sor_books", id).state, "APPROVED");
    for (const [status, more] of [
      [409, {}],
      [422, { year_label: "2026-27", discipline: "CIVIL" }],
      [422, { code: "X-1", authority_id: "Telangana R&B" }],
      [422, { code: "X-1", book_kind: "CPWD DSR" }],
      [422, { code: "X-1", items: [] }],
    ])
      fails(status, () => saveBook(deps, maker, { ...edition, ...more }));
    const next = saveBook(deps, maker, {
      ...edition,
      year_label: "2026-27",
      effective_from: "2026-06-01",
      items: [{ ...item, rate_paise: 13000 }],
    });
    submitBook(deps, maker, next.id, "two");
    assert.equal(
      taskOf("ravi.s", "SOR_EDITION", next.id).steps[2].state,
      "SKIPPED",
    );
    decide("prasad.v", "SOR_EDITION", next.id);
    decide("anil.m", "SOR_EDITION", next.id);
    assert.deepEqual(
      editions(s(), "TEST-BOOK").map((b) => [b.year_label, b.state]),
      [
        ["2026-27", "APPROVED"],
        ["2025-26", "SUPERSEDED"],
      ],
    );
    // The released edition keeps its rate.
    assert.equal(
      one("SELECT rate_paise p FROM ra_sor_items WHERE book_id=?", id).p,
      12345,
    );
    fails(403, () => saveBook(deps, actor("kiran.j"), edition));
    fails(422, () =>
      saveCostIndex(deps, maker, {
        code: "TEST-BOOK",
        year_label: "1999",
        place: "Warangal",
        index_milli: 104000,
        effective_from: "2026-10-01",
      }),
    );
  }));

test("the books of a project stay on their page, with the names of the masters", async () => {
  const get = await as("lakshmi.k"),
    { rows, authorities } = await get("mdm/sor/books?projectId=LVR-A");
  assert.deepEqual(
    rows
      .map((r) => [r.code, r.authorityName, r.disciplineName, r.kindName])
      .sort(),
    [
      [
        "CLIENT",
        "Lakeview Developers",
        "Civil and building works",
        "Client's schedule",
      ],
      [
        "DSR",
        "Central Public Works Department (CPWD)",
        "Civil and building works",
        "Schedule of rates (SOR)",
      ],
      [
        "TS-SOR",
        "Telangana Public Works Department",
        "Civil and building works",
        "Schedule of rates (SOR)",
      ],
    ],
  );
  assert.equal(authorities.length, 9);
});

test("the demo books and profiles are the ones of the story", () => {
  assert.deepEqual(
    editions(s()).map((b) => [b.code, b.year_label, b.state, b.itemCount]),
    [
      // 52 items of the year before, one deleted and four new: it is imported from Excel (ERP-362).
      ["APRB-SSR-RB", "2025-26", "DRAFT", 55],
      ["APRB-SSR-RB", "2024-25", "APPROVED", 52],
      ["CPWD-BASIC", "2023", "APPROVED", 9],
      ["CPWD-DSR-CIV", "2023", "APPROVED", 64],
      ["CPWD-DSR-CIV", "2021", "SUPERSEDED", 64],
      ["CPWD-DSR-EM", "2023", "APPROVED", 28],
      ["CPWD-HORT", "2023", "APPROVED", 14],
      ["MES-SSR", "2025", "APPROVED", 30],
      ["MORTH-SDB", "2019", "APPROVED", 12],
      ["MPPWD-SOR-BLD", "2025", "APPROVED", 40],
    ],
  );
  assert.ok(editions(s()).every((b) => /^Demo/.test(b.source_note)));
  assert.deepEqual(
    db
      .prepare(
        "SELECT count(*) n FROM ra_sor_items a JOIN ra_sor_books x ON x.id=a.book_id JOIN ra_sor_books y ON y.code=x.code AND y.year_label='2025-26' JOIN ra_sor_items b ON b.book_id=y.id AND b.code=a.code WHERE x.code='APRB-SSR-RB' AND x.year_label='2024-25' AND b.rate_paise*10>a.rate_paise*11",
      )
      .get().n,
    6,
  );
  assert.equal(
    one("SELECT index_milli n FROM ra_cost_indexes WHERE place='Bhopal' AND year_label='2023'").n,
    112000,
  );
  assert.deepEqual(
    ["OHP-01", "OHP-02", "OHP-03"].map((c) => {
      const p = releasedProfile(s(), c);
      return [p.name, p.revision, /^Demo/.test(p.source_note)];
    }),
    [
      ["Building works", 3, true],
      ["Roads and bridges", 1, true],
      ["Percentage tenders of central departments", 1, true],
    ],
  );
});

test("a profile counts from its last yes and keeps its older versions", () =>
  aside(() => {
    const anil = actor("anil.m"),
      before = releasedProfile(s(), "OHP-02"),
      input = {
        code: "OHP-02",
        name: "Roads and bridges",
        usedFor: "Road tenders",
        reason: "After the audit",
        lines: [
          { kind: "PROFIT", name: "Profit", basis: "RUNNING", pctMilli: 9100 },
        ],
      },
      { id } = saveProfile(deps, anil, input);
    assert.equal(releasedProfile(s(), "OHP-02").id, before.id);
    fails(409, () => saveProfile(deps, anil, input));
    submitProfile(deps, anil, id, "profile");
    decide("suresh.b", "OH_PROFIT_PROFILE", id);
    assert.equal(releasedProfile(s(), "OHP-02").id, before.id);
    decide("ravi.s", "OH_PROFIT_PROFILE", id);
    const now = releasedProfile(s(), "OHP-02");
    assert.deepEqual(
      [now.revision, now.lines.length, now.lines[0].pctMilli],
      [2, 1, 9100],
    );
    assert.equal(s().find("ra_ohp_profiles", before.id).state, "SUPERSEDED");
    fails(422, () =>
      saveProfile(deps, anil, {
        ...input,
        lines: [{ ...input.lines[0], pctMilli: 7.5 }],
      }),
    );
    fails(403, () => saveProfile(deps, actor("lakshmi.k"), input));
  }));

test("the settings page: 9 authorities, 4 disciplines, every option on, and the chain of a costing", async () => {
  const get = await as("anil.m"),
    data = await get(page);
  assert.equal(data.authorities.length, 9);
  assert.equal(data.disciplines.length, 4);
  const switches = data.options.filter((o) => o.unit === "SWITCH");
  assert.deepEqual(
    switches.filter((o) => !o.value).map((o) => o.key),
    ["bd.fee_to_project"],
  );
  assert.deepEqual(
    ["RATES", "ENHANCED", "TENDER"].map(
      (g) => data.options.filter((o) => o.group === g).length,
    ),
    // The 19th is the limit of a large change, used by the import of a schedule (ERP-362).
    [19, 6, 23],
  );
  assert.equal(new Set(bdOptions.map((o) => o.key)).size, bdOptions.length);
  assert.equal(bdOption(s(), "bd.rates.own_rate_stale_days"), 90);
  assert.equal(bdOption(s(), "bd.costing.unbalanced_pct"), 20);
  assert.equal(data.chains.length, 10);
  const costing = data.chains.find((c) => c.docType === "TENDER_COSTING");
  assert.equal(costing.makers, "Estimation Engineer");
  assert.deepEqual(
    costing.steps.map((x) => x.people),
    [["Kavitha J"], ["Anil M", "Harish V"], ["Ravi S"], []],
  );
  assert.deepEqual(data.gaps, []);
  assert.deepEqual(
    data.vacant.map((v) => [v.docType, v.role]),
    [["TENDER_COSTING", "MD"]],
  );
  assert.deepEqual(
    data.authorities
      .find((x) => x.code === "CPWD")
      .books.map((b) => b.code + " " + b.year),
    ["CPWD-BASIC 2023", "CPWD-DSR-CIV 2023", "CPWD-DSR-EM 2023", "CPWD-HORT 2023"],
  );
  for (const who of ["lakshmi.k", "kiran.j", "naveen.r"]) {
    await (
      await as(who)
    )(page, "GET", undefined, 403);
    await (
      await as(who)
    )(
      change,
      "POST",
      {
        kind: "OPTION",
        key: "bd.excel.live_formulas",
        value: false,
        reason: "Not needed",
      },
      403,
    );
  }
  assert.equal(
    (
      await fetch(
        "http://127.0.0.1:" +
          (await import("./helpers/auth.js")).server.address().port +
          "/api/v1/" +
          page,
      )
    ).status,
    401,
  );
});

test("an option changes only through its approval, once per request", async () => {
  const anil = await as("anil.m"),
    ravi = await as("ravi.s"),
    key = "bd.excel.live_formulas",
    body = {
      kind: "OPTION",
      key,
      value: false,
      reason: "Clients asked for values",
    },
    read = async () => (await anil(page)).options.find((o) => o.key === key);
  for (const wrong of [
    { reason: "no" },
    { key: "bd.unknown" },
    { value: "off" },
    { value: true },
    { kind: "RATE" },
    { key: "bd.rates.own_rate_stale_days", value: 0 },
    { key: "bd.costing.unbalanced_pct", value: 101 },
  ])
    await anil(change, "POST", { ...body, ...wrong }, 422);
  const made = await anil(change, "POST", body, 202, "same");
  assert.match(made.reference, /^BDO-\d{4}$/);
  assert.deepEqual(await anil(change, "POST", body, 202, "same"), made);
  await anil(change, "POST", { ...body, value: true }, 409, "same");
  await anil(change, "POST", body, 409);
  const waits = await read();
  assert.deepEqual(
    [waits.value, waits.waiting.reference, waits.waiting.value],
    [true, made.reference, false],
  );
  assert.equal(bdOption(s(), key), true);
  // The Commercial Manager made it, so only the Director decides.
  const paper = await ravi(
    "workflow/protocol?docType=BD_OPTION&docId=" + made.id,
  );
  assert.deepEqual(
    paper.steps.map((x) => [x.role, x.state]),
    [
      ["COMMGR", "SKIPPED"],
      ["DIR", "WAITING"],
    ],
  );
  await anil(
    "workflow/tasks/" + paper.taskId + "/act",
    "POST",
    { action: "approve" },
    403,
  );
  // Sent back with a remark and sent again, the second round counts.
  await ravi("workflow/tasks/" + paper.taskId + "/act", "POST", {
    action: "return",
    comment: "Say for which clients",
  });
  assert.equal((await read()).waiting.state, "RETURNED");
  assert.equal((await read()).value, true);
  await anil(
    "workflow/instances/" + paper.instanceId + "/resubmit",
    "POST",
    {},
  );
  const again = await ravi(
    "workflow/protocol?docType=BD_OPTION&docId=" + made.id,
  );
  assert.equal(again.cycle, 2);
  await ravi("workflow/tasks/" + again.taskId + "/act", "POST", {
    action: "approve",
  });
  const now = await read();
  assert.deepEqual(
    [now.value, now.waiting, now.changedBy, now.reason],
    [false, null, "Ravi S", body.reason],
  );
  assert.equal(bdOption(s(), key), false);
  assert.equal(
    one("SELECT final_act FROM ntf_approval_alerts WHERE doc_id=?", made.id)
      .final_act,
    "bd.option.approved",
  );
  for (const table of ["bd_changes", "bd_options"])
    assert.ok(one("SELECT 1 FROM core_audit WHERE entity=?", table), table);
  assert.equal(
    (await anil(page)).changes.find((c) => c.id === made.id).state,
    "APPROVED",
  );
});

test("a new authority and a new discipline join the masters after two approvals", async () => {
  const prasad = await as("prasad.v"),
    get = await as("lakshmi.k");
  const authority = {
      kind: "AUTHORITY",
      reason: "First tender in Karnataka",
      value: {
        code: "PWD",
        name: "Karnataka Public Works Department",
        kind: "STATE",
        state: "KA",
        bookKinds: ["SSR"],
      },
    },
    discipline = {
      kind: "DISCIPLINE",
      reason: "Water supply tenders",
      value: { code: "WATER", name: "Water supply" },
    };
  for (const value of [
    { ...authority.value, state: "ZZ" },
    { ...authority.value, bookKinds: [] },
    { ...authority.value, bookKinds: ["RATE"] },
    { ...authority.value, code: "p w d" },
    { ...authority.value, name: "" },
  ])
    await prasad(change, "POST", { ...authority, value }, 422);
  for (const [body, code, path] of [
    [authority, "STATE-PWD-KA", "mdm/sor/authorities"],
    [discipline, "WATER", "mdm/sor/disciplines"],
  ]) {
    const has = async () => (await get(path)).rows.some((r) => r.code === code),
      made = await prasad(change, "POST", body, 202);
    assert.equal(await has(), false);
    decide("anil.m", "BD_OPTION", made.id);
    assert.equal(await has(), false);
    decide("ravi.s", "BD_OPTION", made.id);
    assert.equal(await has(), true);
  }
  await prasad(change, "POST", { ...authority, isNew: true }, 409);
  // The company's own words stand over the start list, and the books stay.
  const made = await prasad(
    change,
    "POST",
    {
      kind: "DISCIPLINE",
      reason: "The words of our tenders",
      value: { code: "ROADS", name: "Roads and bridges" },
    },
    202,
  );
  decide("anil.m", "BD_OPTION", made.id);
  decide("ravi.s", "BD_OPTION", made.id);
  const data = await (await as("anil.m"))(page),
    roads = data.disciplines.find((x) => x.code === "ROADS");
  assert.equal(roads.name, "Roads and bridges");
  assert.equal(roads.books.length, 2);
  assert.equal(data.disciplines.length, 5);
});

test("a change is refused at the last step when the setting moved meanwhile", () =>
  aside(() => {
    const anil = actor("anil.m"),
      id = store(deps, anil).save("bd_changes", {
        filed_under: "LVR-A",
        reference: "BDO-9001",
        kind: "OPTION",
        record_key: "bd.jv.partner_share",
        old_value: "false",
        new_value: "true",
        reason: "Older value",
      });
    sendPaper(
      deps,
      anil,
      { type: "BD_OPTION", id, docNo: "BDO-9001", projectId: "LVR-A" },
      "late",
    );
    fails(409, () => decide("ravi.s", "BD_OPTION", id));
  }));

test("another company sees the start list only, and a switched off page is not there", () =>
  aside(() => {
    const other = store(deps, { companyId: "OTHER", userId: "x" });
    assert.equal(authorities(other).length, 8);
    assert.ok(!authorities(other).some((x) => x.kind === "CLIENT"));
    assert.equal(bdOption(other, "bd.excel.live_formulas"), true);
    assert.deepEqual(editions(other), []);
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.bd.p0850' AND target='CLS'",
    );
    fails(404, () => rateSetup(deps, actor("anil.m")));
  }));

test("0 gaps: every paper has its steps, and the definitions are the seed", () => {
  const found = coverage(s());
  assert.equal(found.papers, 15);
  assert.deepEqual(found.gaps, []);
  assert.deepEqual(Object.keys(matrix10), Object.keys(bdPapers));
  for (const [type, steps] of Object.entries(matrix10)) {
    assert.deepEqual(chains[type], steps);
    assert.deepEqual(
      JSON.parse(
        one("SELECT steps FROM wf_definitions WHERE chain=? AND active=1", type)
          .steps,
      ),
      steps,
    );
    for (const { role } of steps)
      assert.ok(one("SELECT 1 FROM iam_roles WHERE id=?", role), role);
  }
  aside(() => {
    db.exec("UPDATE wf_definitions SET active=0 WHERE id='TDR_EMD:1'");
    db.exec(
      "UPDATE iam_assignments SET deleted_at='2026' WHERE role_code='TDRMGR'",
    );
    const now = coverage(s());
    assert.deepEqual(now.gaps, ["TDR_EMD"]);
    assert.ok(now.vacant.some((v) => v.docType === "TDR_TENDER"));
  });
});

test("the last yes of every paper writes its alert row once", () =>
  aside(() => {
    // The papers that later prompts save have no table yet, so a stand-in keeps them.
    db.exec("CREATE TABLE test_papers AS SELECT * FROM bd_changes WHERE 0");
    assert.deepEqual(
      alerts10.map((r) => r.docType),
      Object.keys(matrix10),
    );
    const makers = {
      TDR_BID_DECISION: "kavitha.j",
      OH_PROFIT_PROFILE: "anil.m",
    };
    for (const { docType, event } of alerts10) {
      const test = {
          ...deps,
          workflowResolvers: {
            ...deps.workflowResolvers,
            [docType]: companyPaper(deps, {
              type: docType,
              table: "test_papers",
              canView: () => true,
              submitContext: () => ({
                belowCost: false,
                commercial: true,
                firstOfKind: true,
              }),
            }),
          },
        },
        maker = actor(makers[docType] ?? "naveen.r"),
        id = store(test, maker).save(
          "test_papers",
          {
            filed_under: "LVR-A",
            reference: "T-" + docType,
            state: "SUBMITTED",
            version: 1,
          },
          null,
          docType,
          false,
        );
      let paper = sendPaper(
        test,
        maker,
        {
          type: docType,
          id,
          docNo: "T-" + docType,
          projectId: filedUnder(s()),
        },
        docType,
      );
      while (paper.status === "SUBMITTED")
        paper = workflow(test).transition(
          actor(people[paper.waitingWith.role]),
          paper.taskId,
          "act",
          { action: "approve" },
          paper.taskId,
        );
      assert.equal(paper.status, "APPROVED", docType);
      assert.deepEqual(
        db
          .prepare(
            "SELECT final_act,project_id FROM ntf_approval_alerts WHERE doc_id=?",
          )
          .all(id)
          .map(Object.values),
        [[event, "LVR-A"]],
        docType,
      );
    }
  }));

test("the money steps of a tender go to the posting queue of Accounts", () => {
  assert.equal(postings.length, 8);
  aside(() => {
    const kavitha = actor("kavitha.j"),
      input = {
        docType: "TDR_EMD",
        docId: "e1",
        docNo: "EMD-0001",
        projectId: "LVR-A",
        tenderId: "t1",
        party: "CL-GOVBPL",
        costCode: "SOH-TDR",
        amountPaise: 2486400_00,
        postingDate: "2026-12-20",
      };
    for (const name of postings)
      atomic(db, () => emit(deps, kavitha, name, input));
    assert.deepEqual(
      db
        .prepare(
          "SELECT event_name,module,state,amount_paise,cost_code,party FROM core_posting_queue WHERE doc_id='e1' ORDER BY event_name",
        )
        .all()
        .map(Object.values),
      [...postings]
        .sort()
        .map((n) => [n, "bd", "WAITING", 2486400_00, "SOH-TDR", "CL-GOVBPL"]),
    );
    fails(422, () =>
      atomic(db, () =>
        emit(deps, kavitha, postings[0], { ...input, amountPaise: 1.5 }),
      ),
    );
  });
  // The cost code of the Tendering department stands under Head office.
  assert.equal(
    one(
      "SELECT h.cost_class c FROM fin_cost_codes x JOIN fin_cost_heads h ON h.id=x.head_id WHERE x.code='SOH-TDR' AND x.company_id='CLS'",
    ).c,
    "HEAD_OFFICE",
  );
});

test("a person sees the tenders they are on; the Director and the Tender Manager see all", () =>
  aside(() => {
    const kavitha = store(deps, actor("kavitha.j")),
      tender = (reference, owner) =>
        kavitha.save("tdr_tenders", {
          filed_under: "LVR-A",
          reference,
          portal: "CPPP",
          name_of_work: "Test work",
          bid_type: "PERCENTAGE",
          owner_id: "CLS:" + owner,
        }),
      mine = tender("TDR-9001", "naveen.r"),
      other = tender("TDR-9002", "kavitha.j"),
      seen = (who) => {
        const { sql, args } = tenderFilter(actor(who));
        return db
          .prepare(
            "SELECT reference FROM tdr_tenders t WHERE t.company_id='CLS' AND " +
              sql +
              " AND reference LIKE 'TDR-900%' ORDER BY reference",
          )
          .all(...args)
          .map((r) => r.reference);
      };
    assert.deepEqual(seen("kavitha.j"), ["TDR-9001", "TDR-9002"]);
    assert.deepEqual(seen("ravi.s"), ["TDR-9001", "TDR-9002"]);
    assert.deepEqual(seen("naveen.r"), ["TDR-9001"]);
    assert.deepEqual(seen("lakshmi.k"), []);
    fails(404, () => openTender(deps, actor("lakshmi.k"), other));
    fails(404, () => openTender(deps, actor("naveen.r"), other));
    fails(403, () => openTender(deps, actor("kiran.j"), mine));
    kavitha.save("tdr_team", {
      tender_id: other,
      user_id: "CLS:lakshmi.k",
      duty: "Costing",
    });
    assert.equal(openTender(deps, actor("lakshmi.k"), other).tender.id, other);
    // The approval of a tender paper follows the same rule.
    const emd = kavitha.save("tdr_emd", {
      tender_id: other,
      reference: "EMD-9001",
      form: "BANK_GUARANTEE",
      amount_paise: 100,
    });
    const view = (who, type, id) =>
      deps.workflowResolvers[type].canView(actor(who), id);
    assert.equal(view("naveen.r", "TDR_EMD", emd), false);
    assert.equal(view("lakshmi.v", "TDR_EMD", emd), true);
    assert.equal(view("naveen.r", "TDR_TENDER", mine), true);
    assert.equal(view("naveen.r", "TDR_TENDER", other), false);
  }));

test("the older books of a company get their authority, and the down script gives the words back", () => {
  const old = openDatabase(":memory:");
  migrateUp(old);
  // Later migrations go first, then the one under test.
  const before355 = () => {
    while (
      old
        .prepare("SELECT 1 FROM core_migrations WHERE id LIKE '%_bd_foundation'")
        .get()
    )
      migrateDown(old);
  };
  before355();
  const stamp = "'2026','t','2026','t'";
  createCompany(old, {
    code: "X",
    name: "X",
    address: "Kochi",
    gstin: "32XXXXX0000X1ZX",
  });
  old.exec("PRAGMA foreign_keys=OFF");
  const add = (id, authority, kind, work) =>
    old.exec(`INSERT INTO ra_sor_books(id,company_id,project_id,authority_id,discipline,book_kind,code,region_label,year_label,effective_from,state,created_at,created_by,updated_at,updated_by)
      VALUES('${id}','X','P','${authority}','${work}','${kind}','${id}','R','2025','2025-04-01','APPROVED',${stamp})`);
  add("a", "CPWD", "CPWD DSR", "Civil");
  add("b", "Telangana PWD", "State PWD", "Roads and highways");
  add("c", "Kerala PWD", "State PWD", "Electrical");
  const read = (extra = "") =>
    old
      .prepare(
        `SELECT authority_id,discipline,book_kind${extra} FROM ra_sor_books ORDER BY id`,
      )
      .all()
      .map(Object.values);
  const before = read();
  migrateUp(old);
  assert.deepEqual(read(",authority"), [
    ["CPWD", "CIVIL", "SOR", "CPWD"],
    ["STATE-PWD-TS", "ROADS", "SOR", "STATE_PWD"],
    ["X:Kerala PWD", "ELECTRICAL", "SOR", "STATE_PWD"],
  ]);
  assert.deepEqual(
    Object.values(
      old
        .prepare(
          "SELECT code,name,kind FROM ra_sor_authorities WHERE company_id='X'",
        )
        .get(),
    ),
    ["KERALA-PWD", "Kerala PWD", "STATE"],
  );
  before355();
  assert.deepEqual(read(), before);
  old.close();
});
