// ERP-148: the stage schedule of a part as the tender prints it, its templates, its changes
// through the protocol and its versions. The contract of the tender is a sandbox of its own.
import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { sandboxProject, seedPtcSandbox } from "../seeds/demo/ptc-sandbox.js";
import { bridge as bridgeStages, pricedStages } from "../src/client/modules/proj/billingBasis.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { previewBill } from "../src/server/modules/bill/billPreview.js";
import { getMaster, getTemplates, loadStageTemplate, postChange } from "../src/server/modules/bill/stageMaster.js";
import { stageTemplates } from "../src/server/modules/bill/types/stage/templates.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withProjects } from "../src/server/modules/proj/provision.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { levelErrors, levelSums, pricedLines } from "../src/shared/billStages.js";
const nh = "NH44-B",
  civil = 38293807200,
  deps = withBill({ ...withProjects({ ...base, clock }) }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  key = () => crypto.randomUUID(),
  master = (project, more = {}, who = "harish.n") => {
    const { places } = getMaster(deps, { actor: actor(who), query: { projectId: project } }),
      part = places[0].parts.find((p) => !more.part || p.name === more.part);
    return getMaster(deps, { actor: actor(who), query: { partId: part.id, version: more.version, compare: more.compare } });
  },
  letter = (project) =>
    files(deps).generatedPdf(actor("harish.n"), { projectId: project, name: "letter.pdf" }, Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"), key()).id,
  change = (view, changes, more = {}, who = "harish.n", k = key()) =>
    postChange(
      deps,
      { actor: actor(who), body: { partId: view.part.id, version: view.last, reason: "Agreed with the client", fileId: letter(view.projectId), changes, ...more } },
      k,
    ),
  act = (who, docId, body = { action: "approve" }) => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: "BILL_STAGE_CHANGE", docId });
    return flow.transition(actor(who), taskId, "act", body, key());
  },
  approve = (docId) => ["venkat.s", "mahesh.r"].forEach((who) => act(who, docId)),
  line = (view, code) => view.lines.find((l) => l.code === code),
  given = (view, parent) => view.lines.filter((l) => l.parent === parent).map((l) => [l.sno, l.givenBp]),
  fails = (fn, status, message) => assert.throws(fn, { status, ...(message && { message }) }),
  add = (list) => list.filter((l) => l.leaf).reduce((n, l) => n + l.amountPaise, 0);
test.before(() => {
  advance(Date.parse("2026-12-18T05:10:00Z") - clock());
  assert.ok(seedPtcSandbox(base) > 200);
  assert.equal(seedPtcSandbox(base), 0);
});
test("the tender's tables: every level adds to 100.00 % with the numbers of the tender", () => {
  for (const [k, t] of Object.entries(stageTemplates)) {
    const lines = t.lines();
    assert.deepEqual(levelErrors(lines, k), [], k);
    assert.equal(new Set(lines.map((l) => l.code)).size, lines.length);
    for (const [, sum] of levelSums(lines)) assert.equal(sum.sum, sum.need);
    assert.ok(pricedLines(lines, { name: k, valuePaise: civil }).every((l) => !l.leaf || l.evidence.length));
  }
  const v = master(sandboxProject, { part: "Civil works" });
  assert.deepEqual([v.part.template, v.part.valuePaise, v.version, v.errors, v.partClaim], ["NIT-PTC-CIVIL", civil, 2, [], true]);
  assert.deepEqual(given(v, ""), [["1", 8100], ["2", 1900]]);
  assert.deepEqual(given(v, "BB"), [["(a)", 2300], ["(b)", 2100], ["(c)", 3400], ["(d)", 300]]);
  assert.deepEqual(given(v, "BB-b"), [["i", 1600], ["ii", 5600], ["iii", 2200], ["iv", 600]]);
  assert.deepEqual(given(v, "BB-a"), [["1", 100], ["2", 900], ["3", 4800], ["4", 3000], ["5", 700], ["6", 500]]);
  // The tender has no e in the finishing works of Annexure 1(A).
  assert.deepEqual(given(v, "BB-a-4"), [["a", 700], ["b", 700], ["c", 600], ["d", 700], ["f", 300]]);
  assert.deepEqual(given(v, "BB-c-3"), [["a", 1200], ["b", 1200], ["c", 1200], ["d", 1200]]);
  assert.deepEqual(given(v, "BB-d-4"), [["a", 500], ["b", 1200], ["c", 400], ["d", 700], ["e", 800], ["f", 600]]);
  assert.deepEqual(given(v, "MS-2"), [["A", 2000], ["B", 5500], ["C", 500]]);
  assert.deepEqual(given(v, "MS-2-A"), [["i", 900], ["ii", 300], ["iii", 400], ["iv", 400]]);
  assert.equal(line(v, "BB-b-ii-3").note, "Each floor level equally distributed, per floor");
  const em = master(sandboxProject, { part: "E&M works" });
  assert.deepEqual([em.part.valuePaise, em.errors.length], [11527073600, 0]);
  assert.deepEqual(given(em, "").map((x) => x[1]), [3010, 470, 325, 775, 1875, 375, 70, 400, 335, 440, 1225, 200, 500]);
  assert.deepEqual(given(em, "EM-1.1").map((x) => x[1]), [655, 570, 360, 420, 80, 20, 235, 100, 100]);
  assert.deepEqual(given(em, "EM-1"), [["1.1", 2540], ["1.2", 130], ["1.3", 275], ["1.4", 65]]);
  assert.deepEqual(given(em, "EM-2").at(-1), ["2.7", 10]);
});
test("the amounts: detail, level and part agree to the paisa, and Step 11 has the same ones", () => {
  for (const [project, part] of [[sandboxProject, "Civil works"], [sandboxProject, "E&M works"], [nh, "Bridge works"]]) {
    const v = master(project, { part });
    assert.equal(add(v.lines), v.part.valuePaise);
    for (const l of v.lines.filter((x) => !x.leaf))
      assert.equal(v.lines.filter((x) => x.parent === l.code).reduce((n, x) => n + x.amountPaise, 0), l.amountPaise, l.code);
    const saved = all("SELECT code,amount_paise FROM proj_payment_stages WHERE project_id=? AND part=? AND deleted_at IS NULL ORDER BY ordinal", project, part);
    assert.deepEqual(saved.map((r) => [r.code, r.amount_paise]), v.lines.map((l) => [l.code, l.amountPaise]));
  }
  // Table-1 prints the Hostel as 34.00 % of the civil work: 23, 21, 34 and 3 are its 81 %.
  // The prompt multiplies the two (81 % × 34 % = 27.54 %, ₹10,54,61,145.03); then 15.39 % of
  // the civil work would belong to no stage and no level would add to 100 %.
  const v = master(sandboxProject, { part: "Civil works" }),
    hostel = line(v, "BB-c");
  assert.deepEqual([hostel.effectivePct, hostel.amountPaise], [34, 13019894448]);
  assert.deepEqual([line(v, "BB-c-3-a").itemPct, line(v, "BB-c-3-a").effectivePct], [12, 4.08]);
  assert.equal(line(v, "BB").effectivePct, 81);
  const row = one("SELECT * FROM proj_payment_stages WHERE project_id=? AND code='BB-c-4-e'", sandboxProject);
  assert.deepEqual(
    [row.level, row.annexure_ref, row.sno, row.weight_mode, row.pro_rata_allowed, row.pro_rata_unit, row.evidence_json, row.own_line],
    ["SUBACTIVITY", "1(C)", "e", "OF_ITEM", 1, "%", '["RFI","PHOTOS"]', 0],
  );
});
test("81 and 19 % against 81.30 and 18.70 %: the point stands open with the client", () => {
  // The same page shows an unfinished change: the other lines keep their share.
  const draft = stageTemplates["NIT-PTC-CIVIL"].lines().map((l) => (l.code === "BB-c-4-e" ? { ...l, off: true } : l)),
    shown = pricedLines(draft, { name: "Civil works", valuePaise: civil });
  assert.deepEqual(shown.filter((l) => l.parent === "BB-c-4").map((l) => l.itemPct), [5, 7, 6, 7, null, 4]);
  const text =
    "Table-1 gives Building blocks 81.00 % and Misc. services 19.00 %; the schedule of quantities gives item 1.1 81.30 % and item 2.1 18.70 %. Which base does the Engineer-in-Charge apply?";
  assert.deepEqual(master(sandboxProject).points, [{ text, status: "Open" }]);
  assert.deepEqual(JSON.parse(one("SELECT terms FROM proj_contracts WHERE project_id=?", sandboxProject).terms)["Points to raise"], [{ item: text, Status: "Open" }]);
});
test("NH-44 has the schedule of Step 11, and a stage of it is paid only when complete", () => {
  const v = master(nh),
    step11 = pricedStages({ valuePaise: 86000000000, stages: bridgeStages() });
  assert.deepEqual(v.lines.map((l) => [l.code, l.amountPaise]), step11.map((l) => [l.code, l.amountPaise]));
  assert.deepEqual(given(v, ""), [["01", 2800], ["02", 2200], ["03", 3500], ["04", 1000], ["05", 500]]);
  assert.deepEqual([line(v, "01-P-P1").givenBp, line(v, "01-C-P1").givenBp, line(v, "03-G1").givenBp, line(v, "03-D1").givenBp], [180, 100, 300, 400]);
  assert.equal(v.partClaim, false);
  // The template is the same schedule.
  const [t] = getTemplates(deps, { actor: actor("harish.n"), query: { key: "BRIDGE-NH44", partId: v.part.id } });
  assert.deepEqual(t.lines.map((l) => [l.code, l.amountPaise]), step11.map((l) => [l.code, l.amountPaise]));
});
test("a line that is switched off moves its % first; then it goes through the protocol", () => {
  let v = master(sandboxProject, { part: "Civil works" });
  const before = one("SELECT count(*) n FROM bill_stage_changes").n;
  fails(() => change(v, [{ code: "BB-c-4-e", active: false }]), 422, "Annexure 1(C) (c) Hostel Block: 99.00 %, 1.00 % missing");
  fails(() => change(v, [{ code: "BB-c-4-e", active: false }, { code: "BB-c-3-a", givenBp: 1300 }]), 422, /^Annexure 1\(C\) 3 .*: 49\.00 %, 1\.00 % over$/);
  fails(() => change(v, []), 422, "Change a line first");
  fails(() => change(v, [{ code: "BB-c-4-e", active: false }, { code: "BB-c-4-f", givenBp: 500 }], { fileId: undefined }), 422, "Attach the client's letter");
  assert.equal(one("SELECT count(*) n FROM bill_stage_changes").n, before);
  const k = key(),
    { id, reference } = change(v, [{ code: "BB-c-4-e", active: false }, { code: "BB-c-4-f", givenBp: 500 }], {}, "harish.n", k);
  assert.match(reference, /BSC-/);
  // Until it is approved nothing changes, and no second change can be asked for.
  v = master(sandboxProject, { part: "Civil works" });
  assert.deepEqual([v.last, line(v, "BB-c-4-e").off, v.can.change, v.changes[0].state], [2, false, false, "SUBMITTED"]);
  assert.deepEqual(v.changes[0].differences.map((d) => [d.code, d.what, d.from, d.to]), [["BB-c-4-e", "OFF", "1.00 %", null], ["BB-c-4-f", "WEIGHT", "4.00 %", "5.00 %"]]);
  fails(() => change(v, [{ code: "BB-c-4-a", givenBp: 400 }, { code: "BB-c-4-b", givenBp: 800 }]), 409, "A change of this schedule waits for approval already");
  act("venkat.s", id);
  assert.equal(master(sandboxProject, { part: "Civil works" }).last, 2);
  act("mahesh.r", id);
  v = master(sandboxProject, { part: "Civil works" });
  assert.deepEqual([v.last, line(v, "BB-c-4-e").off, line(v, "BB-c-4-e").amountPaise, line(v, "BB-c-4-f").givenBp, v.errors], [3, true, null, 500, []]);
  assert.equal(add(v.lines), civil);
  assert.ok(one("SELECT deleted_at FROM proj_payment_stages WHERE project_id=? AND code='BB-c-4-e'", sandboxProject).deleted_at);
  // The version before reads as it was, and the two compare.
  const old = master(sandboxProject, { part: "Civil works", version: 2 });
  assert.deepEqual([line(old, "BB-c-4-e").off, line(old, "BB-c-4-f").givenBp, old.can.change], [false, 400, false]);
  assert.equal(master(sandboxProject, { part: "Civil works", compare: 2 }).compare.differences.length, 2);
  // It can be switched on again, and then it is the same record.
  const back = change(v, [{ code: "BB-c-4-e", active: true }, { code: "BB-c-4-f", givenBp: 400 }]);
  approve(back.id);
  v = master(sandboxProject, { part: "Civil works" });
  assert.deepEqual([v.last, line(v, "BB-c-4-e").amountPaise], [4, line(old, "BB-c-4-e").amountPaise]);
  assert.equal(one("SELECT count(*) n FROM proj_payment_stages WHERE project_id=? AND code='BB-c-4-e'", sandboxProject).n, 1);
});
test("a line of our own waits for the protocol; the evidence alone needs no letter", () => {
  let v = master(sandboxProject, { part: "Civil works" });
  const own = { parent: "BB-d-4", name: "Acoustic panels", givenBp: 100, evidence: ["RFI", "PHOTOS"], wbs: [] };
  fails(() => change(v, [{ add: own }, { code: "BB-d-4-f", givenBp: 500 }]), 422, "Choose the WBS code");
  fails(() => change(v, [{ add: { ...own, wbs: ["X"], evidence: ["NONE"] } }]), 422, "Choose what proves the stage");
  s.save("proj_wbs", { ...wbsLike(), project_id: sandboxProject, number: 990001, code: "SBX-PTC.01.001", name: "Auditorium interiors" });
  const { id } = change(v, [{ add: { ...own, wbs: ["SBX-PTC.01.001"] } }, { code: "BB-d-4-f", givenBp: 500 }]);
  assert.equal(line(master(sandboxProject, { part: "Civil works" }), "BB-d-4-X1"), undefined);
  approve(id);
  v = master(sandboxProject, { part: "Civil works" });
  const added = line(v, "BB-d-4-X1");
  assert.deepEqual([added.own, added.givenBp, added.annexure, added.mode, added.wbs, added.itemPct], [true, 100, "1(D)", "OF_ITEM", ["SBX-PTC.01.001"], 1]);
  assert.equal(v.lines.indexOf(added), v.lines.indexOf(line(v, "BB-d-4-f")) + 1);
  const quiet = change(v, [{ code: "BB-d-3", evidence: ["TEST"] }], { fileId: undefined });
  assert.deepEqual([quiet.changes[0].file, quiet.changes[0].differences.map((d) => d.what)], [null, ["EVIDENCE"]]);
  // Sent back: the maker drops it, and another change can be asked for.
  act("venkat.s", quiet.id, { action: "return", comment: "Keep the RFI as well" });
  assert.equal(master(sandboxProject, { part: "Civil works" }).changes[0].state, "RETURNED");
});
function wbsLike() {
  const { id, created_at, created_by, updated_at, updated_by, version, deleted_at, ...like } = one("SELECT * FROM proj_wbs WHERE project_id=? AND deleted_at IS NULL LIMIT 1", nh);
  return { ...like, ...("parent_id" in like && { parent_id: null }) };
}
test("what a bill has stays: its version, its lines and its money", () => {
  let v = master(nh);
  const billed = () => all("SELECT i.id,i.item_code,i.amount_paise,i.previous_paise FROM bill_client_bill_items i JOIN bill_bills b ON b.id=i.bill_id WHERE i.project_id=? AND i.stage_id IS NOT NULL ORDER BY i.id", nh),
    items = billed(),
    first = v.lines.map((l) => [l.code, l.amountPaise]);
  assert.ok(items.length && v.versions[0].bills.length);
  const taken = v.lines.find((l) => l.leaf && l.claimedBp === 10000);
  assert.ok(taken.kept);
  fails(() => change(v, [{ code: "01", givenBp: 2700 }, { code: "03", givenBp: 3600 }]), 422);
  fails(() => change(v, [{ code: "01-P-A1", givenBp: 170 }, { code: "01-P-P1", givenBp: 190 }]), 409, /^01\.1 Piles A1: Its work is recorded/);
  const { id } = change(v, [{ code: "04-L", givenBp: 600 }, { code: "04-R", givenBp: 400 }]);
  approve(id);
  v = master(nh);
  assert.deepEqual([v.last, line(v, "04-L").amountPaise, v.versions[1].bills], [2, 5160000000, []]);
  assert.deepEqual(master(nh, { version: 1 }).lines.map((l) => [l.code, l.amountPaise]), first);
  assert.deepEqual(billed(), items);
  const [t] = getTemplates(deps, { actor: actor("harish.n"), query: { key: "BRIDGE-NH44" } });
  assert.equal(t.lines[0].amountPaise, null);
  assert.equal(v.can.load, false);
  fails(
    () => loadStageTemplate(deps, { actor: actor("harish.n"), body: { partId: v.part.id, key: "BRIDGE-NH44", reason: "Again", fileId: letter(nh) } }, key()),
    422,
    "Work or bills exist on this part. Change its lines instead",
  );
});
test("a stage that is done in part is billed pro rata, unless its line says no", () => {
  s.save("iam_assignments", { project_id: sandboxProject, user_id: "CLS:pavan.r", role_code: "QS" });
  const code = "BB-a-2-a",
    row = () => one("SELECT * FROM proj_payment_stages WHERE project_id=? AND code=?", sandboxProject, code),
    preview = () => previewBill(deps, { actor: actor("pavan.r"), params: {}, query: {}, body: { projectId: sandboxProject, periodFrom: "2026-12-01", periodTo: "2026-12-31" } });
  s.save("proj_payment_stages", { achieved_bp: 6000, achieved_on: "2026-12-17" }, row());
  let p = preview();
  const line = [...p.lines, ...p.held].find((l) => l.code === code);
  // 60 % of 3.00 % of the 23.00 % of the block, to the paisa.
  assert.deepEqual([line.claimedBp, line.amountPaise], [6000, Math.round(row().amount_paise * 0.6)]);
  assert.equal(row().amount_paise, Math.round(civil * 0.23 * 0.03));
  s.save("proj_payment_stages", { pro_rata_allowed: 0 }, row());
  p = preview();
  assert.ok(p.left.some((l) => l.code === code && l.reason === "The contract pays a stage only when it is complete"));
  // Work that is recorded keeps its line, and the part takes no other schedule as a whole.
  const v = master(sandboxProject, { part: "Civil works" });
  assert.equal(v.can.load, false);
  s.save("proj_payment_stages", { pro_rata_allowed: 1, achieved_bp: 0, achieved_on: null }, row());
});
test("over HTTP: who reads, who asks, a replay, a wrong project and a part without stages", async () => {
  const harish = await login("harish.n"),
    kiran = await login("kiran.j"),
    em = master(sandboxProject, { part: "E&M works" }),
    path = "bill/stages/master";
  for (const [p, method] of [[path, "GET"], ["bill/stages/templates", "GET"], [path + "/changes", "POST"], [path + "/load-template", "POST"]])
    await kiran(p, method, method === "POST" ? { partId: em.part.id } : undefined, 403);
  const shown = await harish(path + "?partId=" + em.part.id);
  assert.equal((shown.data ?? shown).lines.length, 101);
  assert.equal(((await harish("bill/stages/templates")).data ?? (await harish("bill/stages/templates"))).length, 3);
  const body = {
      partId: em.part.id,
      version: em.last,
      reason: "The client wrote it on 17 December",
      fileId: letter(sandboxProject),
      changes: [{ code: "EM-7.1", givenBp: 30 }, { code: "EM-7.2", givenBp: 20 }],
    },
    k = key(),
    rows = () => one("SELECT count(*) n FROM bill_stage_changes").n,
    before = rows();
  await harish(path + "/changes", "POST", { ...body, partId: "nothing" }, 403);
  await harish(path + "/changes", "POST", { ...body, queuedAt: "2026-12-17" }, 409);
  await harish(path + "/changes", "POST", { ...body, version: 9 }, 409);
  await harish(path + "/load-template", "POST", { ...body, key: "NONE" }, 422);
  const a = await harish(path + "/changes", "POST", body, 201, k),
    b = await harish(path + "/changes", "POST", body, 201, k);
  assert.equal((a.data ?? a).id, (b.data ?? b).id);
  assert.equal(rows(), before + 1);
  // The BOQ parts of Lakeview are not paid by stages.
  const lake = one("SELECT id FROM proj_payment_parts WHERE project_id='LVR-A' AND deleted_at IS NULL").id;
  await harish(path + "?partId=" + lake, "GET", undefined, 422);
  assert.equal(one("SELECT count(*) n FROM core_audit WHERE entity='bill_stage_changes' AND record_id=? AND before_json='null' AND json_extract(after_json,'$.reference') IS NOT NULL", (a.data ?? a).id).n, 1);
});
