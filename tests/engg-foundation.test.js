import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedEnggRows } from "../seeds/demo/engg.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { enggFigures, neededDrawings, pendingSubmittals, withClient } from "../src/server/modules/engg/home.js";
import { optionOf } from "../src/server/modules/engg/options.js";
import { checkDrawingRefs } from "../src/server/modules/engg/drawingRefs.js";
import { closeQuery, raiseQuery, recordAnswer } from "../src/server/modules/engg/queries.js";
import { addRevision, revisionFiles } from "../src/server/modules/engg/register.js";
import { releasedFor, releaseRevision, submitForIssue } from "../src/server/modules/engg/issue.js";
import { acknowledgeCopy } from "../src/server/modules/engg/copies.js";
import { recordStage, submittalOf } from "../src/server/modules/engg/submittals.js";
import { createTransmittal, recordResponse, sendTransmittal } from "../src/server/modules/engg/transmittals.js";
import { enggScope } from "../src/server/modules/engg/service.js";
import { files } from "../src/server/modules/core/files/service.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { on } from "../src/server/platform/events/index.js";
import { enggOptions } from "../src/shared/engg.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
const today = "2026-12-18T06:30:00Z";
const deps = withEngg({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  scope = (project, who = "arvind.s") =>
    enggScope(deps, actor(who), project, "engg.home.view", "ff.engg.p1801"),
  rev = (number, revision) =>
    one(
      "SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?",
      number,
      revision,
    ),
  key = () => crypto.randomUUID(),
  act = (who, docType, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType, docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) });
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
test.before(() => advance(Date.parse(today) - clock()));

test("the demo register on 18 Dec 2026", () => {
  const { figures } = {
    figures: Object.fromEntries(
      ["LVR-A", "NH44-B"].map((p) => [p, enggFigures(scope(p))]),
    ),
  };
  assert.deepEqual(figures["LVR-A"], {
    drawings: 6,
    inUse: 5,
    waiting: 1,
    withClient: 1,
    needed: 2,
    copiesOpen: 0,
    queriesOpen: 0,
    refused: 1,
    toRelease: 0,
    submittals: null,
  });
  assert.deepEqual(figures["NH44-B"], {
    drawings: 6,
    inUse: 4,
    waiting: 0,
    withClient: 1,
    needed: 1,
    copiesOpen: 1,
    queriesOpen: 1,
    refused: 0,
    toRelease: 0,
    submittals: 3,
  });
  assert.deepEqual(
    neededDrawings(scope("LVR-A")).map((r) => [r.drawingNo, r.neededRevision, r.neededOn, r.inUse]),
    [
      ["LVR-ARC-TB-401", null, "2026-12-21", null],
      ["LVR-STR-TB-305", "C", "2026-12-21", "B"],
    ],
  );
  assert.deepEqual(
    neededDrawings(scope("NH44-B")).map((r) => [r.drawingNo, r.name, r.neededOn]),
    [["NH44-STR-GR-11", "M-11 Girder launching plan", "2027-01-10"]],
  );
  assert.deepEqual(neededDrawings(scope("NH44-B"), "2027-01-09"), []);
  assert.deepEqual(
    ["LVR-A", "NH44-B"].flatMap((p) => withClient(scope(p)).map((r) => [r.drawingNo, r.reference, r.sentOn, r.dueOn])),
    [
      ["LVR-ARC-TB-401", "TRN-0029", "2026-12-08", null],
      ["NH44-STR-GR-11", "TRN-0033", "2026-12-05", "2026-12-19"],
    ],
  );
  assert.deepEqual(
    pendingSubmittals(scope("NH44-B")).map((d) => [d.reference, d.stage, d.cycle, d.with, d.since]),
    [
      ["DSP-0016", "WITH_CLIENT", 1, "Authority's Engineer", "2026-12-05"],
      ["DSP-0017", "PROOF_CHECK", 2, "Godavari Proof Consultants", "2026-12-17"],
      ["DSP-0018", "FROM_DESIGNER", 0, "Deccan Bridge Designs", null],
    ],
  );
});
test("each revision has its file, its approval and its release", () => {
  assert.deepEqual(
    all(
      `SELECT d.drawing_no,r.revision,r.status_code,date(r.superseded_at) FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id ORDER BY 1,r.sequence`,
    ),
    [
      ["LVR-ARC-TB-401", "A", "IFA", null],
      ["LVR-MEP-TB-610", "A", "IFC", "2026-11-20"],
      ["LVR-MEP-TB-610", "B", "IFC", null],
      ["LVR-STR-CH-101", "0", "IFC", null],
      ["LVR-STR-TB-112", "B", "IFC", "2026-12-02"],
      ["LVR-STR-TB-112", "C", "IFC", null],
      ["LVR-STR-TB-208", "A", "IFC", "2026-11-25"],
      ["LVR-STR-TB-208", "B", "IFC", null],
      ["LVR-STR-TB-305", "B", "IFC", null],
      ["LVR-STR-TB-305", "C", "IFR", null],
      ["NH44-STR-AB-01", "0", "IFA", null],
      ["NH44-STR-GR-11", "0", "IFA", null],
      ["NH44-STR-PC-07", "1", "IFC", null],
      ["NH44-STR-PC-08", "1", "IFC", null],
      ["NH44-STR-PL-03", "0", "IFC", "2026-11-18"],
      ["NH44-STR-PL-03", "1", "IFC", null],
      ["NH44-STR-PS-04", "1", "IFC", "2026-12-10"],
      ["NH44-STR-PS-04", "2", "IFC", null],
    ],
  );
  assert.equal(one("SELECT count(*) n FROM engg_drawing_revisions WHERE file_id IS NULL").n, 0);
  const { steps, generatedBy } = workflow(deps).protocol(actor("arvind.s"), {
    docType: "ENGG_DRAWING_IFC",
    docId: rev("NH44-STR-PS-04", "2").id,
  });
  assert.deepEqual(
    [generatedBy.name, generatedBy.at.slice(0, 10), ...steps.map((x) => [x.by, x.on ?? x.at.slice(0, 10)])],
    // The document control check and the client's answer stand before the approvals (ERP-087).
    ["Swathi K", "2026-12-09", ["Swathi K", "2026-12-09"], ["Authority's Engineer", "2026-12-09"], ["Arvind S", "2026-12-10"], ["Venkat S", "2026-12-10"]],
  );
  const waiting = workflow(deps).protocol(actor("arvind.s"), {
    docType: "ENGG_DRAWING_IFC",
    docId: rev("LVR-STR-TB-305", "C").id,
  });
  assert.deepEqual([waiting.status, waiting.cycle, waiting.waitingWith.names], ["SUBMITTED", 1, ["Arvind S"]]);
  assert.deepEqual(
    all(
      `SELECT d.drawing_no,r.revision,x.scope,x.wbs_codes,u.name FROM engg_releases x JOIN engg_drawing_revisions r ON r.id=x.revision_id JOIN engg_drawings d ON d.id=r.drawing_id JOIN iam_users u ON u.id=x.released_by WHERE x.scope='WBS' OR d.drawing_no='LVR-STR-TB-112' ORDER BY x.released_at`,
    ),
    [
      ["LVR-STR-TB-112", "B", "PROJECT", "[]", "Ramesh P"],
      ["NH44-STR-PC-08", "1", "WBS", '["NH44-B.03.002"]', "Venkat S"],
      ["LVR-STR-TB-112", "C", "PROJECT", "[]", "Ramesh P"],
    ],
  );
  const g = scope("NH44-B"),
    cap = rev("NH44-STR-PC-08", "1");
  assert.equal(releasedFor(g, cap, ["NH44-B.03.002"]), true);
  assert.equal(releasedFor(g, cap, ["NH44-B.04.001"]), false);
});
test("transmittals, copies, queries and the refused use of the demo", () => {
  assert.deepEqual(
    all("SELECT reference,direction,purpose,party_name,state FROM engg_transmittals ORDER BY 1"),
    [
      // The letters of the design submittals before and after the others.
      ["TRN-0021", "IN", "APPROVAL", "Deccan Bridge Designs", "RECEIVED"],
      ["TRN-0022", "OUT", "APPROVAL", "Godavari Proof Consultants", "ANSWERED"],
      ["TRN-0023", "IN", "APPROVAL", "Deccan Bridge Designs", "RECEIVED"],
      ["TRN-0024", "OUT", "APPROVAL", "Authority's Engineer", "ANSWERED"],
      ["TRN-0025", "OUT", "APPROVAL", "Godavari Proof Consultants", "ANSWERED"],
      ["TRN-0026", "IN", "APPROVAL", "Deccan Bridge Designs", "RECEIVED"],
      ["TRN-0027", "OUT", "APPROVAL", "Godavari Proof Consultants", "ANSWERED"],
      ["TRN-0028", "OUT", "APPROVAL", "Authority's Engineer", "ANSWERED"],
      ["TRN-0029", "OUT", "APPROVAL", "Lakeview Housing LLP", "SENT"],
      ["TRN-0031", "OUT", "CONSTRUCTION", "Lakeview site and Bhavani Constructions", "SENT"],
      ["TRN-0032", "IN", "APPROVAL", "Deccan Bridge Designs", "RECEIVED"],
      ["TRN-0033", "OUT", "APPROVAL", "Authority's Engineer", "SENT"],
      ["TRN-0034", "IN", "APPROVAL", "Deccan Bridge Designs", "RECEIVED"],
      ["TRN-0035", "OUT", "APPROVAL", "Godavari Proof Consultants", "ANSWERED"],
      ["TRN-0036", "IN", "APPROVAL", "Deccan Bridge Designs", "RECEIVED"],
      ["TRN-0037", "OUT", "APPROVAL", "Godavari Proof Consultants", "SENT"],
    ],
  );
  assert.deepEqual(
    all("SELECT a.code,a.responded_on,a.note FROM engg_transmittal_responses a JOIN engg_transmittal_items i ON i.id=a.item_id JOIN engg_transmittals t ON t.id=i.transmittal_id WHERE t.reference='TRN-0032'"),
    [["B", "2026-12-09", "Add 2 bars at the starter lap"]],
  );
  assert.deepEqual(
    all("SELECT holder_name,state,date(acknowledged_at) FROM engg_copies ORDER BY sent_at,holder_name"),
    [
      ["Bhavani Constructions", "ACKNOWLEDGED", "2026-12-03"],
      ["Kiran J", "ACKNOWLEDGED", "2026-12-03"],
      ["Gopal K", "ACKNOWLEDGED", "2026-12-10"],
      ["Mahender G", "SENT", null],
      ["Srikanth M", "ACKNOWLEDGED", "2026-12-11"],
    ],
  );
  assert.deepEqual(
    all(
      "SELECT q.reference,q.state,q.priority,q.raised_on,q.due_on,q.answered_on,date(q.closed_at),r.revision FROM engg_rfis q LEFT JOIN engg_drawing_revisions r ON r.id=q.change_revision_id ORDER BY 1",
    ),
    [
      ["TQ-0014", "CLOSED", "MEDIUM", "2026-12-16", "2026-12-23", "2026-12-17", "2026-12-18", "C"],
      ["TQ-0015", "WITH_DESIGNER", "HIGH", "2026-12-17", "2026-12-22", null, null, null],
    ],
  );
  assert.deepEqual(
    all(
      "SELECT u.name,x.drawing_no,x.revision,date(x.used_at),x.reason,x.words FROM engg_drawing_uses x JOIN iam_users u ON u.id=x.used_by WHERE x.result='REFUSED'",
    ),
    [
      [
        "Raju B",
        "LVR-STR-TB-112",
        "B",
        "2026-12-15",
        "SUPERSEDED",
        "LVR-STR-TB-112 Rev B is superseded by Rev C (2 Dec 2026)",
      ],
    ],
  );
  assert.deepEqual(
    all(
      "SELECT c.state,count(*) FROM engg_crs c JOIN engg_drawing_revisions r ON r.id=c.revision_id JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='NH44-STR-AB-01' GROUP BY 1",
    ),
    [["RESPONDED", 4]],
  );
});
test("a second seeding adds nothing", () => {
  const before = one("SELECT total_changes() n").n;
  assert.equal(seedEnggRows(db, base.config), 0);
  assert.equal(one("SELECT total_changes() n").n, before);
  assert.throws(() => seedEnggRows(db, { ...base.config, demo: false }), /disabled/);
});
test("the settings show every option with the value of the company and of each project", async () => {
  const pm = await as("venkat.s"),
    { options, projects, canChangeCompany } = await pm("engg/settings");
  assert.deepEqual(
    options.map((o) => [o.key, o.company.value, o.projects[0]?.value]),
    [
      ["engg.opt.block_superseded", true, true],
      ["engg.opt.client_approval_before_ifc", false, true],
      ["engg.opt.reflag_on_new_revision", true, true],
      ["engg.opt.design_submittals", false, true],
      // On where design submittals are on.
      ["engg.opt.proof_check", false, true],
      ["engg.opt.pm_release", true, true],
      ["engg.copy_ack_hours", 24, 24],
      [
        "engg.tq_sla_days",
        { CRITICAL: 2, HIGH: 5, MEDIUM: 7, LOW: 14 },
        { CRITICAL: 2, HIGH: 5, MEDIUM: 7, LOW: 14 },
      ],
      [
        "engg.dsp_sla_days",
        { OUR_CHECK: 2, PROOF_CHECK: 7, WITH_CLIENT: 14 },
        { OUR_CHECK: 2, PROOF_CHECK: 7, WITH_CLIENT: 14 },
      ],
    ],
  );
  assert.equal(options.length, enggOptions.length);
  // One option a line. The browser test counts the rows of the page against the same list.
  assert.deepEqual(
    enggOptions.map((o) => o.key),
    [
      "engg.opt.block_superseded",
      "engg.opt.client_approval_before_ifc",
      "engg.opt.reflag_on_new_revision",
      "engg.opt.design_submittals",
      "engg.opt.proof_check",
      "engg.opt.pm_release",
      "engg.copy_ack_hours",
      "engg.tq_sla_days",
      "engg.dsp_sla_days",
    ],
  );
  assert.deepEqual([projects.map((p) => [p.code, p.canChange]), canChangeCompany], [[["NH44-B", true]], false]);
  const own = options[1].projects[0];
  assert.deepEqual([own.own, own.changedBy, own.changedAt.slice(0, 10)], [true, "Venkat S", "2026-11-19"]);
  const both = await (await as("mahesh.r"))("engg/settings");
  assert.equal(both.canChangeCompany, true);
  assert.deepEqual(
    both.options[1].projects.map((p) => [p.projectId, p.own, p.value]),
    [
      ["LVR-A", null, false],
      ["NH44-B", true, true],
    ],
  );
});
test("only the right person changes an option, with a reason, and it is audited", async () => {
  const put = (who, body, status, k) => who("engg/settings", "PUT", body, status, k),
    lakePm = await as("ramesh.p"),
    engineer = await as("kiran.j"),
    head = await as("mahesh.r"),
    keyName = "engg.copy_ack_hours",
    body = { key: keyName, projectId: "LVR-A", value: 48, reason: "Two shifts at the tower" };
  // Everyone of the module reads the settings, no one else changes them.
  assert.equal((await engineer("engg/settings")).projects[0].canChange, false);
  await put(engineer, body, 403);
  await put(lakePm, { ...body, projectId: "NH44-B" }, 403);
  await put(lakePm, { ...body, projectId: null }, 403);
  await (await as("naveen.k"))("engg/settings", "GET", undefined, 403);
  await put(lakePm, { ...body, reason: "no" }, 422);
  await put(lakePm, { ...body, value: 0 }, 422);
  await put(lakePm, { ...body, value: "48" }, 422);
  await put(lakePm, { ...body, key: "engg.opt.unknown" }, 422);
  await put(lakePm, { ...body, value: null }, 422);
  await put(lakePm, { key: "engg.tq_sla_days", projectId: "LVR-A", value: { HIGH: 5 }, reason: "Only one day" }, 422);
  const audits = () => one("SELECT count(*) n FROM core_audit WHERE entity='engg_options'").n,
    before = audits();
  const saved = await put(lakePm, body, 200, "ack-48");
  assert.deepEqual(
    saved.projects.map((p) => [p.projectId, p.own, p.value, p.changedBy, p.reason]),
    [["LVR-A", 48, 48, "Ramesh P", "Two shifts at the tower"]],
  );
  // The same request again is the same change.
  assert.deepEqual(await put(lakePm, body, 200, "ack-48"), saved);
  assert.equal(audits(), before + 1);
  assert.equal(optionOf(s, "LVR-A", keyName), 48);
  assert.equal(optionOf(s, "NH44-B", keyName), 24);
  await put(lakePm, body, 422);
  // The company value reaches the projects without a value of their own.
  await put(head, { ...body, projectId: null, value: 36, reason: "New company rule" });
  assert.deepEqual([optionOf(s, "LVR-A", keyName), optionOf(s, "NH44-B", keyName)], [48, 36]);
  await put(lakePm, { ...body, value: null, reason: "Follow the company again" });
  assert.equal(optionOf(s, "LVR-A", keyName), 36);
  assert.equal(audits(), before + 3);
  const kept = one(
    "SELECT after_json FROM core_audit WHERE entity='engg_options' ORDER BY rowid DESC LIMIT 1",
  ).after_json;
  assert.match(kept, /Follow the company again/);
});
test("the proof check follows the design submittals until it has a value of its own", async () => {
  const head = await as("mahesh.r"),
    put = (body) => head("engg/settings", "PUT", { reason: "Agreed with the client", ...body });
  await put({ key: "engg.opt.design_submittals", projectId: "LVR-A", value: true });
  assert.equal(optionOf(s, "LVR-A", "engg.opt.proof_check"), true);
  await put({ key: "engg.opt.proof_check", projectId: "LVR-A", value: false });
  assert.equal(optionOf(s, "LVR-A", "engg.opt.proof_check"), false);
  assert.equal(optionOf(s, "NH44-B", "engg.opt.proof_check"), true);
  for (const key of ["engg.opt.proof_check", "engg.opt.design_submittals"])
    await put({ key, projectId: "LVR-A", value: null });
  assert.equal(optionOf(s, "LVR-A", "engg.opt.design_submittals"), false);
});
const question = {
  projectId: "LVR-A",
  question: "Cover to the bars at the slab edge?",
  priority: "HIGH",
};
test("technical queries count on from the TQ series, older queries keep their number", () => {
  const old = s.save("engg_rfis", {
    project_id: "LVR-A",
    reference: "RFI-0007",
    question: "Asked before the TQ numbers",
    priority: "LOW",
    raised_on: "2026-06-01",
    due_on: "2026-06-15",
    state: "WITH_DESIGNER",
  });
  const raise = (who, body, k = key()) =>
    raiseQuery(deps, { actor: actor(who), body: { ...question, ...body } }, k);
  const id = raise("kiran.j", { drawingRefs: [{ revisionId: rev("LVR-STR-TB-112", "C").id }] });
  assert.equal(s.find("engg_rfis", id).reference, "TQ-0016");
  assert.deepEqual([s.find("engg_rfis", id).due_on, s.find("engg_rfis", id).state], ["2026-12-23", "SUBMITTED"]);
  fails(() => raise("kiran.j", { projectId: "NH44-B" }), 403);
  fails(() => raise("anitha.r", {}), 403);
  fails(() => raise("kiran.j", { priority: "NOW" }), 422);
  fails(() => raise("kiran.j", { wbsCode: "LVR-A.99.001" }), 422);
  const refused = one("SELECT count(*) n FROM engg_rfis").n;
  assert.throws(
    () => raise("kiran.j", { drawingRefs: [{ revisionId: rev("LVR-STR-TB-112", "B").id }] }),
    (e) => e.status === 422 && e.fieldErrors["drawingRefs.0"] === "LVR-STR-TB-112 Rev B is superseded by Rev C (2 Dec 2026)",
  );
  assert.equal(one("SELECT count(*) n FROM engg_rfis").n, refused);
  // The answer of an older query is recorded under its old number.
  recordAnswer(deps, {
    actor: actor("swathi.k"),
    params: { id: old },
    body: { answer: "As drawn", on: "2026-12-18" },
  });
  assert.equal(s.find("engg_rfis", old).reference, "RFI-0007");
  // Sent back, sent again, closed without a change of a drawing.
  act("arvind.s", "ENGG_RFI_ISSUE", id, { action: "return", comment: "Name the slab level" });
  assert.deepEqual([s.find("engg_rfis", id).state, s.find("engg_rfis", id).sent_back], ["DRAFT", "Name the slab level"]);
  const flow = workflow(deps);
  flow.transition(actor("kiran.j"), one("SELECT id FROM wf_instances WHERE doc_id=?", id).id, "resubmit", {}, key());
  assert.equal(one("SELECT cycle FROM wf_instances WHERE doc_id=?", id).cycle, 2);
  act("arvind.s", "ENGG_RFI_ISSUE", id);
  const close = (body) => closeQuery(deps, { actor: actor("arvind.s"), params: { id }, body }, key());
  fails(() => close({ noDrawingChange: true }), 409);
  recordAnswer(deps, { actor: actor("swathi.k"), params: { id }, body: { answer: "25 mm", on: "2026-12-18" } });
  fails(() => close({}), 422);
  fails(() => close({ noDrawingChange: true, changeRevisionId: rev("LVR-STR-TB-112", "C").id }), 422);
  close({ noDrawingChange: true });
  act("ramya.d", "ENGG_RFI_CLOSE", id);
  assert.equal(s.find("engg_rfis", id).state, "CLOSED");
  assert.equal(one("SELECT count(*) n FROM engg_drawings").n, 12);
});
test("a refused drawing leaves its line in the log although the save is undone", () => {
  const refs = [{ revisionId: rev("LVR-STR-TB-112", "B").id }, { revisionId: rev("LVR-STR-TB-305", "C").id }],
    source = { module: "engg", docType: "ENGG_DRAWING_CHECK", docId: "x-1" },
    logged = () => all("SELECT result,reason FROM engg_drawing_uses WHERE source_id='x-1' ORDER BY rowid"),
    ask = (who, projectId, list) => checkDrawingRefs({ deps, actor: actor(who), projectId, refs: list, source });
  assert.throws(
    () => ask("kiran.j", "LVR-A", refs),
    (e) => {
      assert.deepEqual(Object.keys(e.fieldErrors), ["drawingRefs.0", "drawingRefs.1"]);
      assert.deepEqual(logged(), []);
      e.afterRollback();
      return e.status === 422;
    },
  );
  assert.deepEqual(logged(), [
    ["REFUSED", "SUPERSEDED"],
    ["REFUSED", "NOT_IFC"],
  ]);
  const lake = [{ revisionId: rev("LVR-STR-TB-112", "C").id }];
  assert.throws(() => ask("arvind.s", "NH44-B", lake), /LVR-STR-TB-112 Rev C is a drawing of another project/);
  // Who may not open that project does not learn the number of its drawing.
  fails(() => ask("gopal.k", "NH44-B", lake), 422, "Choose a drawing from the register");
  // With the option off the record is saved, and the log says why it was warned.
  s.save("engg_options", { key: "engg.opt.block_superseded", project_id: "LVR-A", value: "false", reason: "Test" });
  const [kept] = ask("kiran.j", "LVR-A", refs.slice(0, 1));
  assert.match(kept.warning, /superseded by Rev C/);
  assert.deepEqual(logged().at(-1), ["OK", "SUPERSEDED"]);
  s.save("engg_options", { deleted_at: today }, one("SELECT * FROM engg_options WHERE key='engg.opt.block_superseded' AND deleted_at IS NULL"));
});
test("Rev C goes to the site only after the approvals and the release", () => {
  const seen = [],
    offs = ["issued", "released", "superseded"].map((name) =>
      on("engg.revision." + name, (p) => void seen.push([name, p.revision, p.supersedes?.length ?? p.byRevision])),
    );
  const c = rev("LVR-STR-TB-305", "C"),
    b = rev("LVR-STR-TB-305", "B"),
    mayOpen = (who, r) => revisionFiles(deps)(actor(who), r.id).canView,
    release = (who, body = { scope: "PROJECT" }) =>
      releaseRevision(deps, { actor: actor(who), params: { id: c.id }, body });
  // The maker does not approve, and the site does not know the revision yet.
  assert.throws(() => act("swathi.k", "ENGG_DRAWING_IFC", c.id), { status: 403 });
  assert.deepEqual([mayOpen("kiran.j", c), mayOpen("kiran.j", b), mayOpen("ramesh.p", c), mayOpen("gopal.k", b)], [false, true, true, false]);
  act("arvind.s", "ENGG_DRAWING_IFC", c.id);
  fails(() => release("ramesh.p"), 409);
  act("ramesh.p", "ENGG_DRAWING_IFC", c.id);
  assert.deepEqual([rev("LVR-STR-TB-305", "C").status_code, enggFigures(scope("LVR-A")).toRelease], ["IFC", 1]);
  assert.equal(rev("LVR-STR-TB-305", "B").superseded_at, null);
  assert.equal(mayOpen("kiran.j", rev("LVR-STR-TB-305", "C")), false);
  assert.throws(
    () =>
      checkDrawingRefs({
        deps,
        actor: actor("arvind.s"),
        projectId: "LVR-A",
        refs: [{ revisionId: c.id }],
        source: { module: "engg", docType: "ENGG_DRAWING_CHECK" },
      }),
    /not released to the site/,
  );
  for (const who of ["venkat.s", "arvind.s"]) assert.throws(() => release(who), { status: 403 });
  assert.throws(() => release("kiran.j"), (e) => [403, 404].includes(e.status));
  fails(() => release("ramesh.p", { scope: "WBS", wbsCodes: ["NH44-B.03.002"] }), 422);
  release("ramesh.p");
  fails(() => release("ramesh.p"), 409);
  const old = rev("LVR-STR-TB-305", "B");
  assert.deepEqual([!!old.superseded_at, old.superseded_by_id, mayOpen("kiran.j", rev("LVR-STR-TB-305", "C"))], [true, c.id, true]);
  assert.deepEqual(neededDrawings(scope("LVR-A")).map((r) => r.drawingNo), ["LVR-ARC-TB-401"]);
  assert.deepEqual(seen, [["issued", "C", 1], ["superseded", "B", "C"], ["released", "C", 1]]);
  offs.forEach((off) => off());
});
test("on NH-44 the client answers first, then the drawing goes for approval", () => {
  const girder = rev("NH44-STR-GR-11", "0"),
    send = () => submitForIssue(deps, { actor: actor("swathi.k"), params: { id: girder.id } }, key()),
    g = scope("NH44-B"),
    d = submittalOf(g, girder.id),
    step = (who, body) => recordStage(deps, { actor: actor(who), params: { id: d.id }, body: { on: "2026-12-18", ...body } });
  fails(send, 422, "Waiting for the client's approval: transmittal TRN-0033");
  recordResponse(deps, {
    actor: actor("swathi.k"),
    params: { id: one("SELECT id FROM engg_transmittals WHERE reference='TRN-0033'").id },
    body: { revisionId: girder.id, code: "A", on: "2026-12-18" },
  });
  assert.throws(send, (e) => e.status === 422 && /^DSP-0016 is not approved yet\. With client: Authority's Engineer, since 5 Dec 2026$/.test(e.message));
  fails(() => step("swathi.k", { stage: "VETTED", responseCode: "A" }), 422);
  fails(() => step("kiran.j", { stage: "CLIENT_APPROVED", responseCode: "A" }), 403);
  step("swathi.k", { stage: "CLIENT_APPROVED", responseCode: "A" });
  send();
  act("arvind.s", "ENGG_DRAWING_IFC", girder.id);
  act("venkat.s", "ENGG_DRAWING_IFC", girder.id);
  assert.equal(submittalOf(g, girder.id).stage, "IFC");
  assert.equal(enggFigures(g).submittals, 2);
});
test("a new revision takes over the controlled copies of the old one", () => {
  const two = rev("NH44-STR-PS-04", "2"),
    copy = (name, state) =>
      one("SELECT c.* FROM engg_copies c JOIN engg_drawing_revisions r ON r.id=c.revision_id WHERE c.holder_name=? AND c.state=? AND r.revision='2'", name, state),
    late = copy("Mahender G", "SENT"),
    acknowledge = (who) => acknowledgeCopy(deps, { actor: actor(who), params: { id: late.id }, body: { device: "PHONE" } });
  fails(() => acknowledge("gopal.k"), 403);
  acknowledge("mahender.g");
  assert.equal(enggFigures(scope("NH44-B")).copiesOpen, 0);
  fails(() => acknowledge("mahender.g"), 409);
  // Rev 3, with the two client rules switched off for this test.
  for (const k of ["engg.opt.client_approval_before_ifc", "engg.opt.design_submittals"])
    s.save("engg_options", { value: "false" }, one("SELECT * FROM engg_options WHERE key=? AND deleted_at IS NULL", k));
  const maker = actor("swathi.k"),
    id = addRevision(deps, maker, { drawingId: two.drawing_id, revision: "3", statusCode: "IFR", receivedOn: "2026-12-18" }),
    send = () => submitForIssue(deps, { actor: maker, params: { id } }, key());
  fails(send, 422, "Add this first: File of the drawing");
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
    f = files(deps).generatedPdf(maker, { projectId: "NH44-B", name: "rev3.pdf" }, pdf, key());
  files(deps).attach(maker, { entityType: "engg_drawing_revisions", entityId: id, fileId: f.id, kind: "DRAWING" }, key());
  s.save("engg_drawing_revisions", { file_id: f.id }, s.find("engg_drawing_revisions", id));
  send();
  act("arvind.s", "ENGG_DRAWING_IFC", id, { action: "return", comment: "Check the lap at P9" });
  assert.equal(s.find("engg_drawing_revisions", id).sent_back, "Check the lap at P9");
  workflow(deps).transition(maker, one("SELECT id FROM wf_instances WHERE doc_id=?", id).id, "resubmit", {}, key());
  assert.equal(s.find("engg_drawing_revisions", id).state, "SUBMITTED");
  act("arvind.s", "ENGG_DRAWING_IFC", id);
  act("venkat.s", "ENGG_DRAWING_IFC", id);
  releaseRevision(deps, { actor: actor("venkat.s"), params: { id }, body: { scope: "PROJECT" } });
  assert.deepEqual(
    all("SELECT r.revision,c.state,count(*) FROM engg_copies c JOIN engg_drawing_revisions r ON r.id=c.revision_id WHERE r.drawing_id=? GROUP BY 1,2 ORDER BY 1", two.drawing_id),
    [["2", "SUPERSEDED", 3], ["3", "SENT", 3]],
  );
});
test("a letter for construction carries only released drawings, and only the client's answer counts", () => {
  const maker = actor("swathi.k"),
    drawing = one("SELECT * FROM engg_drawings WHERE drawing_no='LVR-STR-TB-112'"),
    d = addRevision(deps, maker, { drawingId: drawing.id, revision: "D", statusCode: "IFR", receivedOn: "2026-12-18" }),
    letter = (purpose, partyKind) => {
      const id = createTransmittal(deps, maker, { projectId: "LVR-A", direction: "OUT", purpose, partyKind, partyName: "Tower B", subject: "Rev D", revisionIds: [d] }, key());
      return { id, send: (body) => sendTransmittal(deps, { actor: maker, params: { id }, body }, key()) };
    },
    answer = (id, code) =>
      recordResponse(deps, { actor: maker, params: { id }, body: { revisionId: d, code, on: "2026-12-18", note: "Seen" } });
  fails(letter("CONSTRUCTION", "SITE").send, 409, "Only a released drawing goes out for construction");
  fails(() => letter("INFORMATION", "SITE").send({ copies: "all" }), 422);
  const site = letter("INFORMATION", "SITE");
  site.send();
  answer(site.id, "A");
  assert.equal(s.find("engg_drawing_revisions", d).client_response, null);
  // The answer of the client that comes after the approval stays on its letter.
  const client = letter("APPROVAL", "CLIENT");
  // Without its file the drawing does not pass the document control check (ERP-087).
  fails(client.send, 422, "Add the file of LVR-STR-TB-112 Rev D first");
  s.save("engg_drawing_revisions", { file_id: one("SELECT file_id FROM engg_drawing_revisions WHERE drawing_id=? AND revision='C'", drawing.id).file_id }, s.find("engg_drawing_revisions", d));
  client.send();
  act("arvind.s", "ENGG_TRANSMITTAL", client.id);
  s.save("engg_drawing_revisions", { state: "APPROVED", status_code: "IFC", issued_at: today }, s.find("engg_drawing_revisions", d));
  answer(client.id, "C");
  assert.equal(s.find("engg_drawing_revisions", d).client_response, null);
  assert.equal(s.find("engg_transmittals", client.id).state, "ANSWERED");
});
test("an older revision cannot overtake a newer one, and a holder who left gets no copy", () => {
  const maker = actor("swathi.k"),
    drawing = one("SELECT * FROM engg_drawings WHERE drawing_no='LVR-STR-TB-112'"),
    d = rev("LVR-STR-TB-112", "D"),
    pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
    draft = (revision) => {
      const id = addRevision(deps, maker, { drawingId: drawing.id, revision, statusCode: "IFR", receivedOn: "2026-12-18" });
      s.save("engg_drawing_revisions", { file_id: files(deps).generatedPdf(maker, { projectId: "LVR-A", name: revision + ".pdf" }, pdf, key()).id }, s.find("engg_drawing_revisions", id));
      return id;
    },
    submit = (id) => submitForIssue(deps, { actor: maker, params: { id } }, key()),
    approve = (id) => ["arvind.s", "ramesh.p"].forEach((who) => act(who, "ENGG_DRAWING_IFC", id)),
    release = (id, body = { scope: "PROJECT" }) => releaseRevision(deps, { actor: actor("ramesh.p"), params: { id }, body });
  s.save("engg_drawing_revisions", { state: "WITHDRAWN" }, d);
  const e = draft("E"),
    f = draft("F");
  submit(e);
  act("arvind.s", "ENGG_DRAWING_IFC", e);
  submit(f);
  approve(f);
  fails(() => release(f, { scope: "WBS", wbsCodes: 7 }), 422, "Check the WBS codes");
  // Kiran leaves the project before Rev F is released.
  const seat = one("SELECT * FROM iam_assignments WHERE user_id='CLS:kiran.j' AND project_id='LVR-A' AND deleted_at IS NULL"),
    set = (at) => db.prepare("UPDATE iam_assignments SET deleted_at=? WHERE id=?").run(at, seat.id);
  set(today);
  release(f);
  set(null);
  assert.deepEqual(
    all("SELECT holder_name FROM engg_copies WHERE revision_id=? AND deleted_at IS NULL", f),
    [["Bhavani Constructions"]],
  );
  fails(() => act("ramesh.p", "ENGG_DRAWING_IFC", e), 409, "A newer revision is in use");
  act("ramesh.p", "ENGG_DRAWING_IFC", e, { action: "return", comment: "Rev F is in use" });
  assert.equal(s.find("engg_drawings", drawing.id).current_revision_id, f);
  assert.equal(rev("LVR-STR-TB-112", "E").state, "DRAFT");
});
test("the menu opens only the pages that are there, and never says RFI", async () => {
  const { groups } = await (await as("arvind.s"))("ui/navigation"),
    group = groups.find((x) => x.title === "Drawings");
  assert.ok(group.pages.some((p) => p.path === "/engg/settings"));
  assert.ok(!groups.some((x) => x.title === "Engineering"));
  assert.ok(!JSON.stringify(group).includes("RFI"));
  assert.deepEqual(
    db.prepare("SELECT label FROM ui_navigation_entries WHERE id LIKE '/engg/%' AND menu=1 ORDER BY position").all().map((r) => r.label),
    [
      "Drawings dashboard",
      "Drawing register",
      "Current drawings for my site",
      "Transmittals and copies",
      "Technical queries (TQ)",
      "Design submittals (EPC)",
      "Drawing use log",
      "Drawings approvals",
      "Drawings reports",
      "Drawings settings",
    ],
  );
  assert.deepEqual(SIGN_OFF_CHAINS.drawings, ["DOCCTRL", "DESIGN", "PM"]);
});
