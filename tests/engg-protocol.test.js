// The approval protocol of Drawings (ERP-087): the chains as data, the maker who
// never approves, the send-back and the next cycle, the withdrawal, the list of
// what waits and the history of a revision.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { checkDrawingRefs } from "../src/server/modules/engg/drawingRefs.js";
import { createTransmittal, recordResponse, sendTransmittal } from "../src/server/modules/engg/transmittals.js";
import { addRevision, setFile } from "../src/server/modules/engg/register.js";
import { submitForIssue } from "../src/server/modules/engg/issue.js";
import { files } from "../src/server/modules/core/files/service.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { on } from "../src/server/platform/events/index.js";
const deps = withEngg({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  rev = (number, revision) =>
    one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?", number, revision),
  flow = (who, docType, docId) => workflow(deps).protocol(actor(who), { docType, docId }),
  act = (who, docType, docId, body = { action: "approve" }) =>
    workflow(deps).transition(actor(who), flow(who, docType, docId).taskId, "act", body, key()),
  back = (comment) => ({ action: "return", comment }),
  steps = (p) => p.steps.map((x) => [x.code, x.state, x.by ?? null]);
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const said = [],
  real = globalThis.fetch;
globalThis.fetch = async (...a) => {
  const res = await real(...a),
    json = await res.clone().json().catch(() => null);
  if (json?.error) said.push(json.error.message);
  return res;
};
test.after(() => (globalThis.fetch = real));
test.before(() => advance(Date.parse("2026-12-18T06:30:00Z") - clock()));

test("every chain is a definition in the database, the same as in the code", () => {
  const want = {
    ENGG_DRAWING_IFC: [2, ["DOC_CHECK", "CLIENT", "DESIGN", "PM"]],
    ENGG_TRANSMITTAL: [2, ["DOC_CHECK", "DESIGN"]],
    ENGG_RFI_ISSUE: [1, ["DESIGN"]],
    ENGG_RFI_CLOSE: [1, ["CM"]],
    ENGG_WITHDRAWAL: [1, ["DESIGN", "PM"]],
  };
  for (const [chain, [revision, codes]] of Object.entries(want)) {
    const rows = all("SELECT revision,steps FROM wf_definitions WHERE chain=? AND active=1 AND deleted_at IS NULL", chain);
    assert.equal(rows.length, 1, chain);
    assert.deepEqual([rows[0].revision, JSON.parse(rows[0].steps).map((x) => x.code)], [revision, codes]);
    assert.deepEqual(JSON.parse(rows[0].steps), chains[chain]);
  }
});

test("the demo: who checked, answered and approved, and who has it now", () => {
  const c = flow("arvind.s", "ENGG_DRAWING_IFC", rev("LVR-STR-TB-305", "C").id);
  assert.deepEqual([c.cycle, c.waitingWith.names], [1, ["Arvind S"]]);
  assert.deepEqual(steps(c), [
    ["DOC_CHECK", "ACKNOWLEDGED", "Swathi K"],
    ["CLIENT", "SKIPPED", null],
    ["DESIGN", "WAITING", null],
    ["PM", "PENDING", null],
  ]);
  assert.equal(c.steps[0].at.slice(0, 10), "2026-12-16");
  const shaft = flow("venkat.s", "ENGG_DRAWING_IFC", rev("NH44-STR-PS-04", "2").id);
  assert.deepEqual(
    shaft.steps.map((x) => [x.by, x.word ?? x.state, x.on ?? x.at.slice(0, 10)]),
    [
      ["Swathi K", "Checked", "2026-12-09"],
      ["Authority's Engineer", "Approved with comments", "2026-12-09"],
      ["Arvind S", "APPROVED", "2026-12-10"],
      ["Venkat S", "APPROVED", "2026-12-10"],
    ],
  );
  assert.ok(rev("NH44-STR-PS-04", "2").released_at);
  // The query: issued on 16 Dec, answered on 17 Dec, closed by two people on 18 Dec.
  const q = one("SELECT * FROM engg_rfis WHERE reference='TQ-0014'");
  assert.deepEqual(flow("ramya.d", "ENGG_RFI_ISSUE", q.id).steps.map((x) => [x.by, x.at.slice(0, 10)]), [["Arvind S", "2026-12-16"]]);
  const close = flow("ramya.d", "ENGG_RFI_CLOSE", q.id);
  assert.deepEqual([q.state, q.answered_on, close.generatedBy.name, close.steps.map((x) => [x.by, x.at.slice(0, 10)])], ["CLOSED", "2026-12-17", "Arvind S", [["Ramya D", "2026-12-18"]]]);
});

test("the list: what waits on me, then everything, each project and right on its own", async () => {
  const design = await as("arvind.s"),
    list = await design("engg/approvals?projectId=all");
  assert.deepEqual([list.counts.mine, list.counts.all > 0], [list.rows.filter((r) => r.mine).length, true]);
  const c = list.rows.find((r) => r.reference === "LVR-STR-TB-305 Rev C");
  assert.deepEqual(
    [c.mine, c.names, c.step, c.cycle, c.state, c.since.slice(0, 10), c.overdue, c.steps.map((x) => x.state)],
    [true, ["Arvind S"], "Design Coordinator", 1, "WAITING", "2026-12-16", true, ["ACKNOWLEDGED", "SKIPPED", "WAITING", "PENDING"]],
  );
  assert.ok(c.about && c.link.includes("tab=Approvals"));
  const mine = await design("engg/approvals?projectId=LVR-A&waitingWith=me");
  assert.deepEqual([...new Set(mine.rows.map((r) => r.project + r.mine))], ["LVR-Atrue"]);
  // The Project Manager sees it and has nothing to do yet.
  const pm = await (await as("ramesh.p"))("engg/approvals?projectId=LVR-A");
  assert.deepEqual([pm.counts.mine, pm.rows.some((r) => r.reference === c.reference)], [0, true]);
  // A revision that is not released does not exist for the site.
  const site = await (await as("kiran.j"))("engg/approvals?projectId=LVR-A");
  assert.ok(site.rows.every((r) => r.docType !== "ENGG_DRAWING_IFC"));
  await (await as("kiran.j"))("engg/approvals?projectId=NH44-B", "GET", undefined, 403);
  await design("engg/approvals?waitingWith=other", "GET", undefined, 422);
  // The storekeeper has no drawings.
  const keeper = one("SELECT u.login FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id WHERE a.role_code='SK' AND a.project_id='LVR-A' AND a.deleted_at IS NULL AND u.deleted_at IS NULL LIMIT 1").login;
  await (await as(keeper))("engg/approvals", "GET", undefined, 403);
});

test("the maker never approves, a send-back says why, and the paper starts again at the first step", async () => {
  const { id } = rev("LVR-STR-TB-305", "C"),
    type = "ENGG_DRAWING_IFC";
  assert.throws(() => act("swathi.k", type, id), { status: 403 });
  assert.throws(() => act("ramesh.p", type, id), { status: 403 });
  assert.throws(() => act("arvind.s", type, id, back("Too short")), { status: 422, message: "Give a reason of at least 10 characters" });
  act("arvind.s", type, id, back("Show the lap of the core wall bars"));
  assert.deepEqual([rev("LVR-STR-TB-305", "C").state, flow("swathi.k", type, id).waitingWith.names], ["DRAFT", ["Swathi K"]]);
  const maker = await as("swathi.k"),
    returned = (await maker("engg/approvals?projectId=LVR-A&waitingWith=me")).rows.find((r) => r.docId === id);
  assert.deepEqual([returned.state, returned.remark, returned.overdue], ["RETURNED", "Show the lap of the core wall bars", false]);
  await maker("engg/revisions/" + id + "/submit", "POST", {});
  const again = flow("arvind.s", type, id);
  assert.deepEqual([again.cycle, again.waitingWith.step, again.steps[0].by, again.steps[0].at.slice(0, 10)], [2, "Design Coordinator", "Swathi K", "2026-12-18"]);
  act("arvind.s", type, id);
  // One person does one step.
  assert.throws(() => act("arvind.s", type, id), { status: 403 });
  act("ramesh.p", type, id);
  // Approved, and not at the site: the Project Manager still has to release it.
  const pm = await as("ramesh.p"),
    row = (await pm("engg/approvals?projectId=LVR-A&waitingWith=me")).rows.find((r) => r.docId === id);
  assert.deepEqual([row.docType, row.step, row.names, row.steps.at(-1)], ["ENGG_RELEASE", "Release to site", ["Ramesh P"], { code: "RELEASE", label: "Release to site", state: "WAITING", by: null }]);
  await (await as("kiran.j"))("engg/revisions/" + id + "/history", "GET", undefined, 404);
  await pm("engg/revisions/" + id + "/release", "POST", { scope: "PROJECT" });
  assert.ok(!(await pm("engg/approvals?projectId=LVR-A")).rows.some((r) => r.docId === id));
});

test("the history of a revision names every step, who, in which role, when and what changed", async () => {
  const { id } = rev("LVR-STR-TB-305", "C"),
    pm = await as("ramesh.p");
  const opened = await pm("engg/revisions/" + id + "/file");
  assert.ok(opened);
  const rows = await pm("engg/revisions/" + id + "/history"),
    list = rows.map((x) => [x.what, x.by]);
  assert.deepEqual(list, [
    ["Revision recorded", "Swathi K"],
    ["File added", "Swathi K"],
    ["Sent for approval", "Swathi K"],
    ["Sent back", "Arvind S"],
    ["Sent for approval", "Swathi K"],
    ["Approved: {step}", "Arvind S"],
    ["Approved: {step}", "Ramesh P"],
    ["Issued for construction", "Ramesh P"],
    ["Released to the whole project", "Ramesh P"],
    ...list.filter(([what]) => what.startsWith("Copy sent")),
    ["File opened or downloaded", "Ramesh P"],
  ]);
  const said = (what) => rows.find((x) => x.what === what);
  assert.equal(said("Sent back").note, "Show the lap of the core wall bars");
  assert.deepEqual(said("Issued for construction").changes, [{ label: "Status code", from: "IFR", to: "IFC" }]);
  assert.deepEqual([said("Approved: {step}").values.step, said("Approved: {step}").role, said("Approved: {step}").cycle], ["Design Coordinator", "Design Coordinator", 2]);
  assert.ok(rows.every((x) => x.at && x.by));
  // The site reads the history and not who opened the file.
  const site = await (await as("kiran.j"))("engg/revisions/" + id + "/history");
  assert.ok(site.length > 5 && !site.some((x) => x.what.startsWith("File opened")));
  // The replaced revision keeps its own story.
  const old = await pm("engg/revisions/" + rev("LVR-STR-TB-305", "B").id + "/history");
  assert.deepEqual(old.at(-1).what === "Superseded" || old.some((x) => x.what === "Superseded"), true);
  await (await as("kiran.j"))("engg/revisions/" + rev("NH44-STR-PS-04", "2").id + "/history", "GET", undefined, 403);
});

test("an issued revision is withdrawn by two people, and stays usable until the last one", async () => {
  const number = "LVR-MEP-TB-610",
    { id, drawing_id } = rev(number, "B"),
    maker = await as("swathi.k"),
    heard = [],
    path = "engg/revisions/" + id + "/withdraw",
    usable = () => {
      try {
        checkDrawingRefs({ deps, actor: actor("ramesh.p"), projectId: "LVR-A", refs: [{ revisionId: id }], source: { module: "engg", docType: "TEST" } });
        return "usable";
      } catch (e) {
        return e.message;
      }
    };
  on("engg.revision.withdrawn", (p) => heard.push(p));
  await (await as("kiran.j"))(path, "POST", { reason: "The duct layout is wrong" }, 403);
  await (await as("ramesh.p"))(path, "POST", { reason: "The duct layout is wrong" }, 403);
  await maker(path, "POST", { reason: "Wrong" }, 422);
  // A draft and a replaced revision are not withdrawn.
  await maker("engg/revisions/" + rev(number, "A").id + "/withdraw", "POST", { reason: "The duct layout is wrong" }, 409);
  const { id: paper } = await maker(path, "POST", { reason: "The duct layout is wrong" });
  await maker(path, "POST", { reason: "The duct layout is wrong" }, 409);
  const type = "ENGG_WITHDRAWAL";
  assert.throws(() => act("swathi.k", type, paper), { status: 403 });
  act("arvind.s", type, paper, back("Say which floors it is about"));
  assert.equal(rev(number, "B").state, "APPROVED");
  // Sent again from the approval itself, it keeps its reason.
  workflow(deps).transition(actor("swathi.k"), flow("swathi.k", type, paper).instanceId, "resubmit", {}, key());
  assert.equal(flow("arvind.s", type, paper).cycle, 2);
  act("arvind.s", type, paper, back("Say which floors it is about"));
  await maker(path, "POST", { reason: "The duct layout of floors 11 to 14 is wrong" });
  assert.deepEqual([flow("arvind.s", type, paper).cycle, rev(number, "B").state], [3, "APPROVED"]);
  act("arvind.s", type, paper);
  assert.deepEqual([rev(number, "B").state, usable()], ["APPROVED", "usable"]);
  act("ramesh.p", type, paper);
  const gone = rev(number, "B");
  assert.deepEqual([gone.state, gone.withdrawn_reason, !!gone.withdrawn_at], ["WITHDRAWN", "The duct layout of floors 11 to 14 is wrong", true]);
  assert.equal(one("SELECT current_revision_id c FROM engg_drawings WHERE id=?", drawing_id).c, null);
  assert.equal(one("SELECT count(*) n FROM engg_copies WHERE revision_id=? AND state<>'SUPERSEDED' AND deleted_at IS NULL", id).n, 0);
  assert.deepEqual(heard.map((p) => [p.drawingNo, p.revision, p.reason]), [[number, "B", gone.withdrawn_reason]]);
  assert.match(usable(), /was withdrawn on 18 Dec 2026/);
  const page = await maker("engg/drawings/" + drawing_id),
    shown = page.revisions.find((r) => r.id === id);
  assert.deepEqual([page.currentId, shown.word, shown.can.withdraw, shown.papers.map((p) => p.docType)], [null, "Withdrawn", false, ["ENGG_WITHDRAWAL", "ENGG_DRAWING_IFC"].slice(0, shown.papers.length)]);
  assert.deepEqual(
    (await maker("engg/revisions/" + id + "/history")).filter((x) => /[Ww]ithdraw/.test(x.what)).map((x) => [x.what, x.by, x.note]),
    [
      ...[1, 2].flatMap(() => [
        ["Withdrawal asked for", "Swathi K", "The duct layout is wrong"],
        ["Withdrawal sent back", "Arvind S", "Say which floors it is about"],
      ]),
      ["Withdrawal asked for", "Swathi K", "The duct layout of floors 11 to 14 is wrong"],
      ["Withdrawn", "Ramesh P", "The duct layout of floors 11 to 14 is wrong"],
    ],
  );
});

test("the client's answer comes first where the option asks for it, and a letter needs its file", () => {
  const maker = actor("swathi.k"),
    drawing = one("SELECT * FROM engg_drawings WHERE drawing_no='NH44-STR-PL-03'"),
    id = addRevision(deps, maker, { drawingId: drawing.id, revision: "2", statusCode: "IFA", receivedOn: "2026-12-18" }),
    letter = () => createTransmittal(deps, maker, { projectId: "NH44-B", direction: "OUT", purpose: "APPROVAL", partyKind: "CLIENT", partyName: "Authority's Engineer", subject: "Pile cap Rev 2", revisionIds: [id] }, key()),
    trn = letter(),
    send = () => sendTransmittal(deps, { actor: maker, params: { id: trn }, body: {} }, key());
  assert.throws(send, { status: 422, message: "Add the file of NH44-STR-PL-03 Rev 2 first" });
  const pdf = files(deps).generatedPdf(maker, { projectId: "NH44-B", name: "pl-03.pdf", purpose: "OTHER" }, Buffer.from("%PDF-1.4\n%%EOF\n"), key()).id;
  setFile(deps, maker, id, pdf, key());
  send();
  assert.deepEqual(steps(flow("arvind.s", "ENGG_TRANSMITTAL", trn)), [["DOC_CHECK", "ACKNOWLEDGED", "Swathi K"], ["DESIGN", "WAITING", null]]);
  act("arvind.s", "ENGG_TRANSMITTAL", trn);
  assert.throws(() => submitForIssue(deps, { actor: maker, params: { id } }, key()), { status: 422 });
  recordResponse(deps, { actor: maker, params: { id: trn }, body: { revisionId: id, code: "A", on: "2026-12-18", by: "R Sharma" } });
});
