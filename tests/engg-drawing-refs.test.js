import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { approveRevision } from "./helpers/issueDrawing.js";
import { seedBills } from "../seeds/demo/subBills.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import {
  attachDrawingRefs,
  checkDrawingRefs,
  defaultDrawingRefs,
  drawingRefsBlock,
  registerDrawingUseSource,
  removedRefs,
} from "../src/server/modules/engg/drawingRefs.js";
import { store } from "../src/server/modules/updates/store.js";
import { on } from "../src/server/platform/events/index.js";
const today = "2026-12-18T06:30:00Z",
  lake = "LVR-A",
  bridge = "NH44-B",
  slab = "LVR-A.04.002",
  concrete = "LVR-A.03.004",
  piles = "NH44-B.03.002",
  piers = "NH44-B.04.001";
const deps = withEngg({ ...base, clock }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args).map(Object.values),
  key = () => crypto.randomUUID(),
  rev = (number, revision) =>
    one(
      "SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no=? AND r.revision=?",
      number,
      revision,
    ),
  ref = (number, revision) => {
    const r = rev(number, revision);
    return { drawingId: r.drawing_id, revisionId: r.id };
  },
  names = (list) => list.map((x) => x.drawingNo + " " + x.revision),
  option = (project, name, value) => {
    const old = one("SELECT * FROM engg_options WHERE key=? AND project_id=? AND deleted_at IS NULL", name, project);
    s.save("engg_options", { key: name, project_id: project, value: JSON.stringify(value), reason: "Test" }, old);
  };
const issue = (number, revision) => approveRevision(deps, number, revision)();
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const pick = (who, query, status) =>
  as(who).then((call) => call("engg/drawing-refs?" + new URLSearchParams({ projectId: lake, ...query }), "GET", undefined, status));
test.before(() => {
  advance(Date.parse(today) - clock());
  seedBills({ db, config: base.config });
});

test("the picker offers the released drawings of the project, best match first", async () => {
  const { rows, page } = await pick("kiran.j", { wbs: slab });
  assert.deepEqual(names(rows), [
    "LVR-STR-TB-112 C",
    "LVR-STR-TB-208 B",
    "LVR-MEP-TB-610 B",
    "LVR-STR-CH-101 0",
    "LVR-STR-TB-305 B",
  ]);
  assert.equal(page.total, 5);
  assert.deepEqual(rows.map((r) => r.from?.kind ?? null), ["WBS", "WBS", null, null, null]);
  assert.deepEqual(rows[0], {
    ...ref("LVR-STR-TB-112", "C"),
    drawingNo: "LVR-STR-TB-112",
    revision: "C",
    title: "Tower B typical floor slab reinforcement, levels 11 to 14",
    discipline: "STR",
    issuedAt: rev("LVR-STR-TB-112", "C").issued_at,
    fileUrl: "/api/v1/engg/drawing-refs/" + rev("LVR-STR-TB-112", "C").id + "/file",
    statusWord: "In use",
    from: { kind: "WBS", code: slab },
  });
  // After the WBS code the activity counts, then the place.
  const first = async (query) => names((await pick("kiran.j", query)).rows)[0];
  assert.equal(await first({ wbs: slab, activityId: slab + "-TB-S12" }), "LVR-STR-TB-112 C");
  assert.equal(await first({ wbs: slab, locationId: "Tower B · columns, Level 12" }), "LVR-STR-TB-208 B");
  assert.equal(await first({ locationId: "Lift shaft core walls" }), "LVR-STR-TB-305 B");
  // An activity brings its WBS code.
  assert.deepEqual(names((await pick("kiran.j", { activityId: slab + "-TB-S12" })).rows).slice(0, 2), ["LVR-STR-TB-112 C", "LVR-STR-TB-208 B"]);
  // The search looks in the number and the title.
  assert.deepEqual(names((await pick("kiran.j", { q: "lift core" })).rows), ["LVR-STR-TB-305 B"]);
  assert.deepEqual(names((await pick("kiran.j", { q: "tb-401" })).rows), []);
  const second = await pick("kiran.j", { wbs: slab, size: 2, page: 2 });
  assert.deepEqual([names(second.rows), second.page], [["LVR-MEP-TB-610 B", "LVR-STR-CH-101 0"], { page: 2, size: 2, total: 5 }]);
  await pick("kiran.j", { wbs: "LVR-A.99" }, 422);
  await pick("kiran.j", { activityId: "nothing" }, 422);
  await pick("kiran.j", { size: 5000 }, 422);
});
test("who may not see the drawings, or not this project, gets 403", async () => {
  await pick("naveen.k", {}, 403);
  await pick("gopal.k", {}, 403);
  await pick("kiran.j", { projectId: "all" }, 422);
  const kiran = await as("kiran.j"),
    gopal = await as("gopal.k"),
    file = "engg/drawing-refs/" + rev("LVR-STR-TB-112", "C").id + "/file";
  await gopal("engg/drawing-refs/defaults?projectId=LVR-A&wbs=" + slab, "GET", undefined, 403);
  assert.equal((await kiran(file)).subarray(0, 5).toString(), "%PDF-");
  await gopal(file, "GET", undefined, 403);
  await kiran("engg/drawing-refs/" + rev("LVR-STR-TB-305", "C").id + "/file", "GET", undefined, 404);
  // The state answers only for what the person may see.
  const states = (who) =>
    who("engg/drawing-refs/state?revisions=" + [rev("LVR-STR-TB-112", "B"), rev("LVR-STR-TB-305", "C")].map((r) => r.id).join());
  const [old, ...rest] = await states(kiran);
  assert.deepEqual(rest, []);
  assert.deepEqual(
    [old.drawingNo, old.revision, old.statusWord, old.supersededBy, old.inForce, old.inForceId, old.supersededAt.slice(0, 10)],
    ["LVR-STR-TB-112", "B", "Superseded", "C", "C", rev("LVR-STR-TB-112", "C").id, "2026-12-02"],
  );
  assert.deepEqual(await states(gopal), []);
  assert.equal((await states(await as("swathi.k"))).length, 2);
  // Neither the log nor the record behind it is for everybody.
  await kiran("engg/uses?projectId=LVR-A", "GET", undefined, 403);
  await kiran("engg/uses/by-source?projectId=LVR-A&module=ctr&docType=CTR_JMS&docId=x", "GET", undefined, 403);
  await (await as("ramesh.p"))("engg/uses?projectId=NH44-B", "GET", undefined, 403);
  await gopal("engg/uses/where?drawingId=" + rev("LVR-STR-TB-112", "C").drawing_id, "GET", undefined, 403);
});
test("a revision is offered only after the release of the Project Manager, and only for its work", async () => {
  const offered = async () => names((await pick("ramesh.p", { q: "TB-305" })).rows);
  const release = approveRevision(deps, "LVR-STR-TB-305", "C");
  assert.deepEqual(await offered(), ["LVR-STR-TB-305 B"]);
  release();
  assert.deepEqual(await offered(), ["LVR-STR-TB-305 C"]);
  // NH44-STR-PC-08 is released for the piles, not for the pier shafts.
  const cap = async (wbs) => names((await pick("gopal.k", { projectId: bridge, wbs, q: "PC-08" })).rows);
  assert.deepEqual([await cap(piles), await cap(piers)], [["NH44-STR-PC-08 1"], []]);
  const check = (wbsCode) =>
    checkDrawingRefs({
      deps,
      actor: actor("gopal.k"),
      projectId: bridge,
      refs: [ref("NH44-STR-PC-08", "1")],
      wbsCode,
      source: { module: "site", docType: "TEST" },
    });
  assert.equal(check(piles)[0].drawingNo, "NH44-STR-PC-08");
  assert.throws(() => check(piers), /NH44-STR-PC-08 Rev 1 is not released for NH44-B\.04\.001/);
});
test("a piece of work gets its own drawings, not those made for other places", () => {
  const defaults = (projectId, work) => names(defaultDrawingRefs({ deps, actor: actor("kiran.j"), projectId, ...work }));
  assert.deepEqual(defaults(lake, { wbsCode: slab }), ["LVR-STR-TB-112 C", "LVR-STR-TB-208 B"]);
  // The slab, not the columns.
  assert.deepEqual(
    defaults(lake, { wbsCode: slab, activityId: slab + "-TB-S12", locationId: "Tower B · Slab 12" }),
    ["LVR-STR-TB-112 C"],
  );
  // Nothing names this slab: every drawing of the WBS code is better than none.
  assert.deepEqual(defaults(lake, { wbsCode: concrete, locationId: "Slab 20", activityId: slab + "-TB-S12" }), ["LVR-STR-TB-112 C"]);
  // The piles, not the cap of another pile.
  assert.deepEqual(defaults(bridge, { wbsCode: piles, activityId: piles + "-PILE-P7" }), ["NH44-STR-PL-03 1"]);
  assert.deepEqual(defaults(bridge, {}), []);
  assert.deepEqual(defaults(bridge, { wbsCode: "NH44-B.05.003" }), []);
});
test("the drawings come on create, and one goes only with a reason", () => {
  const source = { module: "site", docType: "TEST", docId: "work-1", docNo: "WI-1" },
    attach = (more, part) =>
      names(
        attachDrawingRefs({
          deps,
          actor: actor("kiran.j"),
          projectId: lake,
          work: { wbsCode: slab },
          source: { ...source, part },
          ...more,
        }),
      ),
    both = ["LVR-STR-TB-112 C", "LVR-STR-TB-208 B"],
    columns = ref("LVR-STR-TB-208", "B").drawingId,
    left = () => removedRefs({ deps, actor: actor("kiran.j"), source });
  assert.deepEqual(attach({}), both);
  // Left out without a word, the drawing of the work comes back.
  assert.deepEqual(attach({ refs: [ref("LVR-STR-TB-112", "C")] }), both);
  assert.throws(
    () => attach({ refs: [ref("LVR-STR-TB-112", "C")], removed: [{ drawingId: columns, reason: " no " }] }),
    { status: 422, message: "Give a reason for removing LVR-STR-TB-208" },
  );
  assert.throws(() => attach({ removed: [{ drawingId: ref("NH44-STR-PL-03", "1").drawingId, reason: "Other project" }] }), { status: 422 });
  assert.deepEqual(attach({ removed: [{ drawingId: columns, reason: "Only the slab is measured" }] }), both.slice(0, 1));
  // It stays away on the next save, for this record and this line only.
  assert.deepEqual(attach({}), both.slice(0, 1));
  assert.deepEqual(attach({}, "line-2"), both);
  assert.deepEqual(left(), [{ drawingId: columns, reason: "Only the slab is measured" }]);
  // Picked again, it is back.
  assert.deepEqual(attach({ refs: [ref("LVR-STR-TB-208", "B")] }), ["LVR-STR-TB-208 B", "LVR-STR-TB-112 C"]);
  assert.deepEqual(left(), []);
  // The same drawing twice is one reference, and a record has one line for each revision.
  assert.deepEqual(attach({ refs: [ref("LVR-STR-TB-112", "C"), ref("LVR-STR-TB-112", "C")] }), both);
  assert.deepEqual(
    all("SELECT drawing_no,revision,result,source_no FROM engg_drawing_uses WHERE source_id='work-1' ORDER BY 1"),
    [
      ["LVR-STR-TB-112", "C", "OK", "WI-1"],
      ["LVR-STR-TB-208", "B", "OK", "WI-1"],
    ],
  );
  assert.equal(one("SELECT count(*) n FROM core_audit WHERE entity='engg_ref_removals'").n > 0, true);
});
test("every reason to refuse is in the words and in the log", () => {
  s.save("engg_drawing_revisions", { state: "WITHDRAWN", withdrawn_at: "2026-12-10T06:30:00Z" }, rev("LVR-STR-CH-101", "0"));
  const source = { module: "site", docType: "REFUSED", docId: "refused-1" },
    ask = (who, r, projectId = lake) => {
      try {
        checkDrawingRefs({ deps, actor: actor(who), projectId, refs: [r], source });
      } catch (e) {
        e.afterRollback();
        return [e.status, e.fieldErrors["drawingRefs.0"]];
      }
    };
  assert.deepEqual(ask("kiran.j", ref("LVR-STR-TB-112", "B")), [422, "LVR-STR-TB-112 Rev B is superseded by Rev C (2 Dec 2026)"]);
  assert.deepEqual(ask("kiran.j", ref("LVR-ARC-TB-401", "A")), [422, "LVR-ARC-TB-401 Rev A is not issued for construction"]);
  assert.deepEqual(ask("kiran.j", ref("LVR-STR-CH-101", "0")), [422, "LVR-STR-CH-101 Rev 0 was withdrawn on 10 Dec 2026"]);
  assert.deepEqual(ask("arvind.s", ref("LVR-STR-TB-112", "C"), bridge), [422, "LVR-STR-TB-112 Rev C is a drawing of another project"]);
  approveRevision(deps, "LVR-MEP-TB-610", "C");
  assert.deepEqual(ask("kiran.j", ref("LVR-MEP-TB-610", "C")), [422, "LVR-MEP-TB-610 Rev C is not released to the site"]);
  assert.deepEqual(
    all("SELECT reason,result FROM engg_drawing_uses WHERE source_id='refused-1' ORDER BY rowid"),
    ["SUPERSEDED", "NOT_IFC", "WITHDRAWN", "OTHER_PROJECT", "NOT_ISSUED"].map((x) => [x, "REFUSED"]),
  );
  // Switched off, the record is saved with a warning and the log says why.
  option(lake, "engg.opt.block_superseded", false);
  const [kept] = checkDrawingRefs({ deps, actor: actor("kiran.j"), projectId: lake, refs: [ref("LVR-STR-TB-112", "B")], source });
  assert.match(kept.warning, /superseded by Rev C/);
  assert.deepEqual(all("SELECT result,reason FROM engg_drawing_uses WHERE source_id='refused-1' ORDER BY rowid DESC LIMIT 1"), [["OK", "SUPERSEDED"]]);
  option(lake, "engg.opt.block_superseded", true);
});
const sheetBody = (list, order, item, more = {}) => ({
  projectId: list.project,
  workOrderId: order.id,
  revision: order.revision,
  book: "MB-LVR-84",
  location: list.sites[0] + " · Tower B · Slab 13",
  from: "2026-12-18",
  to: "2026-12-18",
  lines: [
    {
      itemId: item.id,
      activityId: item.activities.find((a) => a.code.endsWith("S12"))?.id ?? item.activities[0].id,
      rows: [{ number: 1, description: "Slab", length: 2, breadth: 2, depth: 0.5 }],
      ...more,
    },
  ],
});
const words = (paper) => paper.pages.flatMap((p) => p.ops.filter((o) => o.t === "text").map((o) => o.s)).join("\n");
const codes = (paper) => paper.pages.flatMap((p) => p.ops.filter((o) => o.t === "qr" && o.name.startsWith("drawing"))).length;
test("the measurement sheets of the demo name their drawings, on the page and on every paper", async () => {
  assert.deepEqual(
    all(
      "SELECT m.reference,m.drawing,group_concat(DISTINCT json_extract(x.value,'$.drawingNo')||' '||json_extract(x.value,'$.revision')) FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id,json_each(l.drawing_refs_json) x WHERE l.deleted_at IS NULL GROUP BY 1 ORDER BY 1",
    ).slice(0, 3),
    [
      ["JMS-0001", "LVR-STR-TB-112 Rev C", "LVR-STR-TB-112 C"],
      ["JMS-0002", "NH44-STR-PL-03 Rev 1", "NH44-STR-PL-03 1"],
      ["JMS-0003", "NH44-STR-PL-03 Rev 1", "NH44-STR-PL-03 1"],
    ],
  );
  const pavan = await as("pavan.r"),
    m = await pavan("ctr/measurements/JMS-0001");
  assert.deepEqual(names(m.lines[0].drawingRefs), ["LVR-STR-TB-112 C"]);
  assert.deepEqual([m.lines[0].drawingRefs[0].statusWord, m.drawingText, m.lines[0].drawing_refs_json], ["In use", "LVR-STR-TB-112 Rev C", undefined]);
  const papers = [
    "ctr/measurements/JMS-0001/print?view=pages",
    "ctr/measurement-abstract?projectId=LVR-A&workOrderId=WOP-0001&format=pdf&view=pages",
    "ctr/sub-bills/SRA-0001/print?view=pages",
  ];
  for (const path of papers) {
    const paper = await pavan(path);
    assert.equal(paper.faults, 0, path);
    for (const text of ["Drawing references", "LVR-STR-TB-112", "Rev C", "In use", "2 Dec 2026"])
      assert.ok(words(paper).includes(text), path + " " + text);
    assert.equal(codes(paper), 1, path);
  }
  assert.equal((await pavan("ctr/measurements/JMS-0001/print")).subarray(0, 4).toString(), "%PDF");
  const sheet = await pavan("ctr/measurement-abstract?projectId=LVR-A&workOrderId=WOP-0001&format=xlsx");
  assert.ok(sheet.toString().includes("Drawing references"));
});
let mine;
test("a line of a sheet gets its drawings, and only a register drawing can be named", async () => {
  const kiran = await as("kiran.j"),
    list = await kiran("ctr/measurements?projectId=LVR-A&entry=1"),
    order = list.orders.find((o) => o.reference === "WOP-0001"),
    item = order.items.find((i) => i.kind === "dimensions"),
    root = "ctr/measurements",
    body = (more) => sheetBody(list, order, item, more);
  assert.equal(list.pickDrawings, true);
  // What is typed is not kept.
  const m = await kiran(root, "POST", { ...body(), drawing: "S13", drawingRevision: "C" }, 201);
  assert.deepEqual([names(m.lines[0].drawingRefs), m.drawing, m.drawing_revision], [["LVR-STR-TB-112 C"], "LVR-STR-TB-112 Rev C", null]);
  assert.deepEqual(m.lines[0].drawingsRemoved, []);
  const { drawingId } = ref("LVR-STR-TB-112", "C"),
    patch = (more, status) => kiran(root + "/" + m.id, "PATCH", { ...body(more), version: one("SELECT version FROM ctr_measurements WHERE id=?", m.id).version }, status);
  // The only drawing of the sheet cannot go: a sheet says from which drawing it was measured.
  await patch({ drawingRefs: [], drawingsRemoved: [{ drawingId, reason: "Not this slab" }] }, 422);
  const other = await patch({ drawingRefs: [ref("LVR-STR-TB-208", "B")], drawingsRemoved: [{ drawingId, reason: "Not this slab" }] });
  assert.deepEqual(names(other.lines[0].drawingRefs), ["LVR-STR-TB-208 B"]);
  assert.deepEqual(other.lines[0].drawingsRemoved, [{ drawingId, reason: "Not this slab" }]);
  const refused = await fetchError(() => patch({ drawingRefs: [ref("LVR-STR-TB-112", "B")] }, 200));
  assert.match(refused, /LVR-STR-TB-112 Rev B is superseded by Rev C \(2 Dec 2026\)/);
  // A sheet that was refused on its first save has no number to show.
  const count = one("SELECT count(*) n FROM ctr_measurements").n;
  await kiran(root, "POST", body({ drawingRefs: [ref("LVR-STR-TB-112", "B")] }), 422);
  assert.equal(one("SELECT count(*) n FROM ctr_measurements").n, count);
  assert.deepEqual(
    all("SELECT source_type,source_id,source_no,used_by FROM engg_drawing_uses WHERE source_module='ctr' AND result='REFUSED' AND source_id IS NULL"),
    [["CTR_JMS", null, null, "CLS:kiran.j"]],
  );
  // The refusal is in the log although nothing was saved.
  assert.deepEqual(
    all("SELECT source_type,source_no,revision,result FROM engg_drawing_uses WHERE source_id=? AND result='REFUSED'", m.id),
    [["CTR_JMS", m.reference, "B", "REFUSED"]],
  );
  assert.deepEqual(names((await kiran(root + "/" + m.id)).lines[0].drawingRefs), ["LVR-STR-TB-208 B"]);
  const back = await patch({ drawingRefs: [ref("LVR-STR-TB-112", "C")] });
  assert.deepEqual(names(back.lines[0].drawingRefs), ["LVR-STR-TB-112 C"]);
  mine = back;
});
async function fetchError(run) {
  try {
    await run();
  } catch (e) {
    return e.message;
  }
  return "";
}
test("a new revision marks the open records only, and tells the people", async () => {
  const seen = [],
    off = on("engg.drawing.use_superseded", (p) => void seen.push([p.sourceNo ?? p.sourceId, p.revision, p.byRevision])),
    closed = one("SELECT id FROM ctr_measurements WHERE reference='JMS-0001'").id,
    before = one("SELECT drawing_refs_json j FROM ctr_measurement_lines WHERE measurement_id=? LIMIT 1", closed).j;
  // A record of another module: open while its row says so.
  let open = true;
  registerDrawingUseSource("site", "TEST", () => open);
  // A sheet that waits for the Quantity Surveyor.
  const kiran = await as("kiran.j"),
    url = "ctr/measurements/" + mine.id;
  s.save("ctr_measurements", { state: "TO_CHECK", signed_at: today, signed_by: "Srinivas B" }, one("SELECT * FROM ctr_measurements WHERE id=?", mine.id));
  await kiran(url + "/sign", "POST", { submitForReview: true });
  issue("LVR-STR-TB-112", "D");
  off();
  // The work item of the demo is open too: its maker and its holder hear of it.
  assert.deepEqual(seen.toSorted(), [["WI-0101", "C", "D"], ["WI-1", "C", "D"], [mine.reference, "C", "D"]].toSorted());
  const work = one("SELECT * FROM site_work_items WHERE reference='WI-0101'");
  assert.deepEqual(
    all("SELECT user_id,title FROM ui_work_items WHERE id LIKE ? ORDER BY 1", "engg-use:site:SITE_WORK_ITEM:" + work.id + "%"),
    [...new Set([work.created_by, work.holder_id])].sort().map((who) => [who, "WI-0101: LVR-STR-TB-112 Rev C is superseded"]),
  );
  assert.equal(
    one("SELECT superseded_at v FROM engg_drawing_uses WHERE source_id=?", closed).v,
    null,
  );
  assert.equal(one("SELECT drawing_refs_json j FROM ctr_measurement_lines WHERE measurement_id=? LIMIT 1", closed).j, before);
  assert.deepEqual(
    all("SELECT u.login,w.title,w.detail,w.link FROM ui_work_items w JOIN iam_users u ON u.id=w.user_id WHERE w.id LIKE ? AND w.completed_at IS NULL ORDER BY 1", "engg-use:ctr:CTR_JMS:" + mine.id + "%"),
    ["kiran.j", "pavan.r"].map((who) => [
      who,
      mine.reference + ": LVR-STR-TB-112 Rev C is superseded",
      "Rev D is now in force. Check the work against Rev D.",
      "/ctr/measurements?id=" + mine.id + "&project=LVR-A",
    ]),
  );
  // The surveyor sees it on the line. The record itself says what it said.
  const [line] = (await (await as("pavan.r"))(url)).lines;
  assert.deepEqual(
    [line.drawingRefs[0].revision, line.drawingRefs[0].statusWord, line.drawingRefs[0].inForce],
    ["C", "Superseded", "D"],
  );
  // The paper of the closed sheet says what happened since.
  const paper = await (await as("pavan.r"))("ctr/measurements/JMS-0001/print?view=pages");
  assert.ok(words(paper).replaceAll("\n", " ").includes("superseded on 18 Dec 2026 by Rev D"));
  // Where the drawing is used: open records, by the revision they name.
  const where = async () =>
    (await (await as("ramesh.p"))("engg/uses/where?drawingId=" + rev("LVR-STR-TB-112", "D").drawing_id)).map((x) => [x.sourceNo, x.revision]);
  assert.deepEqual((await where()).sort(), [[mine.reference, "C"], ["WI-0101", "C"], ["WI-1", "C"]].sort());
  open = false;
  assert.deepEqual((await where()).sort(), [[mine.reference, "C"], ["WI-0101", "C"]].sort());
  // Sent back and saved with Rev D: nobody has to look any more.
  s.save("ctr_measurements", { state: "NOT_AGREED" }, one("SELECT * FROM ctr_measurements WHERE id=?", mine.id));
  const list = await kiran("ctr/measurements?projectId=LVR-A&entry=1"),
    order = list.orders.find((o) => o.reference === "WOP-0001"),
    item = order.items.find((i) => i.kind === "dimensions");
  const saved = await kiran(url, "PATCH", {
    ...sheetBody(list, order, item, { drawingRefs: [ref("LVR-STR-TB-112", "D")] }),
    version: one("SELECT version FROM ctr_measurements WHERE id=?", mine.id).version,
  });
  assert.deepEqual(names(saved.lines[0].drawingRefs), ["LVR-STR-TB-112 D"]);
  assert.equal(one("SELECT count(*) n FROM ui_work_items WHERE id LIKE ? AND completed_at IS NULL", "engg-use:ctr:%").n, 0);
});
test("with the marking switched off an open record is left alone", () => {
  option(lake, "engg.opt.reflag_on_new_revision", false);
  issue("LVR-STR-TB-112", "E");
  assert.equal(one("SELECT count(*) n FROM engg_drawing_uses WHERE revision='D' AND superseded_at IS NOT NULL").n, 0);
  option(lake, "engg.opt.reflag_on_new_revision", true);
});
test("the log: filters, one record, and Excel", async () => {
  const ramesh = await as("ramesh.p"),
    get = (query = "") => ramesh("engg/uses?projectId=LVR-A" + query),
    { rows } = await get("&result=REFUSED&to=2026-12-15");
  assert.deepEqual(
    rows.map((x) => [x.person, x.usedAt.slice(0, 10), x.drawingNo, x.revision, x.reason, x.words]),
    [["Raju B", "2026-12-15", "LVR-STR-TB-112", "B", "SUPERSEDED", "LVR-STR-TB-112 Rev B is superseded by Rev C (2 Dec 2026)"]],
  );
  const whole = await get();
  assert.equal(whole.page.total, whole.counts.total);
  assert.ok(whole.counts.refused >= 6 && whole.counts.superseded >= 2);
  const superseded = await get("&superseded=1");
  assert.equal(superseded.rows.length, whole.counts.superseded);
  const sheet = superseded.rows.find((x) => x.source === "ctr:CTR_JMS");
  assert.deepEqual([sheet.sourceName, sheet.sourceNo, sheet.inForce, sheet.link], ["Measurement sheet", mine.reference, "D", "/ctr/measurements?id=" + mine.id + "&project=LVR-A"]);
  // The page of the queries is not built, so its record has no link.
  assert.equal((await get("&source=engg:ENGG_TQ")).rows.every((x) => x.link === null || x.link.startsWith("/engg/rfis")), true);
  assert.equal((await get("&source=ctr")).rows.every((x) => x.source === "ctr:CTR_JMS"), true);
  assert.equal((await get("&drawingId=" + rev("LVR-STR-TB-208", "B").drawing_id)).rows.every((x) => x.drawingNo === "LVR-STR-TB-208"), true);
  assert.equal((await get("&size=2&page=2")).rows.length, 2);
  for (const bad of ["&result=MAYBE", "&from=yesterday", "&size=0"]) await ramesh("engg/uses?projectId=LVR-A" + bad, "GET", undefined, 422);
  const one = await ramesh("engg/uses/by-source?projectId=LVR-A&module=ctr&docType=CTR_JMS&docId=" + mine.id);
  assert.deepEqual([...new Set(one.map((x) => x.revision + " " + x.result))].sort(), ["B OK", "B REFUSED", "C OK", "D OK"]);
  await ramesh("engg/uses/by-source?projectId=LVR-A", "GET", undefined, 422);
  const book = await ramesh("engg/uses?projectId=LVR-A&format=xlsx");
  assert.ok(book.toString().includes("Raju B") && book.toString().includes("Refused"));
  // Everybody sees only the own projects.
  assert.deepEqual([...new Set((await (await as("venkat.s"))("engg/uses?projectId=all")).rows.map((x) => x.projectId))], [bridge]);
});
test("the file of the log leaves no row out without saying so", async () => {
  const { count } = one("SELECT count(*) AS count FROM engg_drawing_uses WHERE project_id=?", lake),
    row = one("SELECT * FROM engg_drawing_uses WHERE project_id=? LIMIT 1", lake),
    columns = Object.keys(row);
  db.prepare(
    `INSERT INTO engg_drawing_uses(${columns.join()}) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?) SELECT ${columns.map((c) => (c === "id" ? "'many-'||i" : c === "source_id" ? "'many-'||i" : "x." + c)).join()} FROM n JOIN engg_drawing_uses x ON x.id=?`,
  ).run(5001 - count, row.id);
  const ramesh = await as("ramesh.p");
  await ramesh("engg/uses?projectId=LVR-A&format=xlsx", "GET", undefined, 422);
  db.exec("DELETE FROM engg_drawing_uses WHERE id='many-1'");
  await ramesh("engg/uses?projectId=LVR-A&format=xlsx");
});
test("a missing file and an unknown revision are said, not guessed", async () => {
  const kiran = await as("kiran.j"),
    r = rev("LVR-STR-TB-208", "B");
  s.save("engg_drawing_revisions", { file_id: null }, r);
  assert.equal((await pick("kiran.j", { q: "TB-208" })).rows[0].fileUrl, null);
  await kiran("engg/drawing-refs/" + r.id + "/file", "GET", undefined, 404);
  const block = drawingRefsBlock({ deps, actor: actor("kiran.j"), projectId: lake, refs: [{ revisionId: "gone", drawingNo: "X-1", revision: "0", title: "Old" }] });
  assert.deepEqual([block.drawings[0].status, block.drawings[0].issued], ["Not usable", "—"]);
  assert.deepEqual(drawingRefsBlock({ deps, actor: actor("kiran.j"), projectId: lake, refs: [] }), { drawings: [], qrs: {} });
  assert.throws(
    () => checkDrawingRefs({ deps, actor: actor("kiran.j"), projectId: lake, refs: [{ revisionId: "typed by hand" }], source: { module: "site", docType: "TEST" } }),
    { status: 422, message: "Choose a drawing from the register" },
  );
});
test("without the picker a sheet keeps the drawing that is typed", async () => {
  const kiran = await as("kiran.j");
  db.prepare("UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.engg.p1804'").run();
  const list = await kiran("ctr/measurements?projectId=LVR-A&entry=1"),
    order = list.orders.find((o) => o.reference === "WOP-0001"),
    body = sheetBody(list, order, order.items.find((i) => i.kind === "dimensions"));
  assert.equal(list.pickDrawings, false);
  await kiran("ctr/measurements", "POST", body, 422);
  const m = await kiran("ctr/measurements", "POST", { ...body, drawing: "S13", drawingRevision: "C" }, 201);
  assert.deepEqual([m.drawingText, m.lines[0].drawingRefs], ["S13 · C", []]);
  await pick("kiran.j", {}, 404);
});
test("the task of a later revision is for the day in India, also after midnight", () => {
  const maker = actor("kiran.j"),
    hours = 13 * 3600000;
  registerDrawingUseSource("site", "NIGHT", () => ({ makerId: maker.userId }));
  checkDrawingRefs({ deps, actor: maker, projectId: lake, refs: [ref("LVR-STR-TB-208", "B")], source: { module: "site", docType: "NIGHT", docId: "N-1", docNo: "N-1" } });
  // 19 Dec 2026, 01:00 in India, is still 18 Dec in UTC.
  advance(Date.parse("2026-12-18T06:30:00Z") + hours - clock());
  issue("LVR-STR-TB-208", "C");
  assert.deepEqual(all("SELECT DISTINCT due FROM ui_work_items WHERE id LIKE 'engg-use:site:NIGHT:N-1:%'"), [["2026-12-19"]]);
});
