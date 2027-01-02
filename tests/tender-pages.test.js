import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import { withBd } from "../src/server/modules/bd/index.js";
import { createDecision } from "../src/server/modules/bd/decisions.js";
import {
  decisionList,
  decisionRecord,
  tenderCalendar,
  tenderDashboard,
  tenderOptions,
} from "../src/server/modules/bd/tenderDesk.js";
import { tenderList, tenderRecord } from "../src/server/modules/bd/tenderRead.js";
import { createTender } from "../src/server/modules/bd/tenders.js";
// Ten in the morning of 20 December 2026 in India, unless a test says another time.
const at = (day = "2026-12-20", time = "10:00") =>
    withBd({ db, config: { mode: "test", demo: true }, clock: () => Date.parse(day + "T" + time + ":00+05:30") }),
  deps = at(),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  idOf = (ref) => one("SELECT id FROM tdr_tenders WHERE reference=?", ref).id,
  kavitha = actor("kavitha.j"),
  // Somebody of tenders who is on a part of them only.
  some = db
    .prepare("SELECT login FROM iam_users WHERE deleted_at IS NULL")
    .all()
    .map((u) => actor(u.login))
    .find((a) => a.permissions.includes("bd.tender.view") && !a.permissions.includes("bd.tender.manage") && tenderList(deps, a, { chip: "live" }).page.total < 5),
  key = () => crypto.randomUUID();
const list = (q, who = kavitha) => tenderList(deps, who, q),
  refs = (x) => x.rows.map((r) => r.reference);
const undone = (run) => {
  db.exec("BEGIN");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK");
  }
};
test("the register: chips with their counts, the order and the words of each line", () => {
  const all = list({ counts: "1", chip: "all" });
  assert.deepEqual({ ...all.chips }, { live: 5, due: 1, submitted: 1, won: 1, lost: 2, nobid: 1, all: 9 });
  for (const [chip, n] of Object.entries(all.chips)) assert.equal(list({ chip }).page.total, n, chip);
  assert.deepEqual(refs(list({ chip: "due" })), ["TDR-0021"]);
  assert.deepEqual(refs(list({ chip: "nobid" })), ["TDR-0015"]);
  // The counts follow the search words.
  const found = list({ counts: "1", q: "bhopal" });
  assert.equal(found.chips.all, found.page.total);
  const line = list({ chip: "due" }).rows[0];
  assert.deepEqual([line.portal, line.bidType, line.stage, line.state, line.submissionAt], ["CLIENT_SITE", line.bidType, "IN_APPROVAL", "APPROVED", "2026-12-23T09:30:00.000Z"]);
  assert.deepEqual([line.decision, line.emd, line.costing], [{ decision: "GO", score: 73, state: "APPROVED" }, "SUBMITTED", "NONE"]);
  assert.deepEqual(list({ q: "TDR-0027" }).rows[0].schedules.slice(0, 1), ["CPWD-DSR-CIV 2023"]);
  const cost = list({ chip: "all", sort: "cost" }).rows.map((r) => r.estimatedPaise ?? 0);
  assert.deepEqual(cost, cost.toSorted((a, b) => b - a));
  assert.deepEqual(refs(list({ chip: "all", sort: "number", size: 2 })), ["TDR-0027", "TDR-0026"]);
  for (const bad of [{ chip: "x" }, { sort: "x" }, { size: 500 }]) assert.throws(() => list(bad), { status: 422 });
});
test("a tender says what is missing before it is ready", () => {
  const ready = (ref, who = kavitha) => {
    const { readiness } = tenderRecord(deps, who, idOf(ref));
    return readiness && Object.fromEntries(readiness.map((r) => [r.code, r.ok]));
  };
  const towers = ready("TDR-0021");
  assert.deepEqual([towers.TENDER, towers.GO, towers.DEPOSITS, towers.CHECKS, towers.BID], [true, true, false, false, false]);
  // A tender that is over needs nothing.
  assert.equal(ready("TDR-0018"), null);
  assert.equal(ready("TDR-0015"), null);
  // Who may not see the money and the bid reads no answer, and no guess either.
  const d = tenderRecord(deps, kavitha, idOf("TDR-0021")),
    open = d.readiness.find((r) => r.code === "TASKS");
  assert.equal(open.open, d.tasks.filter((t) => !t.doneAt).length);
});
test("the dashboard counts what the person may see", () => {
  const d = tenderDashboard(deps, kavitha);
  assert.deepEqual([d.open.count, d.due.count, d.due.first.reference, d.year], [5, 1, "TDR-0021", "2026"]);
  assert.deepEqual([d.wins.submitted, d.wins.won, d.wins.lost, d.wins.waiting], [4, 1, 2, 1]);
  const stage = Object.fromEntries(d.pipeline.map((x) => [x.stage, x.paise]));
  assert.deepEqual([stage.IN_APPROVAL, stage.COSTING, stage.READY], [151200000000, 24864000000, null]);
  // The books in force, and the edition that waits.
  const roads = d.library.find((x) => x.waiting.length);
  assert.match(roads.waiting.join(), /2025-26/);
  assert.ok(d.deadlines.some((e) => e.kind === "SUBMISSION" && e.reference === "TDR-0021"));
  assert.ok(d.deadlines.every((e) => e.day >= "2026-12-20" && e.day <= "2027-01-03"));
  // A person who is on one tender counts one tender.
  const his = tenderDashboard(deps, some),
    seen = list({ chip: "live" }, some).page.total;
  assert.equal(his.open.count, seen);
  assert.ok(seen < 5);
});
test("the calendar: each day in India, and its limits", () => {
  const { rows } = tenderCalendar(deps, kavitha, { from: "2026-12-01", to: "2027-01-31" }),
    close = rows.find((e) => e.kind === "SUBMISSION" && e.reference === "TDR-0021");
  assert.deepEqual([close.day, close.at], ["2026-12-23", "2026-12-23T09:30:00.000Z"]);
  assert.deepEqual(rows.map((e) => e.day), rows.map((e) => e.day).toSorted());
  assert.ok(rows.some((e) => e.kind === "TASK" && e.at === null && e.about));
  // A bid that closes at 01:00 in India belongs to that day, not to the one before.
  undone(() => {
    db.prepare("UPDATE tdr_tenders SET submission_at='2026-12-24T19:30:00.000Z' WHERE reference='TDR-0021'").run();
    const moved = tenderCalendar(deps, kavitha, { from: "2026-12-25", to: "2026-12-25" }).rows;
    assert.ok(moved.some((e) => e.kind === "SUBMISSION" && e.reference === "TDR-0021"));
  });
  for (const q of [{ from: "2026-13-01" }, { from: "2026-12-20", to: "2026-12-01" }, { from: "2026-01-01", to: "2026-12-31" }])
    assert.throws(() => tenderCalendar(deps, kavitha, q), { status: 422 });
});
test("go or no-go: the score, the line, and a decision against the advice", () => {
  const all = decisionList(deps, kavitha),
    towers = all.rows.find((r) => r.tender === "TDR-0021");
  assert.deepEqual([all.line, towers.score, towers.advice, towers.decision, towers.against], [60, 73, "GO", "GO", false]);
  const d = decisionRecord(deps, kavitha, towers.id);
  assert.equal(Object.keys(d.scores).length, 5);
  assert.throws(() => decisionRecord(deps, kavitha, "nothing"), { status: 404 });
  undone(() => {
    const tender = one("SELECT t.id FROM tdr_tenders t WHERE t.stage='OPEN' AND t.state='APPROVED' AND NOT EXISTS(SELECT 1 FROM tdr_bid_decisions d WHERE d.tender_id=t.id)");
    createDecision(deps, kavitha, tender.id, { decision: "GO", reasons: "The client matters to us", scores: { fit: 1, margin: 1, risk: 1, capacity: 1, competition: 1 } }, key());
    const now = decisionList(deps, kavitha, { group: "against" });
    assert.deepEqual([now.counts.against, now.rows[0].against, now.rows[0].advice], [all.counts.against + 1, true, "NO_GO"]);
    assert.equal(decisionList(deps, kavitha, { group: "waiting" }).rows[0].state, "DRAFT");
  });
  assert.throws(() => decisionList(deps, kavitha, { group: "x" }), { status: 422 });
});
const nit = (more) => ({
  portal: "CPPP", nitNo: "NIT/" + key().slice(0, 8), nameOfWork: "Water tank", clientName: "Town council", bidType: "ITEM_RATE", disciplines: ["CIVIL"], placeCode: "Bhopal",
  publishedOn: "2026-12-18", prebidAt: "2026-12-24T11:00", submissionAt: "2027-01-08T15:00", openingAt: "2027-01-09T11:00", estimatedPaise: 500000000, ...more,
});
test("a new tender takes its schedules and its city from the NIT, or nothing is saved", () => {
  const offer = tenderOptions(deps, kavitha),
    civil = offer.disciplines.find((d) => /civil/i.test(d.name)).code,
    book = offer.books.find((b) => b.discipline === civil),
    count = () => one("SELECT count(*) n FROM tdr_tenders").n;
  assert.ok(offer.clients.length && offer.people.some((p) => p.id === kavitha.userId) && offer.states.length);
  undone(() => {
    const { id } = createTender(deps, kavitha, nit({ disciplines: [civil], schedules: [{ code: book.code, year: book.year, indexMilli: 112000, indexPlace: "Bhopal" }] }), key()),
      d = tenderRecord(deps, kavitha, id);
    assert.deepEqual([d.place, d.schedules.length, d.schedules[0].name, d.schedules[0].indexMilli], ["Bhopal", 1, book.code + " " + book.year, 112000]);
  });
  const before = count();
  assert.throws(() => createTender(deps, kavitha, nit({ disciplines: [civil], schedules: [{ code: "NO", year: "1900" }] }), key()), { status: 422 });
  assert.equal(count(), before);
});
test("the routes: a right for each page, and no tender of another person", async () => {
  const manager = await login("kavitha.j");
  for (const path of ["tender-reports/dashboard", "tender-calendar", "tender-options", "decisions", "tenders?chip=all&counts=1"]) await manager("bd/" + path);
  const site = await login("kiran.j");
  for (const path of ["tender-reports/dashboard", "tender-calendar", "tender-options", "decisions", "decisions/x", "tenders"]) await site("bd/" + path, "GET", undefined, 403);
  const paper = {
    reportKey: "bd-tenders",
    projectId: "all",
    period: "2026-12-18",
    filters: {},
    fileName: "bd-tenders-2026-12-18-all.xlsx",
    rowCount: 1,
  };
  await manager("core/report-signoffs", "POST", paper);
  await site("core/report-signoffs", "POST", paper, 403);
  // A person on some tenders reads no decision of another one.
  const mine = new Set(decisionRow(some)),
    other = decisionRow(kavitha).find((id) => !mine.has(id));
  if (some.permissions.includes("bd.bid_decision.view")) assert.throws(() => decisionRecord(deps, some, other), { status: 404 });
  else assert.throws(() => decisionList(deps, some), { status: 403 });
});
function decisionRow(who) {
  try {
    return decisionList(deps, who).rows.map((r) => r.id);
  } catch (e) {
    if (e.status === 403) return [];
    throw e;
  }
}
