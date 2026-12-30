import { dropConcrete } from "../src/server/modules/rmc/siteRequests.js";
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { decide } from "./helpers/receipts.js";
import { seedSiteRequestRows } from "../seeds/demo/siteRequests.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withEngg } from "../src/server/modules/engg/index.js";
import { addElements } from "../src/server/modules/engg/elements.js";
import { withInv } from "../src/server/modules/inv/index.js";
import { createIssue } from "../src/server/modules/inv/issues.js";
import { createReturn } from "../src/server/modules/inv/returns.js";
import { allocate, cancelRequisition, createRequisition } from "../src/server/modules/inv/requisitions.js";
import { withPlant } from "../src/server/modules/plant/index.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { dropClearance } from "../src/server/modules/qa/clearance.js";
import { coverLine, materialUse, registerConcreteDesk } from "../src/server/modules/site/coverage.js";
import { withSite } from "../src/server/modules/site/index.js";
import { registerClearanceSource } from "../src/server/modules/site/needs.js";
import { saveQuantities, sendQuantities } from "../src/server/modules/site/quantities.js";
import { store } from "../src/server/modules/updates/store.js";
import { reqType } from "../src/shared/stores.js";
import { quantityType } from "../src/shared/siteDesk.js";
const deps = withSite(withEngg(withBudget(withProc(withInv(withPlant({ ...base, clock })))))),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  at = (time) => advance(Date.parse(time) - clock()),
  item = (reference) => one("SELECT * FROM site_work_items WHERE reference=?", reference),
  itemId = (name, project = "LVR-A") => one("SELECT id FROM mdm_items WHERE project_id=? AND name=?", project, name).id,
  storeId = (code) => one("SELECT id FROM inv_stores WHERE code=?", code).id,
  req = (reference) => one("SELECT * FROM inv_requisitions WHERE reference=?", reference),
  lake = "LVR-A",
  bridge = "NH44-B",
  tmt = "TMT Fe550D · Reinforcement",
  slabs = "LVR-A.04.002";
const people = new Map();
async function as(name) {
  if (!people.has(name)) {
    if (people.size && people.size % 4 === 0) advance(61000);
    people.set(name, await login(name));
  }
  return people.get(name);
}
const copy = (table, row, change) => {
  const x = { ...row, ...change };
  db.prepare(`INSERT INTO ${table}(${Object.keys(x).join()}) VALUES (${Object.keys(x).map(() => "?").join()})`).run(...Object.values(x));
  return x.id;
};
const photo = (login) => {
  const old = one("SELECT f.* FROM core_files f JOIN core_file_meta m ON m.file_id=f.id AND m.purpose='PROGRESS' WHERE f.mime LIKE 'image/%' LIMIT 1"),
    meta = one("SELECT * FROM core_file_meta WHERE file_id=?", old.id),
    id = copy("core_files", old, { id: key(), request_key: key(), created_by: "CLS:" + login, project_id: lake });
  copy("core_file_meta", meta, { ...("id" in meta && { id: key() }), file_id: id, entity_type: null, entity_id: null });
  return id;
};
// One form, and one press of Send, of the page.
const form = async (name, id, more = "", status = 200) => (await as(name))("site/desk/" + id + "/requisition" + more, "GET", undefined, status);
const send = async (name, id, body, status = 201, k = key()) =>
  (await as(name))("site/desk/" + id + "/requisition", "POST", { storeId: storeId("LVR-YD"), needBy: "2026-12-20", ...body }, status, k);
const detail = async (name, id) => (await as(name))("site/desk/" + id);
const actions = (id) => all("SELECT action FROM site_work_item_events WHERE item_id=? ORDER BY sequence", id).map((r) => r.action);
const agree = (id, ...logins) => logins.forEach((l) => decide(deps, l, reqType, id));
const keep = (id, quantityMilli) => {
  const lines = all("SELECT id,quantity_milli FROM inv_requisition_lines WHERE requisition_id=? ORDER BY position", id);
  return allocate(deps, actor("naresh.p"), id, { lines: lines.map((l) => ({ lineId: l.id, quantityMilli: quantityMilli ?? l.quantity_milli })) });
};
const issue = (id, quantityMilli) => {
  const lines = all("SELECT id,quantity_milli FROM inv_requisition_lines WHERE requisition_id=? ORDER BY position", id);
  return createIssue(deps, actor("naresh.p"), { kind: "WBS", storeId: storeId("LVR-YD"), lines: lines.map((l) => ({ requisitionLineId: l.id, quantityMilli: quantityMilli ?? l.quantity_milli })) }, key());
};
test.before(() => at("2026-12-18T06:30:00Z"));

test("the demo of 18 Dec 2026: Stores decides, the desk follows", async () => {
  assert.ok(seedSiteRequestRows(db, base.config) > 0);
  assert.equal(seedSiteRequestRows(db, base.config), 0);
  assert.throws(() => seedSiteRequestRows(db, { ...base.config, demo: false }), /disabled/);
  const d = await detail("raju.b", item("WI-0103").id),
    [blocks] = d.requests;
  assert.deepEqual(
    [blocks.reference, blocks.raisedBy, blocks.stand, blocks.word, blocks.amountPaise, blocks.purpose],
    ["SRQ-0021", "Raju B", "TO_ISSUE", "Issue waits", 3850000, "WI-0103 cover blocks and binding wire"],
  );
  assert.deepEqual(
    blocks.steps.map((x) => [x.key, x.done, x.by, x.at, x.word]),
    [
      ["RAISED", true, "Raju B", "2026-12-17T05:50:00.000Z", null],
      ["APPROVED", true, null, "2026-12-17T05:50:00.000Z", "Approval not needed"],
      ["ALLOCATED", true, "Naresh P", "2026-12-17T09:30:00.000Z", null],
      ["ISSUED", false, null, null, null],
      ["RECEIVED", false, null, null, null],
    ],
  );
  assert.deepEqual(blocks.lines.map((l) => [l.item, l.wbsCode, l.quantityMilli, l.gateWords.startsWith("Within budget")]), [
    ["Cover blocks 40 mm", slabs, 3000000, true],
    ["Binding wire 18 SWG", slabs, 250000, true],
  ]);
  // The bridge has no plan of the month: its Project Manager is asked.
  const [cap] = (await detail("mahender.g", item("WI-0203").id)).requests;
  assert.deepEqual([cap.reference, cap.stand, cap.waitingWith, cap.amountPaise, cap.raisedBy], ["SRQ-0022", "WAITING", ["Venkat S"], 2740000, "Mahender G"]);
  assert.deepEqual(cap.steps.map((x) => x.done), [true, false, false, false, false]);
  // The steel of slab 14: 7.500 MT done on three days, the norm and 3 % of loss.
  const slab = await detail("raju.b", item("WI-0101").id);
  assert.deepEqual(
    slab.material.map((m) => [m.item, m.usedMilli, m.doneMilli, m.allowedMilli, m.word, m.overMilli]),
    [[tmt, 7700, 7500, 7725, "Within", 0]],
  );
  assert.deepEqual([slab.requests[0].reference, slab.requests[0].stand, slab.requests[0].slips[0].reference, slab.requests[0].slips[0].photos.length], ["SRQ-0013", "RECEIVED", "ISS-0067", 1]);
  assert.deepEqual(slab.requests[0].steps.map((x) => x.by), ["Raju B", "Ramesh P", "Naresh P", "Naresh P", "Raju B"]);
  // The photo of the receipt is no proof of the work.
  assert.equal(all("SELECT 1 FROM site_work_item_events WHERE action LIKE 'material%' AND (proof IS NOT NULL OR photo_ids_json<>'[]')").length, 0);
});
test("the list of the desk: the step, the item, and only the own projects", async () => {
  const raju = await as("raju.b"),
    list = await raju("site/requisitions?projectId=" + lake);
  assert.deepEqual([list.rows.map((r) => [r.reference, r.item.reference]), list.counts, list.total], [[["SRQ-0021", "WI-0103"]], { TO_ISSUE: 1, RECEIVED: 1 }, 1]);
  assert.deepEqual((await raju("site/requisitions?projectId=" + lake + "&state=all")).rows.map((r) => r.reference), ["SRQ-0021", "SRQ-0013"]);
  assert.deepEqual((await raju("site/requisitions?state=RECEIVED")).rows.map((r) => r.reference), ["SRQ-0013"]);
  await raju("site/requisitions?state=nonsense", "GET", undefined, 422);
  await raju("site/requisitions?projectId=" + bridge, "GET", undefined, 403);
  await (await as("mounika.s"))("site/requisitions", "GET", undefined, 403);
  assert.deepEqual((await (await as("mahender.g"))("site/requisitions")).rows.map((r) => r.reference), ["SRQ-0022"]);
  // The tab counts them with the work that is a request.
  assert.equal((await raju("site/desk?projectId=" + lake)).counts.requests, 1);
  // A Construction Manager follows the steps and has no right to the values of Stores.
  const cm = await (await as("ramya.d"))("site/requisitions?projectId=" + lake);
  assert.deepEqual([cm.rows[0].reference, cm.rows[0].amountPaise, cm.rows[0].link], ["SRQ-0021", null, null]);
});
test("the norm of the activity fills the line, a person changes it, Stores makes it once", async () => {
  const slab = item("WI-0101"),
    f = await form("raju.b", slab.id);
  assert.deepEqual([f.purpose, f.needBy, f.lines, f.concrete.rows], ["WI-0101 Slab 14 Tower B: TMT fixing, grid A to F", "2026-12-18", [], []]);
  // 2.540 less 2.500 MT, 1.000 MT of bars for a MT of work.
  assert.deepEqual(f.norms.map((n) => [n.item, n.wbsCode, n.unit, n.leftMilli, n.quantityMilli, n.reason]), [[tmt, slabs, "MT", 40, 40, null]]);
  assert.deepEqual([f.norms[0].gate.words, f.norms[0].gate.inPlan, f.norms[0].gate.freeMilli >= 0], ["Within budget · Rev 0", false, true]);
  const line = { wbsCode: slabs, itemId: f.norms[0].itemId, quantityMilli: 60 },
    k = key(),
    body = { purpose: "", lines: [line] },
    made = await send("raju.b", slab.id, body, 201, k),
    again = await send("raju.b", slab.id, body, 201, k);
  assert.equal(made.requisition.id, again.requisition.id);
  assert.equal(all("SELECT 1 FROM inv_requisitions WHERE source_work_item_id=?", slab.id).length, 2);
  const saved = one("SELECT * FROM inv_requisitions WHERE id=?", made.requisition.id),
    [l] = all("SELECT * FROM inv_requisition_lines WHERE requisition_id=?", saved.id);
  assert.deepEqual([saved.source_work_item_id, saved.purpose, saved.raised_by, saved.state, l.wbs_code, l.quantity_milli, !!l.budget_line_id], [slab.id, f.purpose, "CLS:raju.b", "SUBMITTED", slabs, 60, true]);
  assert.ok(made.requisition.waitingWith.includes("Naresh P"));
  // What is on its way is not proposed again.
  assert.deepEqual((await form("raju.b", slab.id)).norms.map((n) => [n.openMilli, n.quantityMilli]), [[60, 0]]);
  // One record: no table of Site work holds the requisition or its quantities.
  for (const { name } of all("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'site_%'"))
    for (const { name: column } of all(`SELECT name FROM pragma_table_info('${name}')`)) assert.ok(!/requisition/.test(column), name + "." + column);
  assert.deepEqual(actions(slab.id).slice(-1), ["material_raised"]);
  // A Storekeeper's own page cannot claim a work item.
  const own = await (await as("naresh.p"))("inv/requisitions", "POST", { projectId: lake, storeId: storeId("LVR-YD"), needBy: "2026-12-20", purpose: "Own paper", sourceWorkItemId: slab.id, source_work_item_id: slab.id, lines: [{ ...line, quantityMilli: 10 }] }, 201);
  assert.equal(one("SELECT source_work_item_id x FROM inv_requisitions WHERE id=?", own.id).x, null);
  for (const id of [own.id, saved.id]) cancelRequisition(deps, actor(id === own.id ? "naresh.p" : "raju.b"), id, key());
  assert.equal(actions(slab.id).at(-1), "material_cancelled");
});
test("rights, scope and what a request needs", async () => {
  const slab = item("WI-0101"),
    ok = { lines: [{ wbsCode: slabs, itemId: itemId(tmt), quantityMilli: 40 }] },
    before = all("SELECT 1 FROM inv_requisitions").length;
  // A Construction Manager gives out work and asks for no material.
  await form("ramya.d", slab.id, "", 403);
  await send("ramya.d", slab.id, ok, 403);
  await form("ramya.d", "nothing", "", 403);
  // Another project answers as if the item was not there.
  await send("mahender.g", slab.id, ok, 404);
  await send("raju.b", item("WI-0201").id, ok, 404);
  await send("raju.b", item("WI-0103").id, ok, 409);
  await send("raju.b", slab.id, {}, 422);
  await send("raju.b", slab.id, { lines: [{ ...ok.lines[0], quantityMilli: 0 }] }, 422);
  await send("raju.b", slab.id, { lines: [{ ...ok.lines[0], wbsCode: "NH44-B.02" }] }, 422);
  await send("raju.b", slab.id, { lines: [ok.lines[0], ok.lines[0]] }, 422);
  await send("raju.b", slab.id, { ...ok, storeId: storeId("NH44-MS") }, 422);
  await send("raju.b", slab.id, { ...ok, needBy: "2026-12-17" }, 422);
  // The project can keep the desk out of it.
  const pm = await as("ramesh.p"),
    set = (value) => pm("site/settings", "PUT", { projectId: lake, key: "site.opt.desk_requisition", value, reason: "Asked in Stores" });
  await set(false);
  await send("raju.b", slab.id, ok, 409);
  assert.deepEqual([(await detail("raju.b", slab.id)).canAsk, (await detail("raju.b", slab.id)).requests], [false, []]);
  await set(true);
  assert.equal((await detail("raju.b", slab.id)).canAsk, true);
  assert.equal(all("SELECT 1 FROM inv_requisitions").length, before);
  assert.equal(one("SELECT version v FROM site_work_items WHERE id=?", slab.id).v, slab.version);
});
test("a line that the budget stops blocks the work until the paper moves", async () => {
  const slab = item("WI-0102"),
    steel = { wbsCode: "LVR-A.03.004", itemId: itemId(tmt), quantityMilli: 100 },
    stop = "Not in the approved budget · " + tmt + " is not in Rev 0",
    { requisition } = await send("raju.b", slab.id, { lines: [steel] });
  assert.deepEqual([requisition.stand, requisition.word, requisition.lines[0].gateWords, requisition.lines[0].blocked, !!requisition.ask], ["BLOCKED", "Blocked by budget", stop, true, true]);
  const d = await detail("raju.b", slab.id);
  assert.deepEqual([d.state, d.blockedBy.kind, d.blockedBy.number, d.blockedBy.note], ["BLOCKED", "MATERIAL", requisition.reference, stop]);
  assert.deepEqual(actions(slab.id).slice(-2), ["material_raised", "block"]);
  // A second one that is stopped takes its place when the first is given up.
  const { requisition: second } = await send("raju.b", slab.id, { lines: [{ ...steel, quantityMilli: 200 }] });
  cancelRequisition(deps, actor("raju.b"), requisition.id, key());
  assert.deepEqual([item("WI-0102").state, JSON.parse(item("WI-0102").blocked_by_json).number], ["BLOCKED", second.reference]);
  // The revision puts the material into the budget: the requisition goes on, and the
  // work is free.
  const budget = one("SELECT * FROM bud_documents WHERE project_id=? AND kind='BUDGET' AND state='SUBMITTED'", lake),
    line = one("SELECT * FROM bud_lines WHERE budget_id=? AND resource=? LIMIT 1", budget.id, tmt);
  db.exec("BEGIN");
  copy("bud_lines", line, { id: key(), wbs_code: "LVR-A.03.004", quantity_milli: 5000, amount_paise: 5 * line.rate_paise });
  db.exec("COMMIT");
  for (const who of ["mahesh.r", "ravi.s"]) decide(deps, who, "BUD_BUDGET", budget.id);
  assert.equal(req(second.reference).state, "SUBMITTED");
  // Shuttering at a height is high-risk work without a permit here: it is not set to
  // work by itself, a person starts it at the gate.
  assert.deepEqual([item("WI-0102").state, item("WI-0102").blocked_by_json], ["ACCEPTED", null]);
  assert.equal(actions(slab.id).at(-1), "unblock");
  cancelRequisition(deps, actor("raju.b"), second.id, key());
  // Other work goes back to the state that it had.
  const plain = (await (await as("ramya.d"))("site/desk", "POST", { action: "assign", projectId: lake, kind: "TASK", title: "Cutting yard", ownerId: "CLS:raju.b", dueOn: "2026-12-19" })).id;
  await (await as("raju.b"))("site/desk", "POST", { id: plain, version: 1, action: "start" });
  const { requisition: third } = await send("raju.b", plain, { lines: [{ ...steel, wbsCode: "LVR-A.01" }] });
  assert.equal(s.find("site_work_items", plain).state, "BLOCKED");
  cancelRequisition(deps, actor("raju.b"), third.id, key());
  assert.equal(s.find("site_work_items", plain).state, "WORKING");
  // Work that is with its reviewer stays there.
  const { requisition: held } = await send("mahender.g", item("WI-0203").id, { storeId: storeId("NH44-MS"), lines: [{ wbsCode: "NH44-B.05", itemId: itemId(tmt, bridge), quantityMilli: 10 }] });
  assert.deepEqual([held.stand, item("WI-0203").state], ["BLOCKED", "REVIEW"]);
});
test("to the work front: allocated, issued, received with a photo, and the three words", async () => {
  const work = item("WI-0102"),
    ply = { wbsCode: "LVR-A.03.004", itemId: itemId("Shuttering plywood 12 mm"), quantityMilli: 20000 },
    { requisition: r } = await send("raju.b", work.id, { storeId: storeId("LVR-MS"), lines: [ply] });
  assert.equal(r.stand, "WAITING");
  agree(r.id, "naresh.p", "ramesh.p");
  assert.equal((await detail("raju.b", work.id)).requests.find((x) => x.id === r.id).stand, "TO_ALLOCATE");
  keep(r.id);
  // Two slips: the first is part of it.
  const part = createIssue(deps, actor("naresh.p"), { kind: "WBS", storeId: storeId("LVR-MS"), lines: [{ requisitionLineId: r.lines[0].id, quantityMilli: 12000 }] }, key());
  let now = (await detail("raju.b", work.id)).requests.find((x) => x.id === r.id);
  assert.deepEqual([now.stand, now.steps[3].part, now.slips.map((x) => [x.reference, x.canReceive])], ["TO_RECEIVE", true, [[part.reference, true]]]);
  // Only the receiver says that it came.
  await (await as("kiran.j"))("inv/issues/" + part.id + "/acknowledge", "POST", { photoIds: [] }, 403);
  const raju = await as("raju.b"),
    k = key(),
    pic = photo("raju.b"),
    foreign = photo("kiran.j");
  await raju("inv/issues/" + part.id + "/acknowledge", "POST", { photoIds: "x" }, 422);
  assert.equal(one("SELECT acknowledged_at a FROM inv_issue_slips WHERE id=?", part.id).a, null);
  await raju("inv/issues/" + part.id + "/acknowledge", "POST", { photoIds: [pic] }, 200, k);
  await raju("inv/issues/" + part.id + "/acknowledge", "POST", { photoIds: [pic] }, 200, k);
  // A second try with another key changes nothing and adds no photo.
  await raju("inv/issues/" + part.id + "/acknowledge", "POST", { photoIds: [foreign] });
  now = (await detail("raju.b", work.id)).requests.find((x) => x.id === r.id);
  assert.deepEqual([now.stand, now.steps[4].by, now.steps[4].part, now.slips[0].photos.length], ["TO_ISSUE", "Raju B", true, 1]);
  assert.deepEqual(actions(work.id).filter((a) => a === "material_received").length, 1);
  assert.deepEqual(actions(work.id).slice(-4), ["material_approved", "material_allocated", "material_issued", "material_received"]);
  // No norm for plywood: the page says so and compares nothing.
  const used = (await detail("raju.b", work.id)).material;
  assert.deepEqual(used.map((m) => [m.usedMilli, m.word, m.reason]), [[12000, null, "The plan has no norm for this material"]]);
  // The words of slab 14: 7.700 MT used.
  const slab = item("WI-0101"),
    g = { deps, actor: actor("ramesh.p"), s: store(deps, actor("ramesh.p")), projectId: lake, day: "2026-12-18" },
    say = (actual) => {
      db.prepare("UPDATE site_work_items SET actual_milli=? WHERE id=?").run(actual, slab.id);
      const [m] = materialUse(g, item("WI-0101"));
      return [m.word, m.allowedMilli, m.overMilli, m.overPaise];
    };
  assert.deepEqual(say(2500), ["Within", 7725, 0, null]);
  assert.deepEqual(say(2800), ["Saving", 8034, 0, null]);
  // 5.000 + 1.800 MT, 6.800 + 3 % = 7.004: 0.696 MT too much at ₹66,950.
  assert.deepEqual(say(1800), ["Excess", 7004, 696, 4659720]);
  // The value is for those who see the values of Stores.
  assert.equal(materialUse({ ...g, actor: actor("raju.b"), s: store(deps, actor("raju.b")) }, item("WI-0101"))[0].overPaise, null);
  say(2500);
});

// ---------- from the elements of a drawing ----------
const ids = {};
const kg = "Fe500D";
let work;
const token = async () => form("raju.b", work, "?day=2026-12-19");
const pick = async (codes) => {
  const old = one("SELECT version v FROM site_selections WHERE work_item_id=? AND day='2026-12-19'", work)?.v ?? 0;
  return (await as("raju.b"))("site/selection", "PUT", { workItemId: work, day: "2026-12-19", version: old, revisionId: ids.revision, elements: codes.map((c) => ids[c]) });
};
const steelOf = (f) => f.lines.filter((l) => l.itemId === itemId(tmt));
const stock = (f) => steelOf(f).reduce((n, l) => n + l.quantityMilli, 0);
const confirm = (f, more = {}) => ({ day: "2026-12-19", version: f.version, elements: steelOf(f).flatMap((l) => l.parts.map((p) => p.key)), ...more });
test("one element and three elements come from one approved source", async () => {
  const revision = one("SELECT r.* FROM engg_drawing_revisions r JOIN engg_drawings d ON d.id=r.drawing_id WHERE d.drawing_no='LVR-STR-TB-112' AND r.revision='C'");
  ids.revision = revision.id;
  if (!one("SELECT 1 FROM mdm_item_units WHERE item_id=? AND unit='kg'", itemId(tmt)))
    copy("mdm_item_units", one("SELECT * FROM mdm_item_units LIMIT 1"), { id: key(), item_id: itemId(tmt), unit: "kg", factor_micro: 1000 });
  const wbs = ["LVR-A.04.001", slabs, "LVR-A.04.003"],
    made = addElements(deps, {
      actor: actor("swathi.k"),
      params: { id: revision.id },
      body: { elements: wbs.map((wbsCode, n) => ({ code: "C0" + (n + 1), name: "Column C0" + (n + 1), wbsCode, location: "Tower B, First Floor" })) },
    });
  made.ids.forEach((id, n) => (ids["C0" + (n + 1)] = id));
  const sheet = saveQuantities(
    deps,
    {
      actor: actor("pavan.r"),
      body: {
        projectId: lake,
        revisionId: revision.id,
        basis: "BBS-112",
        lines: [
          [120000, 1200, 2000],
          [135000, 1350, 2500],
          [145000, 1450, 3500],
        ].flatMap(([bars, mix, wire], n) => [
          { elementId: made.ids[n], kind: "STORE", itemId: itemId(tmt), grade: kg, unit: "kg", milli: bars },
          { elementId: made.ids[n], kind: "CONCRETE", material: "Ready concrete", grade: "M30", unit: "m³", milli: mix },
          { elementId: made.ids[n], kind: "STORE", itemId: itemId("Binding wire 18 SWG"), unit: "kg", milli: wire },
        ]),
      },
    },
    key(),
  );
  sendQuantities(deps, { actor: actor("pavan.r"), params: { id: sheet.id } }, key());
  decide(deps, "ramesh.p", quantityType, sheet.id);
  ids.sheet = sheet.id;
  const ramya = await as("ramya.d");
  work = (await ramya("site/desk", "POST", { action: "assign", projectId: lake, kind: "PLAN", title: "Columns C01 to C03", ownerId: "CLS:raju.b", wbsCode: "LVR-A.04", drawingRefs: [{ revisionId: revision.id }], dueOn: "2026-12-19", day: "2026-12-19" })).id;
  await pick(["C01"]);
  assert.deepEqual([stock(await token()), steelOf(await token()).map((l) => l.parts.map((p) => [p.elementCode, p.milli, p.unit, p.stockMilli]))], [120, [[["C01", 120000, "kg", 120]]]]);
  await pick(["C01", "C02"]);
  assert.equal(stock(await token()), 255);
  await pick(["C01", "C02", "C03", "C01"]);
  const f = await token();
  assert.equal(stock(f), 400);
  // Each element keeps its WBS code, so each has a line of its own in Stores.
  assert.deepEqual(steelOf(f).map((l) => [l.wbsCode, l.quantityMilli]), wbs.map((w, n) => [w, [120, 135, 145][n]]));
  // The wire is another material and never part of the steel.
  assert.deepEqual(f.lines.filter((l) => l.unit === "kg").map((l) => l.quantityMilli), [2000, 2500, 3500]);
  // The concrete is seen and stands apart.
  assert.deepEqual([f.concrete.canAsk, f.concrete.rows.map((c) => [c.elementCode, c.restMilli, c.cleared])], [false, [["C01", 1200, false], ["C02", 1350, false], ["C03", 1450, false]]]);
  assert.equal(all("SELECT 1 FROM inv_requisitions WHERE source_work_item_id=?", work).length, 0);
});
test("requested, partly issued and returned: the rest is worked out once", async () => {
  // C01 alone, 100 of its 120 kg, is asked for in Stores and 70 kg went out.
  await pick(["C01"]);
  const made = createRequisition(deps, actor("raju.b"), { projectId: lake, storeId: storeId("LVR-YD"), needBy: "2026-12-20", purpose: "C01", lines: [{ wbsCode: "LVR-A.04.001", itemId: itemId(tmt), quantityMilli: 100 }] }, key(), { workItemId: work }),
    source = one("SELECT * FROM site_quantity_lines WHERE sheet_id=? AND element_id=? AND item_id=?", ids.sheet, ids.C01, itemId(tmt)),
    [p] = steelOf(await token())[0].parts;
  s.save("inv_requisition_elements", { project_id: lake, requisition_line_id: made.lines[0].id, position: 0, source_key: p.key, element_id: ids.C01, element_code: "C01", wbs_code: "LVR-A.04.001", quantity_line_id: source.id, revision_id: ids.revision, grade: kg, unit: "kg", source_milli: 100000, quantity_milli: 100 });
  assert.equal(stock(await token()), 20);
  // What was asked for without naming an element is said on the line.
  const loose = createRequisition(deps, actor("raju.b"), { projectId: lake, storeId: storeId("LVR-YD"), needBy: "2026-12-20", purpose: "Loose", lines: [{ wbsCode: "LVR-A.04.001", itemId: itemId(tmt), quantityMilli: 7 }] }, key(), { workItemId: work });
  assert.deepEqual(steelOf(await token()).map((l) => [l.quantityMilli, l.openMilli]), [[20, 7]]);
  cancelRequisition(deps, actor("raju.b"), loose.id, key());
  agree(made.id, "naresh.p", "ramesh.p");
  keep(made.id);
  assert.equal(stock(await token()), 20);
  const slip = issue(made.id, 70);
  assert.equal(stock(await token()), 20);
  await (await as("raju.b"))("inv/issues/" + slip.id + "/acknowledge", "POST", {});
  // 10 kg came back: 60 supplied, 30 still to come, 30 to ask for.
  const back = createReturn(deps, actor("kiran.j"), { reason: "Wrong length", lines: [{ issueLineId: slip.lines[0].id, quantityMilli: 10, condition: "GOOD" }] }, key());
  assert.equal(stock(await token()), 20);
  decide(deps, "naresh.p", "INV_RETURN", back.id);
  const [line] = steelOf(await token());
  assert.deepEqual([line.quantityMilli, line.parts[0].suppliedMilli, line.parts[0].openMilli, line.parts[0].milli], [30, 60000, 30000, 30000]);
  await pick(["C01", "C02", "C03"]);
  assert.equal(stock(await token()), 310);
  // In several elements of one line the first ones get what came, and nothing is lost.
  const parts = [["a", 120, 120000], ["b", 135, 135000], ["c", 0, 400]].map(([source_key, quantity_milli, source_milli]) => ({ source_key, quantity_milli, source_milli }));
  assert.deepEqual(coverLine({ state: "APPROVED", quantity_milli: 255, issued_milli: 150, net: 140 }, parts), [
    { key: "a", supplied: 120000, open: 0 },
    { key: "b", supplied: 20000, open: 105000 },
    { key: "c", supplied: 0, open: 400 },
  ]);
  assert.deepEqual(coverLine({ state: "CLOSED", quantity_milli: 255, issued_milli: 150, net: 150 }, parts).map((x) => [x.supplied, x.open]), [[120000, 0], [30000, 0], [0, 400]]);
  // Where the return opens the request again, 40 kg are still to come: 20 kg are left of
  // C01, and 300 kg of the three.
  assert.deepEqual(coverLine({ state: "APPROVED", quantity_milli: 100, issued_milli: 60, net: 60 }, [{ source_key: "c01", quantity_milli: 100, source_milli: 100000 }]), [{ key: "c01", supplied: 60000, open: 40000 }]);
});
test("one confirmed request, traced to its elements, and never twice", async () => {
  const f = await token(),
    k = key(),
    body = confirm(f),
    made = await send("raju.b", work, body, 201, k);
  assert.equal((await send("raju.b", work, body, 201, k)).requisition.id, made.requisition.id);
  const lines = made.requisition.lines;
  assert.deepEqual(lines.map((l) => [l.wbsCode, l.quantityMilli, l.parts.map((p) => [p.elementCode, p.milli, p.unit])]), [
    ["LVR-A.04.001", 30, [["C01", 30000, "kg"]]],
    [slabs, 135, [["C02", 135000, "kg"]]],
    ["LVR-A.04.003", 145, [["C03", 145000, "kg"]]],
  ]);
  const traced = all("SELECT e.*,l.quantity_milli n FROM inv_requisition_elements e JOIN inv_requisition_lines l ON l.id=e.requisition_line_id WHERE l.requisition_id=?", made.requisition.id);
  assert.ok(traced.every((e) => e.quantity_milli === e.n && e.revision_id === ids.revision && s.find("site_quantity_lines", e.quantity_line_id).sheet_id === ids.sheet));
  // The second person who saw the same form is told what the server has now.
  await (await as("raju.b"))("site/desk/" + work + "/requisition", "POST", { storeId: storeId("LVR-YD"), needBy: "2026-12-20", ...body }, 409);
  assert.equal(all("SELECT 1 FROM inv_requisitions WHERE source_work_item_id=?", work).length, 3);
  // Nothing is left: the same picks give no line, also over the newer version.
  const rest = await token();
  assert.deepEqual([steelOf(rest), rest.left.filter((l) => l.unit === "kg" && l.grade === kg).map((l) => l.openMilli)], [[], [30000 + 30000, 135000, 145000]]);
  await send("raju.b", work, { ...body, version: rest.version }, 422);
  // Given up: all of it can be asked for again.
  cancelRequisition(deps, actor("raju.b"), made.requisition.id, key());
  assert.equal(stock(await token()), 310);
  assert.equal(all("SELECT 1 FROM inv_requisition_elements WHERE requisition_line_id IN (SELECT id FROM inv_requisition_lines WHERE requisition_id=?)", made.requisition.id).length, 3);
});
test("a missing code, a changed sheet, another revision and foreign keys write nothing", async () => {
  const wire = itemId("Binding wire 18 SWG"),
    count = () => [all("SELECT 1 FROM inv_requisitions").length, all("SELECT 1 FROM inv_requisition_elements").length],
    before = count(),
    f = await token(),
    wireKey = f.lines.find((l) => l.itemId === wire).parts[0].key;
  db.prepare("UPDATE mdm_items SET in_use=0 WHERE id=?").run(wire);
  const gap = (await token()).left.find((l) => l.key === wireKey);
  assert.deepEqual([gap.reasons, gap.canAsk], [["The item is not in use"], true]);
  await send("raju.b", work, confirm(await token(), { elements: [wireKey] }), 422);
  // The gap goes to the Quantity Surveyor, once.
  const raju = await as("raju.b"),
    ask = { workItemId: work, day: "2026-12-19", key: wireKey };
  assert.equal((await raju("site/requisitions/ask", "POST", ask)).askedOf, "Pavan R");
  await raju("site/requisitions/ask", "POST", ask);
  assert.equal(all("SELECT 1 FROM ui_work_items WHERE id LIKE 'site-gap:%'").length, 1);
  await raju("site/requisitions/ask", "POST", { ...ask, key: "none" }, 409);
  db.prepare("UPDATE mdm_items SET in_use=1 WHERE id=?").run(wire);
  await raju("site/requisitions/ask", "POST", ask, 409);
  await send("raju.b", work, confirm(f, { elements: ["C09|x"] }), 409);
  // Two grades of one item code are not one line.
  const steelLine = one("SELECT * FROM site_quantity_lines WHERE sheet_id=? AND element_id=? AND item_id=?", ids.sheet, ids.C02, itemId(tmt));
  const twin = copy("site_quantity_lines", steelLine, { id: key(), grade: "Fe550D" });
  assert.deepEqual((await token()).left.filter((l) => l.elementCode === "C02" && l.item === tmt).map((l) => l.reasons[0]), Array(2).fill("One item code stands for two grades"));
  db.prepare("DELETE FROM site_quantity_lines WHERE id=?").run(twin);
  // The sheet says another quantity than the person saw.
  db.prepare("UPDATE site_quantity_lines SET quantity_milli=140000 WHERE id=?").run(steelLine.id);
  await send("raju.b", work, confirm(f), 409);
  db.prepare("UPDATE site_quantity_lines SET quantity_milli=135000 WHERE id=?").run(steelLine.id);
  // The drawing moved on: the picks are old.
  db.prepare("UPDATE site_selections SET drawings_json='[]' WHERE work_item_id=?").run(work);
  assert.deepEqual((await token()).notReady, ["The drawing changed"]);
  await send("raju.b", work, confirm(f), 409);
  db.prepare("UPDATE site_selections SET drawings_json=? WHERE work_item_id=?").run(JSON.stringify([ids.revision]), work);
  assert.deepEqual(count(), before);
});
test("concrete only with a real clearance of each element, whole or not at all", async () => {
  const mix = (await token()).concrete.rows,
    keys = Object.fromEntries(mix.map((c) => [c.elementCode, c.key])),
    count = () => all("SELECT 1 FROM inv_requisitions").length,
    before = count(),
    body = (codes, more = {}) => ({ day: "2026-12-19", concrete: codes.map((c) => keys[c]), ...more });
  // Without an inspection, and with a mark that the page made up.
  await send("raju.b", work, body(["C01"], { cleared: true, clearance: { cleared: true } }), 422);
  dropClearance();
  // The batching plant (ERP-105) steps back for a source of this test.
  dropConcrete();
  const cleared = new Set(["C01", "C03"]),
    endClearance = registerClearanceSource((g, { lines }) => new Map(lines.map((l) => [l.key, { cleared: cleared.has(l.elementCode), word: "Not cleared", reason: "Pending" }])));
  // Steel is not held by it, concrete is: the whole entry is refused.
  const f = await token();
  await send("raju.b", work, confirm(f, { concrete: [keys.C01, keys.C02] }), 422);
  await send("raju.b", work, confirm(f, { elements: [keys.C01] }), 422);
  assert.equal(count(), before);
  // No module takes concrete yet.
  await send("raju.b", work, body(["C01", "C03"]), 409);
  assert.equal(count(), before);
  // With one that does: the two cleared ones go, the third stays.
  const taken = new Map(),
    endDesk = registerConcreteDesk({
      ask: (g, { lines }) => {
        for (const l of lines) taken.set(l.key, l.remaining);
        return { id: "test", reference: "TEST-1", milli: lines.reduce((n, l) => n + l.remaining, 0) };
      },
      cover: (g, { lines }) => new Map(lines.filter((l) => taken.has(l.key)).map((l) => [l.key, { open: taken.get(l.key), supplied: 0 }])),
    });
  const sent = await send("raju.b", work, body(["C01", "C03"]));
  assert.deepEqual([sent.requisition, sent.concrete.milli], [null, 2650]);
  await send("raju.b", work, body(["C01"]), 409);
  assert.deepEqual((await token()).concrete.rows.map((c) => [c.restMilli, c.cleared]), [[0, true], [1350, false], [0, true]]);
  cleared.add("C02");
  assert.equal((await send("raju.b", work, body(["C02"]))).concrete.milli, 1350);
  // Cleared again and opened again between the look and the press.
  taken.delete(keys.C02);
  cleared.delete("C02");
  await send("raju.b", work, body(["C02"]), 422);
  endDesk();
  endClearance();
  // Stores itself takes no ready concrete, whatever page asks.
  const product = copy("mdm_items", one("SELECT * FROM mdm_items WHERE id=?", itemId(tmt)), { id: "CLS:TEST-M30", code: "TEST-M30", name: "Ready concrete M30" });
  copy("mdm_item_profiles", one("SELECT * FROM mdm_item_profiles WHERE id=?", itemId(tmt)), { id: product, unit: "m³", stock_unit: "m³" });
  db.prepare("UPDATE site_quantity_lines SET item_id=? WHERE sheet_id=? AND kind='CONCRETE' AND element_id=?").run(product, ids.sheet, ids.C01);
  await (await as("naresh.p"))("inv/requisitions", "POST", { projectId: lake, storeId: storeId("LVR-YD"), needBy: "2026-12-20", purpose: "Concrete", lines: [{ wbsCode: slabs, itemId: product, quantityMilli: 1000 }] }, 422);
  assert.equal(count(), before);
});
