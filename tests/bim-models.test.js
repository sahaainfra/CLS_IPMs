import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, client, clock, messages, password, server } from "./helpers/auth.js";
import { sampleModel, seedBimRows } from "../seeds/demo/bim.js";
import { migrateDown, migrateUp } from "../src/server/platform/db/index.js";
import { withBim } from "../src/server/modules/bim/index.js";
import { readHeader } from "../src/server/modules/bim/fileHeader.js";
import {
  resolveElement,
  versionIdentity,
} from "../src/server/modules/bim/identity.js";
import { addVersion, createModel, moveVersion } from "../src/server/modules/bim/models.js";
import { sendVersion } from "../src/server/modules/bim/release.js";
import { markRequirement } from "../src/server/modules/bim/requirements.js";
import { bimScope } from "../src/server/modules/bim/service.js";
import { provideFile } from "../src/server/modules/bim/uploads.js";
import { outsideLines } from "../src/server/modules/proj/outsideBoq.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import {
  bimOptions,
  projectsKey,
  releaseType,
  requirementLines,
  sheetKey,
  sizeKey,
  wrongFile,
} from "../src/shared/bim.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  deps = withBim({ ...base, clock }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  key = () => crypto.randomUUID(),
  sha = (bytes) => createHash("sha256").update(bytes).digest("hex"),
  part = 64 * 1024,
  folder = (id) => "data/files/model-parts/" + id;
// One session for each person: `ask` speaks JSON, the cookies serve raw bytes.
// Four people use one address in a minute at most.
const people = new Map();
async function session(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    const jar = new Map(),
      auth = client(jar),
      grant = await auth("login", { user: name, password });
    if (grant.challenge)
      await auth("otp/verify", {
        challenge: grant.challenge,
        code: messages.at(-1).code,
      });
    people.set(name, { jar, ask: await login(name, jar) });
  }
  return people.get(name);
}
const as = async (name) => (await session(name)).ask,
  cookie = async (name) => [...(await session(name)).jar.values()].join("; "),
  address = () => "http://127.0.0.1:" + server.address().port;
// A small model file of the wanted size. `mark` makes its hash its own.
function modelFile(size, mark = key(), schema = "IFC4") {
  const head = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('${mark}.ifc','2026-12-22T00:00:00',('A','B'),(''),'Writer','Sample Designer 1.0','');\nFILE_SCHEMA(('${schema}'));\nENDSEC;\nDATA;\n`;
  return Buffer.concat([Buffer.from(head), Buffer.alloc(size - head.length, "#1=IFCWALL();\n")]);
}
async function put(name, id, no, bytes, status = 200) {
  const res = await fetch(
    `${address()}/api/v1/bim/uploads/${id}/parts/${no}`,
    {
      method: "PUT",
      headers: {
        cookie: await cookie(name),
        "Content-Type": "application/octet-stream",
      },
      body: bytes,
    },
  );
  const json = await res.json();
  assert.equal(res.status, status, JSON.stringify(json));
  return json.error ?? json.data;
}
// The status and the whole answer, for what may be refused.
async function answer(path, method = "GET", body, name = "anitha.r") {
  const res = await fetch(address() + "/api/v1/" + path, {
    method,
    headers: {
      cookie: await cookie(name),
      "Content-Type": "application/json",
      "Idempotency-Key": key(),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}
const begin = async (bytes, more = {}, status = 201) => {
  const { status: got, json } = await answer("bim/uploads", "POST", {
    projectId: lake,
    name: "tower.ifc",
    size: bytes.length,
    hash: sha(bytes),
    partSize: part,
    ...more,
  });
  assert.equal(got, status, JSON.stringify(json));
  return json.error ?? json.data;
};
const slice = (bytes, no) => bytes.subarray((no - 1) * part, no * part);
async function sendAll(bytes, more) {
  const u = await begin(bytes, more);
  for (const no of u.missing) await put("anitha.r", u.id, no, slice(bytes, no));
  const { status, json } = await answer(`bim/uploads/${u.id}/finish`, "POST", {});
  assert.equal(status, 200, JSON.stringify(json));
  return json.data;
}
const list = async (who, query = "projectId=" + lake) => (await as(who))("bim/models?" + query);
const main = () =>
  one("SELECT * FROM bim_models WHERE title LIKE '%structure and walls%'");
const versionNo = (modelId, no) =>
  one("SELECT * FROM bim_model_versions WHERE model_id=? AND version_no=?", modelId, no);
// A model of this test with one version in check, made through the services.
function freshModel(title = "Test " + key()) {
  const planner = actor("anitha.r"),
    id = createModel(deps, planner, {
      projectId: lake,
      title,
      building: "Club house",
      discipline: "STR",
    });
  return { id, version: freshVersion(id) };
}
function freshVersion(modelId) {
  const planner = actor("anitha.r");
  return addVersion(
    deps,
    planner,
    modelId,
    {
      uploadId: provideFile(deps, planner, {
        modelId,
        name: "part.ifc",
        bytes: modelFile(4000),
      }),
    },
    key(),
  );
}
const act = (who, versionId, body = { action: "approve" }) => {
  const flow = workflow(deps),
    { taskId } = flow.protocol(actor(who), { docType: releaseType, docId: versionId });
  return flow.transition(actor(who), taskId, "act", body, key());
};
const send = (versionId, who = "anitha.r") =>
  sendVersion(deps, { actor: actor(who), params: { id: versionId } }, key());

test("the demo register: a released version, one in check, a trial and the services", async () => {
  const d = await list("anitha.r");
  assert.deepEqual(
    d.rows.map((r) => [r.title, r.building, r.discipline, r.author, r.versionNo, r.state, r.releasedNo, r.size, r.sentBy]),
    [
      ["Staff Block, no quantities (sample model)", "Staff Block", "COMBINED", "Sai Structural Consultants", 1, "CHECK", null, 276699, "Anitha R"],
      ["Staff Block, services (sample model)", "Staff Block", "MEP", "Sai Structural Consultants", 1, "CHECK", null, 5795, "Anitha R"],
      ["Staff Block, structure and walls (sample model)", "Staff Block", "COMBINED", "Sai Structural Consultants", 2, "CHECK", 1, 366424, "Anitha R"],
    ],
  );
  assert.deepEqual(d.canAdd, [lake]);
  const r = await (await as("anitha.r"))("bim/models/" + main().id);
  assert.deepEqual(
    r.versions.map((v) => [v.no, v.state, v.schema, v.software, v.releasedBy]),
    [
      [2, "CHECK", "IFC4", null, null],
      [1, "RELEASED", "IFC4", null, "Ramesh P"],
    ],
  );
  assert.equal(r.reads, false);
  assert.equal(r.others.length, 2);
  assert.equal(seedBimRows(db, base.config), 0);
});
test("the sample BOQ part has 20 items and stays outside the contract, the budget, the billing and the progress", async () => {
  const s = store(deps, { companyId: "CLS", userId: "seed" }),
    lines = outsideLines(s, lake);
  assert.equal(lines.length, 20);
  assert.deepEqual(
    [lines[0].code, lines[2].name, lines[9].quantityMilli, lines[19].code],
    ["LVR-A.90.001", "RCC M30 in columns", 24500, "LVR-A.90.020"],
  );
  assert.equal(
    lines.reduce((n, l) => n + Math.round((l.quantityMilli * l.ratePaise) / 1000), 0),
    708269000,
  );
  // The same figures with the sample and without it.
  const boss = await as("mahesh.r"),
    totals = async () => ({
      project: await boss("proj/projects?projectId=" + lake),
      budget: await boss("bud/home?projectId=" + lake),
      money: await boss("proj/home?projectId=" + lake),
      billed: one("SELECT planned,billed,weight_milli FROM proj_progress WHERE project_id=?", lake),
      bills: one("SELECT count(*) n FROM proj_records WHERE project_id=? AND kind='VERSION'", lake),
    });
  const withPart = await totals();
  const ids = "SELECT id FROM proj_records WHERE kind='OUTSIDE'",
    off = (deleted) => {
      const at = deleted ? "'x'" : "NULL";
      db.exec(`UPDATE proj_boq_lines SET deleted_at=${at} WHERE record_id IN (${ids})`);
      db.exec(`UPDATE proj_wbs SET deleted_at=${at} WHERE code LIKE 'LVR-A.90%'`);
      db.exec(`UPDATE proj_records SET deleted_at=${at} WHERE kind='OUTSIDE'`);
    };
  off(true);
  const without = await totals();
  off(false);
  // The list of work breakdown codes is longer. Every figure is the same.
  const figures = (x) => sha(JSON.stringify(x, (k, v) => (k === "wbs" ? undefined : v)));
  assert.equal(withPart.project[0].wbs.length, without.project[0].wbs.length + 21);
  for (const name of Object.keys(without))
    assert.equal(figures(withPart[name]), figures(without[name]), name);
  assert.equal(without.project[0].valuePaise, 148000000000);
});
test("a missing part is named, the upload goes on, and the file keeps its hash", async () => {
  const bytes = modelFile(part * 3 + 500),
    u = await begin(bytes);
  assert.deepEqual([u.partCount, u.missing, u.percent, u.state], [4, [1, 2, 3, 4], 0, "OPEN"]);
  await put("anitha.r", u.id, 1, slice(bytes, 1));
  await put("anitha.r", u.id, 3, slice(bytes, 3));
  const stop = await answer(`bim/uploads/${u.id}/finish`, "POST", {});
  assert.equal(stop.status, 409);
  assert.equal(stop.json.error.message, "Parts are missing: 2, 4");
  assert.deepEqual(stop.json.error.details.missing, [2, 4]);
  // The same file chosen again goes on with what is there.
  const again = await begin(bytes);
  assert.equal(again.id, u.id);
  // Two whole parts of three and a bit: the share of the bytes, not of the parts.
  assert.deepEqual([again.missing, again.percent], [[2, 4], 66]);
  await put("anitha.r", u.id, 4, slice(bytes, 4));
  await put("anitha.r", u.id, 2, slice(bytes, 2));
  // A part that comes twice changes nothing.
  await put("anitha.r", u.id, 2, slice(bytes, 2));
  const { json } = await answer(`bim/uploads/${u.id}/finish`, "POST", {});
  assert.equal(json.data.state, "STORED");
  const row = one("SELECT f.* FROM core_files f JOIN bim_uploads b ON b.file_id=f.id WHERE b.id=?", u.id);
  assert.deepEqual([row.sha256, row.size_bytes, row.mime, row.project_id], [sha(bytes), bytes.length, "application/x-step", lake]);
  assert.equal(existsSync(folder(u.id)), false);
  const twice = await answer(`bim/uploads/${u.id}/finish`, "POST", {});
  assert.deepEqual([twice.status, twice.json.data.state], [200, "STORED"]);
  assert.equal(one("SELECT count(*) n FROM core_files WHERE sha256=?", sha(bytes)).n, 1);
});
test("two finishes at one moment store one file", async () => {
  const bytes = modelFile(part * 2),
    u = await begin(bytes);
  await put("anitha.r", u.id, 1, slice(bytes, 1));
  await put("anitha.r", u.id, 2, slice(bytes, 2));
  const answers = await Promise.all([1, 2].map(() => answer(`bim/uploads/${u.id}/finish`, "POST", {})));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409]);
  assert.equal(one("SELECT count(*) n FROM core_files WHERE sha256=?", sha(bytes)).n, 1);
});
test("a wrong file is refused at the door with the sentence for the designer", async () => {
  for (const name of ["tower.rvt", "tower.nwd", "tower.skp", "tower.zip", "tower"])
    assert.equal((await begin(modelFile(5000), { name }, 422)).message, wrongFile);
  // The name says .ifc, the bytes do not. The first part finds it.
  for (const bytes of [
    Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(9000)]),
    Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(9000)]),
    modelFile(9000, "x", "AUTOMOTIVE_DESIGN"),
  ]) {
    const u = await begin(bytes);
    assert.equal((await put("anitha.r", u.id, 1, bytes, 422)).message, wrongFile);
    assert.deepEqual(readdirSync(folder(u.id)), []);
  }
  assert.throws(() => readHeader(Buffer.from("ISO-10303-21;\nHEADER;")), { status: 422, message: wrongFile });
  assert.deepEqual(readHeader(sampleModel("rev-a")), { schema: "IFC4", software: null });
  // What a designer wrote is text. Brackets and quotes in it do not end it.
  assert.deepEqual(
    readHeader(
      Buffer.from(
        "ISO-10303-21;\nHEADER;\nFILE_NAME('it''s; (one)','t',('a','b'),(),$,'<b>Tool</b> \\X2\\0C2C\\X0\\','');FILE_SCHEMA (( 'IFC4X3_ADD2' ));",
      ),
    ),
    { schema: "IFC4X3_ADD2", software: "<b>Tool</b> బ" },
  );
});
test("a file that is not the promised one, a long part and a short part are refused", async () => {
  const bytes = modelFile(part + 100),
    u = await begin(bytes),
    other = Buffer.from(bytes);
  other[part + 50] ^= 1;
  await put("anitha.r", u.id, 1, slice(bytes, 1));
  assert.match((await put("anitha.r", u.id, 2, bytes.subarray(part, part + 40), 422)).message, /did not arrive whole/);
  assert.match((await put("anitha.r", u.id, 2, Buffer.alloc(200), 422)).message, /larger than it should be/);
  assert.match((await put("anitha.r", u.id, 3, Buffer.alloc(10), 422)).message, /no such part/);
  await put("anitha.r", u.id, 2, slice(other, 2));
  const stop = await answer(`bim/uploads/${u.id}/finish`, "POST", {});
  assert.equal(stop.status, 422);
  assert.match(stop.json.error.message, /not the one you chose/);
  // The next try starts from the beginning.
  const next = await begin(bytes);
  assert.notEqual(next.id, u.id);
  assert.deepEqual(next.missing, [1, 2]);
  const big = await put("anitha.r", next.id, 1, Buffer.alloc(8 * 1024 * 1024 + 1), 413);
  assert.equal(big.message, "One part holds at most 8 MB");
});
test("413 above the limit of the company, with the number in words", async () => {
  const admin = await as("admin.cls"),
    limit = (value) =>
      admin("bim/settings", "PUT", { key: sizeKey, value, reason: "A test of the limit" });
  const body = (size) => ({ projectId: lake, name: "tower.ifc", size, hash: "a".repeat(64) });
  const over = await answer("bim/uploads", "POST", body(500 * 1024 * 1024 + 1));
  assert.equal(over.status, 413);
  assert.equal(over.json.error.message, "The model file is larger than 500 MB, the largest that is allowed");
  await limit(1);
  const small = await answer("bim/uploads", "POST", body(1024 * 1024 + 1));
  assert.equal(small.status, 413);
  assert.match(small.json.error.message, /larger than 1 MB/);
  assert.equal((await answer("bim/uploads", "POST", body(1024 * 1024))).status, 201);
  await limit(500);
  await admin("bim/settings", "PUT", { key: sizeKey, value: 0, reason: "Not a size" }, 422);
  await admin("bim/settings", "PUT", { key: sizeKey, value: 400, reason: "" }, 422);
});
test("an upload belongs to its maker and its project", async () => {
  const bytes = modelFile(part + 5),
    u = await begin(bytes);
  // Another planner, the site and a stranger.
  await put("prasad.n", u.id, 1, slice(bytes, 1), 404);
  await (await as("prasad.n"))("bim/uploads/" + u.id, "GET", undefined, 404);
  await (await as("kiran.j"))("bim/uploads", "POST", { projectId: lake, name: "a.ifc", size: 10, hash: "a".repeat(64) }, 403);
  // The bridge does not use BIM: nobody finds a page there.
  await (await as("prasad.n"))("bim/uploads", "POST", { projectId: bridge, name: "a.ifc", size: 10, hash: "a".repeat(64) }, 404);
  assert.equal((await answer("bim/uploads", "POST", { projectId: bridge, name: "a.ifc", size: 10, hash: "a".repeat(64) })).status, 403);
});
test("a model with its version from the pages: once with one key, no second time with the same file", async () => {
  const planner = await as("anitha.r"),
    body = { projectId: lake, title: "Club house structure", building: "Club house", discipline: "STR", lod: "LOD 350" },
    k = key(),
    made = await planner("bim/models", "POST", body, 201, k);
  assert.deepEqual([made.versions, made.lod, made.canAddVersion], [[], "LOD 350", true]);
  assert.equal((await planner("bim/models", "POST", body, 201, k)).id, made.id);
  await planner("bim/models", "POST", body, 409);
  await planner("bim/models", "POST", { ...body, title: "" }, 422);
  await planner("bim/models", "POST", { ...body, title: "X", discipline: "IFC" }, 422);
  await planner("bim/models", "POST", { ...body, title: "X", building: " " }, 422);
  await planner("bim/models", "POST", { ...body, title: "X", authorId: "nobody" }, 422);
  await (await as("kiran.j"))("bim/models", "POST", { ...body, title: "X" }, 403);
  const bytes = modelFile(part + 700),
    u = await sendAll(bytes, { modelId: made.id }),
    drawing = one("SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-CH-101'").id,
    foreign = one("SELECT id FROM engg_drawing_revisions WHERE project_id=?", bridge).id;
  await planner(`bim/models/${made.id}/versions`, "POST", { uploadId: u.id, drawingRevisionIds: [foreign] }, 422);
  // A revision that waits for its approval is not told to the Planning Engineer.
  const early = one("SELECT r.id FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-305' AND r.revision='C'").id,
    offered = (await planner("bim/model-options?projectId=" + lake)).drawings.map((d) => d.id);
  assert.ok(offered.includes(drawing) && !offered.includes(early));
  await planner(`bim/models/${made.id}/versions`, "POST", { uploadId: u.id, drawingRevisionIds: [early] }, 422);
  const added = await planner(`bim/models/${made.id}/versions`, "POST", { uploadId: u.id, note: "First", drawingRevisionIds: [drawing] }, 201);
  const [v] = added.versions;
  assert.deepEqual(
    [v.no, v.state, v.schema, v.software, v.hash, v.drawings.map((d) => d.number + " " + d.revision)],
    [1, "CHECK", "IFC4", "Sample Designer 1.0", sha(bytes), ["LVR-STR-CH-101 0"]],
  );
  // The file that comes back is the file that was sent.
  const res = await fetch(address() + v.url, { headers: { cookie: await cookie("anitha.r") } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /attachment/);
  assert.equal(sha(Buffer.from(await res.arrayBuffer())), sha(bytes));
  // The link does not open for the site, who may not see this version.
  const site = await fetch(address() + v.url, { headers: { cookie: await cookie("kiran.j") } });
  assert.equal(site.status, 403);
  await planner(`bim/models/${made.id}/versions`, "POST", { uploadId: u.id }, 409);
  const same = await sendAll(bytes, { modelId: made.id });
  await planner(`bim/models/${made.id}/versions`, "POST", { uploadId: same.id }, 409);
});
test("the site sees the released version only", async () => {
  const site = await as("kiran.j"),
    d = await list("kiran.j");
  assert.deepEqual(
    d.rows.map((r) => [r.title, r.versionNo, r.state]),
    [["Staff Block, structure and walls (sample model)", 1, "RELEASED"]],
  );
  assert.equal(d.total, 1);
  assert.deepEqual(d.canAdd, []);
  const r = await site("bim/models/" + main().id);
  assert.deepEqual(r.versions.map((v) => v.no), [1]);
  assert.equal(r.others.length, 0);
  assert.ok(!JSON.stringify(r).includes("bigger"));
  const check = versionNo(main().id, 2);
  await site("bim/versions/" + check.id, "GET", undefined, 403);
  await site(`bim/versions/${check.id}/submit`, "POST", {}, 403);
  await site("bim/models/" + one("SELECT id FROM bim_models WHERE title LIKE '%no quantities%'").id, "GET", undefined, 403);
  await site("core/record-files?entityType=bim_model_versions&entityId=" + check.id, "GET", undefined, 403);
  assert.equal((await site("bim/versions/" + versionNo(main().id, 1).id)).current, true);
  // The designer desk sees what is in check.
  assert.equal((await list("arvind.s")).rows.at(-1).versionNo, 2);
});
test("another project and a project without BIM", async () => {
  await (await as("gopal.k"))("bim/models/" + main().id, "GET", undefined, 403);
  await (await as("gopal.k"))("bim/models?projectId=" + lake, "GET", undefined, 403);
  // Nobody of the bridge has a BIM page: the project does not use it.
  const empty = await list("gopal.k", "projectId=" + bridge);
  assert.deepEqual([empty.rows, empty.projects], [[], []]);
  await (await as("prasad.n"))("bim/requirements?projectId=" + bridge, "GET", undefined, 404);
  const menu = async (who) =>
    (await (await as(who))("ui/navigation/registry")).entries.map((e) => e.path).filter((p) => p.startsWith("/bim/"));
  assert.deepEqual(await menu("gopal.k"), []);
  assert.deepEqual(await menu("kiran.j"), ["/bim/models"]);
  assert.deepEqual(await menu("admin.cls"), ["/bim/settings"]);
  assert.deepEqual(await menu("mahesh.r"), ["/bim/models"]);
});
test("the release: only through the Project Manager, one version at a time, never twice", async () => {
  const { id, version: first } = freshModel();
  send(first);
  assert.throws(() => send(first), { status: 409 });
  assert.throws(() => act("anitha.r", first), { status: 403 });
  assert.throws(() => act("mahesh.r", first), { status: 403 });
  assert.throws(() => act("ramesh.p", first, { action: "return", comment: "" }), { status: 422 });
  // Sent back with a reason, corrected and sent again.
  act("ramesh.p", first, { action: "return", comment: "The plinth beams are missing" });
  assert.deepEqual(
    [versionNo(id, 1).sent, versionNo(id, 1).sent_back, versionNo(id, 1).state],
    [0, "The plinth beams are missing", "CHECK"],
  );
  const manager = await as("ramesh.p"),
    planner = await as("anitha.r");
  await planner(`bim/versions/${first}/submit`, "POST", {});
  act("ramesh.p", first);
  assert.equal(versionNo(id, 1).state, "RELEASED");
  // 409 on a second release, by the page and by the approval.
  await planner(`bim/versions/${first}/submit`, "POST", {}, 409);
  const task = one("SELECT t.id FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id WHERE i.doc_id=? ORDER BY t.created_at DESC LIMIT 1", first).id;
  await manager(`workflow/tasks/${task}/act`, "POST", { action: "approve" }, 409);
  // The next version replaces it, and one is released.
  const second = freshVersion(id),
    third = freshVersion(id);
  send(second);
  send(third);
  act("ramesh.p", third);
  assert.deepEqual(
    db.prepare("SELECT version_no,state FROM bim_model_versions WHERE model_id=? ORDER BY 1").all(id).map(Object.values),
    [[1, "SUPERSEDED"], [2, "CHECK"], [3, "RELEASED"]],
  );
  assert.equal(versionNo(id, 1).superseded_by_id, third);
  // An older version that still waited can only go back.
  assert.throws(() => act("ramesh.p", second), { status: 409, message: "A newer version of this model is released" });
  act("ramesh.p", second, { action: "return", comment: "Version 3 is in use" });
  assert.throws(() => send(second), { status: 409 });
  assert.throws(
    () => db.prepare("UPDATE bim_model_versions SET state='RELEASED',released_at='x' WHERE id=?").run(second),
    /UNIQUE/,
  );
  // The final act is in the list of approval alerts for the later cards.
  assert.equal(one("SELECT count(*) n FROM ntf_approval_alerts WHERE doc_type=? AND doc_id=?", releaseType, third).n, 1);
  // The history of the site has the releases, not who sent a paper back.
  const seen = (await (await as("kiran.j"))("bim/models/" + id)).history.map((h) => h.what);
  assert.ok(seen.includes("Released") && !seen.includes("Sent back"));
  assert.ok((await planner("bim/models/" + id)).history.some((h) => h.what === "Sent back" && h.words));
});
test("a retired model takes no version and no release", async () => {
  const planner = await as("anitha.r"),
    { id, version } = freshModel(),
    r = await planner("bim/models/" + id),
    body = { title: r.title, building: r.building, discipline: r.discipline, version: r.version };
  send(version);
  await planner("bim/models/" + id, "PUT", { ...body, state: "RETIRED" }, 409);
  act("ramesh.p", version, { action: "return", comment: "Not this building" });
  await planner("bim/models/" + id, "PUT", { ...body, version: 9, state: "RETIRED" }, 409);
  const done = await planner("bim/models/" + id, "PUT", { ...body, state: "RETIRED" });
  assert.deepEqual([done.state, done.canAddVersion], ["RETIRED", false]);
  assert.throws(() => send(version), { status: 409, message: "This model is retired" });
  await planner("bim/uploads", "POST", { modelId: id, name: "a.ifc", size: 10, hash: "a".repeat(64) }, 409);
  assert.ok(!(await list("anitha.r")).rows.some((x) => x.id === id));
  assert.ok((await list("anitha.r", `projectId=${lake}&state=RETIRED`)).rows.some((x) => x.id === id));
});
test("the requirements sheet: standard lines, own words, a line more and the mark of a reading", async () => {
  const planner = await as("anitha.r"),
    path = "bim/requirements?projectId=" + lake,
    // The reading of the sample files has marked the lines of the demo (ERP-463).
    saved = () => one("SELECT count(*) n,sum(version) v FROM bim_requirements"),
    rows = saved(),
    before = await planner(path);
  assert.deepEqual(before.lines.map((l) => l.words), requirementLines.map((l) => l.words));
  assert.equal(before.lines.length, 11);
  // Reading saves nothing.
  assert.deepEqual(saved(), rows);
  assert.equal((await (await as("kiran.j"))(path)).canEdit, false);
  await (await as("kiran.j"))(path, "PUT", { lines: [{ words: "x" }] }, 403);
  const line = before.lines.find((l) => l.code === "STEEL"),
    put = (lines, status) => planner("bim/requirements", "PUT", { projectId: lake, lines }, status);
  const after = await put([
    { ...line, state: "NOT_NEEDED", clause: "PTC 4.2", page: "61" },
    { words: "Send the model on the first Monday of each month", clause: "PTC 4.3" },
  ]);
  assert.equal(after.lines.length, 12);
  const steel = after.lines.find((l) => l.code === "STEEL");
  assert.deepEqual([steel.state, steel.own, steel.clause, steel.checkedBy], ["NOT_NEEDED", false, "PTC 4.2", "Anitha R"]);
  assert.deepEqual([after.lines[11].own, after.lines[11].state], [true, "OPEN"]);
  await put([{ ...line, version: 7 }], 409);
  await put([{ ...line, version: steel.version, state: "MAYBE" }], 422);
  await put([{ code: "NOTHING", words: "x" }], 422);
  await put([], 422);
  // The reading of ERP-463 marks a line by its code. A person's word stays.
  const g = bimScope(deps, actor("anitha.r"), lake),
    v = versionNo(main().id, 2);
  markRequirement(g, v, "QUANTITIES", "DONE", "417 of 417 elements");
  markRequirement(g, v, "STEEL", "NOT_DONE");
  const marked = await planner(path);
  const q = marked.lines.find((l) => l.code === "QUANTITIES");
  assert.deepEqual([q.state, q.checkedVersion, q.note], ["DONE", 2, "417 of 417 elements"]);
  assert.equal(marked.lines.find((l) => l.code === "STEEL").state, "NOT_NEEDED");
  // Without the option there is no sheet.
  const admin = await as("admin.cls"),
    turn = (value) => admin("bim/settings", "PUT", { key: sheetKey, value, reason: "A test of the sheet" });
  await turn(false);
  await planner(path, "GET", undefined, 404);
  assert.equal((await planner("bim/models/" + main().id)).sheet, false);
  await turn(true);
});
test("the settings: the IT Administrator only, each change with its reason", async () => {
  const admin = await as("admin.cls"),
    now = await admin("bim/settings");
  assert.deepEqual(now.options.map((o) => o.key), bimOptions.map((o) => o.key));
  assert.deepEqual(now.options[0].value, [lake]);
  await (await as("ramesh.p"))("bim/settings", "GET", undefined, 403);
  await admin("bim/settings", "PUT", { key: projectsKey, value: ["NOWHERE"], reason: "No such project" }, 422);
  await admin("bim/settings", "PUT", { key: projectsKey, value: [lake], reason: "The same again" }, 422);
  // The bridge joins, and its people find an empty register.
  await admin("bim/settings", "PUT", { key: projectsKey, value: [lake, bridge], reason: "The bridge starts" });
  assert.deepEqual((await list("prasad.n", "projectId=" + bridge)).canAdd, [bridge]);
  const back = await admin("bim/settings", "PUT", { key: projectsKey, value: [lake], reason: "Only a test" });
  assert.equal(back.options[0].changed.reason, "Only a test");
});
test("the list is searched, filtered and paged by the database", async () => {
  const a = await list("anitha.r", `projectId=${lake}&q=staff&size=2&page=2`);
  assert.deepEqual([a.total, a.rows.length, a.page], [3, 1, 2]);
  assert.equal((await list("anitha.r", `projectId=${lake}&discipline=MEP`)).total, 1);
  const planner = await as("anitha.r");
  for (const bad of ["size=0", "size=500", "page=x", "discipline=IFC", "state=GONE"])
    await planner(`bim/models?projectId=${lake}&${bad}`, "GET", undefined, 422);
});
test("the identity of an element carries project, model and version, and an old one keeps its own", () => {
  const guid = "1zFdvCS35A1xbKL$JhfHFK",
    { id, version: first } = freshModel(),
    ask = (who, more) => resolveElement(deps, actor(who), { versionId: first, guid, ...more });
  // Nothing is made up before ERP-463 reads the elements.
  assert.throws(() => ask("anitha.r"), { status: 409, message: "The elements of this model are not read yet" });
  // A stand-in for the element table, for this test only.
  const read = withBim({
    ...base,
    clock,
    bimElements: (g, version, wanted) =>
      wanted === guid ? { name: "STB-0-COL-001", inVersion: version.version_no } : null,
  });
  const get = (who, more) => resolveElement(read, actor(who), { versionId: first, guid, ...more });
  assert.throws(() => get("anitha.r", { guid: "STB-0-COL-001" }), { status: 422 });
  assert.throws(() => get("anitha.r", { guid: guid.replace("1z", "2z") }), { status: 404 });
  assert.throws(() => get("anitha.r", { projectId: bridge }), { status: 403 });
  assert.throws(() => get("kiran.j"), { status: 403 });
  assert.throws(() => get("gopal.k"), { status: 403 });
  send(first);
  act("ramesh.p", first);
  const before = get("kiran.j");
  assert.deepEqual([before.current, before.readOnly, before.key], [true, false, [lake, id, first, guid].join("|")]);
  const second = freshVersion(id);
  send(second);
  act("ramesh.p", second);
  const after = get("kiran.j");
  assert.equal(after.key, before.key);
  assert.deepEqual(
    [after.versionNo, after.state, after.current, after.readOnly, after.releasedVersionNo, after.element.inVersion],
    [1, "SUPERSEDED", false, true, 2, 1],
  );
  assert.equal(versionIdentity(deps, actor("kiran.j"), second).identity.current, true);
});
test("a reader that registers itself takes the version over, and only its moves are allowed", () => {
  const asked = [],
    read = withBim({ ...base, clock, bimReader: (g, v) => asked.push(v.id) }),
    planner = actor("anitha.r"),
    id = createModel(read, planner, { projectId: lake, title: "Read " + key(), building: "B", discipline: "STR" }),
    v = addVersion(
      read,
      planner,
      id,
      { uploadId: provideFile(read, planner, { modelId: id, name: "a.ifc", bytes: modelFile(3000) }) },
      key(),
    ),
    now = () => versionNo(id, 1),
    g = bimScope(read, planner, lake);
  assert.deepEqual([asked, now().state], [[v], "UPLOADED"]);
  assert.throws(() => send(v), { status: 409, message: "The file of this version is not checked yet" });
  assert.throws(() => moveVersion(g, now(), "RELEASED"), { status: 409 });
  moveVersion(g, now(), "CONVERTING");
  moveVersion(g, now(), "FAILED", "The file ends in the middle");
  assert.equal(now().state_reason, "The file ends in the middle");
  assert.throws(() => send(v), { status: 409 });
  moveVersion(g, now(), "CONVERTING");
  moveVersion(g, now(), "READY");
  send(v);
  assert.throws(() => moveVersion(g, now(), "CONVERTING"), { status: 409 });
});
test("the migration goes down and up again", () => {
  const own = new DatabaseSync(":memory:");
  own.exec("PRAGMA foreign_keys=ON");
  migrateUp(own);
  const has = () => own.prepare("SELECT 1 FROM sqlite_master WHERE name='bim_models'").get();
  // Later prompts add migrations after this one: undo until this one is gone.
  for (let i = 0; has() && i < 200; i++) migrateDown(own);
  assert.ok(!has());
  assert.ok(!own.prepare("SELECT 1 FROM ui_navigation_entries WHERE id='/bim/models'").get());
  migrateUp(own);
  assert.ok(has());
  own.close();
});
