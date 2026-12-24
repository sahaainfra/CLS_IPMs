import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApp } from "../src/server/app.js";
import { migrateUp, openDatabase } from "../src/server/platform/db/index.js";
import { seedDemo } from "../seeds/demo/index.js";
import { holidays2027 } from "../seeds/base/holidays-2027.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import {
  calendarFor,
  copyOldHolidays,
  placeFields,
  readCalendar,
  registerCalendarFeed,
} from "../src/server/modules/core/calendar.js";
import {
  board,
  holidayResolver,
  saveDrafts,
  submitDrafts,
} from "../src/server/modules/core/companyHolidays.js";
import {
  applyRows,
  autoUpdate,
  checkSource,
  daily,
  documents,
  pageAddress,
  seedHolidays,
} from "../src/server/modules/core/holidaySources.js";
import {
  importRows,
  saveHoliday,
  savePins,
  saveSettings,
  saveSource,
  stateLists,
} from "../src/server/modules/core/stateHolidays.js";
import { leaveDates } from "../src/server/modules/hr/leave.js";
import { anomalies, readPunches } from "../src/server/modules/hr/punches.js";
import { targetsOnDaysOff } from "../src/server/modules/plan/calendarFeed.js";
import { calendar as closeDates } from "../src/server/modules/updates/close.js";

const db = openDatabase(":memory:"),
  password = randomUUID(),
  origin = "https://cls.example",
  config = { mode: "test", password, demo: true, origin };
const clock = () => Date.parse("2026-12-24T06:00:00Z");
let server, fetched;
const deps = {
  db,
  config,
  clock,
  now: clock,
  workflowResolvers: {},
  fetch: async (url) => {
    fetched.push(String(url));
    return answer(url);
  },
};
let answer;
const system = { companyId: "CLS", userId: "scheduler" };
const person = (login) => store(deps, system).person("CLS:" + login);
const count = (sql, ...args) => db.prepare(sql).get(...args).n;
const holidayRow = (state, date, name) =>
  db
    .prepare(
      "SELECT * FROM core_state_holidays WHERE company_id='CLS' AND state_code=? AND holiday_on=? AND name_en=?",
    )
    .get(state, date, name);
// Undo what a test wrote.
function trial(run) {
  db.exec("SAVEPOINT trial");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO trial;RELEASE trial");
  }
}
function decide(rows, weeks = []) {
  const hr = person("suresh.k"),
    director = person("ravi.s");
  saveDrafts(deps, hr, { rows, weeks });
  const { batches } = submitDrafts(deps, hr, randomUUID());
  const flow = workflow(deps),
    { taskId } = flow.protocol(director, {
      docType: "CORE_HOLIDAY",
      docId: batches[0],
    });
  flow.transition(director, taskId, "act", { action: "approve" }, randomUUID());
  return batches[0];
}
before(async () => {
  migrateUp(db);
  seedDemo(db, config);
  deps.workflowResolvers.CORE_HOLIDAY = holidayResolver(deps);
  server = createApp({ db, config, clock, deliver() {} }).listen(
    0,
    "127.0.0.1",
  );
  await once(server, "listening");
});
after(() => {
  server.close();
  db.close();
});

test("the lists of 2027 come in once, unverified, and an edited row stays", () => {
  const lists =
    "SELECT count(*) AS n FROM core_state_holidays WHERE company_id='CLS'";
  assert.equal(count(lists), holidays2027.length);
  assert.equal(count(lists + " AND verified_at IS NOT NULL"), 0);
  for (const [state, n] of [
    ["MP", 31],
    ["AP", 44],
    ["TS", 47],
    ["", 17],
  ])
    assert.equal(count(lists + " AND state_code=?", state), n);
  trial(() => {
    const row = holidayRow("MP", "2027-12-25", "Christmas"),
      admin = person("sridhar.v");
    saveHoliday(deps, admin, {
      id: row.id,
      version: row.version,
      action: "remove",
    });
    seedHolidays(deps, system);
    assert.ok(holidayRow("MP", "2027-12-25", "Christmas").deleted_at);
    assert.equal(count(lists), holidays2027.length);
  });
});

test("a government holiday gives no day off and company decisions go from site to company", () => {
  const status = (scope, day) =>
    calendarFor(deps, "CLS").dayStatus(scope, day).status;
  const site = db
    .prepare("SELECT id FROM proj_sites WHERE code='NH44-B-SITE-MP'")
    .get().id;
  const row = (scope, scopeId, decision) => ({
    scope,
    scopeId,
    date: "2027-10-29",
    name: "Deepavali",
    decision,
  });
  trial(() => {
    assert.equal(status({ state: "MP" }, "2027-10-29"), "NOT_DECIDED");
    assert.ok(calendarFor(deps, "CLS").isWorkingDay({ site }, "2027-10-29"));
    decide([row("COMPANY", "", "HOLIDAY")]);
    assert.equal(status({ site }, "2027-10-29"), "HOLIDAY");
    // The site lies in Madhya Pradesh, its project in Andhra Pradesh.
    decide([row("STATE", "MP", "WORKING")]);
    assert.equal(status({ site }, "2027-10-29"), "WORKING");
    assert.equal(status({ project: "NH44-B" }, "2027-10-29"), "HOLIDAY");
    decide([{ ...row("PROJECT", "NH44-B", "HOLIDAY"), sitesWork: true }]);
    assert.equal(status({ site }, "2027-10-29"), "SITE_WORKS");
    assert.ok(calendarFor(deps, "CLS").isWorkingDay({ site }, "2027-10-29"));
    decide([row("SITE", site, "HOLIDAY")]);
    assert.equal(status({ site }, "2027-10-29"), "HOLIDAY");
    // A later decision replaces the earlier one, which is kept.
    decide([row("SITE", site, "WORKING")]);
    assert.equal(status({ site }, "2027-10-29"), "WORKING");
    const old = db
      .prepare(
        "SELECT state,replaced_by FROM core_company_holidays WHERE scope='SITE' ORDER BY rowid",
      )
      .all();
    assert.deepEqual(
      old.map((r) => r.state),
      ["Withdrawn", "Approved"],
    );
    assert.ok(old[0].replaced_by);
  });
});

test("weekly off, sites that work and two festivals on one date", () => {
  trial(() => {
    let calendar = calendarFor(deps, "CLS");
    assert.equal(
      calendar.dayStatus({ project: "LVR-A" }, "2027-01-03").status,
      "WEEKLY_OFF",
    );
    // Offices close on Ugadi in Telangana and the sites work.
    assert.equal(
      calendar.dayStatus({ project: "LVR-A" }, "2027-04-07").status,
      "SITE_WORKS",
    );
    assert.equal(
      calendar.dayStatus({ state: "TS" }, "2027-04-07").status,
      "HOLIDAY",
    );
    decide(
      [],
      [
        {
          scope: "PROJECT",
          scopeId: "LVR-A",
          from: "2027-02-01",
          offDays: [1, 0],
        },
      ],
    );
    calendar = calendarFor(deps, "CLS");
    assert.ok(calendar.isWorkingDay({ project: "LVR-A" }, "2027-01-25"));
    assert.ok(!calendar.isWorkingDay({ project: "LVR-A" }, "2027-02-08"));
    assert.ok(calendar.isWorkingDay({ project: "NH44-B" }, "2027-02-08"));
    assert.equal(
      calendar.workingDays({ project: "LVR-A" }, "2027-02-01", "2027-02-14"),
      10,
    );
    const admin = person("sridhar.v");
    for (const en of ["First", "Second"])
      saveHoliday(deps, admin, {
        state: "MP",
        date: "2027-06-15",
        en,
        kind: "GENERAL",
      });
    assert.equal(
      calendarFor(deps, "CLS").dayStatus({ state: "MP" }, "2027-06-15").reasons
        .length,
      2,
    );
  });
});

test("the old project list is copied once and is no longer read", () => {
  const copied =
    "SELECT count(*) AS n FROM core_company_holidays WHERE company_id='CLS' AND note='from the old holiday list'";
  const old = count(
    "SELECT count(*) AS n FROM core_holidays WHERE company_id='CLS' AND deleted_at IS NULL",
  );
  assert.ok(old > 0);
  assert.equal(count(copied), old);
  assert.equal(copyOldHolidays(db, "CLS"), 0);
  const row = db
    .prepare("SELECT * FROM core_holidays WHERE project_id='LVR-A'")
    .get();
  assert.equal(
    calendarFor(deps, "CLS").dayStatus({ project: "LVR-A" }, row.holiday_on)
      .status,
    "HOLIDAY",
  );
});

test("a PIN fills the state, two states ask, and a state picked by hand stays", () => {
  trial(() => {
    const admin = person("sridhar.v");
    const done = savePins(deps, admin, {
      rows: [
        ["900001", "Alpha", "MADHYA PRADESH"],
        ["900001", "Beta", "Madhya Pradesh"],
        ["900002", "Gamma", "Telangana"],
        ["900002", "Delta", "ANDHRA PRADESH"],
        ["900003", "Zeta", "Atlantis"],
        ["90", "Eta", "Bihar"],
      ],
    });
    assert.deepEqual(done, { pins: 2, filled: 0, unknown: ["Atlantis"] });
    const pin = (input, old) => placeFields(db, input, old);
    assert.deepEqual(pin({ pin: "900001" }), {
      pin_code: "900001",
      state_code: "MP",
      state_source: "PIN",
    });
    for (const code of ["900002", "900009"])
      assert.equal(pin({ pin: code }).state_code, null);
    const hand = pin({ pin: "900002", state: "TS" });
    assert.equal(hand.state_source, "HAND");
    assert.equal(pin({ pin: "900001" }, hand).state_code, "TS");
    assert.throws(() => pin({ pin: "12" }), { status: 422 });
    // The file of a later year replaces the PIN codes it names.
    savePins(deps, admin, { rows: [["900002", "Gamma", "Telangana"]] });
    assert.equal(pin({ pin: "900002" }).state_code, "TS");
  });
});

test("a transfer changes the calendar of the person on its date", () => {
  trial(() => {
    const user = "CLS:swathi.g",
      s = store(deps, system);
    db.prepare("DELETE FROM iam_assignments WHERE user_id=?").run(user);
    const at = (day) => calendarFor(deps, "CLS").place({ person: user }, day);
    assert.equal(at("2027-01-05").state, "MP");
    const post = (project, until = null) =>
      s.save("iam_assignments", {
        user_id: user,
        role_code: "PAY",
        project_id: project,
        expires_on: until,
      });
    post("LVR-A", "2027-01-31");
    post("NH44-B");
    s.save("iam_transfer_events", {
      user_id: user,
      ...Object.fromEntries(
        db
          .prepare("PRAGMA table_info(iam_transfer_events)")
          .all()
          .filter(
            (c) =>
              c.notnull &&
              c.dflt_value === null &&
              !["id", "company_id", "user_id"].includes(c.name) &&
              !/^(created|updated)_/.test(c.name),
          )
          .map((c) => [c.name, c.type === "INTEGER" ? 0 : c.name]),
      ),
      project_id: "LVR-A",
      destination: "NH44-B",
      last_day: "2027-01-31",
    });
    assert.equal(at("2027-01-31").state, "TS");
    assert.equal(at("2027-02-01").state, "AP");
  });
});

const service = (rows) => () =>
  Response.json({
    meta: { code: 200 },
    response: {
      holidays: rows.map(([name, iso, type = ["National holiday"]]) => ({
        name,
        date: { iso },
        type,
      })),
    },
  });
async function lasting(run) {
  db.exec("SAVEPOINT lasting");
  try {
    await run();
  } finally {
    db.exec("ROLLBACK TO lasting;RELEASE lasting");
  }
}
test("the holiday service adds unchecked rows, leaves company holidays and edited rows, and stays off without a key", () =>
  lasting(async () => {
    fetched = [];
    const run = (year = 2028, d = deps) =>
      checkSource(d, system, "MP", "SERVICE", [year]);
    daily(deps, system);
    const company = JSON.stringify(
      db.prepare("SELECT * FROM core_company_holidays").all(),
    );
    answer = service([
      ["Republic Day", "2028-01-26"],
      ["Foundation Day", "2028-11-01"],
      ["Season begins", "2028-03-20", ["Season"]],
    ]);
    assert.equal(await run(), "Off");
    assert.equal(fetched.length, 0);
    const keyed = {
      ...deps,
      config: { ...config, holidayApiKey: "secret-key-value" },
    };
    assert.match(await run(2028, keyed), /2 new/);
    const added = holidayRow("MP", "2028-01-26", "Republic Day");
    assert.equal(added.origin, "SERVICE");
    assert.equal(added.verified_at, null);
    assert.equal(added.kind, "NATIONAL");
    assert.match(fetched[0], /country=IN/);
    // The key is in no table.
    for (const { name } of db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all())
      assert.ok(
        !JSON.stringify(
          db.prepare('SELECT * FROM "' + name + '"').all(),
          (_, v) => (typeof v === "bigint" ? String(v) : v),
        ).includes("secret-key-value"),
        name,
      );
    // A moved date follows. One that a person verified is only shown.
    const admin = person("sridhar.v");
    saveHoliday(deps, admin, {
      id: added.id,
      version: added.version,
      action: "verify",
    });
    answer = service([
      ["Republic Day", "2028-01-27"],
      ["Foundation Day", "2028-11-02"],
    ]);
    assert.match(await run(2028, keyed), /1 changed, 1 different/);
    assert.equal(
      holidayRow("MP", "2028-01-26", "Republic Day").proposed_on,
      "2028-01-27",
    );
    assert.ok(holidayRow("MP", "2028-11-02", "Foundation Day"));
    // A source that fails keeps the last list.
    const rows = count("SELECT count(*) AS n FROM core_state_holidays");
    answer = () => new Response("no", { status: 503 });
    assert.match(await run(2028, keyed), /^Failed: .*503/);
    answer = () => {
      throw Object.assign(Error("late"), { name: "TimeoutError" });
    };
    assert.match(await run(2028, keyed), /did not answer in time/);
    assert.equal(count("SELECT count(*) AS n FROM core_state_holidays"), rows);
    // The owner can switch the updates off.
    saveSettings(deps, admin, { autoUpdate: false });
    assert.equal(store(deps, system).option(autoUpdate), false);
    assert.equal(await run(2028, keyed), "Off");
    assert.equal(
      JSON.stringify(db.prepare("SELECT * FROM core_company_holidays").all()),
      company,
    );
  }));

test("a decided date that moves gives HR one item to decide again", () => {
  trial(() => {
    const items =
      "SELECT count(*) AS n FROM ui_work_items WHERE id LIKE 'holiday-moved:%' AND completed_at IS NULL";
    decide([
      {
        scope: "STATE",
        scopeId: "MP",
        date: "2027-10-29",
        name: "Deepavali",
        decision: "HOLIDAY",
      },
    ]);
    const change = () =>
      applyRows(
        deps,
        system,
        "MP",
        2027,
        [{ name: "Deepavali", date: "2027-10-30", kind: "GENERAL" }],
        "Service",
      );
    assert.equal(change().changed, 1);
    change();
    assert.equal(count(items), 1);
    assert.equal(
      db
        .prepare(
          "SELECT holiday_on FROM core_company_holidays WHERE scope_id='MP' AND name='Deepavali'",
        )
        .get().holiday_on,
      "2027-10-29",
    );
  });
});

test("the page watch finds the document of the year and refuses inner addresses", () => {
  const page = {
    url: new URL("https://state.example/holidays/"),
    html: '<a href="/files/holiday-2028.pdf">List</a><a href="x.html">Holidays 2027</a><a href="javascript:holiday2028()">2028 holiday</a>',
  };
  assert.deepEqual(documents(page, 2028), [
    "https://state.example/files/holiday-2028.pdf",
  ]);
  for (const address of [
    "http://state.example",
    "https://127.0.0.1/x",
    "https://localhost/x",
    "https://[::1]/x",
    "https://user:pw@state.example/",
    "https://db.internal/",
  ])
    assert.throws(() => pageAddress(address), { status: 422 }, address);
});

test("a connected state without a list for the coming year alerts HR in December", () => {
  trial(() => {
    const alerts =
      "SELECT count(*) AS n FROM ui_work_items WHERE id LIKE 'holiday-list:%' AND completed_at IS NULL";
    daily(deps, system);
    assert.equal(count(alerts), 0);
    db.prepare("DELETE FROM core_state_holidays WHERE state_code='AP'").run();
    // The first list does not come back over a deleted one in this check.
    const later = { ...deps, clock: () => Date.parse("2027-12-02T06:00:00Z") };
    daily(later, system);
    assert.ok(count(alerts) >= 2);
    const n = count(alerts);
    daily(later, system);
    assert.equal(count(alerts), n);
  });
});

test("Excel rows show new, changed and repeated before they are saved", () => {
  trial(() => {
    const admin = person("sridhar.v"),
      rows = [
        { date: "2027-12-25", en: "Christmas", kind: "GENERAL" },
        { date: "2027-10-30", en: "Deepavali", kind: "GENERAL" },
        { date: "2027-07-20", en: "Local day", kind: "OPTIONAL" },
        { date: "2027-07-20", en: "Local day", kind: "OPTIONAL" },
      ];
    const preview = importRows(deps, admin, { state: "MP", year: 2027, rows });
    assert.deepEqual(preview.counts, {
      new: 1,
      changed: 1,
      repeated: 2,
      wrong: 0,
    });
    assert.ok(!holidayRow("MP", "2027-07-20", "Local day"));
    importRows(deps, admin, { state: "MP", year: 2027, rows, apply: true });
    assert.ok(holidayRow("MP", "2027-10-30", "Deepavali").edited);
    // The Telugu name of the old row is kept.
    assert.ok(holidayRow("MP", "2027-10-30", "Deepavali").name_te);
    const wrong = [{ date: "2028-01-01", en: "New year", kind: "GENERAL" }];
    assert.throws(
      () =>
        importRows(deps, admin, {
          state: "MP",
          year: 2027,
          rows: wrong,
          apply: true,
        }),
      { status: 422 },
    );
    assert.throws(
      () =>
        saveSource(deps, admin, {
          state: "MP",
          kind: "OFFICIAL_PAGE",
          enabled: true,
          address: "https://10.0.0.1/",
        }),
      { status: 422 },
    );
    assert.equal(
      stateLists(deps, admin, { state: "MP", year: "2027" }).toSet.length,
      2,
    );
  });
});

test("leave counts working days and the setting of the type counts every day", () => {
  trial(() => {
    const args = ["CLS", "LVR-A"],
      // Friday to Tuesday. Republic Day is the Tuesday.
      r = { start: "2027-01-22", end: "2027-01-26", leaveType: "Annual" };
    assert.deepEqual(leaveDates(deps, args, r), [
      "2027-01-22",
      "2027-01-23",
      "2027-01-25",
    ]);
    const changed = db
      .prepare(
        "UPDATE hr_leave_rules SET count_off_days=1 WHERE company_id='CLS' AND project_id='LVR-A' AND name LIKE 'Annual%'",
      )
      .run().changes;
    assert.ok(changed);
    assert.equal(leaveDates(deps, args, r).length, 5);
    // Leave from before keeps no list of days, so its count does not change.
    assert.equal(
      count(
        "SELECT count(*) AS n FROM hr_requests r JOIN wf_instances w ON w.doc_id=r.id AND w.status='APPROVED' WHERE r.counted_on IS NOT NULL AND r.created_at<'2026-12-24'",
      ),
      0,
    );
  });
});

test("a company holiday is no absence and a punch on it is listed for HR", () => {
  trial(() => {
    const args = ["CLS", "LVR-A"];
    const { day, person: code } = db
      .prepare(
        "SELECT work_day AS day,person_code AS person FROM hr_attendance WHERE company_id='CLS' AND project_id='LVR-A' AND present=0 AND deleted_at IS NULL ORDER BY work_day DESC",
      )
      .get();
    const absent = (list) => list.filter((r) => r.label === "Absent").length;
    const daily = () =>
      readPunches(deps, person("suresh.k"), "daily", {
        projectId: "LVR-A",
        day,
        q: code,
      }).data.rows;
    assert.ok(absent(daily()));
    decide([
      {
        scope: "PROJECT",
        scopeId: "LVR-A",
        date: day,
        name: "Site day",
        decision: "HOLIDAY",
      },
    ]);
    const list = daily();
    assert.equal(absent(list), 0);
    assert.ok(list.some((r) => r.label === "Company holiday"));
    assert.ok(
      anomalies(db, args).some(
        (r) => r.workDay === day && r.label === "Worked on a holiday",
      ),
    );
  });
});

test("close dates pass over company holidays and the office's weekly off", () => {
  trial(() => {
    const actor = person("ravi.s"),
      before = closeDates(deps, actor, "2026-12").dept_due;
    decide([
      {
        scope: "COMPANY",
        date: before,
        name: "Close day",
        decision: "HOLIDAY",
      },
    ]);
    const after = closeDates(deps, actor, "2026-12").dept_due;
    assert.notEqual(after, before);
    assert.ok(calendarFor(deps, "CLS").isWorkingDay({ office: true }, after));
  });
});

test("a person sees their own state and permitted targets, without money", () => {
  const read = (login, range = {}) =>
    readCalendar(deps, person(login), {
      from: "2026-12-01",
      to: "2026-12-31",
      ...range,
    });
  registerCalendarFeed("money-check", () => [
    {
      id: "x",
      date: "2026-12-24",
      kind: "TEST",
      title: "Bill",
      amountPaise: 5,
      rate: 7,
    },
  ]);
  const pm = read("ramesh.p"),
    hr = read("suresh.k");
  registerCalendarFeed("money-check", () => []);
  assert.equal(pm.state.code, "TS");
  assert.equal(pm.project.code, "LVR-A");
  assert.equal(hr.state.code, "MP");
  assert.equal(hr.office, true);
  assert.ok(pm.targets.some((t) => t.kind === "WEEKLY"));
  assert.ok(pm.targets.every((t) => !t.project || t.project === "LVR-A"));
  assert.ok(!hr.targets.some((t) => t.module === "plan"));
  assert.ok(pm.monthly.length);
  for (const m of pm.monthly) {
    assert.ok(m.workDays > 0);
    assert.ok(m.done === null || m.done <= m.target);
  }
  assert.ok(!/paise|amount|rate"|value|₹/i.test(JSON.stringify([pm, hr])));
  assert.throws(() => read("ramesh.p", { to: "2028-12-31" }), { status: 422 });
});

test("the planner gets one item for a target on a day off and no date moves", () => {
  trial(() => {
    const line = db
      .prepare(
        "SELECT l.id,l.planned_on,l.project_id FROM plan_commitments l JOIN plan_documents d ON d.id=l.weekly_id AND d.state='APPROVED' WHERE l.done=0 ORDER BY l.planned_on",
      )
      .get();
    assert.ok(line);
    line.planned_on = "2026-12-28";
    db.prepare("UPDATE plan_commitments SET planned_on=? WHERE id=?").run(
      line.planned_on,
      line.id,
    );
    decide([
      {
        scope: "PROJECT",
        scopeId: line.project_id,
        date: line.planned_on,
        name: "Site day",
        decision: "HOLIDAY",
      },
    ]);
    const items = () =>
      count(
        "SELECT count(*) AS n FROM ui_work_items WHERE id=? AND completed_at IS NULL",
        "day-off:" + line.id + ":" + line.planned_on,
      );
    for (let i = 0; i < 2; i++)
      atomic(db, () => targetsOnDaysOff(deps, system));
    assert.equal(items(), 1);
    assert.equal(
      db
        .prepare("SELECT planned_on FROM plan_commitments WHERE id=?")
        .get(line.id).planned_on,
      line.planned_on,
    );
  });
});

async function login(user) {
  const base = "http://127.0.0.1:" + server.address().port + "/api/v1/";
  const signed = await fetch(base + "auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      origin,
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify({ user, password }),
  });
  assert.equal(signed.status, 200);
  const cookie = signed.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return async (path, body, status = 200) => {
    const res = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        cookie,
        origin,
        "Idempotency-Key": randomUUID(),
      },
      body: body && JSON.stringify(body),
    });
    const json = await res.json();
    assert.equal(
      res.status,
      status,
      user + " " + path + " " + json.error?.message,
    );
    return json.data;
  };
}
test("HR writes and submits, the Director approves, everyone hears it once, others are refused", async () => {
  const [hr, pm] = await Promise.all(["suresh.k", "ramesh.p"].map(login));
  const row = {
    scope: "PROJECT",
    scopeId: "LVR-A",
    date: "2027-10-02",
    name: "Gandhi Jayanti",
    decision: "WORKING",
  };
  await pm("core/company-holidays", undefined, 403);
  await pm("core/company-holidays", { rows: [row] }, 403);
  await pm("core/state-holidays?state=TS", undefined, 403);
  await hr(
    "core/state-holidays",
    { state: "TS", date: "2027-05-05", en: "X", kind: "GENERAL" },
    403,
  );
  // Work on a national holiday needs a reason and shows the warning.
  await hr("core/company-holidays", { rows: [row] }, 422);
  const draft = await hr("core/company-holidays", {
    rows: [{ ...row, reason: "Pour already begun" }],
  });
  assert.match(draft.warning, /labour law/);
  const { batches } = await hr("core/company-holidays/submit", {});
  await hr(
    "core/company-holidays",
    { rows: [{ ...row, decision: null }] },
    409,
  );
  const flow = workflow(deps),
    director = person("ravi.s"),
    paper = flow.protocol(director, {
      docType: "CORE_HOLIDAY",
      docId: batches[0],
    });
  assert.match(paper.details.days[0], /Pour already begun/);
  assert.deepEqual(paper.waitingWith.names, ["Ravi S"]);
  assert.throws(
    () =>
      flow.transition(
        person("suresh.k"),
        paper.taskId,
        "act",
        { action: "approve" },
        randomUUID(),
      ),
    { status: 403 },
  );
  flow.transition(
    director,
    paper.taskId,
    "act",
    { action: "approve" },
    randomUUID(),
  );
  const news = db
    .prepare(
      "SELECT user_id,count(*) AS n FROM ui_work_items WHERE id LIKE ? GROUP BY user_id",
    )
    .all("holiday-news:" + batches[0] + ":%");
  assert.ok(news.length);
  assert.ok(news.every((r) => r.n === 1));
  assert.ok(news.some((r) => r.user_id === "CLS:ramesh.p"));
  const mine = await pm("core/calendar?from=2027-10-01&to=2027-10-03");
  assert.equal(mine.days[1].status, "WORKING");
  assert.equal(
    count(
      "SELECT count(*) AS n FROM ntf_approval_alerts WHERE doc_type='CORE_HOLIDAY'",
    ) > 0,
    true,
  );
  assert.ok(
    board(deps, person("suresh.k"), { year: "2027" }).festivals.length > 20,
  );
});
