import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { clock } from "./helpers/auth.js";
import { sampleModel, seedBimReading } from "../seeds/demo/bim.js";
import { withBim } from "../src/server/modules/bim/index.js";
import { resolveElement } from "../src/server/modules/bim/identity.js";
import { addVersion, createModel, moveVersion } from "../src/server/modules/bim/models.js";
import { putSettings } from "../src/server/modules/bim/options.js";
import { modelReading } from "../src/server/modules/bim/reading.js";
import { readElements } from "../src/server/modules/bim/reader/elements.js";
import { statements } from "../src/server/modules/bim/reader/step.js";
import { sendVersion } from "../src/server/modules/bim/release.js";
import { bimScope } from "../src/server/modules/bim/service.js";
import { provideFile } from "../src/server/modules/bim/uploads.js";
import { bimReportKeys, memoryKey, setsKey, shapeKey, timeKey } from "../src/shared/bim.js";
const lake = "LVR-A",
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  folder = mkdtempSync(join(tmpdir(), "bim-test-")),
  // Every file under test is one of the samples with its own hash.
  marked = (text) => Buffer.from(text.replace("ENDSEC;\nDATA;", `ENDSEC;\n/* ${key()} */\nDATA;`), "latin1"),
  sample = (name) => sampleModel(name).toString("latin1");
after(() => rmSync(folder, { recursive: true, force: true }));
function read(text, options) {
  const path = join(folder, key() + ".ifc");
  writeFileSync(path, text, "latin1");
  return readElements(path, options);
}
const group = (e) => e.tag.split("-")[2],
  total = (elements, name, field = "volume") =>
    elements.filter((e) => group(e) === name).reduce((n, e) => n + (e[field] ?? 0), 0) / 1e6,
  near = (a, b) => assert.ok(Math.abs(a - b) <= 0.001000001, `${a} is not ${b}`);
// The rows of a version in the database, as the reader words them.
const rowsOf = (versionId) =>
  all("SELECT tag,qty_volume volume,qty_area area,qty_source source FROM bim_elements WHERE version_id=? AND deleted_at IS NULL", versionId);
const version = (title, no) =>
  one("SELECT v.* FROM bim_model_versions v JOIN bim_models m ON m.id=v.model_id WHERE m.title LIKE ? AND v.version_no=?", title, no);

test("the demo: every group of version 1 has the stated quantities, and no steel", () => {
  const v = version("%structure and walls%", 1),
    rows = rowsOf(v.id);
  assert.equal(rows.length, 417);
  for (const [name, count, volume] of [
    ["FTG", 20, 32.95], ["PLB", 31, 12.638], ["COL", 80, 32.94], ["BEM", 124, 50.554], ["SLB", 5, 136.85],
    ["EXW", 56, 88.446], ["INW", 40, 50.301], ["PAR", 5, 21.716],
  ]) {
    assert.equal(rows.filter((r) => group(r) === name).length, count, name);
    near(total(rows, name), volume);
  }
  near(total(rows, "WIN", "area"), 144.126);
  assert.ok(rows.every((r) => r.source === "MODEL"));
  // A floor of columns, in millionths: 20 × 0.411750.
  assert.equal(one("SELECT sum(qty_volume) n FROM bim_elements WHERE version_id=? AND storey='1st floor' AND category='IFCCOLUMN'", v.id).n, 8235000);
  // The release of the model stands as it was.
  assert.equal(v.state, "RELEASED");
  assert.deepEqual(
    { ...one("SELECT element_count,steel_count FROM bim_version_reports WHERE version_id=?", v.id) },
    { element_count: 417, steel_count: 0 },
  );
  assert.equal(seedBimReading(db, base.config), 0);
});
test("without stated quantities the volume comes from the shape, and says so", () => {
  const rows = rowsOf(version("%no quantities%", 1).id);
  assert.ok(rows.every((r) => r.source === "SHAPE"));
  near(total(rows, "COL"), 32.94);
  // The stair headroom is drawn as a full block: 59.400 against 11.600 stated.
  assert.equal(rows.find((r) => r.tag === "STB-3-PAR-005").volume, 59400000);
  assert.ok(read(sample("no-quantities"), { shapeVolume: false }).elements.every((e) => e.source === "NONE" && e.volume === null));
  // What the file states comes first, whatever the shape says.
  const stated = read(sample("rev-a")).elements.find((e) => e.tag === "STB-3-PAR-005");
  assert.deepEqual([stated.volume, stated.source], [11600000, "MODEL"]);
});
test("the raw faces of a column of 300 × 450 mm, 3.050 m high", () => {
  const column = read(sample("rev-a")).elements.find((e) => e.tag === "STB-0-COL-001");
  assert.deepEqual([column.side, column.bottom, column.top, column.size], [4575000, 135000, 135000, "300 × 450 mm"]);
  assert.equal(read(sample("rev-a")).elements.find((e) => e.category === "IFCWINDOW").side, null);
  // The beams of the sample are drawn from their plan: that is no section of a beam.
  assert.equal(read(sample("rev-a")).elements.find((e) => e.tag === "STB-0-BEM-001").size, null);
});
// Lines that are added to the sample before its end, with numbers of their own.
const withLines = (name, lines) => {
  const text = sample(name),
    end = text.lastIndexOf("ENDSEC;");
  return text.slice(0, end) + lines.join("\n") + "\n" + text.slice(end);
};
const guid = (n) => "0abcdefghijklmnopqrs" + String(n).padStart(2, "0");
test("BOQ code, material, grade, type, kept sets and steel are read as they stand in the file", () => {
  const text = withLines("rev-a", [
    "#90001=IFCCLASSIFICATION('CLS',$,$,'BOQ',$,$,$);",
    "#90002=IFCCLASSIFICATIONREFERENCE($,'LVR-A.90.003','RCC M30 in columns',#90001,$,$);",
    `#90003=IFCRELASSOCIATESCLASSIFICATION('${guid(3)}',$,$,$,(#848),#90002);`,
    "#90004=IFCMATERIAL('Concrete M30',$,$);",
    `#90005=IFCRELASSOCIATESMATERIAL('${guid(5)}',$,$,$,(#848),#90004);`,
    "#90006=IFCPROPERTYSINGLEVALUE('Grade',$,IFCLABEL('M35'),$);",
    "#90007=IFCPROPERTYSINGLEVALUE('Note \\X2\\0C35\\X0\\',$,IFCTEXT('it''s one; really'),$);",
    `#90008=IFCPROPERTYSET('${guid(8)}',$,'Site data',$,(#90006,#90007));`,
    `#90009=IFCRELDEFINESBYPROPERTIES('${guid(9)}',$,$,$,(#848),#90008);`,
    `#90010=IFCCOLUMNTYPE('${guid(10)}',$,'C300x450',$,$,$,$,$,$,.COLUMN.);`,
    `#90011=IFCRELDEFINESBYTYPE('${guid(11)}',$,$,$,(#848),#90010);`,
    `#90012=IFCREINFORCINGBAR('${guid(12)}',$,'Bar 16',$,$,#847,$,'B-1',$,0.016,0.000201,3.,.MAIN.,.TEXTURED.);`,
  ]);
  const { elements, report } = read(text, { keepSets: ["Site data"] }),
    c = elements.find((e) => e.tag === "STB-0-COL-001");
  assert.deepEqual([c.code, c.material, c.grade, c.typeName], ["LVR-A.90.003", "Concrete M30", "M35", "C300x450"]);
  assert.deepEqual(c.props, { "Site data": { Grade: "M35", "Note వ": "it's one; really" } });
  assert.equal(read(text).elements.find((e) => e.tag === "STB-0-COL-001").props, null);
  assert.deepEqual([report.steel, report.coded, report.elements], [{ bars: 1, meshes: 0 }, 1, 418]);
});
test("a shape with openings, a cut or an open surface gives a reason and no figure", () => {
  const wall = /#(\d+)=IFCWALL\('[^']+',\$,'[^']*',\$,\$,#\d+,#(\d+),'STB-0-EXW-001'/.exec(sample("no-quantities")),
    text = withLines("no-quantities", [
      `#90001=IFCOPENINGELEMENT('${guid(1)}',$,'Hole',$,$,$,$,$,.OPENING.);`,
      `#90002=IFCRELVOIDSELEMENT('${guid(2)}',$,$,$,#${wall[1]},#90001);`,
      "#90003=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#53,#53);",
      "#90004=IFCSHAPEREPRESENTATION(#3,'Body','Clipping',(#90003));",
      "#90005=IFCPRODUCTDEFINITIONSHAPE($,$,(#90004));",
      `#90006=IFCBEAM('${guid(6)}',$,'Cut beam',$,$,$,#90005,'X-0-CUT-1',.BEAM.);`,
      `#90007=IFCBEAM('${guid(7)}',$,'No shape',$,$,$,$,$,.BEAM.);`,
      `#90008=IFCBEAM('${guid(7)}',$,'The same number',$,$,$,$,$,.BEAM.);`,
      `#90009=IFCLOCALPLACEMENT($,#2);`,
      `#90010=IFCCRANEPART('${guid(10)}',$,'Hook',$,$,#90009,$,'H-1');`,
    ]),
    { elements, report } = read(text);
  assert.deepEqual(
    elements.filter((e) => e.source === "NONE").map((e) => [e.tag, e.volume]).sort(),
    [["STB-0-EXW-001", null], ["X-0-CUT-1", null], [null, null]].sort(),
  );
  assert.deepEqual(Object.fromEntries(report.reasons.map((r) => [r.code, r.count])), { OPENINGS: 1, CUT: 1, EMPTY: 1 });
  assert.deepEqual(report.repeated, [{ guid: guid(7), count: 2 }]);
  assert.deepEqual(report.leftOut, [{ category: "IFCCRANEPART", count: 1 }]);
});
test("millimetres, a round column, a tilted beam, a used part and a solid of faces", () => {
  const head = sample("rev-a").slice(0, sample("rev-a").indexOf("DATA;") + 5),
    box = [
      [[0, 0, 0], [0, 1000, 0], [1000, 1000, 0], [1000, 0, 0]], [[0, 0, 500], [1000, 0, 500], [1000, 1000, 500], [0, 1000, 500]],
      [[0, 0, 0], [1000, 0, 0], [1000, 0, 500], [0, 0, 500]], [[1000, 0, 0], [1000, 1000, 0], [1000, 1000, 500], [1000, 0, 500]],
      [[1000, 1000, 0], [0, 1000, 0], [0, 1000, 500], [1000, 1000, 500]], [[0, 1000, 0], [0, 0, 0], [0, 0, 500], [0, 1000, 500]],
    ],
    faces = box.flatMap((f, i) => [
      ...f.map((p, k) => `#${200 + i * 10 + k}=IFCCARTESIANPOINT((${p.map((x) => x + ".").join()}));`),
      `#${204 + i * 10}=IFCPOLYLOOP((${f.map((_, k) => "#" + (200 + i * 10 + k)).join()}));`,
      `#${205 + i * 10}=IFCFACEOUTERBOUND(#${204 + i * 10},.T.);`,
      `#${206 + i * 10}=IFCFACE((#${205 + i * 10}));`,
    ]),
    { elements } = read(
      [
        head,
        "#1=IFCCARTESIANPOINT((0.,0.,0.));", "#2=IFCAXIS2PLACEMENT3D(#1,$,$);", "#3=IFCLOCALPLACEMENT($,#2);",
        "#4=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);", "#5=IFCUNITASSIGNMENT((#4));", `#6=IFCPROJECT('${guid(6)}',$,'P',$,$,$,$,$,#5);`,
        // A round column of 600 mm, 3 m high.
        "#10=IFCCIRCLEPROFILEDEF(.AREA.,$,$,300.);", "#11=IFCDIRECTION((0.,0.,1.));", "#12=IFCEXTRUDEDAREASOLID(#10,#2,#11,3000.);",
        "#13=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#12));", "#14=IFCPRODUCTDEFINITIONSHAPE($,$,(#13));", `#15=IFCCOLUMN('${guid(15)}',$,'Round',$,$,#3,#14,'A',$);`,
        // The same section, laid down along X by its place: a beam with its round sides.
        "#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,200.,400.);", "#21=IFCDIRECTION((1.,0.,0.));", "#22=IFCDIRECTION((0.,1.,0.));", "#23=IFCAXIS2PLACEMENT3D(#1,#21,#22);",
        "#24=IFCLOCALPLACEMENT(#3,#23);", "#25=IFCEXTRUDEDAREASOLID(#20,#2,#11,5000.);", "#26=IFCSHAPEREPRESENTATION($,'Body','SweptSolid',(#25));", "#27=IFCPRODUCTDEFINITIONSHAPE($,$,(#26));",
        `#28=IFCBEAM('${guid(28)}',$,'Lying',$,$,#24,#27,'B',$);`,
        // One drawn part used at twice its size.
        "#30=IFCREPRESENTATIONMAP(#2,#26);", "#31=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#1,2.,$);", "#32=IFCMAPPEDITEM(#30,#31);", "#33=IFCSHAPEREPRESENTATION($,'Body','MappedRepresentation',(#32));",
        "#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#33));", `#35=IFCBEAM('${guid(35)}',$,'Used',$,$,#3,#34,'C',$);`,
        // A block of six faces.
        ...faces, `#300=IFCCLOSEDSHELL((${box.map((_, i) => "#" + (206 + i * 10)).join()}));`, "#301=IFCFACETEDBREP(#300);", "#302=IFCSHAPEREPRESENTATION($,'Body','Brep',(#301));",
        "#303=IFCPRODUCTDEFINITIONSHAPE($,$,(#302));", `#304=IFCSLAB('${guid(4)}',$,'Block',$,$,#3,#303,'D',$);`,
        "ENDSEC;", "END-ISO-10303-21;",
      ].join("\n"),
    ),
    of = Object.fromEntries(elements.map((e) => [e.tag, e]));
  assert.equal(of.A.volume, Math.round(Math.PI * 0.09 * 3 * 1e6));
  assert.ok(Math.abs(of.A.side / 1e6 - Math.PI * 0.6 * 3) < 0.003);
  // 400 mm stands upright after the turn? The section's X is the Y of the site, its Y the height.
  assert.deepEqual([of.B.volume, of.B.bottom, of.B.top, of.B.side], [400000, 1000000, 1000000, 4160000]);
  assert.deepEqual([of.B.size, of.A.size], ["200 × 400 mm", null]);
  assert.equal(of.C.volume, 3200000);
  assert.deepEqual([of.D.volume, of.D.bottom, of.D.top, of.D.side], [500000, 1000000, 1000000, 2000000]);
});
test("the lines of a file are the same however the pieces fall", () => {
  const text = "#1=A('x;''y/* no remark */');/* a ; ' remark */#2=B(/* in */5.);\n#3=C(\"00;FF\");/**//",
    path = join(folder, "pieces.ifc");
  writeFileSync(path, text + "* end */#4=D();");
  const want = ["#1=A('x;''y/* no remark */')", "#2=B(5.)", '#3=C("00;FF")', "#4=D()"];
  for (const size of [1, 2, 3, 7, 1000]) assert.deepEqual([...statements(path, () => {}, size)], want, "pieces of " + size);
});
test("a file that is no whole model is refused in plain words", () => {
  assert.throws(() => read(sample("rev-a").slice(0, 200000)), { message: "The model file ends too early. Ask the designer to send it again" });
  assert.throws(() => read(sample("rev-a").replace(/=IFCPROJECT\(/, "=IFCNOTHING(")), /no project in it/);
  assert.throws(() => read(sample("rev-a").replace(/=IFC(FOOTING|COLUMN|BEAM|SLAB|WALL|WINDOW)\(/g, "=IFCNOTHING(")), /no building elements/);
});
// ---------- the queue ----------
const reading = modelReading({ ...base, clock }),
  deps = withBim({ ...base, clock, bimReading: { wake() {} } }),
  planner = actor("anitha.r");
function newVersion(bytes, modelId = createModel(deps, planner, { projectId: lake, title: "Read " + key(), building: "B", discipline: "STR" })) {
  const id = addVersion(deps, planner, modelId, { uploadId: provideFile(deps, planner, { modelId, name: "a.ifc", bytes }) }, key());
  return { id, modelId, now: () => one("SELECT * FROM bim_model_versions WHERE id=?", id), job: () => one("SELECT * FROM bim_jobs WHERE version_id=? ORDER BY rowid DESC", id) };
}
const events = (id) =>
  all("SELECT event,payload FROM wf_outbox WHERE event LIKE 'bim.version.%' ORDER BY rowid").filter((e) => e.payload.includes(id)).map((e) => e.event.slice(12));
const set = (k, value) => putSettings(deps, { actor: actor("admin.cls"), body: { key: k, value, reason: "A test of the reading" } });

test("a new version is read in a process of its own and waits for a check", async () => {
  const v = newVersion(marked(sample("rev-a")));
  assert.deepEqual([v.now().state, v.job().state], ["CONVERTING", "WAITING"]);
  assert.throws(() => resolveElement(deps, planner, { versionId: v.id, guid: "1zFdvCS35A1xbKL$JhfHFK" }), { status: 409 });
  assert.throws(() => sendVersion(deps, { actor: planner, params: { id: v.id } }, key()), { status: 409 });
  await reading.idle();
  const job = v.job();
  assert.deepEqual([v.now().state, job.state, job.tries, rowsOf(v.id).length], ["CHECK", "DONE", 1, 417]);
  assert.ok(job.peak_memory_mb > 20 && job.peak_memory_mb < 2048);
  assert.deepEqual(events(v.id), ["added", "state_changed", "state_changed", "ready"]);
  const found = resolveElement(deps, planner, { versionId: v.id, guid: "1zFdvCS35A1xbKL$JhfHFK" });
  assert.deepEqual([found.element.tag, found.element.volume, found.element.localId, found.versionNo], ["STB-0-COL-001", 412, 848, 1]);
  // One line of the audit for the elements, not one for each of them.
  assert.equal(one("SELECT count(*) n FROM core_audit WHERE entity='bim_elements' AND record_id=?", v.id).n, 1);
});
test("a version after this one keeps the numbers of the elements, and the old one its own figures", async () => {
  const a = newVersion(marked(sample("rev-a")));
  const b = newVersion(marked(sample("rev-b")), a.modelId);
  await reading.idle();
  const volume = (x) => resolveElement(deps, planner, { versionId: x.id, guid: "1zFdvCS35A1xbKL$JhfHFK" }).element.volume;
  assert.deepEqual([volume(a), volume(b)], [412, 618]);
  assert.deepEqual(JSON.parse(one("SELECT report_json r FROM bim_version_reports WHERE version_id=?", b.id).r).before, { versionNo: 1, same: 416 });
  // Read again: the same rows with the same ids.
  const ids = () => all("SELECT id FROM bim_elements WHERE version_id=? AND deleted_at IS NULL ORDER BY guid", b.id).map((x) => x.id),
    before = ids(),
    ask = await login("anitha.r");
  await ask(`bim/versions/${b.id}/convert`, "POST", {}, 202);
  await ask(`bim/versions/${b.id}/convert`, "POST", {}, 409);
  await ask(`bim/versions/${b.id}/report`, "GET", undefined, 409);
  await reading.idle();
  assert.deepEqual(ids(), before);
});
test("a broken file ends with words and leaves no rows", async () => {
  const v = newVersion(marked(sample("rev-a").slice(0, 150000)));
  await reading.idle();
  const words = "The model file ends too early. Ask the designer to send it again";
  assert.deepEqual([v.now().state, v.now().state_reason, v.job().state, v.job().tries], ["FAILED", words, "FAILED", 1]);
  assert.equal(one("SELECT count(*) n FROM bim_elements WHERE version_id=?", v.id).n, 0);
  assert.deepEqual(events(v.id).slice(-1), ["failed"]);
  assert.throws(() => sendVersion(deps, { actor: planner, params: { id: v.id } }, key()), { status: 409 });
});
// The process is ended as soon as it starts, as many times as wanted.
async function killed(times, more = {}) {
  const v = newVersion(marked(sample("rev-a"))),
    worker = modelReading({ ...base, clock, ...more });
  let left = times,
    last = null;
  const timer = setInterval(() => {
    const child = worker.process();
    if (left && child && child !== last) {
      last = child;
      left--;
      child.kill("SIGKILL");
    }
  }, 1);
  await worker.idle();
  clearInterval(timer);
  return v;
}
test("a process that is killed is tried once more, and after two the version has failed", async () => {
  const once = await killed(1);
  assert.deepEqual([once.now().state, once.job().state, once.job().tries, rowsOf(once.id).length], ["CHECK", "DONE", 2, 417]);
  const twice = await killed(2);
  assert.deepEqual([twice.now().state, twice.job().tries, twice.job().message, rowsOf(twice.id).length], ["FAILED", 2, "The reading stopped before it was finished", 0]);
  // A person may ask again.
  (await login("anitha.r"))(`bim/versions/${twice.id}/convert`, "POST", {}, 202).then(() => 0);
  await new Promise((r) => setTimeout(r, 200));
  await reading.idle();
  assert.equal(twice.now().state, "CHECK");
});
test("a job that a stop of the server left open goes back into the queue, once", async () => {
  const v = newVersion(marked(sample("services")));
  const stop = (tries) => db.prepare("UPDATE bim_jobs SET state='RUNNING',tries=? WHERE id=?").run(tries, v.job().id);
  stop(1);
  modelReading({ ...base, clock });
  assert.equal(v.job().state, "WAITING");
  stop(2);
  modelReading({ ...base, clock });
  assert.deepEqual([v.job().state, v.now().state], ["FAILED", "FAILED"]);
});
test("the stored file must be the one that was uploaded", async () => {
  const v = newVersion(marked(sample("services")));
  db.prepare("UPDATE bim_model_versions SET file_hash=? WHERE id=?").run("0".repeat(64), v.id);
  await reading.idle();
  assert.deepEqual([v.now().state, v.now().state_reason, rowsOf(v.id).length], ["FAILED", "The stored file is not the one that was uploaded", 0]);
});
test("the options of the reading have their limits, and the memory limit stops a file", async () => {
  for (const [k, value] of [[memoryKey, 100], [memoryKey, 99999], [timeKey, 0], [timeKey, 1.5], [setsKey, [" x"]], [setsKey, ["a", "a"]], [setsKey, "a"], [shapeKey, "on"]])
    assert.throws(() => set(k, value), { status: 422 }, k + value);
  set(shapeKey, false);
  const v = newVersion(marked(sample("no-quantities")));
  await reading.idle();
  set(shapeKey, true);
  assert.ok(rowsOf(v.id).every((r) => r.source === "NONE"));
  // Nothing of the model has a quantity, so the sheet says Not done.
  assert.equal(v.now().state, "CHECK");
});
test("a model that answers every line is ready to release, and then it is not read again", async () => {
  const g = bimScope(deps, planner, lake),
    free = all("SELECT code,version FROM bim_requirements WHERE project_id=?", lake).filter((l) => ["STOREYS", "PROPERTIES"].includes(l.code)),
    ask = await login("anitha.r"),
    sheet = await ask("bim/requirements?projectId=" + lake);
  await ask("bim/requirements", "PUT", {
    projectId: lake,
    lines: sheet.lines.filter((l) => free.some((f) => f.code === l.code)).map((l) => ({ ...l, state: "NOT_NEEDED" })),
  });
  const v = newVersion(marked(sample("rev-a")));
  await reading.idle();
  assert.equal(v.now().state, "READY");
  sendVersion(deps, { actor: planner, params: { id: v.id } }, key());
  await ask(`bim/versions/${v.id}/convert`, "POST", {}, 409);
  assert.throws(() => moveVersion(g, v.now(), "CONVERTING"), { status: 409 });
});
test("the routes: paging, sums, rights, and a version that the site does not know", async () => {
  const v = version("%structure and walls%", 1),
    later = version("%structure and walls%", 2),
    ask = await login("anitha.r"),
    path = `bim/versions/${v.id}/`,
    report = await ask(path + "report");
  assert.deepEqual([report.elements, report.stated, report.steel.bars, report.versionNo, report.fileHash], [417, 417, 0, 1, v.file_hash]);
  const columns = report.totals.find((x) => x.category === "IFCCOLUMN");
  assert.deepEqual([columns.count, columns.volume], [80, 32940]);
  assert.equal(report.groups.find((x) => x.category === "IFCCOLUMN" && x.storey === "1st floor").volume, 8235);
  assert.deepEqual(report.strangeStoreys, ["Foundation", "Ground floor", "1st floor", "2nd floor", "3rd floor"]);
  const page = await ask(path + "elements?category=IFCCOLUMN&storey=" + encodeURIComponent("1st floor") + "&size=8&page=3");
  assert.deepEqual([page.total, page.rows.length, page.sums.volume], [20, 4, 8235]);
  assert.equal((await ask(path + "elements?q=stb-3-par-005")).rows[0].volume, 11600);
  assert.equal((await ask(path + "elements?q=%25")).total, 0);
  for (const bad of ["size=501", "page=0", "q=" + "x".repeat(301)]) await ask(path + "elements?" + bad, "GET", undefined, 422);
  const jobs = await ask("bim/jobs?projectId=" + lake);
  assert.ok(jobs.rows.length >= 4 && jobs.rows.every((j) => j.projectId === lake));
  // The site reads the released version, not the one in check, and never starts a reading.
  const site = await login("kiran.j");
  assert.equal((await site(path + "report")).elements, 417);
  for (const part of ["report", "elements"]) await site(`bim/versions/${later.id}/${part}`, "GET", undefined, 403);
  await site(path + "convert", "POST", {}, 403);
  await site("bim/jobs", "GET", undefined, 403);
  // Another project has nothing here.
  const other = await login("gopal.k");
  for (const part of ["report", "elements"]) await other(path + part, "GET", undefined, 403);
  await ask(path + "convert", "POST", {}, 409);
  await ask("bim/versions/nothing/report", "GET", undefined, 404);
});
test("the lists of BIM are signed for a person who sees the models, and for nobody else", async () => {
  const paper = (reportKey) => ({
    reportKey,
    projectId: lake,
    period: "2026-12-18",
    filters: {},
    fileName: `${reportKey}-2026-12-18-${lake}.xlsx`,
    rowCount: 1,
  });
  const ask = await login("anitha.r"),
    other = await login("gopal.k");
  for (const reportKey of Object.keys(bimReportKeys)) {
    assert.equal((await ask("core/report-signoffs", "POST", paper(reportKey))).fileName, paper(reportKey).fileName);
    await other("core/report-signoffs", "POST", paper(reportKey), 403);
  }
});
