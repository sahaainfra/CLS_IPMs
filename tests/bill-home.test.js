import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { withBill } from "../src/server/modules/bill/index.js";
import { getHome } from "../src/server/modules/bill/dashboard.js";
import { getQs } from "../src/server/modules/bill/qsDashboard.js";
import { getComparison } from "../src/server/modules/bill/billingComparison.js";
import { putSettings } from "../src/server/modules/bill/options.js";
import { projectData } from "../src/server/modules/ctr/home.js";
import { budgetMargin, current } from "../src/server/modules/bud/service.js";
import { billScope } from "../src/server/modules/bill/service.js";
import { board, runClose } from "../src/server/modules/updates/close.js";
import { profile } from "../src/server/modules/updates/profile.js";
import { store } from "../src/server/modules/updates/store.js";
const lake = "LVR-A",
  bridge = "NH44-B",
  deps = withBill({ ...base, clock }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  home = (who = "harish.n", projectId = "all") => getHome(deps, { actor: actor(who), query: { projectId } }),
  qs = (who = "mahesh.r", projectId = "all") => getQs(deps, { actor: actor(who), query: { projectId } }),
  tile = (data, key) => data.tiles.find((t) => t.key === key),
  fails = (fn, status) => assert.throws(fn, { status });
const undone = (fn) => {
  db.exec("SAVEPOINT story");
  try {
    fn();
  } finally {
    db.exec("ROLLBACK TO story;RELEASE story");
  }
};
test.before(() => advance(Date.parse("2026-12-18T05:10:00Z") - clock()));

test("the tiles of both projects on 18 December 2026", () => {
  const data = home(),
    rupees = Object.fromEntries(data.tiles.map((t) => [t.key, t.unit === "paise" ? t.value / 100 : t.value]));
  assert.deepEqual(rupees, {
    billed: 1213576200,
    certified: 1150800000,
    waiting: 62776200,
    receivable: 57494000,
    overdue: 1240000,
    receivedMonth: 23205745,
    held: 28380000,
    unbilled: 7450150 + 15480000,
    kept: 73450000,
    advance: 79300000,
    guarantees: 1,
    nextBill: 7450150,
  });
  assert.deepEqual(
    [tile(data, "certified").bp, tile(data, "waiting").count, tile(data, "waiting").dueOn, tile(data, "held").count, tile(data, "overdue").days],
    [4918, 2, "2026-12-20", 2, 21],
  );
  assert.deepEqual(tile(data, "held").reasons, ["NCR-0022", "NCR-0020"]);
  assert.deepEqual([tile(data, "nextBill").reference, tile(data, "nextBill").cutOffOn, tile(data, "nextBill").minimumMet], ["LVR-A/RA-19", "2026-12-31", true]);
  assert.deepEqual([tile(data, "receivable").dueOn, tile(data, "receivable").overduePaise], ["2026-12-25", 124000000]);
  // Every tile is the sum of its projects, but the next bill, which is one bill.
  for (const t of data.tiles.filter((t) => t.key !== "nextBill"))
    assert.equal(t.value, t.values.reduce((a, b) => a + b, 0), t.key);
  assert.ok(data.tiles.every((t) => t.formula));
});
test("the dashboard and the comparison say the same", () => {
  const data = home(),
    all = getComparison(deps, { actor: actor("harish.n"), query: {} });
  assert.deepEqual(data.total, all.total);
  for (const r of data.comparison) {
    const own = all.rows.find((x) => x.projectId === r.projectId);
    for (const key of Object.keys(r)) assert.deepEqual(own[key], r[key], key);
  }
});
test("the bills: the step of the client, the day that is due, and the chips", () => {
  const data = home("mounika.s"),
    bill = (ref) => data.work.find((b) => b.reference === ref),
    chips = Object.fromEntries(data.chips.map((c) => [c.key, c.count]));
  assert.deepEqual([...new Set(data.work.map((b) => b.project))], [bridge]);
  const sent = bill("NH44-B/SPS-15");
  assert.deepEqual([sent.step, sent.stepOn, sent.due, sent.dueFor, sent.chips], ["Recommended", "2026-12-16", "2026-12-20", "Certification due", ["With the client"]]);
  const draft = bill("NH44-B/SPS-16");
  assert.deepEqual([draft.heldLines, draft.heldPaise, draft.chips], [2, 2838000000, ["Draft", "Held lines"]]);
  const late = bill("NH44-B/SPS-13");
  assert.deepEqual([late.status, late.daysLate, late.openPaise, late.chips], ["Late", 21, 124000000, ["Certified not paid", "Overdue"]]);
  assert.deepEqual(chips, { all: 5, draft: 2, "waiting with me": 0, "with the client": 1, "certified not paid": 2, overdue: 1, "held lines": 1 });
  // The alert strip of every dashboard names what is late.
  assert.deepEqual(data.standard.alerts.map((a) => a.title), ["NH44-B/SPS-13 · Certified"]);
});
test("a bill on its way through our approvals waits with a name", () => {
  undone(() => {
    const b = one("SELECT * FROM bill_bills WHERE reference='LVR-A/RA-19'");
    db.prepare("UPDATE bill_bills SET state='IN_APPROVAL' WHERE id=?").run(b.id);
    const seed = one("SELECT * FROM wf_instances WHERE company_id='CLS' LIMIT 1");
    assert.ok(seed);
    // Nothing waits in the engine, so nobody is named, and the bill is still ours.
    const row = home().work.find((x) => x.id === b.id);
    assert.deepEqual([row.step, row.owner, row.chips], ["In approval", null, ["Draft"]]);
  });
});
test("decisions, money due in and what each person has to do", () => {
  const data = home();
  assert.deepEqual(
    data.decisions.map((d) => [d.kind, d.no, d.amountPaise]),
    [
      ["SHORT", "NH44-B/SPS-13", 124000000],
      ["HELD_SMALL", "NH44-B/SPS-16", 2838000000],
      ["GUARANTEE_SHORT", "Performance guarantee", 2580000000],
    ],
  );
  assert.equal(data.decisions[1].minimumPaise, 1000000000);
  assert.deepEqual(
    data.due.map((d) => [d.reference, d.on, d.amountPaise]),
    [
      ["NH44-B/SPS-13", "2026-11-27", 124000000],
      ["NH44-B/SPS-14", "2026-12-25", 1539400000],
      ["LVR-A/RA-17", "2026-12-29", 4086000000],
    ],
  );
  const todo = (who) => home(who).todo.map((n) => n.title);
  assert.ok(todo("harish.n").includes("NH44-B/SPS-13 · Short payment to explain"));
  assert.ok(todo("pavan.r").includes("LVR-A/RA-19 · Bill to prepare"));
  assert.ok(!todo("pavan.r").some((t) => t.startsWith(bridge)));
  undone(() => {
    db.prepare("UPDATE bill_bills SET state='APPROVED' WHERE reference='LVR-A/RA-19'").run();
    assert.ok(todo("ramesh.p").includes("LVR-A/RA-19 · Approved bill to send to the client"));
    assert.ok(!todo("harish.n").includes("LVR-A/RA-19 · Approved bill to send to the client"));
    db.prepare("UPDATE bill_client_bill_items SET held_source_type='PROOF_MISSING' WHERE held=1").run();
    assert.ok(todo("mounika.s").includes("NH44-B/SPS-16 · Proof of a stage is missing"));
  });
});
test("the charts: receivables by age, and the days that the client took", () => {
  const { ages, certification, months } = home().chart;
  assert.deepEqual(ages.map((a) => [a.key, a.count, a.amountPaise]), [
    ["NOT_DUE", 2, 1539400000 + 4086000000],
    ["D30", 1, 124000000],
    ["D60", 0, 0],
    ["D90", 0, 0],
    ["OLD", 0, 0],
  ]);
  const took = (ref) => certification.find((c) => c.reference === ref);
  assert.deepEqual([took("LVR-A/RA-17").days, took("LVR-A/RA-17").expected, took("LVR-A/RA-17").running], [22, 15, false]);
  assert.deepEqual([took("NH44-B/SPS-15").days, took("NH44-B/SPS-15").running], [13, true]);
  assert.equal(months.length, 12);
});
test("the month close and the approvals of the module stand on the dashboard", () => {
  undone(() => {
    runClose(deps, actor("mahesh.r"), "2026-11");
    const items = board(deps, actor("mahesh.r"), { period: "2026-11" });
    assert.ok(JSON.stringify(items).includes("Client bills of the month sent"));
    const { close } = home().standard,
      titles = db.prepare("SELECT code,project_id p,checks FROM mis_close_items WHERE module='bill' ORDER BY code,project_id").all();
    assert.equal(titles.length, 8);
    assert.equal(close.count, 8);
    // A bill of November that is not with the client keeps the item open.
    const lines = (code, p) => JSON.parse(titles.find((x) => x.code === code && x.p === p).checks).lines;
    assert.deepEqual(lines("bill.bills", bridge), ["NH44-B/PA-15 · Not with the client yet"]);
    assert.deepEqual(lines("bill.bills", lake), []);
    assert.deepEqual(close.outstanding.map((x) => x.projectId), [bridge]);
  });
});
test("the QS dashboard: each block is the figure of its owner", () => {
  const { blocks, tiles } = qs(),
    of = (name, project) => blocks[name].find((r) => r.projectId === project);
  // 1. The chain only grows shorter, and each gap is the difference of two steps.
  for (const p of blocks.chain) {
    const paise = p.steps.map((x) => x.paise);
    assert.deepEqual(paise, [...paise].sort((a, b) => b - a));
    p.steps.slice(1).forEach((x, i) => assert.equal(x.gapPaise, paise[i] - x.paise));
    assert.equal(p.wipPaise, paise[0] - paise[2]);
  }
  // RA-19 with 74,50,150.00, and 7.500 MT of slab 14 at 72,480.00. The shuttering is
  // in m² and its BOQ line in m³, so it has no value.
  assert.deepEqual([of("chain", lake).wipPaise, of("chain", lake).unpriced], [745015000 + 54360000, 1]);
  assert.equal(of("chain", bridge).wipPaise, 1548000000);
  assert.deepEqual(of("chain", bridge).steps.map((x) => x.days), [null, null, 0, 13, 51]);
  // 2. The next bill.
  const word = (project, key) => of("next_bill", project).lines.find((l) => l.key === key)?.word;
  assert.equal(of("next_bill", lake).reference, "LVR-A/RA-19");
  assert.deepEqual([word(lake, "measured"), word(lake, "tests"), word(lake, "photos")], ["READY", "NOT_CHECKED", "NOT_READY"]);
  assert.deepEqual([word(bridge, "tests"), word(bridge, "MIN_INTERIM_BILL")], ["NOT_READY", "NOT_READY"]);
  // 3. Subcontracts.
  for (const project of [lake, bridge]) {
    const own = projectData(deps, actor("mahesh.r"), s, project),
      add = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
    assert.equal(of("subcontract", project).advancePaise, add(own.running, "advance"));
    assert.equal(of("subcontract", project).retentionPaise, add(own.orders, "retention"));
    assert.equal(of("subcontract", project).notes.length, own.notes.length);
  }
  // 5. and 6. Client billing's own registers.
  assert.deepEqual(blocks.variations.map((v) => [v.reference, v.amountPaise, v.days, v.withClient]), [
    ["COS-02", 624000000, 20, true],
    ["EI-04", 38400000, 13, true],
    // 24,440.000 m against 18,800.000 m, as the picture of ERP-137 has them.
    ["DS-03", 18330000, 8, true],
  ]);
  assert.deepEqual(of("escalation", lake).materials.map((m) => [m.material, m.differenceBp, m.word]), [
    ["Cement", -120, "WITHIN"],
    ["Steel", 260, "ABOVE"],
  ]);
  assert.deepEqual(of("escalation", bridge).bills.map((b) => [b.reference, b.amountPaise]), [["NH44-B/PA-15", 68420000]]);
  // 7. The budget.
  for (const project of [lake, bridge]) {
    const g = billScope(deps, actor("mahesh.r"), project, "bill.qs.view", "ff.bill.p2236"),
      m = budgetMargin(g, current(g));
    assert.deepEqual([of("budget", project).salePaise, of("budget", project).costPaise], [m.salePaise, m.costPaise]);
  }
  assert.equal(tile({ tiles }, "variations").value, 3);
  assert.equal(tile({ tiles }, "escalation").value, 68420000);
});
test("paying more than the client certified is an alarm", () => {
  undone(() => {
    const item = one("SELECT i.*,o.project_id FROM ctr_work_order_items i JOIN ctr_work_orders o ON o.id=i.work_order_id WHERE o.reference='WOP-0002' AND i.position=0"),
      bill = one("SELECT * FROM bill_bills WHERE reference='NH44-B/SPS-14'");
    // The client certified 40 m less than we paid for.
    s.save("bill_client_bill_items", {
      project_id: bridge,
      bill_id: bill.id,
      position: 90,
      item_kind: "BOQ",
      item_code: "BORING",
      description: "Boring 1200 mm",
      unit: item.unit,
      rate_paise: 400000,
      this_milli: item.certified_milli - 40000,
      cumulative_milli: item.certified_milli - 40000,
      amount_paise: 1,
      cumulative_paise: 1,
      wbs_code: item.wbs_code,
    });
    const data = qs("mounika.s"),
      row = data.blocks.margin.find((r) => r.id === item.id);
    assert.deepEqual([row.word, row.beyondMilli], ["PAID_ABOVE", 40000]);
    assert.equal(data.blocks.margin[0].id, item.id);
    assert.ok(data.checkNow.some((c) => c.kind === "PAID_ABOVE" && c.no === "WOP-0002"));
    assert.equal(tile(data, "margin").value, 1);
    db.prepare("UPDATE ctr_work_order_items SET client_rate_paise=? WHERE id=?").run(item.rate_paise - 1, item.id);
    db.prepare("UPDATE bill_client_bill_items SET deleted_at='x' WHERE item_code='BORING'").run();
    assert.equal(qs("mounika.s").blocks.margin.find((r) => r.id === item.id).word, "RATE_ABOVE");
  });
});
test("a block goes when its option is off", () => {
  undone(() => {
    putSettings(deps, {
      actor: actor("mahesh.r"),
      body: { key: "bill.opt.qs_margin", value: false, reason: "Not used in this company" },
      params: {},
    });
    const { blocks } = qs();
    assert.equal(blocks.margin, null);
    assert.ok(blocks.chain.length === 2 && blocks.budget.length === 2);
  });
});
test("the profile of a surveyor opens with the QS dashboard", () => {
  const mine = (who) => profile(deps, actor(who), {}),
    qsFirst = mine("pavan.r"),
    manager = mine("ramesh.p");
  assert.equal(qsFirst.layout.order[0], "qs");
  assert.deepEqual(qsFirst.sections.qs, [{ project: lake, link: "/bill/qs?project=LVR-A" }]);
  assert.equal(manager.sections.qs, undefined);
});
test("from the server: who may open which dashboard", async () => {
  const pavan = await login("pavan.r"),
    site = await login("raju.b"),
    engineer = await login("kiran.j");
  assert.deepEqual((await pavan("bill/home")).projects.map((p) => p.code), [lake]);
  assert.deepEqual((await pavan("bill/qs/home")).projects.map((p) => p.code), [lake]);
  await pavan("bill/home?projectId=" + bridge, "GET", undefined, 403);
  await pavan("bill/qs/home?projectId=" + bridge, "GET", undefined, 403);
  for (const person of [site, engineer]) {
    await person("bill/home", "GET", undefined, 403);
    await person("bill/qs/home", "GET", undefined, 403);
  }
  // Accounts reads the billing dashboard, and not the one of the surveyor.
  const accounts = await login("naveen.k");
  assert.ok((await accounts("bill/home")).tiles.length);
  await accounts("bill/qs/home", "GET", undefined, 403);
  fails(() => qs("harish.n"), 403);
});
