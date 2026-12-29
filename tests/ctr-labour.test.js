import test from "node:test";
import assert from "node:assert/strict";
import { db, deps, login, actor } from "./helpers/catchup.js";
import { advance, clock, messages } from "./helpers/auth.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { certificate } from "../seeds/demo/plant.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
const d = { ...deps, clock },
  one = (sql, ...args) => db.prepare(sql).get(...args),
  now = (at) => advance(Date.parse(at) - clock()),
  lake = "projectId=LVR-A",
  road = "projectId=NH44-B",
  firm = (code) =>
    one(
      "SELECT f.id FROM ctr_subcontractors f JOIN mdm_catalog c ON c.id=f.partner_id WHERE c.code=?",
      code,
    ).id,
  paper = (user, projectId, name = "Proof") =>
    files(withCtr(d)).generatedPdf(
      actor(user),
      { projectId, name: name + ".pdf" },
      certificate(name + " " + crypto.randomUUID(), "filed"),
      crypto.randomUUID(),
    ).id;
let bhavani, krishna;
async function act(user, docType, docId, body = {}, status = 200) {
  const p = await user(
    "workflow/protocol?docType=" + docType + "&docId=" + docId,
  );
  return user(
    "workflow/tasks/" + p.taskId + "/act",
    "POST",
    { action: "approve", comment: "Checked", ...body },
    status,
  );
}
test("committed and actual labour of the demo, day by day and by trade", async () => {
  now("2026-12-18T06:30:00Z");
  seedMaterial(d);
  assert.equal(seedMaterial(d), 0);
  bhavani = firm("BHC");
  krishna = firm("PILING");
  const pm = await login("ramesh.p"),
    qs = await login("mounika.s");
  const page = await pm("ctr/sub-labour?" + lake),
    b = page.firms.find((f) => f.id === bhavani);
  assert.deepEqual([page.from, page.to], ["2026-12-04", "2026-12-17"]);
  assert.deepEqual(
    [b.latest.committed, b.latest.actual, b.latest.shortfallBp, b.latest.word],
    [80, 58, 2750, "Shortfall"],
  );
  assert.equal(b.average, 71);
  assert.deepEqual(b.licence, { allowed: 100, over: [] });
  assert.deepEqual(
    b.latest.trades.map((x) => [x.trade, x.committed, x.actual, x.shortfallBp]),
    [
      ["Bar benders", 30, 22, 2667],
      ["Concrete gang", 50, 36, 2800],
    ],
  );
  // Only the last day is more than 20 % short.
  assert.deepEqual(
    b.days.filter((x) => x.short).map((x) => x.day),
    ["2026-12-17"],
  );
  assert.deepEqual(b.notReported, []);
  assert.deepEqual(
    b.days.filter((x) => x.word === "Day off").map((x) => x.day),
    ["2026-12-06", "2026-12-13"],
  );
  const k = (await qs("ctr/sub-labour?" + road)).firms.find(
    (f) => f.id === krishna,
  );
  assert.deepEqual(
    [k.latest.committed, k.latest.actual, k.latest.shortfallBp, k.average],
    [24, 22, 833, 23],
  );
  assert.equal(k.latest.word, "Reported");
  const man = await pm(
    "ctr/sub-manpower?" + lake + "&subcontractorId=" + bhavani,
  );
  assert.deepEqual(
    man.firms[0].commitments.map((m) => [m.order, m.trade, m.workers]),
    [
      ["WOP-0001", "Bar benders", 30],
      ["WOP-0001", "Concrete gang", 50],
    ],
  );
  assert.equal(man.firms[0].days.at(-1).actual, 58);
  // The subcontractor's page reads the same diary.
  const board = await pm(
    "ctr/subcontractors/" + bhavani + "/dashboard?" + lake,
  );
  assert.deepEqual(
    (board.rows ?? board.projects ?? [board])[0].site.labour[0],
    { day: "2026-12-17", actual: 58, committed: 80, shortfall: true },
  );
  // The Project Manager was told, once.
  assert.equal(
    one(
      "SELECT count(*) n FROM ui_work_items WHERE id=? AND user_id='CLS:ramesh.p' AND title LIKE '%Shortfall 27.50 \\%' ESCAPE '\\'",
      "ctr:labour:" + bhavani + ":LVR-A:2026-12-17",
    ).n,
    1,
  );
});
test("the site diary, the 20 % rule with its event and SMS, and the licence limit", async () => {
  advance(61000);
  const se = await login("kiran.j"),
    qs = await login("pavan.r"),
    root = { projectId: "LVR-A", subcontractorId: bhavani, day: "2026-12-18" },
    day = (bar, gang) => ({
      ...root,
      rows: [
        { trade: "Bar benders", workers: bar },
        { trade: "Concrete gang", workers: gang },
      ],
    }),
    events = () =>
      one(
        "SELECT count(*) n FROM wf_outbox WHERE event='ctr.labour.shortfall' AND json_extract(payload,'$.day')='2026-12-18'",
      ).n;
  // Today is open: nobody has written it down yet.
  let page = await se("ctr/sub-labour?" + lake + "&to=2026-12-18");
  assert.deepEqual(page.firms.find((f) => f.id === bhavani).notReported, [
    "2026-12-18",
  ]);
  await qs("ctr/sub-labour", "POST", day(30, 50), 403);
  await se("ctr/sub-labour", "POST", { ...day(1, 1), day: "2026-12-19" }, 422);
  await se("ctr/sub-labour", "POST", { ...root, rows: [] }, 422);
  await se("ctr/sub-labour", "POST", day(-1, 5), 422);
  const sent = messages.length;
  // 64 of 80 is exactly 20 %: no message.
  let row = await se("ctr/sub-labour", "POST", day(24, 40), 201);
  assert.deepEqual([row.shortfallBp, row.short], [2000, false]);
  assert.equal(messages.length, sent);
  assert.equal(events(), 0);
  // 63 of 80 is more than 20 %.
  const key = crypto.randomUUID();
  row = await se("ctr/sub-labour", "POST", day(24, 39), 201, key);
  assert.deepEqual([row.shortfallBp, row.short], [2125, true]);
  const sms = messages.at(-1);
  assert.deepEqual(
    [sms.kind, sms.channel, sms.recipients[0].name, sms.actual, sms.committed],
    ["labour-shortfall", "sms", "Srinivas B", 63, 80],
  );
  const task = () =>
    one(
      "SELECT * FROM ui_work_items WHERE id=?",
      "ctr:labour:" + bhavani + ":LVR-A:2026-12-18",
    );
  assert.equal(task().user_id, "CLS:ramesh.p");
  assert.equal(task().completed_at, null);
  // A correction that is still short does not send a second message.
  const count = messages.length;
  await se("ctr/sub-labour", "POST", day(24, 38), 201);
  assert.equal(messages.length, count);
  assert.equal(events(), 1);
  assert.equal(
    one("SELECT count(*) n FROM ctr_labour_days WHERE day='2026-12-18'").n,
    2,
  );
  // Corrected to a full day: the task goes.
  await se("ctr/sub-labour", "POST", day(30, 50), 201);
  assert.ok(task().completed_at);
  // Above the licence, the same day.
  row = await se("ctr/sub-labour", "POST", day(45, 60), 201);
  assert.equal(row.overLicence, true);
  page = await se("ctr/sub-labour?" + lake + "&to=2026-12-18");
  assert.deepEqual(page.firms.find((f) => f.id === bhavani).licence, {
    allowed: 100,
    over: [{ day: "2026-12-18", actual: 105 }],
  });
  assert.match(
    one(
      "SELECT detail FROM ui_work_items WHERE id=?",
      "ctr:licence:" + bhavani + ":LVR-A:2026-12-18",
    ).detail,
    /105 workers on site, licence allows 100/,
  );
  await se("ctr/sub-labour", "POST", day(30, 50), 201);
});
test("committed labour changes with a reason and keeps its history", async () => {
  advance(61000);
  const qs = await login("pavan.r"),
    se = await login("kiran.j"),
    path = "ctr/sub-manpower",
    order = { projectId: "LVR-A", workOrderId: "WOP-0001" },
    read = async () =>
      (await qs(path + "?" + lake + "&subcontractorId=" + bhavani)).firms[0]
        .commitments;
  const carpenter = {
    ...order,
    trade: "Carpenters",
    workers: 10,
    from: "2026-12-20",
    to: "2026-12-31",
  };
  await se(path, "POST", { ...carpenter, reason: "More" }, 403);
  await qs(path, "POST", carpenter, 422);
  await qs(path, "POST", { ...carpenter, reason: "Slab 13" }, 201);
  await qs(path, "POST", { ...carpenter, workers: 5, reason: "Slab 13" }, 409);
  const m = (await read()).find((x) => x.trade === "Carpenters");
  const change = { projectId: "LVR-A", workers: 14, version: m.version };
  await qs(path + "/" + m.id, "PATCH", change, 422);
  await qs(path + "/" + m.id, "PATCH", { ...change, reason: "Two shifts" });
  await qs(
    path + "/" + m.id,
    "PATCH",
    { ...change, reason: "Two shifts" },
    409,
  );
  const next = (await read()).find((x) => x.trade === "Carpenters");
  assert.deepEqual(
    [next.workers, next.reason, next.history[0].workers, next.history[0].by],
    [14, "Two shifts", 10, "Pavan R"],
  );
});
test("monthly compliance: due date, second person and minimum wages", async () => {
  advance(61000);
  const qs = await login("pavan.r"),
    com = await login("anil.m"),
    root = "ctr/sub-compliance",
    of = async (user, month) =>
      (
        await user(
          root + "?" + lake + "&month=" + month + "&subcontractorId=" + bhavani,
        )
      ).rows[0];
  const nov = await of(qs, "2026-11");
  assert.deepEqual(
    [nov.status, nov.verified.by, nov.verified.at.slice(0, 10), nov.dueOn],
    ["Verified", "Anil M", "2026-12-08", "2026-12-10"],
  );
  assert.ok(nov.items.every((i) => i.word === "OK"));
  // HR has no minimum in force for November: nothing is flagged.
  assert.ok(nov.wages.every((w) => w.word === "No minimum set"));
  assert.equal(nov.canEnter, false);
  // December is not over.
  const entry = {
    projectId: "LVR-A",
    subcontractorId: bhavani,
    month: "2026-12",
    items: {},
  };
  await qs(root, "POST", entry, 422);
  now("2027-01-05T06:30:00Z");
  const qs2 = await login("pavan.r");
  assert.equal((await of(qs2, "2026-12")).status, "Not due yet");
  let check = await qs2(
    "ctr/payment-check?" + lake + "&subcontractorId=" + bhavani,
  );
  assert.equal(check.word, "Clear");
  now("2027-01-11T06:30:00Z");
  const qs3 = await login("pavan.r"),
    com3 = await login("anil.m");
  assert.equal((await of(qs3, "2026-12")).status, "Missing");
  check = await qs3(
    "ctr/payment-check?" + lake + "&subcontractorId=" + bhavani,
  );
  assert.equal(check.word, "Hold");
  assert.deepEqual(
    check.reasons.map((x) => x.code),
    ["PF", "ESI", "WAGES", "BANK"],
  );
  assert.match(check.words, /PF challan and ECR missing, Dec 2026/);
  const ok = (name) => ({
      state: "OK",
      reference: name + "-1226",
      fileId: paper("pavan.r", "LVR-A", name),
    }),
    items = {
      PF: ok("PF"),
      ESI: { state: "MISSING", reference: "" },
      WAGES: ok("WAGES"),
      BANK: ok("BANK"),
    },
    wages = [
      { category: "Mason", skill: "Skilled", ratePaise: 95000 },
      { category: "Painter", skill: "Skilled", ratePaise: 80000 },
    ],
    body = { ...entry, items, wages, submit: true };
  await qs3(
    root,
    "POST",
    { ...body, items: { ...items, PF: { state: "OK", reference: "PF" } } },
    422,
  );
  await qs3(root, "POST", { ...body, wages: [] }, 422);
  await qs3(
    root,
    "POST",
    { ...body, items: { ...items, LICENCE: ok("LICENCE") } },
    422,
  );
  const saved = await qs3(root, "POST", body, 201);
  assert.equal(saved.status, "Waiting for verification");
  assert.deepEqual(
    saved.wages.map((w) => [w.word, w.minimumPaise]),
    [
      ["OK", 85000],
      ["Below minimum", 85000],
    ],
  );
  // The person who entered them cannot verify, and it is no surveyor's work.
  await qs3(
    root + "/" + saved.id + "/verify",
    "POST",
    { action: "verify", version: saved.version },
    403,
  );
  await com3(
    root + "/" + saved.id + "/verify",
    "POST",
    { action: "return", version: saved.version },
    422,
  );
  const back = await com3(root + "/" + saved.id + "/verify", "POST", {
    action: "return",
    version: saved.version,
    reason: "The bank proof is not clear",
  });
  assert.deepEqual(
    [back.status, back.remark],
    ["Sent back", "The bank proof is not clear"],
  );
  const again = await qs3(
    root,
    "POST",
    { ...body, version: back.version },
    201,
  );
  const done = await com3(root + "/" + again.id + "/verify", "POST", {
    action: "verify",
    version: again.version,
  });
  assert.equal(done.status, "Verified");
  check = await qs3(
    "ctr/payment-check?" + lake + "&subcontractorId=" + bhavani,
  );
  assert.deepEqual(
    check.reasons.map((x) => x.words),
    [
      "ESI challan missing, Dec 2026",
      "Wages below the minimum: Painter, Dec 2026",
    ],
  );
});
test("the payment check adds up every reason, and a waiver needs two people and an end", async () => {
  advance(61000);
  const pm = await login("ramesh.p"),
    fin = await login("lakshmi.v"),
    qs = await login("pavan.r"),
    path = "ctr/payment-check?" + lake + "&subcontractorId=" + bhavani,
    ask = {
      projectId: "LVR-A",
      subcontractorId: bhavani,
      month: "2026-12",
      items: ["ESI"],
      reason: "ESI portal is down",
      endsOn: "2027-01-20",
    };
  await qs("ctr/sub-waivers", "POST", ask, 403);
  await pm("ctr/sub-waivers", "POST", { ...ask, reason: "" }, 422);
  await pm("ctr/sub-waivers", "POST", { ...ask, endsOn: "2027-01-10" }, 422);
  await pm("ctr/sub-waivers", "POST", { ...ask, items: ["PF"] }, 422);
  // A bank change can never be waived.
  await pm("ctr/sub-waivers", "POST", { ...ask, items: ["BANK_CHANGE"] }, 422);
  const asked = await pm("ctr/sub-waivers", "POST", ask, 201),
    w = asked.waivers[0];
  assert.deepEqual(
    [asked.word, w.word, w.waitingWith],
    ["Hold", "Waiting for approval", "Lakshmi V"],
  );
  await pm("ctr/sub-waivers", "POST", ask, 409);
  await act(fin, "CTR_PAY_WAIVER", w.id);
  let check = await qs(path);
  assert.deepEqual(
    check.reasons.map((x) => [x.code, x.waived?.until ?? null]),
    [
      ["ESI", "2027-01-20"],
      ["MINWAGE", null],
    ],
  );
  assert.equal(check.words, "Wages below the minimum: Painter, Dec 2026");
  // Finance asks: then the Project Manager decides. Sent back, changed, asked again.
  const second = await fin(
      "ctr/sub-waivers",
      "POST",
      { ...ask, items: ["MINWAGE"], reason: "Rate corrected from January" },
      201,
    ),
    id = second.waivers.find((x) => x.state === "SUBMITTED").id;
  await act(pm, "CTR_PAY_WAIVER", id, {
    action: "return",
    comment: "Shorter please",
  });
  await fin("ctr/sub-waivers/" + id, "PATCH", {
    items: ["MINWAGE"],
    reason: "Rate corrected from January",
    endsOn: "2027-01-15",
  });
  await act(pm, "CTR_PAY_WAIVER", id);
  check = await qs(path);
  assert.deepEqual([check.word, check.words], ["Clear", ""]);
  // The day after its end the reason is back.
  now("2027-01-16T06:30:00Z");
  const later = await login("pavan.r");
  assert.equal(
    (await later(path)).words,
    "Wages below the minimum: Painter, Dec 2026",
  );
  // The register: licence, registration and bank change, all in one answer.
  db.prepare(
    "UPDATE ctr_subcontractors SET labour_licence_to='2027-01-10' WHERE id=?",
  ).run(bhavani);
  assert.match((await later(path)).words, /Labour licence expired/);
  const state = one("SELECT state FROM ctr_subcontractors WHERE id=?", bhavani);
  db.prepare(
    "UPDATE ctr_subcontractors SET state='BLACKLISTED' WHERE id=?",
  ).run(bhavani);
  assert.match((await later(path)).words, /^Registration: Blacklisted/);
  db.prepare(
    "UPDATE ctr_subcontractors SET state=?,labour_licence_to='2027-03-31' WHERE id=?",
  ).run(state.state, bhavani);
  // Switched off, only the holds of the register stay.
  const com = await login("anil.m");
  assert.ok(com);
  db.prepare(
    "INSERT INTO ctr_options(id,company_id,project_id,key,value,reason,created_at,created_by,updated_at,updated_by) VALUES('opt-labour','CLS','LVR-A','ctr.opt.labour_compliance','false','Test','2027','test','2027','test')",
  ).run();
  assert.deepEqual((await later(path)).reasons, []);
  const off = await later("ctr/sub-labour?" + lake);
  assert.deepEqual([off.enabled, off.firms], [false, []]);
  db.prepare("DELETE FROM ctr_options WHERE id='opt-labour'").run();
});
test("a held subcontractor is held on its bill, and Krishna Piling for the bank change", async () => {
  advance(61000);
  const qs = await login("mounika.s"),
    check = await qs(
      "ctr/payment-check?" + road + "&subcontractorId=" + krishna,
    );
  assert.equal(check.word, "Hold");
  assert.ok(check.reasons.some((x) => x.code === "BANK_CHANGE"));
  // The bank proof of a month is another item: it cannot waive the change.
  const manager = await login("venkat.s");
  for (const items of [["BANK"], ["BANK_CHANGE"]])
    await manager(
      "ctr/sub-waivers",
      "POST",
      {
        projectId: "NH44-B",
        subcontractorId: krishna,
        month: "2026-11",
        items,
        reason: "The bank letter is on its way",
        endsOn: "2027-12-31",
      },
      422,
    );
  assert.match(check.words, /Bank change not checked/);
  const bills = await qs("ctr/sub-bills?" + road + "&status=HOLD");
  assert.match(bills.rows[0].hold, /Bank change not checked/);
  await qs(
    "ctr/sub-bills/" + bills.rows[0].id + "/payment-check",
    "GET",
    undefined,
    409,
  );
});
test("wages paid on behalf are a debit note of the Project Manager", async () => {
  advance(61000);
  now("2027-01-16T09:30:00Z");
  const pm = await login("ramesh.p"),
    se = await login("kiran.j"),
    pd = await login("mahesh.r"),
    body = {
      workOrderId: "WOP-0001",
      kind: "WAGES_ON_BEHALF",
      day: "2026-12-28",
      words: "Wages of December paid to the bar benders",
      costCode: "LAB-CON",
      working: {
        from: "2026-12-21",
        to: "2026-12-26",
        workers: [
          { name: "Ramu", daysMilli: 6000, amountPaise: 540000 },
          { name: "Somu", daysMilli: 5500, amountPaise: 495000 },
        ],
      },
    };
  await pm("ctr/debit-notes", "POST", body, 422);
  const proof = () => paper("ramesh.p", "LVR-A", "Wage sheet");
  await se("ctr/debit-notes", "POST", { ...body, fileIds: [proof()] }, 403);
  const made = await pm(
    "ctr/debit-notes",
    "POST",
    { ...body, fileIds: [proof()] },
    201,
  );
  assert.equal(made.amount, 1035000);
  await pm("ctr/debit-notes/" + made.id + "/send", "POST", {});
  await pm("ctr/debit-notes/" + made.id + "/acknowledge", "POST", {
    code: messages.at(-1).code,
  });
  // The Project Director decides what the Project Manager made.
  await act(pd, "CTR_DEBIT_NOTE", made.id);
  const note = one("SELECT * FROM ctr_debit_notes WHERE id=?", made.id);
  assert.deepEqual([note.state, note.tax_paise], ["APPROVED", 0]);
  // The next bill takes it back as wages, beside the other debit notes.
  const m = one("SELECT * FROM ctr_measurements WHERE reference='JMS-0001'"),
    l = one(
      "SELECT * FROM ctr_measurement_lines WHERE measurement_id=? ORDER BY position LIMIT 1",
      m.id,
    ),
    copy = (table, row) =>
      db
        .prepare(
          `INSERT INTO ${table}(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => "?")})`,
        )
        .run(...Object.values(row));
  copy("ctr_measurements", { ...m, id: "next", reference: "JMS-0099" });
  copy("ctr_measurement_lines", { ...l, id: "next-1", measurement_id: "next" });
  const qs = await login("pavan.r"),
    preview = await qs("ctr/sub-bills/preview", "POST", {
      workOrderId: "WOP-0001",
      kind: "RA",
      lineIds: ["next-1"],
    });
  assert.deepEqual(
    preview.rows
      .filter((x) => x.code === "WAGES")
      .map((x) => [x.source, x.amount]),
    [[note.reference, 1035000]],
  );
});
test("people without the right, and people of another project, get nothing", async () => {
  advance(61000);
  const keeper = await login("naresh.p"),
    road2 = await login("gopal.k");
  for (const path of [
    "ctr/sub-labour",
    "ctr/sub-manpower",
    "ctr/sub-compliance",
    "ctr/payment-check",
  ]) {
    await keeper(
      path + "?" + lake + "&subcontractorId=" + bhavani,
      "GET",
      undefined,
      403,
    );
    await road2(
      path + "?" + lake + "&subcontractorId=" + bhavani,
      "GET",
      undefined,
      403,
    );
  }
  await keeper("ctr/sub-labour", "POST", { projectId: "LVR-A" }, 403);
});
