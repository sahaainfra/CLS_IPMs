import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { submitForIssue } from "../src/server/modules/engg/issue.js";
import { putSettings } from "../src/server/modules/engg/options.js";
import { addRevision, createDrawing, setFile } from "../src/server/modules/engg/register.js";
import { files } from "../src/server/modules/core/files/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { withComments } from "../src/server/modules/ui/comments.js";
import { enggNeeds } from "../src/server/modules/engg/needs.js";
const today = "2026-12-18T06:30:00Z",
  lake = "LVR-A",
  bridge = "NH44-B",
  piers = "NH44-B.04.001",
  letters = "engg/transmittals",
  queries = "engg/rfis";
const deps = withComments(withEngg({ ...base, clock })),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  partner = (code) => one("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?", code).id,
  letterId = (reference) => one("SELECT id FROM engg_transmittals WHERE reference=?", reference).id,
  queryId = (reference) => one("SELECT id FROM engg_rfis WHERE reference=?", reference).id,
  rev = (number, revision) =>
    one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?", number, revision),
  state = (id) => one("SELECT state,client_response,sent_back FROM engg_drawing_revisions WHERE id=?", id),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  };
const pdf = (who, name, projectId = bridge) =>
  files(deps).generatedPdf(
    actor(who),
    { projectId, name: name + ".pdf", purpose: "OTHER" },
    Buffer.from("%PDF-1.4\n1 0 obj\n<< /Name (" + name + ") >>\nendobj\n%%EOF\n"),
    key(),
  ).id;
// A drawing with one revision and its file, as the Document Controller adds it.
function sheet(number, { projectId = bridge, revision = "0", drawingId, statusCode = "IFA" } = {}) {
  const maker = actor("swathi.k");
  drawingId ??= createDrawing(deps, maker, { projectId, number, title: "Test sheet " + number, discipline: "STR", originatorId: partner(projectId === bridge ? "DBD" : "SSC") });
  const id = addRevision(deps, maker, { drawingId, revision, statusCode });
  setFile(deps, maker, id, pdf("swathi.k", number + revision, projectId), key());
  return { id, drawingId };
}
const issue = (id, pm) => {
  submitForIssue(deps, { actor: actor("swathi.k"), params: { id } }, key());
  act("arvind.s", "ENGG_DRAWING_IFC", id);
  act(pm, "ENGG_DRAWING_IFC", id);
};
const people = new Map();
let signed = 0;
async function as(name) {
  if (!people.has(name)) {
    if (signed && signed % 4 === 0) advance(61000);
    signed++;
    people.set(name, await login(name));
  }
  return people.get(name);
}
// A sign-in does not live as long as a day.
const day = (iso) => {
  advance(Date.parse(iso + "T06:30:00Z") - clock());
  people.clear();
};
const short = (x) => [x.reference, x.stands, x.dueOn, x.overdue, x.note];
test.before(() => advance(Date.parse(today) - clock()));

test("the letters of the demo say where they stand", async () => {
  const control = await as("swathi.k"),
    all = await control(letters + "?projectId=all&size=100"),
    row = (reference) => all.rows.find((x) => x.reference === reference);
  assert.deepEqual(short(row("TRN-0033")), ["TRN-0033", "WAITING", "2026-12-19", false, null]);
  assert.deepEqual(short(row("TRN-0032")), ["TRN-0032", "B", null, false, "Add 2 bars at the starter lap"]);
  assert.deepEqual(row("TRN-0033").drawings, [{ number: "NH44-STR-GR-11", revision: "0" }]);
  assert.deepEqual(all.counts, { ALL: 16, WAITING: 3, OVERDUE: 0, OUT: 10, IN: 6, DRAFT: 0 });
  const refs = async (q) => (await control(letters + "?" + q)).rows.map((x) => x.reference);
  // What waits stands first, the one that is due first on top.
  assert.deepEqual(await refs("view=WAITING"), ["TRN-0033", "TRN-0037", "TRN-0029"]);
  assert.deepEqual(await refs("projectId=LVR-A"), ["TRN-0029", "TRN-0031"]);
  assert.deepEqual(await refs("q=gr-11&view=WAITING"), ["TRN-0033"]);
  assert.deepEqual(await refs("purpose=CONSTRUCTION"), ["TRN-0031"]);
  assert.deepEqual(await refs("size=2&page=2&projectId=NH44-B&view=IN"), ["TRN-0032", "TRN-0026"]);
  for (const q of ["view=NONE", "purpose=NONE", "page=0", "size=1000"])
    await control(letters + "?" + q, "GET", undefined, 422);
  const d = await control(letters + "/" + letterId("TRN-0032"));
  assert.deepEqual(
    d.items.map((x) => [x.number, x.revision, x.code, x.answers.map((a) => [a.word, a.on, a.by])]),
    [["NH44-STR-PS-04", "2", "B", [["Approved with comments", "2026-12-09", "Authority's Engineer"]]]],
  );
  assert.deepEqual(d.history.map((x) => [x.what, x.by, x.role]), [
    ["Received and recorded", "Swathi K", "Document Controller"],
    ["Answer {code} on {drawing}", "Swathi K", "Document Controller"],
  ]);
});
test("the site sees only letters about released drawings, and nobody writes without the right", async () => {
  const site = await as("mahender.g"),
    control = await as("swathi.k"),
    seen = (await site(letters + "?size=100")).rows.map((x) => x.reference);
  // The girder scheme and the abutment are not released.
  for (const hidden of ["TRN-0033", "TRN-0034", "TRN-0037"]) assert.ok(!seen.includes(hidden), hidden);
  assert.ok(seen.includes("TRN-0032"));
  await site(letters + "/" + letterId("TRN-0033"), "GET", undefined, 404);
  // Another project.
  await site(letters + "/" + letterId("TRN-0031"), "GET", undefined, 403);
  await site(letters + "?projectId=LVR-A", "GET", undefined, 403);
  const letter = {
    projectId: bridge,
    direction: "OUT",
    purpose: "INFORMATION",
    partyKind: "SITE",
    partyName: "Site",
    subject: "Test",
    revisionIds: [rev("NH44-STR-PS-04", "2").id],
  };
  await site(letters, "POST", letter, 403);
  await site(letters + "/" + letterId("TRN-0032") + "/responses", "POST", { code: "A" }, 403);
  await site(letters + "/choices?projectId=NH44-B", "GET", undefined, 403);
  // Somebody without the module.
  const store = await as("ravi.t");
  for (const path of [letters, "engg/copies", queries, queries + "/constraints"])
    await store(path, "GET", undefined, 403);
  const made = await control(letters, "POST", letter, 201);
  await site(letters + "/" + made.id, "GET", undefined, 404);
  // The draft is changed, then dropped with a reason. Its number stays.
  const changed = await control(letters + "/" + made.id, "PUT", { ...letter, subject: "Pier shafts", revisionIds: [rev("NH44-STR-PC-08", "1").id, rev("NH44-STR-PS-04", "2").id] });
  assert.deepEqual([changed.subject, changed.items.map((x) => x.number)], ["Pier shafts", ["NH44-STR-PC-08", "NH44-STR-PS-04"]]);
  const again = await control(letters + "/" + made.id, "PUT", { ...letter, purpose: "NONE" }, 422);
  assert.equal(again, undefined);
  await control(letters + "/" + made.id + "/withdraw", "POST", { reason: "no" }, 422);
  const gone = await control(letters + "/" + made.id + "/withdraw", "POST", { reason: "Not needed any more" });
  assert.deepEqual([gone.stands, gone.history.at(-1).what, gone.history.at(-1).note], ["WITHDRAWN", "Withdrawn", "Not needed any more"]);
  await control(letters + "/" + made.id, "PUT", letter, 409);
});
test("on NH-44 the answer A lets the revision go for construction, C gives it back with the comments", async () => {
  const control = await as("swathi.k"),
    design = await as("arvind.s");
  putSettings(deps, { actor: actor("venkat.s"), body: { projectId: bridge, key: "engg.opt.design_submittals", value: false, reason: "Not needed for this test" } });
  const good = sheet("NH44-TST-85-1"),
    bad = sheet("NH44-TST-85-2"),
    submit = (id) => submitForIssue(deps, { actor: actor("swathi.k"), params: { id } }, key());
  assert.throws(() => submit(good.id), { status: 422, message: "Record the client's approval first" });
  // Two drawings on one letter. It goes out when the Design Coordinator agrees.
  const made = await control(letters, "POST", {
      projectId: bridge,
      direction: "OUT",
      purpose: "APPROVAL",
      partyKind: "CLIENT",
      partyName: "Authority's Engineer",
      subject: "Two sheets for approval",
      priority: "HIGH",
      revisionIds: [good.id, bad.id],
      send: true,
    }, 201),
    path = letters + "/" + made.id;
  assert.deepEqual([made.stands, made.approval, made.can.send], ["SUBMITTED", true, false]);
  const answer = (revisionId, code, more) => ({ revisionId, code, on: "2026-12-18", by: "Er. K Murthy", ...more });
  await control(path + "/responses", "POST", answer(good.id, "A"), 409);
  act("arvind.s", "ENGG_TRANSMITTAL", made.id);
  const out = await control(path);
  // HIGH has 5 days to answer.
  assert.deepEqual([out.stands, out.sentOn, out.dueOn, out.history.at(-1).what], ["WAITING", "2026-12-18", "2026-12-23", "Approved and sent out"]);
  assert.throws(() => submit(good.id), { status: 422, message: "Waiting for the client's approval: transmittal " + made.reference });
  await design(path + "/responses", "POST", answer(good.id, "E"), 422);
  await design(path + "/responses", "POST", answer(bad.id, "C"), 422);
  await design(path + "/responses", "POST", answer(good.id, "A", { on: "2026-12-17" }), 422);
  await design(path + "/responses", "POST", answer(rev("NH44-STR-PS-04", "2").id, "A"), 422);
  const once = key(),
    first = await control(path + "/responses", "POST", answer(good.id, "A"), 200, once);
  assert.equal(first.stands, "WAITING");
  // The same request again records nothing twice.
  await control(path + "/responses", "POST", answer(good.id, "A"), 200, once);
  assert.equal(first.items[0].answers.length, 1);
  await control(path + "/responses", "POST", answer(good.id, "B"), 409);
  submit(good.id);
  const back = await control(path + "/responses", "POST", answer(bad.id, "C", { note: "Show the lap at the joint" }));
  assert.deepEqual([back.stands, back.state, back.note], ["C", "ANSWERED", "Show the lap at the joint"]);
  assert.deepEqual({ ...state(bad.id) }, { state: "DRAFT", client_response: "C", sent_back: "Show the lap at the joint" });
  assert.throws(() => submit(bad.id), { status: 422 });
  // The Document Controller finds it on My work, until the next revision comes.
  const returned = () => enggNeeds(deps, actor("swathi.k"), bridge).filter((x) => x.id === "engg-returned-" + bad.id);
  assert.deepEqual(returned().map((x) => [x.title, x.detail]), [["NH44-TST-85-2 Rev 0 · Sent back by the client", "C Revise and resubmit: Show the lap at the joint"]]);
  assert.equal(enggNeeds(deps, actor("mahender.g"), bridge).some((x) => x.id.startsWith("engg-returned-")), false);
  sheet("", { drawingId: bad.drawingId, revision: "1" });
  assert.equal(returned().length, 0);
});
test("an answer C stops an approval that is under way", async () => {
  const control = await as("swathi.k"),
    design = await as("arvind.s"),
    x = sheet("LVR-TST-85-1", { projectId: lake }),
    letter = (name) => ({ projectId: lake, direction: "OUT", purpose: "APPROVAL", partyKind: "CLIENT", partyName: "Lakeview Housing LLP", subject: name, revisionIds: [x.id], send: true }),
    made = await control(letters, "POST", letter("One sheet"), 201);
  act("arvind.s", "ENGG_TRANSMITTAL", made.id);
  // No day on the letter and no priority: no day is made up.
  assert.equal((await control(letters + "/" + made.id)).dueOn, null);
  submitForIssue(deps, { actor: actor("swathi.k"), params: { id: x.id } }, key());
  const body = { revisionId: x.id, code: "D", on: "2026-12-18", note: "Wrong axis" };
  // Only the maker of that paper takes it back.
  await design(letters + "/" + made.id + "/responses", "POST", body, 409);
  assert.equal(state(x.id).state, "SUBMITTED");
  await control(letters + "/" + made.id + "/responses", "POST", body);
  assert.deepEqual({ ...state(x.id) }, { state: "DRAFT", client_response: "D", sent_back: "Wrong axis" });
  assert.equal(one("SELECT status FROM wf_instances WHERE doc_type='ENGG_DRAWING_IFC' AND doc_id=?", x.id).status, "WITHDRAWN");
});
test("a letter that came back is changed and sent again, or dropped with its paper", async () => {
  const control = await as("swathi.k"),
    x = sheet("LVR-TST-85-9", { projectId: lake }),
    body = { projectId: lake, direction: "OUT", purpose: "APPROVAL", partyKind: "CLIENT", partyName: "Lakeview Housing LLP", subject: "Sheet 9", revisionIds: [x.id], send: true },
    made = await control(letters, "POST", body, 201);
  act("arvind.s", "ENGG_TRANSMITTAL", made.id, { action: "return", comment: "Name the block" });
  const back = await control(letters + "/" + made.id);
  assert.deepEqual([back.stands, back.sentBack, back.can.change], ["DRAFT", "Name the block", true]);
  const again = await control(letters + "/" + made.id, "PUT", { ...body, subject: "Sheet 9, Tower B" });
  assert.deepEqual([again.stands, again.subject], ["SUBMITTED", "Sheet 9, Tower B"]);
  act("arvind.s", "ENGG_TRANSMITTAL", made.id, { action: "return", comment: "Not now, the client asked to wait" });
  await control(letters + "/" + made.id + "/withdraw", "POST", { reason: "The client asked to wait" });
  assert.equal(one("SELECT status FROM wf_instances WHERE doc_type='ENGG_TRANSMITTAL' AND doc_id=?", made.id).status, "WITHDRAWN");
});
test("at the release a copy goes to the previous holders and to the people of the letter", async () => {
  const control = await as("swathi.k"),
    { drawing_id: drawingId } = rev("LVR-STR-TB-112", "C"),
    next = sheet("", { projectId: lake, drawingId, revision: "D", statusCode: "IFR" }),
    letter = {
      projectId: lake,
      direction: "OUT",
      purpose: "CONSTRUCTION",
      partyKind: "SITE",
      partyName: "Lakeview site",
      subject: "Slab reinforcement Rev D",
      revisionIds: [next.id],
      copies: [{ personId: "CLS:raju.b", place: "Site office" }, { personId: "CLS:kiran.j" }],
    };
  // Not before the release, unless the letter may wait for it.
  await control(letters, "POST", { ...letter, send: true }, 409);
  // The Project Manager cannot acknowledge a copy, so none is addressed there.
  await control(letters, "POST", { ...letter, copies: [{ personId: "CLS:ramesh.p" }] }, 422);
  const made = await control(letters, "POST", { ...letter, onRelease: true }, 201);
  assert.deepEqual([made.stands, made.onRelease, made.can.send, made.history.map((x) => x.what)], ["DRAFT", true, false, ["Draft written", "Waits for the release of the drawing"]]);
  issue(next.id, "ramesh.p");
  assert.equal((await control(letters + "/" + made.id)).stands, "DRAFT");
  const pm = await as("ramesh.p");
  await pm("engg/revisions/" + next.id + "/release", "POST", { scope: "PROJECT" });
  const out = await control(letters + "/" + made.id);
  assert.deepEqual([out.stands, out.sentOn, out.onRelease], ["SENT", "2026-12-18", false]);
  // Kiran had Rev C and is named too: one copy, which belongs to the letter.
  assert.deepEqual(out.copies.map((c) => [c.name, c.word]), [["Kiran J", "To acknowledge"], ["Raju B", "To acknowledge"]]);
  assert.deepEqual(
    db.prepare("SELECT holder_name FROM engg_copies WHERE revision_id=? ORDER BY 1").all(next.id).map((x) => x.holder_name),
    ["Bhavani Constructions", "Kiran J", "Raju B"],
  );
  // One more person later on. Who has it already gets no second one.
  const more = await control(letters + "/" + made.id + "/copies", "POST", { copies: [{ personId: "CLS:harish.m" }] });
  assert.equal(more.copies.length, 3);
  await control(letters + "/" + made.id + "/copies", "POST", { copies: [{ personId: "CLS:harish.m" }] }, 409);
});
test("what was there before the new revision keeps its own identity", async () => {
  const site = await as("kiran.j"),
    outsider = await as("gopal.k"),
    old = one("SELECT c.id FROM engg_copies c WHERE c.revision_id=? AND c.holder_name='Kiran J'", rev("LVR-STR-TB-112", "C").id).id,
    copy = await site("engg/copies/" + old);
  assert.deepEqual(
    [copy.revision, copy.word, copy.replacedBy, copy.device, copy.at, copy.canAcknowledge],
    ["C", "Superseded", "D", "PHONE", "2026-12-03T06:40:00.000Z", false],
  );
  await site("engg/copies/" + old + "/acknowledge", "POST", {}, 409);
  // The closed query still names Rev C, and says what replaced it.
  const q = await site(queries + "/" + queryId("TQ-0014"));
  assert.deepEqual([q.change.revision, q.change.word], ["C", "Superseded"]);
  assert.deepEqual(q.refs.map((x) => [x.revision, x.supersededBy ?? x.inForce]), [["C", "D"]]);
  // The letter of 3 Dec shows its own copies, not those of Rev D.
  const letter = await site(letters + "/" + letterId("TRN-0031"));
  assert.deepEqual(letter.copies.map((c) => [c.name, c.word]), [["Bhavani Constructions", "Superseded"], ["Kiran J", "Superseded"]]);
  assert.deepEqual(letter.items.map((x) => [x.revision, x.word]), [["C", "Superseded"]]);
  for (const path of ["engg/copies/" + old, letters + "/" + letterId("TRN-0031"), queries + "/" + queryId("TQ-0014")])
    await outsider(path, "GET", undefined, 403);
});
test("a copy is late after the hours of the setting, and the holder acknowledges it on the phone", async () => {
  const holder = await as("mahender.g"),
    control = await as("swathi.k"),
    list = await control("engg/copies?projectId=NH44-B"),
    late = list.rows.find((c) => c.word === "Late");
  assert.deepEqual([late.holder, late.number, late.revision, late.replaces, late.place, late.sentAt.slice(0, 10)], ["Mahender G", "NH44-STR-PS-04", "2", "1", "Site office", "2026-12-10"]);
  assert.deepEqual([list.counts.LATE, list.counts.OPEN, list.counts.DONE], [1, 1, 2]);
  assert.equal(late.canAcknowledge, false);
  assert.deepEqual((await holder("engg/copies?view=MINE")).rows.map((c) => [c.id, c.canAcknowledge]), [[late.id, true]]);
  // The holder and the Document Controller have it on My work and My day.
  for (const who of ["mahender.g", "swathi.k"]) {
    const need = enggNeeds(deps, actor(who), bridge).find((x) => x.id === "engg-copy-" + late.id);
    assert.deepEqual([need.title, need.link], ["NH44-STR-PS-04 Rev 2 · Late copy", "/engg/copy?id=" + late.id + "&project=NH44-B"]);
  }
  const mine = async () => (await holder("ui/my-day")).sections.find((x) => x.code === "enggCopies")?.rows.map((x) => x.title);
  assert.deepEqual(await mine(), ["NH44-STR-PS-04 Rev 2 · Pier shafts P5 to P10"]);
  const path = "engg/copies/" + late.id + "/acknowledge";
  await control(path, "POST", {}, 403);
  await holder(path, "POST", { photoId: "nothing" }, 422);
  await holder(path, "POST", { device: "FAX" }, 422);
  // A paper is not a photo of the file at the site.
  await holder(path, "POST", { photoId: pdf("mahender.g", "file") }, 422);
  const done = await holder(path, "POST", { device: "PHONE" });
  assert.deepEqual([done.word, done.device, done.by, done.history.at(-1).what], ["Acknowledged", "PHONE", "Mahender G", "Copy acknowledged: {name}"]);
  await holder(path, "POST", { device: "PHONE" }, 409);
  assert.equal(await mine(), undefined);
  assert.equal((await control("engg/copies?projectId=NH44-B")).counts.LATE, 0);
  // Another project's copy does not open.
  const other = one("SELECT id FROM engg_copies WHERE project_id='LVR-A' AND state='SENT' LIMIT 1").id;
  await holder("engg/copies/" + other, "GET", undefined, 403);
});
test("the queries of the demo, and the one that holds pier P9 on the look-ahead", async () => {
  const site = await as("gopal.k"),
    planner = await as("prasad.n"),
    control = await as("swathi.k"),
    all = await control(queries),
    row = (reference) => all.rows.find((x) => x.reference === reference);
  assert.deepEqual([row("TQ-0015").word, row("TQ-0015").dueOn, row("TQ-0015").designer], ["With designer", "2026-12-22", "Deccan Bridge Designs"]);
  assert.equal(row("TQ-0014").word, "Closed");
  assert.deepEqual(all.counts, { ALL: 2, TO_SEND: 0, WITH_DESIGNER: 1, ANSWERED: 0, CLOSED: 1, OVERDUE: 0 });
  const closed = await control(queries + "/" + queryId("TQ-0014"));
  assert.deepEqual([closed.change.number, closed.change.revision], ["LVR-STR-TB-112", "C"]);
  assert.deepEqual(closed.history.map((x) => [x.what, x.by]), [
    ["Question raised", "Kiran J"],
    ["Sent to the designer", "Arvind S"],
    ["Answer recorded", "Swathi K"],
    ["Sent for closing", "Arvind S"],
    ["Closed", "Ramya D"],
  ]);
  const holds = await site(queries + "/constraints?projectId=NH44-B");
  assert.deepEqual(holds.map((x) => [x.reference, x.location, x.dueOn, x.word]), [["TQ-0015", "Pier P9", "2026-12-22", "With designer"]]);
  const board = await planner("plan/lookahead/board?projectId=NH44-B");
  assert.deepEqual(board.groups[0].queries.map((x) => [x.kind, x.query.reference, x.query.location, x.due]), [["Technical query", "TQ-0015", "Pier P9", "2026-12-22"]]);
  assert.ok((await planner("plan/constraints?projectId=NH44-B")).rows.some((x) => x.query?.reference === "TQ-0015"));
  await site(queries + "/" + queryId("TQ-0014"), "GET", undefined, 403);
});
test("a query from the site: number, drawings, activity, answer and closing", async () => {
  const site = await as("gopal.k"),
    control = await as("swathi.k"),
    design = await as("arvind.s"),
    planner = await as("prasad.n"),
    form = await site(queries + "/choices?projectId=NH44-B"),
    activity = "NH44-B.04.001-P8",
    ready = async () => (await planner("plan/lookahead/board?projectId=NH44-B")).rows.find((x) => x.code === activity);
  assert.ok(form.activities.some((a) => a.code === activity && a.wbsCode === piers));
  assert.deepEqual(form.projects.map((p) => p.code), [bridge]);
  const body = {
    projectId: bridge,
    question: "Is the lap of the P8 shaft the same as for P7?",
    proposal: "Use the lap of P7",
    wbsCode: piers,
    activityCode: activity,
    location: "Pier P8",
    priority: "HIGH",
    holdsActivity: true,
    drawingRefs: [{ revisionId: rev("NH44-STR-PS-04", "2").id }],
  };
  await control(queries, "POST", body, 403);
  await site(queries, "POST", { ...body, projectId: lake }, 403);
  await site(queries, "POST", { ...body, question: " " }, 422);
  await site(queries, "POST", { ...body, activityCode: "NONE" }, 422);
  // A replaced drawing is refused, and no number is used for it.
  await site(queries, "POST", { ...body, drawingRefs: [{ revisionId: rev("NH44-STR-PS-04", "1").id }] }, 422);
  const made = await site(queries, "POST", body, 201),
    path = queries + "/" + made.id;
  assert.deepEqual([made.reference, made.word, made.dueOn, made.designer], ["TQ-0016", "With Design Coordinator", "2026-12-23", "Deccan Bridge Designs"]);
  assert.deepEqual(made.refs.map((x) => [x.drawingNo, x.revision]), [["NH44-STR-PS-04", "2"]]);
  const held = await ready();
  assert.deepEqual([held.ready, held.label.includes("Technical query")], [false, true]);
  // It comes back, is written better, and goes again.
  act("arvind.s", "ENGG_RFI_ISSUE", made.id, { action: "return", comment: "Which lap?" });
  await control(path + "/send", "POST", {}, 403);
  const again = await site(path + "/send", "POST", { ...body, question: "Is the starter lap of the P8 shaft the same as for P7?" });
  assert.deepEqual([again.word, again.question.includes("starter")], ["With Design Coordinator", true]);
  act("arvind.s", "ENGG_RFI_ISSUE", made.id);
  await site(path + "/answer", "POST", { answer: "Yes", on: "2026-12-18" }, 403);
  await control(path + "/answer", "POST", { answer: "Yes", on: "2026-12-17" }, 422);
  await design(path + "/close", "POST", { noDrawingChange: true }, 409);
  const answered = await control(path + "/answer", "POST", { answer: "Yes, 50d", on: "2026-12-18", by: "Deccan Bridge Designs", fileId: pdf("swathi.k", "answer") });
  assert.deepEqual([answered.word, answered.answer.files.length, answered.can.close], ["Answered, to verify", 1, false]);
  assert.ok(enggNeeds(deps, actor("arvind.s"), bridge).some((x) => x.title === "TQ-0016 · Answer to verify"));
  // Nobody closes it without saying what the answer changes.
  for (const wrong of [{}, { noDrawingChange: true, changeRevisionId: rev("NH44-STR-PS-04", "2").id }, { noDrawingChange: false }, { changeRevisionId: rev("LVR-STR-TB-112", "C").id }])
    await design(path + "/close", "POST", wrong, 422);
  await design(path + "/close", "POST", { changeRevisionId: rev("NH44-STR-PS-04", "2").id });
  // The Construction Manager gives it back. This time no drawing changes.
  act("srikanth.m", "ENGG_RFI_CLOSE", made.id, { action: "return", comment: "Rev 2 does not show it" });
  await design(path + "/close", "POST", { noDrawingChange: true });
  assert.equal((await ready()).ready, false);
  act("srikanth.m", "ENGG_RFI_CLOSE", made.id);
  const closed = await site(path);
  assert.deepEqual([closed.word, closed.change, closed.noDrawingChange, closed.history.at(-1).what], ["Closed", null, true, "Closed"]);
  // The pump of pier P8 is still a constraint of its own.
  assert.equal((await ready()).label.includes("Technical query"), false);
});
test("a query past its day is overdue, and one that came back can be dropped", async () => {
  day("2026-12-24");
  const control = await as("swathi.k"),
    site = await as("gopal.k"),
    late = await control(queries + "?view=OVERDUE");
  assert.deepEqual(late.rows.map((x) => [x.reference, x.word]), [["TQ-0015", "Overdue"]]);
  assert.ok(enggNeeds(deps, actor("swathi.k"), bridge).some((x) => x.title === "TQ-0015 · The answer is overdue"));
  assert.ok((await control(letters + "?view=OVERDUE")).rows.some((x) => x.reference === "TRN-0033"));
  const made = await site(queries, "POST", { projectId: bridge, question: "Not needed", priority: "LOW", drawingRefs: [] }, 201);
  await site(queries + "/" + made.id + "/withdraw", "POST", { reason: "Found it on the drawing" }, 409);
  act("arvind.s", "ENGG_RFI_ISSUE", made.id, { action: "return", comment: "See note 4" });
  const gone = await site(queries + "/" + made.id + "/withdraw", "POST", { reason: "Found it on the drawing" });
  assert.deepEqual([gone.word, gone.withdrawnReason], ["Withdrawn", "Found it on the drawing"]);
  assert.equal(one("SELECT status FROM wf_instances WHERE doc_type='ENGG_RFI_ISSUE' AND doc_id=?", made.id).status, "WITHDRAWN");
});
test("the record thread: words, a person who is called, a file, and the history", async () => {
  const site = await as("gopal.k"),
    design = await as("arvind.s"),
    record = { entityType: "engg_rfis", entityId: queryId("TQ-0015") },
    list = "ui/comments?" + new URLSearchParams(record),
    called = await design("ui/comments/people?" + new URLSearchParams(record));
  assert.ok(called.some((p) => p.name === "Gopal K") && !called.some((p) => ["Kiran J", "Arvind S"].includes(p.name)));
  await design("ui/comments", "POST", { ...record, body: " " }, 422);
  // A person of the other project cannot open the query, so is not called to it.
  await design("ui/comments", "POST", { ...record, body: "Look", mentions: ["CLS:kiran.j"] }, 422);
  await design("ui/comments", "POST", { entityType: "iam_users", entityId: "CLS:kiran.j", body: "x" }, 404);
  const once = key(),
    text = { ...record, body: "@Gopal K please add a photo of the starter bars", mentions: ["CLS:gopal.k"], fileIds: [pdf("arvind.s", "sketch")] },
    said = await design("ui/comments", "POST", text, 201, once);
  await design("ui/comments", "POST", text, 201, once);
  assert.deepEqual(said.rows.map((x) => [x.by, x.role, x.channel, x.files.length, x.mentions[0].name]), [["Arvind S", "Design Coordinator", "WEB", 1, "Gopal K"]]);
  // Nothing can be hung on it later.
  await design("core/record-files", "POST", { entityType: "ui_record_comments", entityId: said.rows[0].id, fileId: pdf("arvind.s", "late"), kind: "COMMENT" }, 403);
  assert.equal((await site(list)).called, true);
  assert.ok(JSON.stringify(await site("ui/home?projectId=all")).includes("TQ-0015: Arvind S wrote to you"));
  const answered = await site("ui/comments", "POST", { ...record, body: "Added tomorrow" }, 201);
  assert.deepEqual([answered.called, answered.rows.length], [false, 2]);
  assert.deepEqual((await site(queries + "/" + record.entityId)).history.slice(-2).map((x) => [x.what, x.by, x.channel]), [["Comment", "Arvind S", "WEB"], ["Comment", "Gopal K", "WEB"]]);
  // Another project, a person without the module, and a query that is closed.
  await (await as("kiran.j"))(list, "GET", undefined, 403);
  await (await as("kiran.j"))("ui/comments", "POST", { entityType: "engg_rfis", entityId: queryId("TQ-0014"), body: "x" }, 409);
});
