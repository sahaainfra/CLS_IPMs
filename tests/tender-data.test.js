import test from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { actor, db, login } from "./helpers/catchup.js";
import {
  migrateDown,
  migrateUp,
  openDatabase,
} from "../src/server/platform/db/index.js";
import { withBd } from "../src/server/modules/bd/index.js";
import { withEst } from "../src/server/modules/est/index.js";
import { withMdm } from "../src/server/modules/mdm/index.js";
import { createAward, submitAward } from "../src/server/modules/bd/awards.js";
import {
  createCredential,
  useCredential,
} from "../src/server/modules/bd/credentials.js";
import {
  createDecision,
  submitDecision,
} from "../src/server/modules/bd/decisions.js";
import {
  createLead,
  createOpportunity,
  submitLead,
} from "../src/server/modules/bd/leads.js";
import {
  closeLost,
  createDeposit,
  createSubmission,
  issueDeposit,
  recordBid,
  saveResults,
  submitBid,
  submitDeposit,
  tickBid,
} from "../src/server/modules/bd/submissions.js";
import {
  addAddendum,
  addMember,
  addQuery,
  addTask,
  answerQuery,
  checkEligibility,
  finishTask,
  saveBoq,
  saveSchedules,
  sendQuery,
} from "../src/server/modules/bd/tenderParts.js";
import {
  tenderList,
  tenderRecord,
  tenderWork,
} from "../src/server/modules/bd/tenderRead.js";
import {
  createTender,
  submitTender,
} from "../src/server/modules/bd/tenders.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { scoreOf, scoreWeights } from "../src/shared/tenders.js";
// Ten in the morning of 20 December 2026 in India, unless a test says another day.
const at = (day = "2026-12-20", time = "10:00") =>
    withBd(
      withEst(
        withMdm({
          db,
          config: { mode: "test", demo: true },
          clock: () => Date.parse(day + "T" + time + ":00+05:30"),
        }),
      ),
    ),
  deps = at();
const crore = 1_000_000_000;
const one = (sql, ...args) => db.prepare(sql).get(...args);
const idOf = (reference) =>
  one("SELECT id FROM tdr_tenders WHERE reference=?", reference).id;
const key = () => crypto.randomUUID();
const fails = (status, run, words) =>
  assert.throws(
    run,
    (e) =>
      (e.status === status && (!words || e.message.includes(words))) ||
      assert.fail(e.status + " " + e.message),
  );
const naveen = actor("naveen.r"),
  kavitha = actor("kavitha.j"),
  lakshmi = actor("lakshmi.k"),
  vamsi = actor("vamsi.d"),
  ravi = actor("ravi.s"),
  accounts = actor("lakshmi.v");
const approve = (type, id, people, d = deps) => {
  for (const who of people)
    workflow(d).transition(
      actor(who),
      workflow(d).protocol(actor(who), { docType: type, docId: id }).taskId,
      "act",
      { action: "approve" },
      key(),
    );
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
const sessions = new Map();
const as = async (who) => {
  if (!sessions.has(who)) sessions.set(who, await login(who));
  return sessions.get(who);
};
const tender = {
  nitNo: "TEST/1",
  portal: "CPPP",
  nameOfWork: "Test work",
  clientCode: "CL-LDL",
  bidType: "ITEM_RATE",
  disciplines: ["CIVIL"],
  estimatedPaise: 10 * crore,
  emdPaise: crore / 100,
  feePaise: 500000,
  publishedOn: "2026-12-10",
  prebidAt: "2026-12-14T11:00",
  submissionAt: "2026-12-22T15:00",
  openingAt: "2026-12-23T11:00",
};
// A tender that is approved, and one that is a go.
function approved(more = {}) {
  const { id } = createTender(deps, naveen, { ...tender, ...more }, key());
  submitTender(deps, naveen, id, key());
  approve("TDR_TENDER", id, ["kavitha.j"]);
  return id;
}
function costing(more) {
  const id = approved(more),
    d = createDecision(
      deps,
      kavitha,
      id,
      { decision: "GO", reasons: "A test", bidCostBudgetPaise: 5000000 },
      key(),
    );
  submitDecision(deps, kavitha, d.id, key());
  approve("TDR_BID_DECISION", d.id, ["anil.m", "ravi.s"]);
  return id;
}
const stage = (id) => one("SELECT stage FROM tdr_tenders WHERE id=?", id).stage;

test("each person sees the tenders they are on, in the list, the record, the files and the work", async () => {
  const refs = async (who) =>
    (await (await as(who))("bd/tenders")).rows.map((r) => r.reference);
  const all = [
    "TDR-0018",
    "TDR-0021",
    "TDR-0027",
    "TDR-0023",
    "TDR-0026",
    "TDR-0011",
    "TDR-0014",
    "TDR-0015",
    "TDR-0019",
  ];
  for (const who of ["kavitha.j", "ravi.s", "anil.m"])
    assert.deepEqual(await refs(who), all, who);
  assert.deepEqual(await refs("lakshmi.k"), [
    "TDR-0021",
    "TDR-0027",
    "TDR-0023",
  ]);
  assert.deepEqual(await refs("vamsi.d"), ["TDR-0018", "TDR-0026"]);
  // Two people on tenders of two clients: neither opens the other's.
  const mine = await as("lakshmi.k"),
    other = await as("vamsi.d"),
    towers = idOf("TDR-0021"),
    bridge = idOf("TDR-0018");
  assert.equal((await mine("bd/tenders/" + towers)).reference, "TDR-0021");
  for (const path of ["", "/boq", "/boq.xlsx"]) {
    await other("bd/tenders/" + towers + path, "GET", undefined, 404);
    await mine("bd/tenders/" + bridge + path, "GET", undefined, 404);
  }
  await other("bd/tenders/" + towers + "/tasks/x/done", "POST", {}, 404);
  // The supporting document follows the tender.
  const [nit] = (await mine("bd/tenders/" + towers)).documents;
  assert.equal(nit.title, "NIT");
  assert.ok(
    (await mine(nit.url.slice(8))).subarray(0, 5).equals(Buffer.from("%PDF-")),
  );
  const { file_id } = one(
    "SELECT file_id FROM tdr_documents WHERE id=?",
    nit.id,
  );
  await other("core/files/" + file_id, "GET", undefined, 403);
  const files = "core/record-files?entityType=tdr_tenders&entityId=" + towers;
  await other(files, "GET", undefined, 403);
  assert.equal((await mine(files)).length, 7);
  // She prices the tender and does not change its papers.
  await mine(
    "bd/tenders/" + towers + "/documents",
    "POST",
    { kind: "NIT", title: "Another" },
    403,
  );
  // A person without the right gets nothing.
  for (const path of ["bd/tenders", "bd/work", "bd/tenders/" + towers])
    await (
      await as("raju.k")
    )(path, "GET", undefined, 403);
});

test("a record hides the parts a person has no right to", () => {
  const seen = tenderRecord(deps, lakshmi, idOf("TDR-0021")),
    full = tenderRecord(deps, kavitha, idOf("TDR-0021"));
  for (const part of [
    "decision",
    "deposits",
    "bid",
    "results",
    "award",
    "opportunity",
    "lead",
  ])
    assert.equal(seen[part], null, part);
  assert.equal(seen.credentials.length, 2);
  assert.equal(full.bid.estimate.reference, "EST-0012");
  assert.equal(full.bid.estimate.state, "SUBMITTED");
  // The figure of the estimate has the right of Estimates: an executive of
  // tenders without it sees the bid, not the estimate behind it.
  const executive = {
    ...naveen,
    roles: naveen.roles.filter((r) => r.code === "TDREX"),
  };
  const bid = tenderRecord(deps, executive, idOf("TDR-0021")).bid;
  assert.deepEqual(
    [bid.quotePaise, bid.estimate, bid.estimatePaise],
    [147850000000, null, null],
  );
  assert.doesNotMatch(
    JSON.stringify(tenderWork(deps, lakshmi).rows),
    /EMD-0031|AW-0006/,
  );
});

test("the list is searched, filtered and paged in the database", async () => {
  const get = await as("kavitha.j"),
    refs = async (q) =>
      (await get("bd/tenders?" + q)).rows.map((r) => r.reference);
  assert.deepEqual(await refs("q=bhopal"), ["TDR-0027"]);
  assert.deepEqual(await refs("q=LDL/CIV/2026/09"), ["TDR-0023"]);
  assert.deepEqual(await refs("q=national highways"), ["TDR-0018", "TDR-0026"]);
  assert.equal((await refs("group=live")).length, 5);
  assert.deepEqual(await refs("group=closed"), [
    "TDR-0011",
    "TDR-0014",
    "TDR-0015",
    "TDR-0019",
  ]);
  assert.deepEqual(await refs("stage=OPEN"), ["TDR-0023", "TDR-0026"]);
  const second = await get("bd/tenders?size=4&page=2");
  assert.deepEqual(
    [second.rows.map((r) => r.reference), second.page],
    [
      ["TDR-0026", "TDR-0011", "TDR-0014", "TDR-0015"],
      { page: 2, size: 4, total: 9 },
    ],
  );
  for (const bad of [
    "page=0",
    "size=101",
    "stage=X",
    "group=x",
    "group=constructor",
  ])
    await get("bd/tenders?" + bad, "GET", undefined, 422);
  // A tender somebody typed with a wild card is a plain word.
  assert.deepEqual(await refs("q=%25"), []);
});

test("what is to do comes from the records, with the person each thing waits for", () => {
  const rows = (who) =>
    tenderWork(deps, who).rows.map((r) => [
      r.kind,
      r.reference,
      r.due,
      r.person,
    ]);
  assert.deepEqual(rows(ravi), [
    ["AWARD", "AW-0006", "2026-12-18", "Ravi S"],
    ["QUERY", "Q-3", "2026-12-19", "Naveen R"],
    ["DEPOSIT", "EMD-0031", "2026-12-20", "Lakshmi V"],
    ["TENDER", "TDR-0026", "2026-12-21", "Vamsi D"],
    ["TENDER", "TDR-0021", "2026-12-23", "Lakshmi K"],
    ["TENDER", "TDR-0027", "2027-01-06", "Kavitha J"],
    ["TENDER", "TDR-0023", "2027-01-08", "Lakshmi K"],
  ]);
  assert.deepEqual(rows(vamsi), [
    ["TENDER", "TDR-0026", "2026-12-21", "Vamsi D"],
  ]);
  // The last yes wins the tender, and it waits for its project.
  aside(() => {
    const id = idOf("TDR-0018"),
      award = tenderRecord(deps, ravi, id).award;
    approve("TDR_AWARD", award.id, ["ravi.s"]);
    const r = tenderRecord(deps, ravi, id);
    assert.equal(r.stage, "WON");
    assert.equal(r.opportunity.stage, "WON");
    assert.equal(
      r.deposits.find((d) => d.kind === "EMD").refundDueOn,
      "2026-12-20",
    );
    assert.deepEqual(rows(ravi)[0], [
      "HANDOVER",
      "AW-0006",
      "2026-12-18",
      "Kavitha J",
    ]);
    fails(409, () => closeLost(deps, kavitha, id, { reason: "Price" }));
  });
});

test("a lead becomes an opportunity once, after its check", () =>
  aside(() => {
    const body = {
      title: "Hospital block",
      clientName: "City trust",
      source: "NETWORK",
      score: 60,
    };
    fails(403, () => createLead(deps, lakshmi, body, key()));
    for (const bad of [
      { title: "" },
      { source: "X" },
      { score: 101 },
      { clientName: "" },
      { clientCode: "NOBODY" },
      // A supplier is not a client.
      { clientCode: "TILES" },
      { estimatePaise: 1.5 },
    ])
      fails(422, () => createLead(deps, naveen, { ...body, ...bad }, key()));
    const lead = createLead(deps, naveen, body, key());
    assert.match(lead.reference, /^LEAD-\d{4}$/);
    fails(422, () =>
      createOpportunity(deps, naveen, { leadId: lead.id }, key()),
    );
    fails(403, () => submitLead(deps, kavitha, lead.id, key()));
    submitLead(deps, naveen, lead.id, key());
    fails(409, () => submitLead(deps, naveen, lead.id, key()));
    approve("BD_LEAD", lead.id, ["kavitha.j"]);
    const o = createOpportunity(deps, naveen, { leadId: lead.id }, key()),
      row = one("SELECT * FROM bd_opportunities WHERE id=?", o.id);
    assert.deepEqual(
      [row.title, row.client_name, row.source, row.stage],
      ["Hospital block", "City trust", "NETWORK", "IDENTIFIED"],
    );
    fails(422, () =>
      createOpportunity(deps, naveen, { leadId: lead.id }, key()),
    );
    fails(422, () =>
      createOpportunity(deps, naveen, { ...body, stage: "WON" }, key()),
    );
  }));

test("a new tender starts with its checks, and refuses what does not fit", () =>
  aside(() => {
    fails(403, () => createTender(deps, lakshmi, tender, key()));
    for (const bad of [
      { portal: "X" },
      { bidType: "toString" },
      { nameOfWork: " " },
      { disciplines: [] },
      { disciplines: ["CIVIL", "CIVIL"] },
      { disciplines: ["POOLS"] },
      { stateCode: "ZZ" },
      { clientCode: "" },
      { emdPaise: -1 },
      { submissionAt: "2026-12-22T25:00" },
      { submissionAt: "2026-02-30T15:00" },
      { submissionAt: "2026-12-13T15:00" },
      { openingAt: "2026-12-22T14:00" },
      { ownerId: "CLS:raju.k" },
      { opportunityId: "x" },
    ])
      fails(422, () =>
        createTender(deps, naveen, { ...tender, ...bad }, key()),
      );
    const { id, reference } = createTender(deps, naveen, tender, key());
    assert.equal(reference, "TDR-0028");
    fails(409, () => createTender(deps, naveen, tender, key()), "NIT number");
    const r = tenderRecord(deps, kavitha, id);
    assert.deepEqual(
      [r.stage, r.paper.state, r.submissionAt],
      ["OPEN", "DRAFT", "2026-12-22T09:30:00.000Z"],
    );
    assert.deepEqual(
      r.eligibility.map((e) => [e.code, e.met]),
      [
        "TURNOVER",
        "SIMILAR_WORK",
        "NET_WORTH",
        "REGISTRATION",
        "JOINT_VENTURE",
        "BID_CAPACITY",
      ].map((code) => [code, "CHECK"]),
    );
    // No decision before the tender is approved.
    fails(409, () =>
      createDecision(
        deps,
        kavitha,
        id,
        { decision: "GO", reasons: "x" },
        key(),
      ),
    );
  }));

test("the go or no-go is scored by the server and moves the tender", () =>
  aside(() => {
    assert.equal(
      Object.values(scoreWeights).reduce((x, y) => x + y),
      100,
    );
    assert.equal(
      scoreOf({ fit: 5, margin: 5, risk: 5, capacity: 5, competition: 5 }),
      100,
    );
    assert.equal(
      scoreOf({ fit: 4, margin: 4, risk: 3, capacity: 4, competition: 3 }),
      73,
    );
    const id = approved(),
      go = { decision: "GO", reasons: "A test" };
    fails(403, () => createDecision(deps, naveen, id, go, key()));
    fails(422, () =>
      createDecision(deps, kavitha, id, { ...go, reasons: "" }, key()),
    );
    fails(422, () =>
      createDecision(deps, kavitha, id, { ...go, scores: { fit: 6 } }, key()),
    );
    // The bid costs money, so nothing of it starts before the go.
    fails(409, () =>
      createDeposit(deps, naveen, id, { kind: "FEE", form: "ONLINE" }, key()),
    );
    fails(409, () =>
      createSubmission(deps, naveen, id, { quotePaise: 1000 }, key()),
    );
    const d = createDecision(
      deps,
      kavitha,
      id,
      {
        ...go,
        scores: { fit: 1, margin: 1, risk: 1, capacity: 1, competition: 1 },
      },
      key(),
    );
    assert.equal(d.score, 20);
    fails(409, () => createDecision(deps, kavitha, id, go, key()));
    submitDecision(deps, kavitha, d.id, key());
    assert.equal(stage(id), "GO_NO_GO");
    assert.equal(tenderRecord(deps, kavitha, id).decision.advice, "NO_GO");
    fails(403, () => approve("TDR_BID_DECISION", d.id, ["kavitha.j"]));
    approve("TDR_BID_DECISION", d.id, ["anil.m", "ravi.s"]);
    assert.equal(stage(id), "COSTING");
    // A no-go closes the tender.
    const other = approved({ nitNo: "TEST/2" }),
      no = createDecision(
        deps,
        kavitha,
        other,
        { decision: "NO_GO", reasons: "Capacity" },
        key(),
      );
    submitDecision(deps, kavitha, no.id, key());
    approve("TDR_BID_DECISION", no.id, ["anil.m", "ravi.s"]);
    assert.equal(tenderRecord(deps, kavitha, other).stage, "NO_BID");
    fails(409, () => addQuery(deps, naveen, other, { question: "Why?" }));
  }));

test("a rejected go or no-go can be made again", () =>
  aside(() => {
    const id = approved(),
      go = { decision: "GO", reasons: "A test" },
      d = createDecision(deps, kavitha, id, go, key());
    submitDecision(deps, kavitha, d.id, key());
    const flow = workflow(deps),
      anil = actor("anil.m");
    flow.transition(
      anil,
      flow.protocol(anil, { docType: "TDR_BID_DECISION", docId: d.id }).taskId,
      "act",
      { action: "reject", comment: "Not this one" },
      key(),
    );
    assert.equal(stage(id), "GO_NO_GO");
    const next = createDecision(deps, kavitha, id, go, key());
    submitDecision(deps, kavitha, next.id, key());
    approve("TDR_BID_DECISION", next.id, ["anil.m", "ravi.s"]);
    assert.equal(stage(id), "COSTING");
  }));

test("the bid capacity is worked out, a corrigendum moves the date and keeps the old one", () =>
  aside(() => {
    const id = approved(),
      capacity = {
        turnoverPaise: 180 * crore,
        yearsMilli: 2500,
        factorMilli: 2000,
        balancePaise: 488 * crore,
      },
      check = (code, b, who = naveen) =>
        checkEligibility(deps, who, id, code, b);
    fails(403, () => check("TURNOVER", { met: "YES" }, lakshmi));
    // Nobody types that the capacity is enough.
    fails(422, () => check("BID_CAPACITY", { met: "YES" }));
    fails(422, () => check("TURNOVER", { met: "MAYBE" }));
    fails(422, () => check("TURNOVER", { met: "YES", credentialId: "x" }));
    fails(422, () => check("constructor", { met: "YES" }));
    assert.equal(check("BID_CAPACITY", { capacity }).met, "YES");
    const row = tenderRecord(deps, kavitha, id).eligibility.at(-1);
    assert.deepEqual(
      [row.oursPaise, row.requiredPaise],
      [412 * crore, 10 * crore],
    );
    assert.equal(
      check("BID_CAPACITY", { capacity, requiredPaise: 412 * crore + 1 }).met,
      "NO",
    );
    // More work in hand than capacity: below zero, and not enough.
    check("BID_CAPACITY", {
      capacity: { ...capacity, balancePaise: 950 * crore },
    });
    assert.equal(
      one("SELECT capacity_paise n FROM tdr_tenders WHERE id=?", id).n,
      -50 * crore,
    );
    fails(422, () =>
      check("BID_CAPACITY", {
        capacity: { ...capacity, turnoverPaise: Number.MAX_SAFE_INTEGER },
      }),
    );
    check("JOINT_VENTURE", { waivedReason: "Bidding alone" });
    assert.equal(tenderRecord(deps, kavitha, id).eligibility[4].met, "WAIVED");
    // The date.
    const add = (b) =>
      addAddendum(deps, naveen, id, {
        issuedOn: "2026-12-20",
        title: "Moved",
        ...b,
      });
    fails(422, () => add({ dates: { ownerId: "x" } }));
    fails(422, () => add({ dates: { submissionAt: "2026-12-12T11:00" } }));
    fails(422, () => add({ issuedOn: "2026-12-21" }));
    assert.equal(
      add({
        dates: {
          submissionAt: "2026-12-29T15:00",
          openingAt: "2026-12-30T11:00",
        },
      }).number,
      "Corrigendum 1",
    );
    const r = tenderRecord(deps, kavitha, id);
    assert.equal(r.submissionAt, "2026-12-29T09:30:00.000Z");
    assert.deepEqual(r.dates.map((x) => [x.field, x.old]).sort(), [
      ["opening_at", "2026-12-23T05:30:00.000Z"],
      ["submission_at", "2026-12-22T09:30:00.000Z"],
    ]);
  }));

test("queries, the team and its tasks", async () => {
  aside(() => {
    const id = approved(),
      q = addQuery(deps, naveen, id, {
        clause: "Clause 1",
        question: "Is it so?",
      });
    fails(409, () => answerQuery(deps, naveen, id, q.id, { answer: "Yes" }));
    fails(422, () =>
      sendQuery(deps, naveen, id, q.id, {
        askedOn: "2026-12-20",
        replyBy: "2026-12-19",
      }),
    );
    sendQuery(deps, naveen, id, q.id, { replyBy: "2026-12-22" });
    fails(422, () =>
      answerQuery(deps, naveen, id, q.id, {
        answer: "Yes",
        answeredOn: "2026-12-19",
      }),
    );
    // A query of one tender does not answer on another.
    const other = approved({ nitNo: "TEST/3" });
    fails(404, () => answerQuery(deps, naveen, other, q.id, { answer: "Yes" }));
    answerQuery(deps, naveen, id, q.id, { answer: "Yes" });
    // Only people of tenders join, and only the team gets tasks.
    fails(422, () =>
      addMember(deps, naveen, id, { userId: actor("raju.k").userId }),
    );
    const task = {
      title: "Rates",
      assigneeId: vamsi.userId,
      dueOn: "2026-12-21",
    };
    fails(422, () => addTask(deps, naveen, id, task), "team first");
    fails(404, () => tenderRecord(deps, vamsi, id));
    addMember(deps, naveen, id, { userId: vamsi.userId });
    fails(409, () => addMember(deps, naveen, id, { userId: vamsi.userId }));
    const { id: t } = addTask(deps, naveen, id, task),
      item = () =>
        one("SELECT * FROM ui_work_items WHERE id=?", "BD-TASK-" + t);
    assert.deepEqual(
      [item().user_id, item().due],
      [vamsi.userId, "2026-12-21"],
    );
    addMember(deps, naveen, id, { userId: lakshmi.userId });
    fails(403, () => finishTask(deps, lakshmi, id, t));
    finishTask(deps, vamsi, id, t);
    assert.ok(item().completed_at);
    fails(409, () => finishTask(deps, vamsi, id, t));
  });
  // The person closes the task on the page, once for one key.
  const get = await as("vamsi.d"),
    id = idOf("TDR-0026"),
    [task] = (await get("bd/tenders/" + id)).tasks,
    path = "bd/tenders/" + id + "/tasks/" + task.id + "/done",
    once = key();
  assert.equal(task.mine, true);
  await get(path, "POST", {}, 200, once);
  await get(path, "POST", {}, 200, once);
  await get(path, "POST", {}, 409);
  assert.ok((await get("bd/tenders/" + id)).tasks[0].doneAt);
  assert.equal(
    one(
      "SELECT count(*) n FROM core_audit WHERE entity='tdr_team_tasks' AND record_id=?",
      task.id,
    ).n,
    2,
  );
});

test("a tender is priced from released editions, and its items from them", () =>
  aside(() => {
    const id = approved({ disciplines: ["CIVIL", "HORTICULTURE"] }),
      save = (schedules) => saveSchedules(deps, naveen, id, { schedules }),
      civil = { code: "CPWD-DSR-CIV", year: "2023", indexMilli: 112000 };
    fails(
      422,
      () => save([{ code: "APRB-SSR-RB", year: "2025-26" }]),
      "released",
    );
    fails(422, () => save([{ code: "NONE", year: "2023" }]));
    fails(422, () => save([civil, civil]));
    save([civil]);
    const item = {
        part: "Block",
        book: "CPWD-DSR-CIV",
        year: "2023",
        code: "2.01",
        quantityMilli: 1500,
      },
      put = (items) => saveBoq(deps, naveen, id, { items });
    fails(422, () => put([]));
    fails(422, () => put([item, { ...item, quantityMilli: 0 }]), "row 2");
    fails(422, () => put([{ ...item, code: "99.99" }]), "row 1");
    fails(
      422,
      () => put([{ ...item, book: "CPWD-HORT", code: "1.01" }]),
      "row 1",
    );
    put([
      item,
      {
        part: "Block",
        discipline: "HORTICULTURE",
        code: "N-1",
        description: "Lawn",
        unit: "sqm",
        quantityMilli: 1000,
      },
    ]);
    let { boq } = tenderRecord(deps, kavitha, id);
    // 1.5 cum at 212.40 rupees and 112 %: 356.83 rupees to the paisa.
    assert.equal(
      boq.groups[0].amountPaise,
      Math.round(((1500 * 21240) / 1000) * 1.12),
    );
    assert.deepEqual(
      [boq.items, boq.amountPaise, boq.groups[1].amountPaise],
      [2, null, null],
    );
    fails(
      409,
      () => save([{ code: "CPWD-HORT", year: "2023" }]),
      "takes its rates",
    );
    put([item]);
    ({ boq } = tenderRecord(deps, kavitha, id));
    assert.deepEqual([boq.items, boq.amountPaise], [1, 35683]);
  }));

test("two books in one discipline keep their own index, and a heading or an item without a rate has no price", () =>
  aside(() => {
    const id = approved(),
      item = (book, year) =>
        one(
          "SELECT i.code,i.rate_paise AS rate FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE b.company_wide=1 AND b.code=? AND b.year_label=? AND i.rate_paise>0 ORDER BY i.rowid",
          book,
          year,
        ),
      civil = item("CPWD-DSR-CIV", "2023"),
      state = item("MPPWD-SOR-BLD", "2025"),
      line = (book, year, code) => ({
        part: "Block",
        book,
        year,
        code,
        quantityMilli: 1000,
      }),
      put = (items) => saveBoq(deps, naveen, id, { items }),
      boq = () => tenderRecord(deps, kavitha, id).boq;
    saveSchedules(deps, naveen, id, {
      schedules: [
        { code: "CPWD-DSR-CIV", year: "2023", indexMilli: 112000 },
        { code: "MPPWD-SOR-BLD", year: "2025" },
      ],
    });
    const two = [
      line("CPWD-DSR-CIV", "2023", civil.code),
      line("MPPWD-SOR-BLD", "2025", state.code),
    ];
    put(two);
    const [group] = boq().groups;
    assert.deepEqual(
      [group.items, group.unpriced, group.book, group.indexMilli],
      [2, 0, "CPWD-DSR-CIV 2023, MPPWD-SOR-BLD 2025", null],
    );
    assert.equal(
      boq().amountPaise,
      Math.round(civil.rate * 1.12) + state.rate,
    );
    const heading = one(
      "SELECT i.code FROM ra_sor_items i JOIN ra_sor_books b ON b.id=i.book_id WHERE b.code='CPWD-DSR-CIV' AND b.year_label='2023' AND i.rate_kind='NOT_PRICED'",
    );
    fails(
      422,
      () => put([line("CPWD-DSR-CIV", "2023", heading.code)]),
      "row 1",
    );
    // An item priced by its analysis stands in the bill without a rate.
    db.prepare(
      "UPDATE ra_sor_items SET rate_kind='AS_PER_ANALYSIS',rate_paise=0 WHERE code=? AND book_id IN (SELECT id FROM ra_sor_books WHERE code='MPPWD-SOR-BLD')",
    ).run(state.code);
    assert.deepEqual(
      [boq().groups[0].unpriced, boq().amountPaise],
      [1, null],
    );
  }));
test("a tender that was refused is closed, and its NIT number is free again", () =>
  aside(() => {
    const { id, reference } = createTender(
      deps,
      naveen,
      { ...tender, prebidAt: "2026-12-10T04:00" },
      key(),
    );
    submitTender(deps, naveen, id, key());
    workflow(deps).transition(
      kavitha,
      workflow(deps).protocol(kavitha, { docType: "TDR_TENDER", docId: id })
        .taskId,
      "act",
      { action: "reject", comment: "Not our kind of work" },
      key(),
    );
    const refs = (group) =>
      tenderList(deps, kavitha, { group }).rows.map((r) => r.reference);
    assert.ok(!refs("live").includes(reference));
    assert.ok(refs("closed").includes(reference));
    fails(
      409,
      () => addQuery(deps, naveen, id, { question: "Which soil?" }),
      "closed",
    );
    assert.ok(createTender(deps, naveen, tender, key()).id);
  }));
test("Accounts finds every deposit in the work of tenders, and nothing else of them", () => {
  const rows = tenderWork(deps, actor("suresh.b")).rows;
  assert.deepEqual(
    rows.map((r) => [r.kind, r.reference]),
    [["DEPOSIT", "EMD-0031"]],
  );
});
test("the last day for bids is a day in India", () =>
  aside(() => {
    const id = costing({
        submissionAt: "2026-12-23T02:00",
        openingAt: "2026-12-23T11:00",
      }),
      d = createDeposit(
        deps,
        naveen,
        id,
        { kind: "EMD", form: "BANK_GUARANTEE" },
        key(),
      ),
      paper = { instrumentNo: "BG-2", bank: "Bank", issuedOn: "2026-12-20" };
    submitDeposit(deps, naveen, d.id, key());
    approve("TDR_EMD", d.id, ["anil.m", "lakshmi.v", "ravi.s"]);
    fails(
      422,
      () =>
        issueDeposit(deps, accounts, d.id, { ...paper, validTo: "2026-12-23" }),
      "ends before",
    );
    issueDeposit(deps, accounts, d.id, { ...paper, validTo: "2026-12-24" });
  }));
test("the items of TDR-0027 come out in one Excel file", async () => {
  const get = await as("lakshmi.k"),
    id = idOf("TDR-0027"),
    { boq, schedules, documents } = await get("bd/tenders/" + id);
  assert.deepEqual(
    boq.groups.map((g) => [g.discipline, g.items, g.book, g.indexMilli]),
    [
      ["CIVIL", 142, "CPWD-DSR-CIV 2023", 112000],
      ["ELECTRICAL", 31, "CPWD-DSR-EM 2023", 112000],
      ["HORTICULTURE", 11, "CPWD-HORT 2023", 112000],
    ],
  );
  // With the index it is the estimated cost of the NIT, to the paisa.
  assert.deepEqual([boq.items, boq.amountPaise], [184, 2486400000000 / 100]);
  assert.equal(schedules.length, 3);
  assert.deepEqual(
    documents.map((d) => d.kind),
    ["NIT", "BOQ"],
  );
  const page = await get("bd/tenders/" + id + "/boq?size=100&page=2");
  assert.deepEqual([page.rows.length, page.page.total], [84, 184]);
  const file = await get("bd/tenders/" + id + "/boq.xlsx"),
    sheets = parts(file);
  assert.equal(sheets.length, 3);
  assert.equal(
    sheets.reduce((n, xml) => n + xml.split("<row").length - 2, 0),
    184,
  );
  assert.match(sheets[0], /Earth work by machine/);
});
// The sheets of a workbook, from the central list of the zip file.
function parts(zip) {
  const found = [];
  let at = zip.readUInt32LE(zip.length - 6);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const [size, name, extra, note, start] = [
      zip.readUInt32LE(at + 20),
      zip.readUInt16LE(at + 28),
      zip.readUInt16LE(at + 30),
      zip.readUInt16LE(at + 32),
      zip.readUInt32LE(at + 42),
    ];
    if (
      zip.toString("utf8", at + 46, at + 46 + name).includes("worksheets/sheet")
    ) {
      const from =
          start +
          30 +
          zip.readUInt16LE(start + 26) +
          zip.readUInt16LE(start + 28),
        data = zip.subarray(from, from + size);
      found.push(
        (zip.readUInt16LE(at + 10) ? inflateRawSync(data) : data).toString(
          "utf8",
        ),
      );
    }
    at += 46 + name + extra + note;
  }
  return found;
}

test("EMD and fee go through approval and reach the books once", () =>
  aside(() => {
    const id = costing(),
      emd = { kind: "EMD", form: "BANK_GUARANTEE" };
    fails(403, () => createDeposit(deps, accounts, id, emd, key()));
    fails(
      422,
      () => createDeposit(deps, naveen, id, { ...emd, amountPaise: 5 }, key()),
      "another amount",
    );
    fails(422, () =>
      createDeposit(deps, naveen, id, { ...emd, form: "CASH" }, key()),
    );
    const d = createDeposit(deps, naveen, id, emd, key());
    fails(409, () => createDeposit(deps, naveen, id, emd, key()));
    const paper = {
      instrumentNo: "BG-1",
      bank: "Demo Bank",
      issuedOn: "2026-12-20",
      validTo: "2027-03-31",
    };
    fails(409, () => issueDeposit(deps, accounts, d.id, paper));
    submitDeposit(deps, naveen, d.id, key());
    approve("TDR_EMD", d.id, ["anil.m", "lakshmi.v", "ravi.s"]);
    fails(403, () => issueDeposit(deps, naveen, d.id, paper));
    fails(
      422,
      () =>
        issueDeposit(deps, accounts, d.id, { ...paper, validTo: "2026-12-22" }),
      "ends before",
    );
    fails(422, () =>
      issueDeposit(deps, accounts, d.id, { ...paper, issuedOn: "2026-12-21" }),
    );
    fails(422, () =>
      issueDeposit(deps, accounts, d.id, { ...paper, bank: "" }),
    );
    // Accounts is on no team and still enters the guarantee.
    issueDeposit(deps, accounts, d.id, paper);
    fails(409, () => issueDeposit(deps, accounts, d.id, paper));
    const posted = db
      .prepare(
        "SELECT event_name,amount_paise,cost_code,doc_no FROM core_posting_queue WHERE doc_id=?",
      )
      .all(d.id)
      .map((r) => ({ ...r }));
    assert.deepEqual(posted, [
      {
        event_name: "bd.post.bg_issued",
        amount_paise: crore / 100,
        cost_code: "SOH-TDR",
        doc_no: d.reference,
      },
    ]);
    assert.equal(
      one("SELECT count(*) n FROM ntf_approval_alerts WHERE doc_id=?", d.id).n,
      1,
    );
  }));

test("a bid goes out complete, approved, on an approved estimate and in time", () =>
  aside(() => {
    const id = costing();
    fails(403, () =>
      createSubmission(deps, lakshmi, id, { quotePaise: 5 }, key()),
    );
    fails(422, () =>
      createSubmission(deps, naveen, id, { estimate: "EST-9999" }, key()),
    );
    fails(422, () => createSubmission(deps, naveen, id, {}, key()));
    const b = createSubmission(
      deps,
      naveen,
      id,
      { estimate: "EST-0012" },
      key(),
    );
    assert.equal(b.reference, "SUB-0028");
    assert.equal(stage(id), "IN_APPROVAL");
    fails(409, () =>
      createSubmission(deps, naveen, id, { quotePaise: 5 }, key()),
    );
    const tick = (code, done = true) =>
      tickBid(deps, naveen, b.id, { code, done });
    fails(422, () => tick("NOTHING"));
    fails(409, () => tick("UPLOADED"));
    // The proof of the EMD needs the EMD.
    fails(409, () => tick("DEPOSITS"), "not paid yet");
    for (const [kind, form] of [
      ["EMD", "ONLINE"],
      ["FEE", "ONLINE"],
    ]) {
      const d = createDeposit(deps, naveen, id, { kind, form }, key());
      submitDeposit(deps, naveen, d.id, key());
      approve("TDR_EMD", d.id, ["anil.m", "lakshmi.v", "ravi.s"]);
      issueDeposit(deps, accounts, d.id, {
        instrumentNo: kind,
        issuedOn: "2026-12-20",
      });
    }
    for (const code of ["PREQUALIFICATION", "SIGNED", "TECHNICAL", "FINANCIAL"])
      tick(code);
    fails(409, () => submitBid(deps, naveen, b.id, key()), "checklist");
    tick("DEPOSITS");
    // EST-0012 still waits for its approval.
    fails(409, () => submitBid(deps, naveen, b.id, key()), "estimate");
    db.prepare(
      "UPDATE est_documents SET state='RELEASED' WHERE source_code='EST-0012' AND revision=3",
    ).run();
    db.prepare(
      "UPDATE est_documents SET selling_paise=selling_paise+1 WHERE source_code='EST-0012' AND revision=3",
    ).run();
    fails(409, () => submitBid(deps, naveen, b.id, key()), "another figure");
    db.prepare(
      "UPDATE est_documents SET selling_paise=selling_paise-1 WHERE source_code='EST-0012' AND revision=3",
    ).run();
    submitBid(deps, naveen, b.id, key());
    fails(409, () => tick("SIGNED", false));
    const upload = { submittedAt: "2026-12-22T14:00", receipt: "ACK-1" };
    fails(409, () => recordBid(deps, naveen, b.id, upload));
    approve("TDR_SUBMISSION", b.id, ["kavitha.j", "anil.m", "ravi.s"]);
    assert.equal(stage(id), "READY");
    fails(422, () => recordBid(deps, naveen, b.id, upload));
    const late = at("2026-12-22", "18:00");
    fails(
      422,
      () =>
        recordBid(late, naveen, b.id, {
          ...upload,
          submittedAt: "2026-12-22T15:01",
        }),
      "over",
    );
    recordBid(late, naveen, b.id, upload);
    fails(409, () => recordBid(late, naveen, b.id, upload));
    assert.equal(stage(id), "SUBMITTED");

    // The opening.
    const bids = (list, d = at("2026-12-23", "12:00")) =>
      saveResults(d, naveen, id, { bids: list });
    const ours = { ours: true };
    fails(422, () => bids([ours], late), "not opened yet");
    fails(422, () => bids([{ name: "A", quotePaise: 5 }]), "our bid once");
    fails(
      422,
      () =>
        bids([
          ours,
          { name: "A", quotePaise: 5 },
          { name: "a ", quotePaise: 6 },
        ]),
      "twice",
    );
    fails(422, () => bids([ours, { name: "A" }]));
    fails(422, () => bids([ours, null]));
    const q = 147850000000;
    bids([
      ours,
      { name: "Alpha", quotePaise: q },
      { name: "Beta", quotePaise: q + 1000 },
      { name: "Gamma", quotePaise: 1, technical: "FAILED" },
    ]);
    let { results, stage: now } = tenderRecord(deps, kavitha, id);
    assert.equal(now, "OPENED");
    // Equal bids share the first place, and a bidder who failed has none.
    assert.deepEqual(
      results
        .map((r) => [r.name, r.rank])
        .sort((x, y) => String(x).localeCompare(String(y))),
      [
        [null, 1],
        ["Alpha", 1],
        ["Beta", 3],
        ["Gamma", null],
      ],
    );
    // The list is corrected as a whole; our figure is the approved one.
    bids([
      { ours: true, quotePaise: 1 },
      { name: "Alpha", quotePaise: q - 1000 },
    ]);
    ({ results } = tenderRecord(deps, kavitha, id));
    assert.deepEqual(
      results.map((r) => [r.name, r.rank, r.quotePaise]),
      [
        ["Alpha", 1, q - 1000],
        [null, 2, q],
      ],
    );
    assert.equal(
      one(
        "SELECT count(*) n FROM wf_outbox WHERE event='bd.bid_result.recorded' AND payload LIKE ?",
        "%" + id + "%",
      ).n,
      1,
    );

    // The award.
    const then = at("2026-12-24"),
      loa = { loaNo: "LOA-1", loaOn: "2026-12-24", valuePaise: q };
    fails(403, () => createAward(then, naveen, id, loa, key()));
    fails(422, () =>
      createAward(then, kavitha, id, { ...loa, valuePaise: 0 }, key()),
    );
    fails(422, () =>
      createAward(then, kavitha, id, { ...loa, acceptBy: "2026-12-23" }, key()),
    );
    const w = createAward(then, kavitha, id, loa, key());
    fails(409, () => bids([ours]), "award");
    submitAward(then, kavitha, w.id, key());
    approve("TDR_AWARD", w.id, ["anil.m", "ravi.s"], then);
    assert.equal(stage(id), "WON");
  }));

test("a tender uses a credential that was approved and has not ended", () =>
  aside(() => {
    const id = approved(),
      c = createCredential(
        deps,
        naveen,
        {
          kind: "CERTIFICATE",
          title: "ISO 9001",
          issuedOn: "2025-01-01",
          expiresOn: "2026-12-19",
        },
        key(),
      );
    fails(422, () => useCredential(deps, naveen, id, { credentialId: c.id }));
    db.prepare("UPDATE tdr_credentials SET state='APPROVED' WHERE id=?").run(
      c.id,
    );
    fails(
      422,
      () => useCredential(deps, naveen, id, { credentialId: c.id }),
      "ended",
    );
    useCredential(at("2026-12-19"), naveen, id, { credentialId: c.id });
    fails(409, () =>
      useCredential(at("2026-12-19"), naveen, id, { credentialId: c.id }),
    );
  }));

test("another company sees nothing, and a flag that is off hides the pages", () => {
  const stranger = { ...kavitha, companyId: "OTHER" };
  aside(() => {
    db.exec(
      "INSERT INTO core_companies(id,company_id,name,address,gstin,created_at,created_by,updated_at,updated_by) SELECT 'OTHER','OTHER','Other',address,gstin,created_at,created_by,updated_at,updated_by FROM core_companies WHERE id='CLS'",
    );
    assert.deepEqual(tenderList(deps, stranger).rows, []);
    fails(404, () => tenderRecord(deps, stranger, idOf("TDR-0021")));
    assert.equal(
      store(deps, stranger).find("tdr_tenders", idOf("TDR-0021")),
      undefined,
    );
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.bd.p0802' AND target='CLS'",
    );
    fails(404, () => tenderList(deps, kavitha));
  });
  // The parts of the bid go with their own flag.
  aside(() => {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag IN ('ff.bd.p0801','ff.bd.p0803') AND target='CLS'",
    );
    const r = tenderRecord(deps, kavitha, idOf("TDR-0021"));
    assert.deepEqual(
      [r.deposits, r.bid, r.results, r.award, r.opportunity, r.lead],
      Array(6).fill(null),
    );
    assert.ok(r.decision);
    assert.ok(
      tenderWork(deps, ravi).rows.every((x) =>
        ["TENDER", "QUERY"].includes(x.kind),
      ),
    );
    fails(404, () =>
      createSubmission(
        deps,
        naveen,
        idOf("TDR-0027"),
        { quotePaise: 5 },
        key(),
      ),
    );
  });
});

test("the migration comes and goes without a trace", (t) => {
  const other = openDatabase(":memory:");
  t.after(() => other.close());
  migrateUp(other);
  const id = "20261231135600_bd_tender_data",
    there = () =>
      !!other.prepare("SELECT 1 FROM core_migrations WHERE id=?").get(id),
    shape = () =>
      other
        .prepare(
          "SELECT name,sql FROM sqlite_schema WHERE name LIKE 'tdr_%' OR name LIKE 'bd_%' ORDER BY name",
        )
        .all()
        .map((r) => r.name + r.sql?.replace(/\s+/g, " "));
  const now = shape();
  while (there()) migrateDown(other);
  assert.equal(
    other
      .prepare("SELECT 1 FROM sqlite_schema WHERE name='tdr_boq_items'")
      .get(),
    undefined,
  );
  assert.ok(
    !other
      .prepare("SELECT name FROM pragma_table_info('tdr_emd')")
      .all()
      .some((c) => c.name === "kind"),
  );
  migrateUp(other);
  assert.deepEqual(shape(), now);
});
