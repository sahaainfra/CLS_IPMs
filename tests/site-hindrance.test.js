// The hindrance register (ERP-096): the days on the company calendar, half days,
// the steps, what is written elsewhere, the reads of Subcontracts and the option.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { siteDesk } from "../seeds/demo/site.js";
import { seedSiteDay } from "../seeds/demo/siteDay.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withPlan } from "../src/server/modules/plan/service.js";
import { withSite } from "../src/server/modules/site/index.js";
import {
  addPhotos,
  closeHindrance,
  daysLost,
  daysOf,
  editHindrance,
  raiseHindrance,
  sendAgain,
} from "../src/server/modules/site/hindrances.js";
import { getHindrance, getSummary } from "../src/server/modules/site/hindrancePages.js";
import { actOnItem, createItem } from "../src/server/modules/site/workItems.js";
import { siteScope } from "../src/server/modules/site/service.js";
import { hindrancesOf } from "../src/server/modules/ctr/hindranceDays.js";
import { evidence } from "../src/server/modules/ctr/ratingEvidence.js";
import { workOut } from "../src/server/modules/ctr/debitWorking.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { onceDays, stopDays, sumDays } from "../src/shared/siteHindrance.js";
const deps = withSite(withPlan(withEngg({ ...base, clock }))),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  desk = siteDesk(db, base.config),
  type = "SITE_HINDRANCE",
  lake = "LVR-A",
  bridge = "NH44-B",
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  row = (id) => one("SELECT * FROM site_hindrances WHERE id=?", id),
  scope = (projectId, who) => siteScope(deps, actor(who), projectId, "site.hindrance.view", "ff.site.p1907"),
  at = (time) => time.replace(" ", "T") + ":00+05:30",
  raise = (more = {}, who = "kiran.j") =>
    raiseHindrance(
      deps,
      { actor: actor(who), body: { projectId: lake, title: "Stopped", cause: "CLIENT", from: at("2026-12-17 08:00"), wbsCode: "LVR-A.05", ...more } },
      key(),
    ),
  approve = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: type, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  close = (who, id, body) =>
    closeHindrance(deps, { actor: actor(who), params: { id }, body: { version: row(id).version, ...body } }),
  read = (who, id) => getHindrance(deps, { actor: actor(who), params: { id } }),
  activity = (code) => one("SELECT a.* FROM plan_activities a JOIN plan_documents d ON d.id=a.schedule_id WHERE a.code=? AND d.state='APPROVED'", code),
  claims = (id) => db.prepare("SELECT amount_paise a FROM core_posting_queue WHERE event_name='site.post.hindrance_claim' AND doc_id=?").all(id).map((x) => x.a),
  option = (projectId, name, value) =>
    store(deps, actor("ramesh.p")).save("site_options", { key: name, project_id: projectId, value: JSON.stringify(value), reason: "Test" });
// The approved wage rates come with the labour of 17 Dec.
seedSiteDay(db, base.config);
advance(Date.parse("2026-12-18T12:00:00Z") - clock());
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}

test("days lost: the company calendar, weekly offs, holidays and half days", () => {
  const lost = (from, to) => {
      const { days_milli, working_milli } = daysLost(scope(lake, "kiran.j"), at(from), at(to));
      return [days_milli / 1000, working_milli / 1000];
    };
  // Saturday to Monday: the Sunday is a day lost and no working day.
  assert.deepEqual(lost("2026-12-12 08:00", "2026-12-14 18:00"), [3, 2]);
  // A holiday that the company decided is no working day either.
  const holiday = store(deps, actor("ramesh.p")).save("core_company_holidays", {
    scope: "PROJECT", scope_id: lake, holiday_on: "2026-12-16", name: "Local festival", decision: "HOLIDAY", state: "Approved", sites_work: 0, approved_at: new Date(clock()).toISOString(),
  });
  assert.deepEqual(lost("2026-12-15 08:00", "2026-12-17 18:00"), [3, 2]);
  db.prepare("DELETE FROM core_company_holidays WHERE id=?").run(holiday);
  // Eight hours are a day, fewer are half a day.
  assert.deepEqual(lost("2026-12-15 08:00", "2026-12-15 16:00"), [1, 1]);
  assert.deepEqual(lost("2026-12-15 08:00", "2026-12-15 15:59"), [0.5, 0.5]);
  assert.deepEqual(lost("2026-12-15 17:00", "2026-12-16 18:00"), [1.5, 1.5]);
  // An end at midnight does not touch the new day.
  assert.deepEqual(lost("2026-12-15 08:00", "2026-12-16 00:00"), [1, 1]);
  const own = option(lake, "site.hindrance_full_day_hours", 6);
  assert.deepEqual(lost("2026-12-15 08:00", "2026-12-15 14:00"), [1, 1]);
  db.prepare("DELETE FROM site_options WHERE id=?").run(own);
  // Without an end the stop runs to the end of today, whatever the hour is.
  assert.deepEqual(stopDays({ from: at("2026-12-17 20:00"), to: null, today: "2026-12-18" }, 8), [["2026-12-17", 500], ["2026-12-18", 1000]]);
  // Two stops on one day are one day lost, the longer of them.
  assert.deepEqual(onceDays([[["2026-12-17", 500]], [["2026-12-17", 1000], ["2026-12-18", 500]]]), [["2026-12-17", 1000], ["2026-12-18", 500]]);
});

test("the demo: three hindrances, their days, links and approvers", () => {
  const by = (reference, who) => read(who, one("SELECT id FROM site_hindrances WHERE reference=?", reference).id),
    lobby = by("HND-0008", "ramesh.p"),
    rig = by("HND-0007", "venkat.s"),
    flood = by("HND-0006", "venkat.s");
  assert.deepEqual([lobby.state, lobby.daysMilli, lobby.workingMilli, lobby.cause, lobby.approvedBy, lobby.responsible], ["OPEN", 9000, 8000, "CLIENT", ["Ramya D", "Ramesh P"], "Lakeview Developers LLP"]);
  assert.equal(lobby.can.letter, true);
  assert.equal(lobby.noDelay, "No critical activity is affected");
  assert.deepEqual([rig.state, rig.daysMilli, rig.orderNo, rig.responsible], ["CLOSED", 2000, "WOP-0002", "Krishna Piling"]);
  assert.deepEqual([flood.state, flood.daysMilli, flood.delay.reference], ["CLOSED", 52000, "DL/00009"]);
  const sum = getSummary(deps, { actor: actor("mahesh.r"), query: {} });
  assert.deepEqual(
    sum.projects.map((p) => [p.projectId, p.open, p.causes.map((c) => [c.cause, c.daysMilli / 1000, c.open])]),
    [
      [lake, 1, [["CLIENT", 9, 1]]],
      [bridge, 0, [["SUBCONTRACTOR", 2, 0], ["WEATHER", 52, 0]]],
    ],
  );
  assert.deepEqual([sum.from, sum.to], ["2026-01-01", "2026-12-18"]);
  assert.deepEqual(sum.activities.map((a) => [a.code, a.daysMilli / 1000]), [["NH44-B.04.001", 52], ["LVR-A.05", 9], ["NH44-B.03.002-PILE-P8", 2]]);
  // A period cuts the days.
  const cut = getSummary(deps, { actor: actor("mahesh.r"), query: { projectId: bridge, from: "2026-10-01", to: "2026-12-15" } });
  assert.deepEqual(cut.projects[0].causes.map((c) => [c.cause, c.daysMilli / 1000]), [["SUBCONTRACTOR", 1], ["WEATHER", 2]]);
});

test("the steps: a client's cause needs the Project Manager, another one does not", () => {
  const id = raise({ idle: [{ kind: "LABOUR", trade: "Bar bender", skill: "Skilled", count: 4 }, { kind: "LABOUR", trade: "Diver", count: 2 }, { kind: "PLANT", machineId: "CLS:LVR-A:machine:EQ-20" }, { kind: "PLANT", machineId: "CLS:LVR-A:machine:TC-2" }] });
  approve("ramya.d", id);
  assert.equal(row(id).state, "SUBMITTED");
  fails(() => approve("ramya.d", id), 403);
  approve("ramesh.p", id);
  assert.equal(row(id).state, "OPEN");
  assert.deepEqual(claims(id), []);
  // Open: two days up to today, at the rates that exist. No rate, no amount.
  const open = read("ramesh.p", id);
  assert.deepEqual(
    open.idle.map((l) => [l.trade ?? l.machine, l.daysMilli, l.rateSource, l.ratePaise, l.amountPaise]),
    [
      ["Bar bender", 2000, "WAGE_RATE", 85000, 680000],
      ["Diver", 2000, null, null, null],
      ["Site equipment · EQ-20", 2000, "HIRE", 325000, 650000],
      ["Tower crane · TC-2", 2000, null, null, null],
    ],
  );
  assert.deepEqual([open.idleMissing, open.idlePaise], [2, 1330000]);
  // The Site Engineer sees the count and no money, and does not change it now.
  const plain = read("kiran.j", id);
  assert.deepEqual(["idlePaise" in plain, "ratePaise" in plain.idle[0], plain.can.idle], [false, false, false]);
  fails(() => close("kiran.j", id, { to: at("2026-12-18 11:00"), idle: [] }), 403, "Only the approver changes the idle labour now");
  fails(() => close("kiran.j", id, { to: at("2026-12-17 08:00") }), 422);
  fails(() => close("kiran.j", id, { to: at("2026-12-19 11:00") }), 422);
  fails(() => close("kiran.j", id, { to: at("2026-12-18 11:00"), version: 1 }), 409);
  close("kiran.j", id, { to: at("2026-12-18 07:00") });
  // 17 Dec whole, 18 Dec seven hours: one and a half days, final. One claim.
  const closed = read("ramesh.p", id);
  assert.deepEqual([closed.state, closed.daysMilli, closed.idlePaise], ["CLOSED", 1500, 510000 + 487500]);
  assert.deepEqual(claims(id), [997500]);
  fails(() => close("kiran.j", id, { to: at("2026-12-18 10:00") }), 409);
  assert.deepEqual(claims(id), [997500]);
  // The days are final: the setting that changes later leaves them alone.
  const shorter = option(lake, "site.hindrance_full_day_hours", 6);
  assert.equal(sumDays(daysOf(scope(lake, "ramesh.p"), row(id)).days), 1500);
  assert.equal(read("ramesh.p", id).daysMilli, 1500);
  db.prepare("DELETE FROM site_options WHERE id=?").run(shorter);
  // A rate that comes later does not touch a closed hindrance.
  db.prepare("UPDATE plant_hire_rates SET rate_paise=1 WHERE agreement_id IN (SELECT id FROM plant_actions WHERE machine_id='CLS:LVR-A:machine:EQ-20')").run();
  assert.equal(read("ramesh.p", id).idlePaise, 997500);
  // Our own cause: the Construction Manager alone, and no claim.
  const ours = raise({ cause: "OURS", partyName: "Stores", to: at("2026-12-17 12:00"), idle: [{ kind: "LABOUR", trade: "Mason", count: 3 }] });
  approve("ramya.d", ours);
  assert.deepEqual([row(ours).state, row(ours).days_milli, row(ours).idle_cost_paise], ["CLOSED", 500, 142500]);
  assert.deepEqual(claims(ours), []);
  // It ended before its approval and the setting changed in between: the days, the
  // idle cost and the hours that are kept all follow the setting of the closing.
  const late = raise({ cause: "OURS", partyName: "Stores", to: at("2026-12-17 15:00"), idle: [{ kind: "LABOUR", trade: "Mason", count: 3 }] });
  assert.equal(row(late).days_milli, 500);
  const six = option(lake, "site.hindrance_full_day_hours", 6);
  approve("ramya.d", late);
  assert.deepEqual([row(late).days_milli, row(late).full_day_hours, row(late).idle_cost_paise], [1000, 6, 285000]);
  db.prepare("DELETE FROM site_options WHERE id=?").run(six);
  assert.equal(read("ramesh.p", late).daysMilli, 1000);
});

test("a draft: kept, changed by its maker, sent, sent back and sent again", () => {
  const id = raise({ send: false }),
    edit = (who, more) =>
      editHindrance(deps, { actor: actor(who), params: { id }, body: { version: row(id).version, title: "Stopped again", cause: "CLIENT", from: row(id).from_at, ...more } }, key());
  assert.equal(row(id).state, "DRAFT");
  // Another Site Engineer may not, and who has no right to enter finds no draft.
  fails(() => edit("harish.m", {}), 403, "Only the maker can do this");
  fails(() => edit("ramya.d", {}), 404);
  fails(() => edit("kiran.j", { version: 9 }), 409);
  edit("kiran.j", { works: [{ activityId: activity("LVR-A.05-A179").id }, { wbsCode: "LVR-A.05.007" }, { wbsCode: "LVR-A.05.007" }] });
  assert.deepEqual(read("kiran.j", id).works.map((w) => w.code), ["LVR-A.05-A179", "LVR-A.05.007"]);
  edit("kiran.j", { cause: "OTHER", partyName: "Village meeting", send: true });
  assert.equal(row(id).state, "SUBMITTED");
  fails(() => edit("kiran.j", {}), 409);
  approve("ramya.d", id, { action: "return", comment: "Name the road" });
  assert.deepEqual([row(id).state, row(id).sent_back], ["DRAFT", "Name the road"]);
  // The day of a draft that came back stays allowed, another old day does not.
  advance(5 * 86400000);
  edit("kiran.j", { cause: "OTHER", detail: "Road to block B" });
  fails(() => edit("kiran.j", { cause: "OTHER", from: at("2026-12-16 08:00") }), 422);
  sendAgain(deps, { actor: actor("kiran.j"), params: { id } }, key());
  advance(-5 * 86400000);
  approve("ramya.d", id);
  assert.equal(row(id).state, "OPEN");
});

test("what is refused: causes, orders, work, evidence, photos and idle lines", () => {
  fails(() => raise({ cause: "MOON" }), 422);
  fails(() => raise({ cause: "SUBCONTRACTOR" }), 422);
  fails(() => raise({ cause: "CLIENT", workOrderId: one("SELECT id FROM ctr_work_orders WHERE reference='WOP-0001'").id }), 422);
  fails(() => raise({ works: [{ wbsCode: "NH44-B.03.002" }] }), 422);
  fails(() => raise({ evidence: [{ kind: "RUMOUR", number: "1" }] }), 422);
  fails(() => raise({ evidence: [{ kind: "LETTER" }] }), 422);
  // A technical query of the other project.
  fails(() => raise({ evidence: [{ kind: "TECHNICAL_QUERY", id: one("SELECT id FROM engg_rfis WHERE project_id='NH44-B' LIMIT 1").id }] }), 422);
  for (const idle of [
    [{ kind: "LABOUR", count: 2 }],
    [{ kind: "LABOUR", trade: "Mason", count: 0 }],
    [{ kind: "LABOUR", trade: "Mason", count: 1, daysMilli: 700 }],
    [{ kind: "LABOUR", trade: "Mason", count: 1 }, { kind: "LABOUR", trade: "mason", count: 1 }],
    [{ kind: "PLANT", machineId: "CLS:NH44-B:machine:PR-2" }],
  ])
    fails(() => raise({ idle }), 422);
  desk.at("2026-12-18 09:00");
  const mine = desk.photo("kiran.j", lake, key(), "2026-12-18 08:50");
  fails(() => raise({ photoIds: [mine] }, "raju.b"), 422, "Check the photos");
  const id = raise({ photoIds: [mine], evidence: [{ kind: "LETTER", number: "LTR-12" }] }),
    seen = read("ramesh.p", id);
  assert.deepEqual([seen.photoIds, seen.evidence], [[mine], [{ kind: "LETTER", number: "LTR-12" }]]);
  assert.equal(seen.photos[mine].takenAt, "2026-12-18T03:20:00.000Z");
  addPhotos(deps, { actor: actor("ramya.d"), params: { id }, body: { photoIds: [desk.photo("ramya.d", lake, key(), "2026-12-18 08:55")] } }, key());
  assert.equal(read("ramesh.p", id).photoIds.length, 2);
});

test("a blocked work item gives its place and its work, and shows its hindrance", async () => {
  const id = createItem(
      deps,
      { actor: actor("ramya.d"), body: { projectId: lake, kind: "TASK", title: "Kota stone in the lobby", ownerId: "CLS:kiran.j", activityId: activity("LVR-A.05-A191").id, location: "Tower B lobby", dueOn: "2026-12-20" } },
      key(),
    ),
    version = () => one("SELECT version FROM site_work_items WHERE id=?", id).version;
  actOnItem(deps, { actor: actor("kiran.j"), params: { id }, body: { action: "block", version: version(), note: "The client has not approved the stone", blockedBy: { kind: "OTHER" } } });
  const kiran = await as("kiran.j"),
    before = await kiran("site/desk/" + id);
  assert.deepEqual([before.pages.hindrance, before.hindrance], [true, null]);
  const form = await kiran("site/hindrances/form?projectId=" + lake + "&workItemId=" + id);
  assert.deepEqual([form.item.location, form.item.note, form.client], ["Tower B lobby", "The client has not approved the stone", "Lakeview Developers LLP"]);
  assert.ok(form.trades.some((x) => x.trade === "Mason"));
  const made = await kiran("site/hindrances", "POST", { projectId: lake, workItemId: id, title: form.item.note, cause: "CLIENT", from: at("2026-12-18 09:00") }, 201);
  assert.deepEqual([made.location, made.works.map((w) => w.code), made.workItem.id], ["Tower B lobby", ["LVR-A.05-A191"], id]);
  assert.equal((await kiran("site/desk/" + id)).hindrance.reference, made.reference);
});

test("a client or weather hindrance on a critical activity drafts a delay, once", () => {
  const critical = activity("NH44-B.04.001-P7"),
    calm = activity("NH44-B.04.001-P8"),
    go = (more) => {
      const id = raise({ projectId: bridge, wbsCode: undefined, activityId: critical.id, cause: "WEATHER", ...more }, "gopal.k");
      approve("srikanth.m", id);
      if (more?.cause === "CLIENT") approve("venkat.s", id);
      return id;
    },
    doc = (id) => row(id).delay_id && one("SELECT * FROM plan_documents WHERE id=?", row(id).delay_id);
  assert.deepEqual([critical.critical, calm.critical], [1, 0]);
  const rain = go({}),
    draft = doc(rain),
    payload = JSON.parse(draft.payload);
  assert.deepEqual([draft.kind, draft.state, payload.days, payload.impactDays, payload.from, payload.to, payload.cause, payload.responsibility, payload.hindrance.reference], ["DELAY", "DRAFT", 2, 2, "2026-12-17", "2026-12-18", "Weather", "Neutral", row(rain).reference]);
  // The Planning Engineer owns the draft, not the one who approved.
  assert.equal(one("SELECT role_code FROM iam_assignments WHERE user_id=? AND role_code='PLAN'", draft.created_by).role_code, "PLAN");
  // Closed: the untouched draft takes the final days, and stays one.
  close("gopal.k", rain, { to: at("2026-12-17 20:00") });
  assert.deepEqual([doc(rain).id, JSON.parse(doc(rain).payload).days, doc(rain).version], [draft.id, 1, 2]);
  assert.equal(read("venkat.s", rain).delay.days, 1);
  assert.equal(JSON.parse(doc(go({ cause: "CLIENT" })).payload).responsibility, "Client");
  // Not critical, another cause, or the option off: no draft, and the page says why.
  const quiet = go({ activityId: calm.id });
  assert.deepEqual([doc(quiet), read("gopal.k", quiet).noDelay], [null, "No critical activity is affected"]);
  assert.equal(doc(go({ cause: "OURS", partyName: "Stores" })), null);
  const off = option(bridge, "site.opt.hindrance_to_delay", false),
    silent = go({});
  assert.deepEqual([doc(silent), read("gopal.k", silent).noDelay], [null, "The draft of a delay is switched off for this project"]);
  db.prepare("DELETE FROM site_options WHERE id=?").run(off);
});

test("Subcontracts reads the days: its own count against it, the others are left out", async () => {
  const s = store(deps, actor("venkat.s")),
    order = one("SELECT * FROM ctr_work_orders WHERE reference='WOP-0002'"),
    firm = order.subcontractor_id,
    other = one("SELECT id FROM ctr_subcontractors WHERE id<>? LIMIT 1", firm).id,
    days = (id = firm, through = "2026-12-18") => hindrancesOf(s, bridge, id, through);
  assert.deepEqual([days().causedMilli, days().otherMilli, days().rows.map((h) => h.reference)], [2000, 0, ["HND-0007"]]);
  assert.deepEqual(days(other).rows, []);
  assert.equal(days(firm, "2026-12-15").causedMilli, 1000);
  // The client stops the piles of the order. Work on another line does not count.
  const id = raise({ projectId: bridge, wbsCode: "NH44-B.03.002" }, "gopal.k");
  assert.equal(days().otherMilli, 0, "not approved yet");
  approve("srikanth.m", id);
  approve("venkat.s", id);
  assert.deepEqual([days().causedMilli, days().otherMilli], [2000, 2000]);
  const seen = evidence(s, bridge, firm, "2026-12");
  assert.deepEqual([seen.excludedDays, seen.causedDays], [2, 2]);
  const board = JSON.stringify(await (await as("venkat.s"))("ctr/subcontractors/" + firm + "/dashboard?projectId=" + bridge));
  assert.match(board, /"hindranceDays":2,"hindrances":\{"causedMilli":2000,"otherMilli":2000/);
  // The Project Manager raises the penalty of the order. It is never automatic.
  const rig = one("SELECT * FROM site_hindrances WHERE reference='HND-0007'");
  assert.equal(one("SELECT count(*) n FROM ctr_debit_notes WHERE source_type='HINDRANCE'").n, 0);
  assert.deepEqual(read("venkat.s", rig.id).debit, { note: null, raises: true, why: "The work order has no delay terms" });
  assert.equal(read("gopal.k", rig.id).debit.raises, false);
  const g = { ...scope(bridge, "venkat.s"), o: { ...order, ends_on: "2026-12-10", ld_terms: "[50,1000]" } },
    note = workOut(g, "DELAY", { daysLate: 2, hindranceId: rig.id }, "2026-12-18");
  assert.deepEqual([note.source, note.detail.hindranceNo], [["HINDRANCE", rig.id], "HND-0007"]);
  fails(() => workOut(g, "DELAY", { daysLate: 2, hindranceId: id }, "2026-12-18"), 422, "Choose an approved hindrance of this work order");
});

test("the routes: list, chips, papers, letter, replay, rights and the option", async () => {
  const kiran = await as("kiran.j"),
    ramesh = await as("ramesh.p"),
    path = "site/hindrances?projectId=" + lake,
    lobby = one("SELECT id FROM site_hindrances WHERE reference='HND-0008'").id;
  const list = await ramesh(path + "&cause=CLIENT&q=Lobby");
  assert.deepEqual([list.rows.map((r) => r.reference).includes("HND-0008"), list.projects.map((p) => p.canCreate)], [true, [false]]);
  assert.equal(list.chips.ALL >= list.chips.CLIENT && list.chips.CLIENT >= 1, true);
  assert.deepEqual((await ramesh(path + "&from=2026-12-10&to=2026-12-10")).rows.map((r) => r.reference), ["HND-0008"]);
  await ramesh(path + "&state=LOST", "GET", undefined, 422);
  // The same request twice makes one record.
  const same = key(),
    body = { projectId: lake, title: "Power cut", cause: "OTHER", from: at("2026-12-18 09:00"), wbsCode: "LVR-A.05", offline: { madeAt: "2026-12-18T04:00:00Z" } },
    first = await kiran("site/hindrances", "POST", body, 201, same);
  assert.equal((await kiran("site/hindrances", "POST", body, 201, same)).id, first.id);
  assert.equal(first.offline, true);
  // A phone that holds an older version gets both.
  const old = await kiran("site/hindrances", "POST", { ...body, send: false }, 201);
  await kiran("site/hindrances/" + old.id, "PUT", { ...body, version: old.version, title: "Power cut in block B" });
  await kiran("site/hindrances/" + old.id, "PUT", { ...body, version: old.version, title: "Power cut in block C" }, 409);
  const history = await ramesh("site/hindrances/" + lobby + "/history");
  assert.deepEqual([history[0].by, history[0].state, history.at(-1).state], ["Kiran J", "SUBMITTED", "OPEN"]);
  // The full history holds no money for a person who does not read the budget.
  const audit = async (who) => JSON.stringify(await who("core/audit/record?entityType=site_hindrances&entityId=" + lobby));
  assert.match(await audit(ramesh), /idle_cost_paise/);
  assert.doesNotMatch(await audit(kiran), /idle_cost_paise/);
  const letter = await ramesh("site/hindrances/" + lobby + "/letter");
  assert.equal(letter.to, "Lakeview Developers LLP");
  assert.match(letter.paragraphs.join(" "), /Days lost up to 18 Dec 2026: 9, of these 8 working days/);
  for (const part of ["export?projectId=" + lake + "&format=pdf&view=pages", lobby + "/print?view=pages", lobby + "/letter?format=pdf&view=pages"])
    assert.equal((await ramesh("site/hindrances/" + part)).faults, 0, part);
  // Rights: no right is 403 also without a record, another project stays closed.
  const buyer = await as("sridhar.v");
  for (const part of ["", "/summary", "/export", "/form", "/idle", "/" + lobby, "/" + lobby + "/history", "/" + lobby + "/print", "/" + lobby + "/letter"])
    await buyer("site/hindrances" + part, "GET", undefined, 403);
  await buyer("site/hindrances", "POST", body, 403);
  await ramesh("site/hindrances", "POST", body, 403);
  await ramesh("site/hindrances?projectId=" + bridge, "GET", undefined, 403);
  await (await as("gopal.k"))("site/hindrances/" + lobby, "GET", undefined, 404);
  // The option off for one project: no page, no route, and the other goes on.
  const off = option(lake, "site.opt.hindrance", false),
    menu = async (who, projectId) => (await who("ui/navigation?projectId=" + projectId)).groups.flatMap((x) => x.pages).some((p) => p.path === "/site/hindrances");
  for (const part of ["?projectId=" + lake, "/summary?projectId=" + lake, "/form?projectId=" + lake, "/" + lobby, "/" + lobby + "/letter"])
    await kiran("site/hindrances" + part, "GET", undefined, 404);
  await kiran("site/hindrances", "POST", body, 404);
  assert.equal(await menu(kiran, lake), false);
  const mahesh = await as("mahesh.r");
  assert.equal(await menu(mahesh, "all"), true);
  assert.deepEqual((await mahesh("site/hindrances?projectId=all")).projects.map((p) => p.code), [bridge]);
  assert.equal(hindrancesOf(store(deps, actor("ramesh.p")), lake, "x", "2026-12-18"), null);
  db.prepare("DELETE FROM site_options WHERE id=?").run(off);
  assert.equal(await menu(kiran, lake), true);
});
