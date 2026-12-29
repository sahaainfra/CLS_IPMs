import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock, server } from "./helpers/auth.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { enggFigures, withClient } from "../src/server/modules/engg/home.js";
import { submitForIssue } from "../src/server/modules/engg/issue.js";
import { putSettings } from "../src/server/modules/engg/options.js";
import { addLink, addRevision, createDrawing, revisionWord, setFile } from "../src/server/modules/engg/register.js";
import { enggScope } from "../src/server/modules/engg/service.js";
import { submittalOf } from "../src/server/modules/engg/submittals.js";
import { recordResponse } from "../src/server/modules/engg/transmittals.js";
import { files } from "../src/server/modules/core/files/service.js";
import { constraints } from "../src/server/modules/plan/field.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { on } from "../src/server/platform/events/index.js";
const today = "2026-12-18T06:30:00Z",
  bridge = "NH44-B",
  root = "engg/design-submittals",
  dbd = "DBD",
  proof = "GPC";
const deps = withEngg({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  scope = (who = "arvind.s") => enggScope(deps, actor(who), bridge, "engg.home.view", "ff.engg.p1801"),
  key = () => crypto.randomUUID(),
  partner = (code) => one("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?", code).id,
  idOf = (reference) => one("SELECT id FROM engg_design_submittals WHERE reference=?", reference).id,
  letterOf = (reference) => one("SELECT * FROM engg_transmittals WHERE reference=?", reference),
  rev = (number, revision) =>
    one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?", number, revision),
  // A sign-in does not live as long as that.
  day = (iso) => {
    advance(Date.parse(iso + "T06:30:00Z") - clock());
    people.clear();
  };
const act = (who, docType, docId, body = { action: "approve" }) => {
  const flow = workflow(deps),
    { taskId } = flow.protocol(actor(who), { docType, docId });
  return flow.transition(actor(who), taskId, "act", body, key());
};
// A file of the person who records.
const pdf = (who, name) =>
  files(deps).generatedPdf(
    actor(who),
    { projectId: bridge, name: name + ".pdf", purpose: "OTHER" },
    Buffer.from("%PDF-1.4\n1 0 obj\n<< /Name (" + name + ") >>\nendobj\n%%EOF\n"),
    key(),
  ).id;
function newDrawing(number, revision = "0", drawingId) {
  const maker = actor("swathi.k");
  drawingId ??= createDrawing(deps, maker, { projectId: bridge, number, title: "Test sheet " + number, discipline: "STR", originatorId: partner(dbd) });
  const id = addRevision(deps, maker, { drawingId, revision, statusCode: "IFA" });
  setFile(deps, maker, id, pdf("swathi.k", number + revision), key());
  return { id, drawingId };
}
// Each person signs in once; the clock stays on the day of the test.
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
test.before(() => advance(Date.parse(today) - clock()));

test("the pipeline and the list of NH-44 on 18 Dec 2026", async () => {
  const control = await as("swathi.k"),
    line = await control(root + "/pipeline?projectId=NH44-B");
  assert.deepEqual(
    line.stages.map((x) => [x.stage, x.count]),
    [
      ["FROM_DESIGNER", 1],
      ["OUR_CHECK", 0],
      ["PROOF_CHECK", 1],
      ["VETTED", 0],
      ["WITH_CLIENT", 1],
      ["CLIENT_APPROVED", 0],
      ["IFC", 2],
    ],
  );
  assert.deepEqual([line.holders, line.late], [{ CLIENT: 1, PROOF: 1, DESIGNER: 1, OURS: 0 }, 0]);
  // PC-08 took 2 days at the client, PS-04 took 3.
  assert.deepEqual(line.averages.find((x) => x.stage === "WITH_CLIENT"), { stage: "WITH_CLIENT", days: 2.5, answers: 2 });
  assert.deepEqual(line.pending.map((x) => x.reference), ["DSP-0016", "DSP-0017", "DSP-0018"]);
  const { rows, total, canCreate } = await control(root + "?projectId=NH44-B"),
    short = (x) => [x.reference, x.drawingNo, x.revision, x.stage, x.with, x.since, x.days, x.allowed, x.dueOn, x.word, x.cycle];
  assert.deepEqual([total, canCreate], [5, true]);
  assert.deepEqual(rows.map(short), [
    ["DSP-0016", "NH44-STR-GR-11", "0", "WITH_CLIENT", "Authority's Engineer", "2026-12-05", 13, 14, "2026-12-19", "On time", 1],
    ["DSP-0017", "NH44-STR-AB-01", "0", "PROOF_CHECK", "Godavari Proof Consultants", "2026-12-17", 1, 7, "2026-12-24", "On time", 2],
    ["DSP-0018", "NH44-STR-PS-09", null, "FROM_DESIGNER", "Deccan Bridge Designs", null, null, null, "2026-12-22", null, 0],
    ["DSP-0014", "NH44-STR-PS-04", "2", "IFC", null, "2026-12-10", null, null, null, null, 2],
    ["DSP-0011", "NH44-STR-PC-08", "1", "IFC", null, "2026-11-30", null, null, null, null, 1],
  ]);
  assert.deepEqual([rows[2].heldBy, rows[3].releasedBy, rows[4].releasedBy], ["TQ-0015", "Venkat S", "Venkat S"]);
  const refs = async (q) => (await control(root + "?projectId=NH44-B&" + q)).rows.map((x) => x.reference);
  assert.deepEqual(
    [await refs("with=CLIENT"), await refs("with=PROOF"), await refs("with=DESIGNER"), await refs("stage=IFC"), await refs("late=true"), await refs("limit=2&offset=1")],
    [["DSP-0016"], ["DSP-0017"], ["DSP-0018"], ["DSP-0014", "DSP-0011"], [], ["DSP-0017", "DSP-0018"]],
  );
  for (const q of ["stage=NONE", "with=NOBODY", "limit=9999", "offset=-1"]) await control(root + "?projectId=NH44-B&" + q, "GET", undefined, 422);
});
test("the record keeps every cycle with its letter, its answer and its comments", async () => {
  const control = await as("swathi.k"),
    d = await control(root + "/" + idOf("DSP-0017")),
    line = (x) => [x.stage, x.on, x.leftOn, x.party ?? x.person, x.transmittal, x.responseCode, x.commentCount];
  assert.deepEqual(d.cycles.map((c) => [c.cycle, c.revision]), [[1, "0"], [2, "0"]]);
  assert.deepEqual(d.cycles[0].stages.map(line), [
    ["FROM_DESIGNER", "2026-12-10", "2026-12-10", "Deccan Bridge Designs", "TRN-0034", null, 0],
    ["OUR_CHECK", "2026-12-10", "2026-12-11", "Arvind S", null, "A", 0],
    ["PROOF_CHECK", "2026-12-12", "2026-12-15", "Godavari Proof Consultants", "TRN-0035", "C", 4],
  ]);
  assert.deepEqual(d.cycles[1].stages.map(line), [
    ["FROM_DESIGNER", "2026-12-17", "2026-12-17", "Deccan Bridge Designs", "TRN-0036", null, 0],
    ["OUR_CHECK", "2026-12-17", "2026-12-17", "Arvind S", null, "A", 0],
    ["PROOF_CHECK", "2026-12-17", null, "Godavari Proof Consultants", "TRN-0037", null, 0],
  ]);
  assert.deepEqual(d.cycles[0].stages[2].comments.map((c) => [c.state, c.answeredOn]), Array(4).fill(["RESPONDED", "2026-12-17"]));
  assert.deepEqual(d.plan.map((x) => [x.stage, x.planned, x.actual, x.delay]), [
    ["WITH_CLIENT", "2026-12-20", null, null],
    ["CLIENT_APPROVED", "2027-01-03", null, null],
    ["IFC", "2027-01-05", null, null],
  ]);
  assert.deepEqual([d.next.stage, d.next.mayRecord, d.next.transmittal], ["VETTED", true, "TRN-0037"]);
  // The stamped sheet of the proof consultant opens from the finished one.
  const done = await control(root + "/" + idOf("DSP-0011")),
    vetted = done.cycles[0].stages.find((x) => x.stage === "PROOF_CHECK");
  assert.deepEqual([vetted.files.map((f) => f.name), done.next], [["NH44-STR-PC-08-Rev-1-stamped.pdf"], null]);
  // Whoever may not record gets no form.
  assert.equal((await (await as("venkat.s"))(root + "/" + idOf("DSP-0017"))).next, null);
});
test("each step has its letter, and none comes out of order", async () => {
  const control = await as("swathi.k"),
    id = idOf("DSP-0017"),
    step = (body, status = 422, who = control) => who(root + "/" + id + "/stage", "POST", body, status);
  for (const stage of ["FROM_DESIGNER", "OUR_CHECK", "PROOF_CHECK", "WITH_CLIENT", "CLIENT_APPROVED", "IFC", "NONE", undefined])
    await step({ stage, responseCode: "A", on: "2026-12-18" });
  await step({ stage: "VETTED", on: "2026-12-18" });
  // The stamp is the paper of the proof consultant; a day alone is not enough.
  await step({ stage: "VETTED", responseCode: "A", on: "2026-12-18" });
  await step({ stage: "VETTED", responseCode: "A", on: "2026-12-18", fileId: "nothing" });
  await step({ stage: "VETTED", responseCode: "A", on: "2026-12-16", fileId: pdf("swathi.k", "early") });
  await step({ stage: "VETTED", responseCode: "A", on: "2026-12-19", fileId: pdf("swathi.k", "late") });
  await step({ stage: "VETTED", responseCode: "C", on: "2026-12-18" });
  assert.equal(submittalOf(scope(), rev("NH44-STR-AB-01", "0").id).stage, "PROOF_CHECK");
  assert.equal(letterOf("TRN-0037").state, "SENT");
});
test("only the right people see, make and record", async () => {
  // Nobody is signed in: 401 from every door, not an error of the server.
  for (const [method, path] of [["GET", root], ["GET", root + "/pipeline"], ["GET", root + "/choices"], ["GET", root + "/x"], ["POST", root], ["POST", root + "/x/stage"], ["POST", root + "/x/letter"]])
    assert.equal((await fetch("http://127.0.0.1:" + server.address().port + "/api/v1/" + path, { method, headers: { "Idempotency-Key": key() } })).status, 401, path);
  const id = idOf("DSP-0017"),
    body = { stage: "VETTED", responseCode: "D", on: "2026-12-18", note: "Not possible" },
    pm = await as("venkat.s"),
    engineer = await as("gopal.k");
  await pm(root + "/" + id + "/stage", "POST", body, 403);
  await pm(root, "POST", { projectId: bridge }, 403);
  await pm(root + "/choices?projectId=NH44-B", "GET", undefined, 403);
  await engineer(root + "?projectId=NH44-B", "GET", undefined, 403);
  await engineer(root + "/" + id, "GET", undefined, 403);
  // The Project Manager of Lakeview: the option is off there, NH-44 is closed.
  const lake = await as("ramesh.p");
  await lake(root + "?projectId=NH44-B", "GET", undefined, 403);
  await lake(root + "/" + id, "GET", undefined, 403);
  const off = await lake(root + "?projectId=LVR-A", "GET", undefined, 404);
  assert.equal(off, undefined);
  await lake(root + "/pipeline?projectId=LVR-A", "GET", undefined, 404);
  const control = await as("swathi.k");
  await control(root + "?projectId=LVR-A", "GET", undefined, 404);
  await control(root, "POST", { projectId: "LVR-A" }, 404);
  await control(root + "/none", "GET", undefined, 404);
  // Both projects together show the one that follows its submittals.
  assert.deepEqual((await control(root + "?projectId=all")).projects.map((p) => p.code), [bridge]);
  const menu = async (who, project) =>
    (await who("ui/navigation?projectId=" + project)).paths.includes("/engg/design-submittals");
  assert.deepEqual([await menu(control, bridge), await menu(control, "LVR-A"), await menu(control, "all"), await menu(engineer, bridge)], [true, false, true, false]);
});
test("a C at the proof check starts a new cycle, and the days count against the setting", async () => {
  let control = await as("swathi.k"),
    designer = await as("arvind.s");
  const pm = actor("venkat.s"),
    id = idOf("DSP-0017"),
    path = root + "/" + id,
    seen = [],
    off = on("engg.dsp.stage_changed", (p) => seen.push([p.stage, p.cycle, p.responseCode]));
  const body = { stage: "VETTED", responseCode: "C", on: "2026-12-18", comments: [{ text: "Show the bearing seat" }, { text: "Check the cover" }] },
    k = key(),
    back = await control(path + "/stage", "POST", body, 200, k),
    audits = () => one("SELECT count(*) n FROM core_audit WHERE entity LIKE 'engg_%'").n,
    count = audits();
  assert.deepEqual([back.stage, back.cycle, back.with, back.since, back.word], ["FROM_DESIGNER", 2, "Deccan Bridge Designs", "2026-12-18", null]);
  assert.ok(count > 0);
  // The same request again is the same step.
  assert.deepEqual((await control(path + "/stage", "POST", body, 200, k)).cycle, 2);
  assert.equal(audits(), count);
  // The answer stands on the letter too, and it is not the answer of the client.
  assert.equal(letterOf("TRN-0037").state, "ANSWERED");
  assert.equal(rev("NH44-STR-AB-01", "0").client_response, null);
  assert.deepEqual(back.next.comments, ["Show the bearing seat", "Check the cover"]);

  // The designer answers with Rev 1. The proof check has 3 days from now on.
  putSettings(deps, { actor: pm, body: { key: "engg.dsp_sla_days", projectId: bridge, value: { OUR_CHECK: 1, PROOF_CHECK: 3, WITH_CLIENT: 10 }, reason: "The programme is tight" } });
  assert.throws(() => putSettings(deps, { actor: pm, body: { key: "engg.dsp_sla_days", projectId: bridge, value: { OUR_CHECK: 1 }, reason: "One day only" } }), { status: 422 });
  day("2026-12-21");
  control = await as("swathi.k");
  designer = await as("arvind.s");
  const old = rev("NH44-STR-AB-01", "0"),
    { id: next } = newDrawing("NH44-STR-AB-01", "1", old.drawing_id),
    girder = rev("NH44-STR-GR-11", "0").id;
  await control(path + "/stage", "POST", { stage: "FROM_DESIGNER", revisionId: next }, 422);
  await control(path + "/stage", "POST", { stage: "FROM_DESIGNER", revisionId: girder, letter: { on: "2026-12-21" } }, 422);
  // A letter that was used for an earlier cycle does not count again.
  await control(path + "/stage", "POST", { stage: "FROM_DESIGNER", transmittalId: letterOf("TRN-0036").id }, 422);
  // The Design Coordinator records, but letters are made by document control.
  await designer(path + "/stage", "POST", { stage: "FROM_DESIGNER", revisionId: next, letter: { on: "2026-12-21" } }, 403);
  const third = await control(path + "/stage", "POST", {
    stage: "FROM_DESIGNER",
    revisionId: next,
    letter: { on: "2026-12-21" },
    answers: ["Shown on Rev 1", ""],
  });
  assert.deepEqual([third.stage, third.cycle, third.revision, third.dueOn], ["OUR_CHECK", 3, "1", "2026-12-22"]);
  assert.deepEqual(third.cycles.map((c) => [c.cycle, c.revision]), [[1, "0"], [2, "0"], [3, "1"]]);
  assert.deepEqual(third.cycles[1].stages[2].comments.map((c) => c.state), ["RESPONDED", "OPEN"]);
  const made = letterOf("TRN-0038");
  assert.deepEqual([made.direction, made.party_name, made.sent_on, third.cycles[2].stages[0].transmittal], ["IN", "Deccan Bridge Designs", "2026-12-21", "TRN-0038"]);
  // Rev 0 stays in its cycles and cannot start another submittal.
  await control(root, "POST", { projectId: bridge, revisionId: old.id, designerId: partner(dbd), proofId: partner(proof), letter: { on: "2026-12-21" } }, 409);

  // Our check belongs to the Design Coordinator.
  await control(path + "/stage", "POST", { stage: "OUR_CHECK", responseCode: "A" }, 403);
  await designer(path + "/stage", "POST", { stage: "OUR_CHECK", responseCode: "C" }, 422);
  const checked = await designer(path + "/stage", "POST", { stage: "OUR_CHECK", responseCode: "A" });
  assert.deepEqual([checked.stage, checked.holder, checked.next.stage, checked.next.waiting], ["OUR_CHECK", "OURS", "PROOF_CHECK", null]);
  // The covering letter goes out when the Design Coordinator agrees.
  await designer(path + "/letter", "POST", {}, 403);
  const waits = await control(path + "/letter", "POST", {});
  assert.deepEqual([waits.next.waiting.reference, waits.next.waiting.state, waits.next.letters], ["TRN-0039", "SUBMITTED", []]);
  await control(path + "/letter", "POST", {}, 409);
  const letter = letterOf("TRN-0039");
  assert.deepEqual([letter.party_name, letter.due_on, letter.subject], ["Godavari Proof Consultants", "2026-12-24", "NH44-STR-AB-01 Rev 1 for proof check"]);
  await control(path + "/stage", "POST", { stage: "PROOF_CHECK", transmittalId: letter.id }, 409);
  act("arvind.s", "ENGG_TRANSMITTAL", letter.id, { action: "return", comment: "Name the sheet" });
  assert.equal((await control(path)).next.waiting.sentBack, "Name the sheet");
  await control(path + "/letter", "POST", {});
  act("arvind.s", "ENGG_TRANSMITTAL", letter.id);
  const there = await control(path + "/stage", "POST", { stage: "PROOF_CHECK", transmittalId: letter.id, answers: ["40 mm as noted"] });
  assert.deepEqual([there.stage, there.since, there.allowed, there.dueOn, there.word], ["PROOF_CHECK", "2026-12-21", 3, "2026-12-24", "On time"]);
  // A letter to the proof consultant is not a letter to the client.
  assert.ok(!withClient(scope()).some((x) => x.drawingNo === "NH44-STR-AB-01"));
  assert.equal(revisionWord(scope(), rev("NH44-STR-AB-01", "1")), "Not usable");
  day("2026-12-25");
  const later = await as("swathi.k"),
    late = await later(root + "?projectId=NH44-B&late=true");
  // The client had until 19 Dec, the designer until 22 Dec.
  assert.deepEqual(late.rows.map((x) => [x.reference, x.days, x.word]), [["DSP-0016", 20, "Late"], ["DSP-0017", 4, "Late"], ["DSP-0018", null, "Late"]]);
  assert.equal((await later(root + "/pipeline?projectId=NH44-B")).late, 3);
  // Vetted: the answered comments of the proof consultant are closed.
  const vetted = await later(path + "/stage", "POST", { stage: "VETTED", responseCode: "A", on: "2026-12-24", fileId: pdf("swathi.k", "stamp-1") });
  assert.deepEqual(vetted.cycles.flatMap((c) => c.stages.flatMap((x) => x.comments.map((y) => y.state))), Array(6).fill("CLOSED"));
  assert.deepEqual([vetted.stage, vetted.dueOn, vetted.word, vetted.plan[0].delay], ["VETTED", "2026-12-20", "Late", 5]);
  off();
  assert.deepEqual(seen, [["FROM_DESIGNER", 2, "C"], ["OUR_CHECK", 3, null], ["OUR_CHECK", 3, "A"], ["PROOF_CHECK", 3, null], ["VETTED", 3, "A"]]);
});
test("a D of the client gives it back, and construction waits for an A or a B", async () => {
  const control = await as("swathi.k"),
    id = idOf("DSP-0016"),
    path = root + "/" + id,
    girder = rev("NH44-STR-GR-11", "0"),
    send = (revision) => submitForIssue(deps, { actor: actor("swathi.k"), params: { id: revision } }, key());
  assert.throws(() => send(girder.id), { status: 422 });
  // The answer was written on the letter first: the step takes it from there.
  recordResponse(deps, {
    actor: actor("swathi.k"),
    params: { id: letterOf("TRN-0033").id },
    body: { revisionId: girder.id, code: "D", on: "2026-12-19", by: "Er. K Murthy", note: "Another launching method" },
  });
  assert.deepEqual((await control(path)).next.given, { code: "D", on: "2026-12-19", note: "Another launching method" });
  await control(path + "/stage", "POST", { stage: "CLIENT_APPROVED", responseCode: "A" }, 409);
  const back = await control(path + "/stage", "POST", { stage: "CLIENT_APPROVED" });
  assert.deepEqual([back.stage, back.cycles[0].stages.at(-1).responseCode, back.cycles[0].stages.at(-1).leftOn], ["FROM_DESIGNER", "D", "2026-12-19"]);
  assert.throws(() => send(girder.id), { status: 422 });
  // With the proof check off, it goes from our check to the client.
  const { id: next } = newDrawing("NH44-STR-GR-11", "1", girder.drawing_id);
  await control(path + "/stage", "POST", { stage: "FROM_DESIGNER", revisionId: next, letter: { on: "2026-12-22" } });
  putSettings(deps, { actor: actor("venkat.s"), body: { key: "engg.opt.proof_check", projectId: bridge, value: false, reason: "Not asked by the contract" } });
  const designer = await as("arvind.s"),
    checked = await designer(path + "/stage", "POST", { stage: "OUR_CHECK", responseCode: "B", note: "Small text" });
  assert.equal(checked.next.stage, "WITH_CLIENT");
  await control(path + "/letter", "POST", { partyName: "Authority's Engineer", dueOn: "2027-01-05" });
  const letter = one("SELECT * FROM engg_transmittals ORDER BY reference DESC LIMIT 1");
  act("arvind.s", "ENGG_TRANSMITTAL", letter.id);
  await control(path + "/stage", "POST", { stage: "WITH_CLIENT", transmittalId: letter.id });
  assert.throws(() => send(next), (e) => e.status === 422 && /^Waiting for the client's approval/.test(e.message));
  const good = await control(path + "/stage", "POST", { stage: "CLIENT_APPROVED", responseCode: "B", on: "2026-12-25", note: "Add the date" });
  assert.deepEqual([good.stage, good.cycle, good.next], ["CLIENT_APPROVED", 2, { stage: "IFC", mayRecord: false }]);
  // Its answer reached the revision, and now it may go for the approval.
  assert.equal(rev("NH44-STR-GR-11", "1").client_response, "B");
  send(next);
  act("arvind.s", "ENGG_DRAWING_IFC", next);
  act("venkat.s", "ENGG_DRAWING_IFC", next);
  const done = await control(path);
  assert.deepEqual([done.stage, done.cycles[1].stages.at(-1).person, done.released, done.next], ["IFC", "Venkat S", false, null]);
  putSettings(deps, { actor: actor("venkat.s"), body: { key: "engg.opt.proof_check", projectId: bridge, value: true, reason: "Asked again" } });
});
test("a planned drawing becomes a submittal, and its drawing joins when it comes", async () => {
  const control = await as("swathi.k"),
    id = idOf("DSP-0018"),
    path = root + "/" + id;
  let d = await control(path);
  assert.deepEqual([d.next.stage, d.cycles, d.plan], ["FROM_DESIGNER", [], [{ stage: "FROM_DESIGNER", planned: "2026-12-22", actual: null, delay: 3 }]]);
  await control(path + "/stage", "POST", { stage: "FROM_DESIGNER", letter: { on: "2026-12-25" } }, 422);
  const { id: sheet } = newDrawing("NH44-STR-PS-09");
  d = await control(path);
  // The drawing with the planned number stands first.
  assert.equal(d.next.revisions[0].id, sheet);
  d = await control(path + "/stage", "POST", { stage: "FROM_DESIGNER", revisionId: sheet, letter: { on: "2026-12-25" } });
  assert.deepEqual([d.stage, d.cycle, d.drawingNo, d.revision, d.plan[0].actual, d.plan[0].delay], ["OUR_CHECK", 1, "NH44-STR-PS-09", "0", "2026-12-25", 3]);
  assert.equal(one("SELECT drawing_id FROM engg_deliverables WHERE code='NH44-STR-PS-09'").drawing_id, rev("NH44-STR-PS-09", "0").drawing_id);
});
test("a new submittal starts from the letter of the designer", async () => {
  const control = await as("swathi.k"),
    { id } = newDrawing("NH44-STR-WW-01"),
    body = { projectId: bridge, revisionId: id, designerId: partner(dbd), proofId: partner(proof), letter: { on: "2026-12-24" }, planned: { WITH_CLIENT: "2027-01-02" } };
  const choices = await control(root + "/choices?projectId=NH44-B");
  assert.ok(choices.revisions.some((x) => x.id === id));
  assert.ok(!choices.revisions.some((x) => x.drawingNo === "NH44-STR-PC-08"));
  assert.deepEqual([choices.needsProof, choices.proofId], [true, partner(proof)]);
  for (const wrong of [{ letter: undefined }, { designerId: undefined }, { proofId: undefined }, { proofId: partner(dbd) }, { revisionId: undefined }, { revisionId: rev("LVR-STR-TB-305", "C").id }, { planned: { SOME: "2027-01-02" } }, { planned: { IFC: "soon" } }, { letter: { on: "2027-01-01" } }])
    await control(root, "POST", { ...body, ...wrong }, 422);
  const before = one("SELECT count(*) n FROM engg_design_submittals").n,
    k = key(),
    d = await control(root, "POST", body, 201, k);
  assert.deepEqual([d.reference, d.stage, d.cycle, d.discipline, d.plan[0].planned], ["DSP-0019", "OUR_CHECK", 1, "STR", "2027-01-02"]);
  assert.equal((await control(root, "POST", body, 201, k)).id, d.id);
  assert.equal(one("SELECT count(*) n FROM engg_design_submittals").n, before + 1);
  await control(root, "POST", body, 409);
});
test("a drawing that went to the site before the option was on can be followed afterwards", async () => {
  const control = await as("swathi.k"),
    designer = await as("arvind.s"),
    piles = rev("NH44-STR-PL-03", "1"),
    { id } = await control(root, "POST", { projectId: bridge, revisionId: piles.id, designerId: partner(dbd), proofId: partner(proof), letter: { on: "2026-12-25" } }, 201),
    path = root + "/" + id,
    out = async (stage) => {
      await control(path + "/letter", "POST", {});
      const letter = one("SELECT * FROM engg_transmittals ORDER BY reference DESC LIMIT 1");
      act("arvind.s", "ENGG_TRANSMITTAL", letter.id);
      await control(path + "/stage", "POST", { stage, transmittalId: letter.id });
    };
  await designer(path + "/stage", "POST", { stage: "OUR_CHECK", responseCode: "A" });
  await out("PROOF_CHECK");
  await control(path + "/stage", "POST", { stage: "VETTED", responseCode: "A", on: "2026-12-25", fileId: pdf("swathi.k", "piles") });
  await out("WITH_CLIENT");
  const done = await control(path + "/stage", "POST", { stage: "CLIENT_APPROVED", responseCode: "A", on: "2026-12-25" });
  // The approval of 18 Nov is there, so the way ends here. The drawing did not change.
  assert.deepEqual([done.stage, done.since, done.releasedBy, done.next], ["IFC", "2026-11-18", "Venkat S", null]);
  assert.deepEqual(rev("NH44-STR-PL-03", "1"), piles);
});
test("the look-ahead shows where the submittal of a drawing stands", () => {
  const c = one("SELECT * FROM plan_constraints WHERE project_id='NH44-B' AND kind='Drawing' AND deleted_at IS NULL"),
    drawing = s.find("engg_drawings", rev("NH44-STR-AB-01", "0").drawing_id),
    see = (who) =>
      constraints({ deps, actor: actor(who), s: store(deps, actor(who)), projectId: bridge }, {}).find((x) => x.id === c.id).submittal;
  s.save("plan_constraints", { state: "OPEN" }, c);
  assert.equal(see("arvind.s"), null);
  addLink({ ...scope("swathi.k") }, drawing, { kind: "CONSTRAINT", code: c.id });
  assert.deepEqual(see("arvind.s"), {
    id: idOf("DSP-0017"),
    reference: "DSP-0017",
    stage: "VETTED",
    label: "Vetting approved",
    with: null,
    expectedOn: "2027-01-05",
  });
  // Who may not open the submittals does not read their state here.
  assert.equal(see("gopal.k"), null);
});
test("with the option off nothing of it answers", async () => {
  const pm = actor("venkat.s"),
    control = await as("swathi.k");
  putSettings(deps, { actor: pm, body: { key: "engg.opt.design_submittals", projectId: bridge, value: false, reason: "The design is not ours any more" } });
  await control(root + "?projectId=NH44-B", "GET", undefined, 404);
  await control(root + "?projectId=all", "GET", undefined, 404);
  await control(root + "/pipeline?projectId=NH44-B", "GET", undefined, 404);
  await control(root + "/" + idOf("DSP-0017"), "GET", undefined, 404);
  await control(root + "/" + idOf("DSP-0017") + "/stage", "POST", { stage: "WITH_CLIENT" }, 404);
  await control(root + "/" + idOf("DSP-0017") + "/letter", "POST", {}, 404);
  assert.ok(!(await control("ui/navigation?projectId=NH44-B")).paths.includes("/engg/design-submittals"));
  assert.equal(enggFigures(scope()).submittals, null);
});
