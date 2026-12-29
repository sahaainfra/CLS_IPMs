// The daily labour (ERP-094): the entry, what is needed, the cost, the approval,
// the correction and the month, through the routes that the page calls.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteLabourRows } from "../seeds/demo/siteLabour.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { withHr } from "../src/server/modules/hr/index.js";
import { writeLabour } from "../src/server/modules/hr/labour.js";
import { lateDays } from "../src/server/modules/site/labourDue.js";
import { createItem } from "../src/server/modules/site/workItems.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
const deps = withSite(withEngg({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  type = "SITE_DAILY_LABOUR",
  act = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: type, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  };
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
// What a refused call says, in its words and details.
async function refused(who, path, method, body, status) {
  const from = one("SELECT count(*) n FROM core_audit").n;
  await (await as(who))(path, method, body, status);
  assert.equal(one("SELECT count(*) n FROM core_audit").n, from, "a refused call wrote something");
  return said.at(-1);
}
const said = [],
  real = globalThis.fetch;
globalThis.fetch = async (...a) => {
  const res = await real(...a),
    json = await res.clone().json().catch(() => null);
  if (json?.error) said.push(json.error);
  return res;
};
test.after(() => (globalThis.fetch = real));
const steel = "LVR-A.04.002",
  concrete = "LVR-A.03.004",
  split = (n, wbsCode = steel) => [{ wbsCode, manDaysMilli: n * 1000 }],
  gang = (trade, headcount, more = {}) => ({ category: "OWN_GANG", trade, headcount, split: split(headcount), ...more });
let order;
test.before(() => {
  now("2026-12-18T06:30:00Z");
  assert.ok(seedSiteLabourRows(db, base.config) > 0);
  assert.equal(seedSiteLabourRows(db, base.config), 0);
  order = one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id;
});

test("the demo: 17 Dec, the month and the cost once in the ledger and with Accounts", async () => {
  const pm = await as("ramesh.p"),
    list = await pm("site/labour?projectId=LVR-A"),
    [top] = list.rows;
  assert.deepEqual(
    [top.reference, top.day, top.maker, top.staff, top.ours, top.hired, top.gangs, top.committed, top.word, top.short, top.amount_paise, top.state],
    ["DLR-0034", "2026-12-17", "Kiran J", 9, 14, 0, 58, 80, "Short", { missing: 22, bp: 2750 }, 1130000, "APPROVED"],
  );
  assert.deepEqual([list.total, list.from, list.to, list.counts], [15, "2026-12-01", "2026-12-18", { all: 15, check: 0, short: 12, draft: 0 }]);
  const paper = await pm("site/labour/" + top.id);
  assert.deepEqual(
    paper.lines.filter((l) => l.category === "OWN_GANG").map((l) => [l.trade, l.headcount, l.rate_paise, l.amount_paise]),
    [["Bar bender", 6, 85000, 510000], ["Carpenter", 4, 90000, 360000], ["Helper", 4, 65000, 260000]],
  );
  assert.deepEqual(paper.works.map((w) => [w.title, w.manDaysMilli]), [["Slab 14 TMT", 6000], ["Columns shuttering", 4000], ["Cleaning and curing", 4000]]);
  assert.deepEqual(paper.attendance.map((a) => [a.label ?? a.name, a.entered, a.punched]), [["Our staff", 9, 9], ["Our gang", 14, null], ["Bhavani Constructions", 58, null]]);
  const month = await pm("site/labour/summary?projectId=LVR-A&month=2026-12");
  assert.deepEqual([month.days, month.cost, month.budgetWord], [15, 16950000, "Within budget"]);
  assert.ok(month.budget > month.cost);
  assert.deepEqual(
    month.rows.filter((r) => r.category === "OWN_GANG").map((r) => [r.trade, r.manDaysMilli, r.amount_paise]),
    [["Bar bender", 90000, 7650000], ["Carpenter", 60000, 5400000], ["Helper", 60000, 3900000]],
  );
  // 17 Dec alone is 22 of 30 bar benders; the month adds the people that were missing each day.
  const benders = month.rows.find((r) => r.trade === "Bar benders");
  assert.deepEqual([benders.needed, benders.missing, benders.word, benders.shortBp], [360, 42, "Short", 1167]);
  const nh = await (await as("venkat.s"))("site/labour/summary?projectId=NH44-B&month=2026-12");
  assert.deepEqual([nh.cost, nh.budgetWord], [10575000, "Within budget"]);
  assert.deepEqual(
    all("SELECT project_id,sum(amount_paise),count(DISTINCT doc_no) FROM bud_cost_entries WHERE doc_no LIKE 'DLR-%' AND kind='ACTUAL' GROUP BY 1 ORDER BY 1"),
    [["LVR-A", 16950000, 15], ["NH44-B", 10575000, 15]],
  );
  assert.deepEqual(
    all("SELECT count(*),count(DISTINCT doc_id||wbs_code||cost_code),sum(amount_paise) FROM core_posting_queue WHERE event_name='site.post.labour_cost'"),
    [[75, 75, 27525000]],
  );
  // The other project, a wrong month and a wrong period.
  await pm("site/labour?projectId=NH44-B", "GET", undefined, 403);
  await pm("site/labour/summary?projectId=NH44-B", "GET", undefined, 403);
  await pm("site/labour/summary?projectId=LVR-A&month=2026-13", "GET", undefined, 422);
  await pm("site/labour?projectId=LVR-A&from=2026-12-18&to=2026-12-01", "GET", undefined, 422);
});

test("who may read, enter and see the money", async () => {
  const kiran = await as("kiran.j"),
    list = await kiran("site/labour?projectId=LVR-A");
  assert.equal(list.rows.some((r) => "amount_paise" in r), false);
  const paper = await kiran("site/labour/" + list.rows[0].id);
  assert.equal(JSON.stringify(paper).includes("rate_paise"), false);
  assert.deepEqual([paper.canEdit, paper.canCorrect, paper.seesMoney], [false, true, false]);
  const month = await kiran("site/labour/summary?projectId=LVR-A");
  assert.equal("cost" in month || "budget" in month, false);
  const start = await kiran("site/labour/start?projectId=LVR-A");
  assert.equal(JSON.stringify(start.rates).includes("Paise"), false);
  assert.deepEqual(start.orders.map((o) => [o.reference, o.firm, o.trades]), [
    ["WOP-0001", "Bhavani Constructions", [{ trade: "Bar benders", committed: 30 }, { trade: "Concrete gang", committed: 50 }]],
  ]);
  assert.deepEqual([start.day, start.earliest, start.fromPunches, start.staff, start.entered], ["2026-12-18", "2026-12-15", true, 1, []]);
  assert.ok(start.plan.some((i) => i.reference === "WI-0102" && i.needed === 8));
  // Work under a work order takes its need from the promise of the subcontractor.
  assert.equal(start.plan.find((i) => i.reference === "WI-0101").needed, null);
  // Read right only: no entry. No right at all: nothing, with an id or without.
  const cm = await as("ramya.d"),
    body = { projectId: "LVR-A", day: "2026-12-18", lines: [gang("Helper", 1)] };
  await cm("site/labour", "POST", body, 403);
  await cm("site/labour/start?projectId=LVR-A", "GET", undefined, 403);
  await cm("site/labour/" + paper.id + "/correct", "POST", { reason: "x" }, 404);
  const store_ = await as("sridhar.v");
  for (const path of ["site/labour", "site/labour/start", "site/labour/summary", "site/labour/start?projectId=LVR-A"])
    await store_(path, "GET", undefined, 403);
  const gopal = await as("gopal.k");
  await gopal("site/labour/" + paper.id, "GET", undefined, 404);
  await gopal("site/labour", "POST", body, 403);
});

test("an entry: one a day, need from the plan, split, rates and overtime on the server", async () => {
  const kiran = await as("kiran.j"),
    save = (lines, more = {}) => kiran("site/labour", "POST", { projectId: "LVR-A", day: "2026-12-18", lines, ...more }, 201),
    refuse = (lines, status = 422) => refused("kiran.j", "site/labour", "POST", { projectId: "LVR-A", day: "2026-12-18", lines }, status),
    say = async (line) => (await refuse([line])).message,
    columns = one("SELECT id FROM site_work_items WHERE reference='WI-0102'").id;
  assert.equal(await say({ category: "STAFF", trade: "Staff", headcount: 4 }), "Our staff come from the punches of the day");
  assert.equal(await say(gang("Bar bender", 2, { split: split(1) })), "The parts must add up to the man-days of the gang");
  assert.equal(await say(gang("Bar bender", 2, { needed: 2 })), "What is needed comes from the plan and the work orders");
  assert.equal(await say(gang("Bar bender", 2, { ratePaise: 5 })), "The rate comes from the wage rates");
  assert.equal(await say(gang("Bar bender", 2, { split: [{ workItemId: "nope", manDaysMilli: 2000 }] })), "Choose planned work of this project");
  assert.equal(await say(gang("Bar bender", 1, { manDaysMilli: 0, otHoursMilli: 1000, split: [{ wbsCode: steel, manDaysMilli: 0 }] })), "Overtime needs man-days");
  // A labour contractor with a rate card: nobody types its rate.
  const hired = { category: "HIRED", contractor: "lakeview staffing", trade: "Helper", headcount: 3, split: split(3, concrete) };
  assert.equal(await say({ ...hired, ratePaise: 1 }), "The rate comes from the wage rates");
  assert.equal(await say({ ...hired, contractor: "Nobody" }), "Choose a labour contractor of this project");
  assert.equal(await say({ ...hired, trade: "Mason" }), "Write the agreed rate");
  const paper = await save(
    [
      gang("Bar bender", 5, { otHoursMilli: 2500 }),
      gang("Carpenter", 6, { split: [{ workItemId: columns, manDaysMilli: 6000 }] }),
      hired,
      { category: "SUBCONTRACTOR", workOrderId: order, trade: "Bar benders", headcount: 26 },
      { category: "SUBCONTRACTOR", workOrderId: order, trade: "Concrete gang", headcount: 54 },
    ],
  );
  assert.match((await refuse([gang("Helper", 1)], 409)).message, /entered already/);
  const pm = await as("ramesh.p"),
    seen = await pm("site/labour/" + paper.id),
    line = (trade, category = "OWN_GANG") => seen.lines.find((l) => l.trade === trade && l.category === category);
  // 5 × ₹850.00 and 2.5 h × ₹106.25.
  assert.deepEqual([line("Bar bender").ot_paise, line("Bar bender").amount_paise, line("Bar bender").needed], [26563, 451563, null]);
  assert.deepEqual([line("Carpenter").needed, line("Carpenter").word, line("Carpenter").short], [8, "Short", { missing: 2, bp: 2500 }]);
  const helper = line("Helper", "HIRED");
  assert.deepEqual([helper.contractor, helper.rate_source, helper.rate_paise, helper.amount_paise], ["Lakeview Staffing", "WAGE_RATE", 70000, 210000]);
  const [benders, mixers] = seen.lines.filter((l) => l.category === "SUBCONTRACTOR");
  assert.deepEqual([benders.word, benders.short.bp, mixers.word, benders.amount_paise, benders.rate_paise, benders.firm], ["Short", 1333, "Excess", 0, null, "Bhavani Constructions"]);
  // The whole order is balanced: 80 of 80. Only the carpenters are missing.
  assert.deepEqual([seen.gangs, seen.committed, seen.word, seen.short_people], [80, 80, "Balanced", 2]);
  assert.deepEqual(seen.works.map((w) => [w.reference, w.needed, w.word]), [[null, null, null], ["WI-0102", 8, "Short"], [null, null, null]]);
  assert.equal(seen.amount_paise, 451563 + 540000 + 210000);
  assert.deepEqual((await pm("site/labour?projectId=LVR-A&filter=draft")).rows.map((r) => r.id), [paper.id]);
  // Changed by somebody else meanwhile: both versions come back.
  const clash = await refused("kiran.j", "site/labour/" + paper.id, "PUT", { version: 9, lines: [] }, 409);
  assert.equal(clash.details.conflict.current.id, paper.id);
  assert.deepEqual([clash.details.conflict.sent.version, clash.details.conflict.current.lines.length], [9, 6]);
  // The same key twice is one paper.
  const k = key(),
    body = { projectId: "LVR-A", day: "2026-12-16", lines: [] };
  await kiran("site/labour", "POST", body, 409, k);
  await kiran("site/labour/" + paper.id, "PUT", { version: seen.version, lines: [] }, 200, k + "x");
  const again = await kiran("site/labour/" + paper.id, "PUT", { version: seen.version, lines: [] }, 200, k + "x");
  assert.equal(again.version, seen.version + 1);
  s.save("site_daily_labour", { deleted_at: "x" }, one("SELECT * FROM site_daily_labour WHERE id=?", paper.id));
});

test("a gang on shared work has no need of its own, the work has it", async () => {
  const kiran = await as("kiran.j"),
    columns = one("SELECT id FROM site_work_items WHERE reference='WI-0102'").id,
    part = (n) => [{ workItemId: columns, manDaysMilli: n * 1000 }],
    paper = await kiran("site/labour", "POST", { projectId: "LVR-A", day: "2026-12-18", lines: [gang("Carpenter", 5, { split: part(5) }), gang("Helper", 4, { split: part(4) })] }, 201),
    seen = await kiran("site/labour/" + paper.id);
  assert.deepEqual(seen.lines.filter((l) => l.category === "OWN_GANG").map((l) => l.needed), [null, null]);
  assert.deepEqual(seen.works.map((w) => [w.needed, w.manDaysMilli, w.word]), [[8, 9000, "Excess"]]);
  s.save("site_daily_labour", { deleted_at: "x" }, one("SELECT * FROM site_daily_labour WHERE id=?", paper.id));
});

test("the chain: the Site Engineer checks the Supervisor, the Construction Manager the Site Engineer", async () => {
  const raju = await as("raju.b"),
    kiran = await as("kiran.j"),
    lines = [gang("Helper", 2), { category: "SUBCONTRACTOR", workOrderId: order, trade: "Bar benders", headcount: 21 }],
    paper = await raju("site/labour", "POST", { projectId: "LVR-A", day: "2026-12-18", offline: { madeAt: "2026-12-18T05:00:00Z" }, lines }, 201);
  assert.equal(paper.entered_offline, 1);
  await kiran("site/labour/" + paper.id + "/send", "POST", {}, 403);
  await raju("site/labour/" + paper.id + "/send", "POST", {});
  await raju("site/labour/" + paper.id, "PUT", { version: 2, lines }, 409);
  assert.throws(() => act("ramya.d", paper.id), { status: 403 });
  assert.throws(() => act("kiran.j", paper.id, { action: "return" }), { status: 422 });
  act("kiran.j", paper.id, { action: "return", comment: "Count again" });
  const back = await raju("site/labour/" + paper.id);
  assert.deepEqual([back.state, back.sent_back, back.canSend], ["DRAFT", "Count again", true]);
  await raju("site/labour/" + paper.id + "/send", "POST", {});
  act("kiran.j", paper.id);
  assert.equal(one("SELECT state FROM site_daily_labour WHERE id=?", paper.id).state, "APPROVED");
  // One posting for the one part, and nothing for the subcontractor.
  assert.deepEqual(all("SELECT cost_code,amount_paise FROM core_posting_queue WHERE doc_id=?", paper.id), [["LAB-UNS", 130000]]);
  // The diary of Subcontracts has the people of the day from the paper.
  const diary = () =>
    all("SELECT trade,workers FROM ctr_labour_days WHERE day='2026-12-18' AND project_id='LVR-A' AND deleted_at IS NULL ORDER BY trade");
  assert.deepEqual(diary(), [["Bar benders", 21]]);

  // ---------- the correction ----------
  await kiran("site/labour/" + paper.id, "PUT", { version: 9, lines }, 409);
  assert.equal((await refused("raju.b", "site/labour/" + paper.id + "/correct", "POST", {}, 422)).message, "Give a reason");
  const next = await raju("site/labour/" + paper.id + "/correct", "POST", { reason: "One helper more" }, 201);
  assert.deepEqual([next.state, next.replaces_id, next.day, next.lines.length], ["DRAFT", paper.id, "2026-12-18", back.lines.length]);
  await raju("site/labour/" + paper.id + "/correct", "POST", { reason: "Again" }, 409);
  const both = await raju("site/labour/" + paper.id);
  assert.deepEqual([both.correctedBy.id, both.canCorrect], [next.id, false]);
  await raju("site/labour/" + next.id, "PUT", { version: next.version, lines: [gang("Helper", 3, { split: [{ wbsCode: steel, manDaysMilli: 1000 }, { wbsCode: concrete, manDaysMilli: 2000 }] })] });
  await raju("site/labour/" + next.id + "/send", "POST", {});
  // Until the approval the older paper and its cost stand.
  const money = () => all("SELECT wbs_code,sum(amount_paise) FROM bud_cost_entries WHERE doc_no IN (?,?) GROUP BY 1 ORDER BY 1", paper.reference, next.reference);
  assert.deepEqual(money(), [[steel, 130000]]);
  act("kiran.j", next.id);
  assert.deepEqual(money(), [[concrete, 130000], [steel, 65000]]);
  assert.deepEqual(all("SELECT doc_no,amount_paise FROM core_posting_queue WHERE doc_id IN (?,?) ORDER BY amount_paise,doc_no", paper.id, next.id), [
    [paper.reference, -130000],
    [next.reference, 65000],
    [paper.reference, 130000],
    [next.reference, 130000],
  ]);
  assert.deepEqual(diary(), []);
  const now_ = await raju("site/labour/" + paper.id);
  assert.ok(now_.reversed_at);
  await raju("site/labour/" + paper.id + "/correct", "POST", { reason: "Late" }, 409);
  // The list and the month count the day once.
  const list = await raju("site/labour?projectId=LVR-A&from=2026-12-18");
  assert.deepEqual(list.rows.map((r) => r.reference), [next.reference]);
  assert.equal((await (await as("ramesh.p"))("site/labour/summary?projectId=LVR-A")).cost, 16950000 + 195000);
  // A correction can be corrected too.
  const third = await raju("site/labour/" + next.id + "/correct", "POST", { reason: "Two after all" }, 201);
  assert.equal(third.replaces_id, next.id);
  s.save("site_daily_labour", { deleted_at: "x" }, one("SELECT * FROM site_daily_labour WHERE id=?", third.id));
});

test("the ledger takes a negative labour cost only as the reversal of its own entry", async () => {
  const { emit } = await import("../src/server/platform/events/index.js"),
    entry = one("SELECT * FROM bud_cost_entries WHERE doc_no='DLR-0034' AND amount_paise>0 LIMIT 1"),
    ok = { projectId: "LVR-A", docId: "x", docNo: "DLR-0034", docType: type, wbsCode: entry.wbs_code, costCode: entry.cost_code, amountPaise: -entry.amount_paise, reverses: entry.event_id, eventId: entry.event_id + ":reversed", postingDate: "2026-12-17" },
    count = one("SELECT count(*) n FROM bud_cost_entries").n;
  for (const bad of [{ amountPaise: -1 }, { reverses: "other" }, { eventId: "free" }, { wbsCode: "LVR-A.01" }, { docNo: "DLR-0033" }])
    assert.throws(() => emit(deps, actor("ramya.d"), "site.post.labour_cost", { ...ok, ...bad }), { status: 422 });
  assert.equal(one("SELECT count(*) n FROM bud_cost_entries").n, count);
});

test("a day that is not in is told to the maker and to the Construction Manager", async () => {
  const days = (who, more) => lateDays(deps, actor(who), "NH44-B", more).map((d) => [d.day, d.late]);
  assert.deepEqual(days("gopal.k"), []);
  assert.deepEqual(days("gopal.k", { withToday: true }), [["2026-12-18", false]]);
  now("2026-12-18T14:00:00Z");
  people.clear();
  assert.deepEqual(days("srikanth.m"), [["2026-12-18", true]]);
  assert.deepEqual(days("venkat.s"), []);
  const lines = async (who) =>
    (await (await as(who))("ui/my-day?projectId=NH44-B")).sections.filter((x) => x.code === "site-labour").flatMap((x) => x.rows.map((r) => r.link));
  assert.deepEqual(await lines("srikanth.m"), ["/site/labour?project=NH44-B"]);
  assert.deepEqual(await lines("gopal.k"), []);
  // The next working day the maker is told of the day before too. 20 Dec is a Sunday.
  now("2026-12-21T06:30:00Z");
  people.clear();
  assert.deepEqual(days("gopal.k"), [["2026-12-18", true], ["2026-12-19", true]]);
  assert.deepEqual(await lines("gopal.k"), ["/site/labour?project=NH44-B&day=2026-12-18", "/site/labour?project=NH44-B&day=2026-12-19"]);
  now("2026-12-18T15:00:00Z");
});

test("a wage rate with overtime and a contractor's rate card", () => {
  const hr = withHr(deps),
    make = (more) =>
      writeLabour(hr, actor("swathi.g"), "wage-create", { projectId: "LVR-A", name: "Mason", skill: "Skilled", effective: "2026-12-10", dailyPaise: 95000, minimumPaise: 85000, ...more }, key());
  assert.throws(() => make({ otHourPaise: -1 }), { status: 422 });
  assert.throws(() => make({ contractor: "Nobody" }), { status: 422 });
  make({ otHourPaise: 12000 });
  assert.throws(() => make({}), { status: 409 });
  // The same trade of a contractor is another rate.
  const { id } = make({ contractor: "Lakeview Staffing" });
  assert.deepEqual(Object.values(one("SELECT contractor,ot_hour_paise FROM hr_wages WHERE id=?", id)), ["Lakeview Staffing", null]);
});
