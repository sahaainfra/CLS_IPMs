// The protocol of Site work (ERP-098): every chain as data, the maker never
// approves, send back and the next cycle, the stand-in, what a paper carries, its
// thread that changes nothing, and the list of what waits.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedSiteReports } from "../seeds/demo/siteDay.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { withSite } from "../src/server/modules/site/index.js";
import { raiseHindrance, sendAgain } from "../src/server/modules/site/hindrances.js";
import { sendSheet } from "../src/server/modules/site/measures.js";
import { actOnItem, createItem } from "../src/server/modules/site/workItems.js";
import { store } from "../src/server/modules/updates/store.js";
import { applies, chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { sitePapers } from "../src/shared/siteApprovals.js";
const deps = withSite(withEngg({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  now = (time) => advance(Date.parse(time) - clock()),
  flow = workflow(deps),
  protocol = (who, docType, docId) => flow.protocol(actor(who), { docType, docId }),
  act = (who, docType, docId, body = { action: "approve" }) =>
    flow.transition(actor(who), protocol(who, docType, docId).taskId, "act", body, key()),
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  LABOUR = "SITE_DAILY_LABOUR",
  MEASURE = "SITE_DAILY_MEASURES",
  HINDRANCE = "SITE_HINDRANCE",
  ITEM = "SITE_WORK_ITEM",
  bridge = "NH44-B",
  lake = "LVR-A",
  idOf = (table, reference) => one(`SELECT id FROM ${table} WHERE reference=?`, reference).id,
  state = (table, id) => one(`SELECT state FROM ${table} WHERE id=?`, id).state,
  steps = (p) => p.steps.map((x) => [x.code, x.state]),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  desk = (who, id, action, more = {}) =>
    actOnItem(deps, { actor: actor(who), params: { id }, body: { version: one("SELECT version FROM site_work_items WHERE id=?", id).version, ...more, action } });
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const list = async (who, query = "") => (await as(who))("site/approvals" + query);
test.before(() => {
  now("2026-12-18T06:30:00Z");
  seedSiteReports(db, base.config);
  seedSiteRequestRows(db, base.config);
});

test("every chain is data: the rows of the database are the steps, and each step names its role", () => {
  for (const docType of Object.keys(sitePapers)) {
    const row = one("SELECT steps FROM wf_definitions WHERE chain=? AND active=1 AND deleted_at IS NULL", docType);
    assert.deepEqual(JSON.parse(row.steps), chains[docType], docType);
  }
  const asked = (type, context) => chains[type].filter((x) => applies(x, context)).map((x) => x.code);
  assert.deepEqual(asked(ITEM, {}), ["REVIEWER"]);
  assert.deepEqual([asked(LABOUR, { makerRole: "" }), asked(LABOUR, { makerRole: "SE" })], [["SE"], ["CM"]]);
  assert.deepEqual([asked(MEASURE, { makerRole: "", pmApproval: true }), asked(MEASURE, { makerRole: "SE", pmApproval: true }), asked(MEASURE, { makerRole: "", pmApproval: false })], [["SE", "PM"], ["CM", "PM"], ["SE"]]);
  // The Project Manager decides only on a cause of the client.
  for (const cause of ["CLIENT", "OURS", "SUBCONTRACTOR", "WEATHER", "OTHER"])
    assert.deepEqual(asked(HINDRANCE, { cause }), cause === "CLIENT" ? ["CM", "PM"] : ["CM"], cause);
  assert.deepEqual([asked("SITE_DPR", { scope: "SUPERVISOR" }), asked("SITE_DPR", { scope: "SITE" })], [["SE"], ["CM"]]);
});

test("the demo: what waits with Venkat S and Srikanth M, and the decided papers of Lakeview", async () => {
  const venkat = await list("venkat.s", "?waitingWith=me"),
    row = (rows, reference) => rows.find((r) => r.reference === reference);
  assert.deepEqual(venkat.rows.map((r) => r.reference).sort(), ["DMS-0062", "SRQ-0022", "WI-0203"]);
  assert.deepEqual(venkat.rows.every((r) => r.names.includes("Venkat S") && r.canAct.includes("approve")), true);
  const sheet = row(venkat.rows, "DMS-0062");
  assert.deepEqual([sheet.step, sheet.since, sheet.slaHours, sheet.overdue, sheet.by], ["Project Manager", "2026-12-18T03:15:00.000Z", 12, false, "Mahender G"]);
  assert.deepEqual(sheet.steps.map((x) => x.state), ["APPROVED", "SKIPPED", "WAITING"]);
  assert.equal(row(venkat.rows, "WI-0203").slaHours, 24);
  const srikanth = await list("srikanth.m", "?waitingWith=me&projectId=" + bridge);
  assert.deepEqual(srikanth.rows.map((r) => [r.reference, r.fact.day]), [["DPR-0007", "2026-12-17"]]);
  // All of the project, and nothing of the other one.
  const open = await list("venkat.s");
  assert.deepEqual([...new Set(open.rows.map((r) => r.project))], [bridge]);
  assert.equal(open.total, open.counts.open);
  assert.equal(open.rows.some((r) => r.reference === "DPR-0007"), true);
  const labour = protocol("ramya.d", LABOUR, idOf("site_daily_labour", "DLR-0034"));
  assert.deepEqual([labour.generatedBy.name, labour.generatedBy.at, labour.cycle], ["Kiran J", "2026-12-17T13:40:00.000Z", 1]);
  assert.deepEqual(labour.steps.filter((x) => x.state === "APPROVED").map((x) => [x.by, x.at]), [["Ramya D", "2026-12-18T03:30:00.000Z"]]);
  const stop = protocol("ramya.d", HINDRANCE, idOf("site_hindrances", "HND-0008"));
  assert.deepEqual([stop.generatedBy.name, ...stop.steps.map((x) => x.by)], ["Kiran J", "Ramya D", "Ramesh P"]);
});

test("the list: past its hours a paper is overdue, pages, wrong questions and the rights", async () => {
  const done = await list("ramya.d", "?status=done"),
    next = await list("ramya.d", "?status=done&offset=20");
  assert.equal(done.rows.length, 20);
  assert.equal(done.rows.length + next.rows.length, Math.min(40, done.total));
  assert.equal(done.rows.some((r) => next.rows.some((x) => x.id === r.id)), false);
  const ramya = await as("ramya.d");
  await ramya("site/approvals?waitingWith=kiran.j", "GET", undefined, 422);
  await ramya("site/approvals?status=draft", "GET", undefined, 422);
  await ramya("site/approvals?offset=-1", "GET", undefined, 422);
  await ramya("site/approvals?projectId=" + bridge, "GET", undefined, 403);
  // A Quantity Surveyor has no desk and sees nothing of it.
  const without = "pavan.r";
  await (await as(without))("site/approvals", "GET", undefined, 403);
  await (await as(without))("ui/comments?entityType=site_work_group&entityId=" + bridge, "GET", undefined, 403);
});

test("the close of a work item: the holder sends the proof, the reviewer closes it", () => {
  const id = createItem(deps, { actor: actor("kiran.j"), body: { projectId: lake, kind: "TASK", title: "Clean the slab", holderId: "CLS:raju.b", ownerId: "CLS:raju.b", reviewerId: "CLS:kiran.j", dueOn: "2026-12-19", evidence: "REFERENCE" } }, key());
  // Before it is sent the protocol says what will come.
  const before = protocol("raju.b", ITEM, id);
  assert.deepEqual([before.status, before.instanceId, before.steps.map((x) => x.names)], ["DRAFT", null, [["Kiran J"]]]);
  desk("raju.b", id, "start");
  fails(() => desk("raju.b", id, "submit"), 422, "Write the book or note number");
  desk("raju.b", id, "submit", { proof: "Pour card 14" });
  const sent = protocol("raju.b", ITEM, id);
  assert.deepEqual([sent.status, sent.waitingWith.names, sent.canAct, sent.canWithdraw, sent.blocked], ["SUBMITTED", ["Kiran J"], [], false, "Not done and not in the progress until Kiran J checks"]);
  // The maker does not close the own work, and nobody else takes the reviewer's step.
  fails(() => act("raju.b", ITEM, id), 403);
  fails(() => act("ramya.d", ITEM, id), 403);
  fails(() => act("kiran.j", ITEM, id, { action: "return", comment: "Again" }), 422, "Write at least 10 characters");
  act("kiran.j", ITEM, id, { action: "return", comment: "Wash the corner near C4" });
  const back = item(one("SELECT reference FROM site_work_items WHERE id=?", id).reference);
  assert.deepEqual([back.state, back.holder_id, back.closed_at], ["RETURNED", "CLS:raju.b", null]);
  // The engine's button does not send it: the work goes on and is sent from the desk.
  assert.equal(protocol("raju.b", ITEM, id).canResubmit, false);
  desk("raju.b", id, "start");
  // Who has the work by then sends it, also when it is another person.
  desk("raju.b", id, "delegate", { toId: "CLS:mahesh.r", until: "2026-12-20", note: "On leave tomorrow" });
  fails(() => desk("raju.b", id, "submit", { proof: "Pour card 15" }), 403);
  desk("mahesh.r", id, "submit", { proof: "Pour card 15" });
  const again = protocol("mahesh.r", ITEM, id);
  assert.deepEqual([again.cycle, again.status, again.history.map((h) => [h.cycle, h.action, h.by])], [
    2,
    "SUBMITTED",
    [[1, "submit", "Raju B"], [1, "return", "Kiran J"], [2, "resubmit", "Mahesh R"]],
  ]);
  // From the desk the same step of the same engine.
  desk("kiran.j", id, "close", { note: "Clean" });
  const over = protocol("kiran.j", ITEM, id);
  assert.deepEqual([over.status, state("site_work_items", id), over.blocked], ["APPROVED", "CLOSED", null]);
  assert.deepEqual(
    all("SELECT action,note FROM site_work_item_events WHERE item_id=? AND action IN ('submit','return','close') ORDER BY sequence", id).map((e) => [e.action, e.note]),
    [["submit", null], ["return", "Wash the corner near C4"], ["submit", null], ["close", "Clean"]],
  );
  fails(() => desk("kiran.j", id, "return", { note: "One more time please" }), 409);
});

test("an item that was sent before it had a paper is still decided on the desk, and a rejected one ends", () => {
  const made = (title) => {
      const id = createItem(deps, { actor: actor("kiran.j"), body: { projectId: lake, kind: "TASK", title, holderId: "CLS:raju.b", ownerId: "CLS:raju.b", reviewerId: "CLS:kiran.j", dueOn: "2026-12-19" } }, key());
      desk("raju.b", id, "start");
      desk("raju.b", id, "submit");
      return id;
    },
    old = made("Old item"),
    paper = one("SELECT id FROM wf_instances WHERE doc_id=?", old).id;
  db.prepare("UPDATE wf_instances SET deleted_at='x' WHERE id=?").run(paper);
  desk("kiran.j", old, "close");
  assert.equal(state("site_work_items", old), "CLOSED");
  const told = protocol("kiran.j", ITEM, old);
  assert.deepEqual([told.instanceId, told.status, told.steps[0].by], [null, "APPROVED", "Kiran J"]);
  const id = made("Not needed any more");
  desk("kiran.j", id, "reject", { note: "The slab is broken out" });
  assert.deepEqual([state("site_work_items", id), protocol("raju.b", ITEM, id).status, protocol("raju.b", ITEM, id).canResubmit], ["REJECTED", "REJECTED", false]);
});

test("send back with a remark, and the sheet comes again in cycle 2", async () => {
  const id = idOf("site_daily_measure_sheets", "DMS-0062"),
    venkat = await as("venkat.s"),
    before = await list("venkat.s", "?waitingWith=me"),
    { taskId } = before.rows.find((r) => r.docId === id);
  await venkat("workflow/tasks/" + taskId + "/act", "POST", { action: "return", comment: "Too short" }, 422);
  assert.equal(state("site_daily_measure_sheets", id), "SUBMITTED");
  await venkat("workflow/tasks/" + taskId + "/act", "POST", { action: "return", comment: "Measure the cap again at the north face" });
  assert.equal(state("site_daily_measure_sheets", id), "DRAFT");
  const after = await list("venkat.s", "?waitingWith=me");
  assert.deepEqual([after.counts.me, after.rows.some((r) => r.docId === id)], [before.counts.me - 1, false]);
  const back = (await list("venkat.s")).rows.find((r) => r.docId === id);
  assert.deepEqual([back.status, back.names, back.remark, back.canAct], ["RETURNED", ["Mahender G"], "Measure the cap again at the north face", []]);
  assert.equal(protocol("mahender.g", MEASURE, id).blocked, "Not in the progress and not in the daily match until Mahender G sends it again");
  sendSheet(deps, { actor: actor("mahender.g"), params: { id } }, key());
  const p = protocol("mahender.g", MEASURE, id);
  assert.deepEqual([p.cycle, p.status, p.waitingWith.names], [2, "SUBMITTED", ["Gopal K"]]);
  // The first cycle stays in the history.
  assert.deepEqual(p.history.map((h) => [h.cycle, h.action]), [[1, "submit"], [1, "approve"], [1, "return"], [2, "resubmit"]]);
  // What came through a page says where it was done.
  assert.deepEqual(p.history.map((h) => h.channel), [null, null, "WEB", null]);
  // One person takes one step, and the maker none.
  fails(() => act("mahender.g", MEASURE, id), 403);
  act("gopal.k", MEASURE, id);
  fails(() => act("gopal.k", MEASURE, id), 403);
  act("venkat.s", MEASURE, id);
  assert.equal(state("site_daily_measure_sheets", id), "APPROVED");
});

test("a person who is away: the stand-in of the role decides, and nobody else", () => {
  const id = raiseHindrance(deps, { actor: actor("gopal.k"), body: { projectId: bridge, title: "Crane broke down", cause: "OURS", from: "2026-12-18T08:00:00+05:30", wbsCode: bridge + ".03.002", send: true } }, key());
  fails(() => act("venkat.s", HINDRANCE, id), 403);
  const s = store(deps, actor("srikanth.m"));
  s.save("wf_delegations", {
    user_id: "CLS:srikanth.m",
    delegate_id: "CLS:venkat.s",
    role: "CM",
    starts_at: new Date(clock() - 1000).toISOString(),
    ends_at: new Date(clock() + 86400000).toISOString(),
  });
  const p = protocol("venkat.s", HINDRANCE, id);
  assert.deepEqual([p.canAct.includes("approve"), p.waitingWith.names], [true, ["Srikanth M", "Venkat S"]]);
  assert.equal(p.steps.find((x) => x.code === "PM").state, "SKIPPED");
  act("venkat.s", HINDRANCE, id);
  assert.equal(state("site_hindrances", id), "OPEN");
});

test("an entry without signal says so in the history of its own round", () => {
  const madeAt = new Date(clock() - 3600000).toISOString(),
    id = raiseHindrance(deps, { actor: actor("kiran.j"), body: { projectId: lake, title: "No power at Tower B", cause: "CLIENT", from: "2026-12-18T08:00:00+05:30", wbsCode: lake + ".05", send: true, offline: { madeAt } } }, key());
  act("ramya.d", HINDRANCE, id, { action: "return", comment: "Write which floors stood" });
  sendAgain(deps, { actor: actor("kiran.j"), params: { id } }, key());
  const p = protocol("kiran.j", HINDRANCE, id);
  assert.deepEqual(p.history.map((h) => [h.action, h.offline ?? false, h.madeAt ?? null]), [["submit", true, madeAt], ["return", false, null], ["resubmit", false, null]]);
  // A cause of the client goes to the Project Manager after the Construction Manager.
  act("ramya.d", HINDRANCE, id);
  assert.deepEqual([state("site_hindrances", id), protocol("kiran.j", HINDRANCE, id).waitingWith.names], ["SUBMITTED", ["Ramesh P"]]);
  act("ramesh.p", HINDRANCE, id);
  assert.equal(state("site_hindrances", id), "OPEN");
});

test("the thread: words, calls and files change nothing, and a number links for who may open it", async () => {
  const id = idOf("site_dprs", "DPR-0007"),
    srikanth = await as("srikanth.m"),
    rows = () => JSON.stringify([all("SELECT * FROM wf_instances ORDER BY id"), all("SELECT * FROM wf_tasks ORDER BY id"), all("SELECT * FROM wf_history ORDER BY id"), all("SELECT * FROM site_dprs ORDER BY id")]),
    before = rows(),
    said = await srikanth("ui/comments", "POST", { entityType: "site_dprs", entityId: id, body: "approve. DMS-0062 is fine, see DLR-0034 and ABC-9999", mentions: ["CLS:gopal.k"] }, 201);
  assert.equal(rows(), before, "a comment changed an approval");
  // DLR-0034 belongs to the other project, and the third is no record.
  assert.deepEqual(Object.keys(said.links), ["DMS-0062"]);
  assert.equal(said.links["DMS-0062"], "/site/measure?id=" + idOf("site_daily_measure_sheets", "DMS-0062") + "&project=" + bridge);
  assert.equal(one("SELECT link FROM ui_work_items WHERE user_id='CLS:gopal.k' AND id LIKE 'comment:site_dprs:%'").link.startsWith("/site/dprs?id=" + id), true);
  const p = protocol("srikanth.m", "SITE_DPR", id);
  assert.deepEqual([p.said, p.status, p.canAct], [1, "SUBMITTED", ["approve", "return"]]);
  // The other project reads and writes nothing of it.
  const kiran = await as("kiran.j");
  await kiran("ui/comments?entityType=site_dprs&entityId=" + id, "GET", undefined, 404);
  await kiran("ui/comments", "POST", { entityType: "site_dprs", entityId: id, body: "Hello" }, 404);
  // The group of a project is for its people.
  const group = await srikanth("ui/comments", "POST", { entityType: "site_work_group", entityId: bridge, body: "WI-0203 can close" }, 201);
  assert.deepEqual(Object.values(group.links), ["/site/desk?id=" + item("WI-0203").id + "&project=" + bridge]);
  assert.equal(item("WI-0203").state, "REVIEW");
  await kiran("ui/comments?entityType=site_work_group&entityId=" + bridge, "GET", undefined, 403);
  await srikanth("ui/comments", "POST", { entityType: "site_work_group", entityId: bridge, body: "Come", mentions: ["CLS:kiran.j"] }, 422);
  // The requisition of the desk has one too, also for who made the work.
  const srq = idOf("inv_requisitions", "SRQ-0022"),
    talk = await srikanth("ui/comments", "POST", { entityType: "inv_requisitions", entityId: srq, body: "Needed by tomorrow" }, 201);
  assert.equal(talk.rows.length, 1);
  assert.equal(one("SELECT status FROM wf_instances WHERE doc_id=?", srq).status, "SUBMITTED");
});

test("a spoken note is a file of the thread, and no photo", async () => {
  const bytes = Buffer.alloc(44 + 320);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(36 + 320, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.write("data", 36);
  bytes.writeUInt32LE(320, 40);
  const { prepare } = await import("../src/server/platform/files/media.js");
  await prepare(bytes, "audio/wav", { purpose: "VOICE_NOTE" });
  await assert.rejects(prepare(bytes, "audio/wav", { purpose: "PROGRESS" }), { status: 422 });
  await assert.rejects(prepare(Buffer.from("%PDF-1.4 %%EOF"), "application/pdf", { purpose: "VOICE_NOTE" }), { status: 422 });
});

test("the paper carries its work, the revision it was made from and the inspection of that work", () => {
  const id = idOf("site_daily_measure_sheets", "DMS-0061"),
    p = protocol("ramya.d", MEASURE, id),
    sheet = (r) => r.drawings.map((d) => [d.drawingNo, d.revision, d.replacedBy]);
  assert.equal(p.carried.activities.length, 2);
  assert.ok(p.carried.inspections.length > 0);
  for (const x of p.carried.inspections) {
    const q = one("SELECT work_item_id FROM qa_inspection_requests WHERE id=?", x.id);
    assert.ok(one("SELECT 1 FROM site_daily_measures WHERE sheet_id=? AND work_item_id=?", id, q.work_item_id), "an inspection of other work stood on the paper");
  }
  // A later revision is named. The paper keeps the one it was made from.
  const [[drawingNo, revision]] = sheet(p.carried),
    used = one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?", drawingNo, revision),
    later = "later-revision",
    columns = Object.keys(used);
  db.prepare(`INSERT INTO engg_drawing_revisions(${columns}) VALUES(${columns.map(() => "?")})`).run(...columns.map((c) => (c === "id" ? later : c === "revision" ? "Z" : c === "sequence" ? 99 : used[c])));
  db.prepare("UPDATE engg_drawing_revisions SET superseded_by_id=?,superseded_at=? WHERE id=?").run(later, "2026-12-18T00:00:00.000Z", used.id);
  assert.deepEqual(sheet(protocol("ramya.d", MEASURE, id).carried)[0], [drawingNo, revision, "Z"]);
  db.prepare("UPDATE engg_drawing_revisions SET superseded_by_id=?,superseded_at=? WHERE id=?").run(used.superseded_by_id, used.superseded_at, used.id);
  db.prepare("DELETE FROM engg_drawing_revisions WHERE id=?").run(later);
});

test("the whole history of a record: fields before and after, the approval and the print", async () => {
  const id = idOf("site_dprs", "DPR-0006"),
    ramya = await as("ramya.d"),
    read = async () => await ramya("core/audit/record?entityType=site_dprs&entityId=" + id);
  await ramya("site/dprs/" + id + "/print-a4");
  await ramya("site/dprs/" + id + "/print-a4?view=pages");
  const rows = await read();
  assert.deepEqual(rows.slice(0, 2).map((r) => [r.action, r.by, r.channel]), [["print", "Ramya D", "WEB"], ["download", "Ramya D", "WEB"]]);
  assert.equal(rows.some((r) => r.action === "approve" && r.entityType === "wf_instances"), true);
  assert.equal(rows.some((r) => r.before?.state === "SUBMITTED" && r.after?.state === "APPROVED"), true);
  await (await as("srikanth.m"))("core/audit/record?entityType=site_dprs&entityId=" + id, "GET", undefined, 403);
});
