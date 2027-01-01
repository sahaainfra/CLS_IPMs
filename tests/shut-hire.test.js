import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, deps as base, login } from "./helpers/catchup.js";
import { advance, clock } from "./helpers/auth.js";
import { seedShutRows } from "../seeds/demo/shut.js";
import { withShut } from "../src/server/modules/shut/index.js";
import { createItem } from "../src/server/modules/shut/items.js";
import { createMove } from "../src/server/modules/shut/moves.js";
import {
  billStart,
  changeBill,
  createBill,
  dropBill,
  dueBills,
  listBills,
  oneBill,
  sendBill,
} from "../src/server/modules/shut/hireBills.js";
import { returnsView, unexplained } from "../src/server/modules/shut/returns.js";
import { costsView } from "../src/server/modules/shut/costs.js";
import { shutHome } from "../src/server/modules/shut/home.js";
import { rentOf, shortDays } from "../src/server/modules/shut/rent.js";
import { putSettings } from "../src/server/modules/shut/service.js";
import { reportFile, shutReport } from "../src/server/modules/shut/reports.js";
import { files } from "../src/server/modules/core/files/service.js";
import { chains } from "../src/server/platform/workflow/chains.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { createBill as enterBill } from "../src/server/modules/fin/ap.js";
import { postingEvents } from "../src/server/modules/fin/posting/all.js";
const deps = withShut({ ...base, clock }),
  s = store(deps, { companyId: "CLS", userId: "seed" }),
  one = (sql, ...args) => db.prepare(sql).get(...args),
  all = (sql, ...args) => db.prepare(sql).all(...args),
  nos = (n) => n * 1000,
  key = () => crypto.randomUUID(),
  lake = "LVR-A",
  bridge = "NH44-B",
  keeper = "naresh.p",
  picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url));
const item = (code) => one("SELECT * FROM shut_items WHERE code=?", code),
  place = (code) => one("SELECT id FROM shut_places WHERE code=?", code).id,
  partner = (code) => one("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?", code).id,
  ask = (call, who, body, params = {}, query = {}) =>
    call(deps, { actor: actor(who), body, params, query }, key()),
  fails = (call, status, words) =>
    assert.throws(call, (e) => {
      assert.equal(e.status, status, e.message);
      if (words) assert.match(e.message, words);
      return true;
    }),
  photo = (purpose = "SHUT_PIECES", who = keeper) => ({
    purpose,
    fileId: files(deps).generatedSitePhoto(actor(who), { projectId: lake, name: "p.png", purpose }, picture, key()).id,
  }),
  move = (kind, day, lines, more = {}) =>
    ask(createMove, keeper, {
      projectId: lake,
      kind,
      day,
      fromPlaceId: place("LVR-SY"),
      ...(kind === "RECEIVE" && { source: "HIRE", toPlaceId: place("LVR-SY") }),
      ...(["RECEIVE", "RETURN"].includes(kind) && { challanNo: "T-" + key().slice(0, 6), photos: [photo()] }),
      lines: lines.map(([id, n, x]) => ({ itemId: id, quantityMilli: nos(n), ...x })),
      ...more,
    }),
  hired = (code, more = {}) =>
    ask(createItem, keeper, {
      projectId: lake,
      ownership: "RENTED",
      code,
      name: "Test piece " + code,
      kind: "OTHER",
      unit: "NOS",
      vendorId: partner("KEH"),
      agreementNo: "T/1",
      ratePaise: 100,
      rateBasis: "DAY",
      damagePaise: 5000,
      lossPaise: 9000,
      ...more,
    }).id,
  act = (who, id, action = "approve", comment = "") => {
    const flow = workflow(deps),
      { taskId } = flow.protocol(actor(who), { docType: "SHUT_HIRE_BILL", docId: id });
    return flow.transition(actor(who), taskId, "act", { action, comment }, key());
  },
  queue = (id) =>
    all("SELECT event_name,amount_paise,party FROM core_posting_queue WHERE doc_id=?", id).map((r) => ({ ...r })),
  bill = () => one("SELECT * FROM shut_hire_bills WHERE bill_no='KEH/INV/1126'");
test.before(() => {
  advance(Date.parse("2026-12-18T06:30:00Z") - clock());
  assert.equal(seedShutRows(db, deps.config), 0);
});
const switched = (name, value) =>
  ask(putSettings, "ramesh.p", { key: name, projectId: lake, value, reason: "Trial for this test" });

test("the demo: the bill of November against the movements, item by item", () => {
  const d = ask(oneBill, keeper, undefined, { id: bill().id }),
    lines = Object.fromEntries(d.lines.map((l) => [l.item, l])),
    cup = lines["Cup-lock vertical 3 m, hired"];
  // 640 verticals for 18 days, then 600 for 12: the 40 that went back on 19 Nov
  // stand on the bill for 12 days more.
  assert.deepEqual(cup.ranges.map((r) => [r.milli / 1000, r.from, r.to, r.days]), [
    [640, "2026-11-01", "2026-11-18", 18],
    [600, "2026-11-19", "2026-11-30", 12],
  ]);
  assert.deepEqual([cup.heldMilli, cup.shortMilli, cup.billedMilli], [nos(18720), 0, nos(19200)]);
  assert.equal(cup.billedMilli - cup.heldMilli, nos(40 * 12));
  assert.deepEqual([cup.expectedPaise, cup.billedPaise, cup.differencePaise], [2246400, 2304000, 40 * 12 * 120]);
  for (const other of ["Cup-lock ledger 1.2 m, hired", "Adjustable prop 3 m, hired"])
    assert.equal(lines[other].differencePaise, 0);
  assert.deepEqual([d.expectedPaise, d.billedPaise, d.passedPaise], [4496400, 4554000, 4496400]);
  // The tax follows what is passed: 9 % and 9 %.
  assert.deepEqual([d.taxPaise, d.totalPaise], [2 * 404676, 4496400 + 2 * 404676]);
  // The props stood idle in the yard until slab 13 took them on 24 Nov.
  assert.equal(lines["Adjustable prop 3 m, hired"].idleMilli, nos(140 * 23));
});

test("approval: a late movement stops it, the bill enters Accounts once", () => {
  const { id } = bill();
  const sent = ask(sendBill, keeper, {}, { id });
  assert.deepEqual([sent.state, sent.waitingWith], ["SUBMITTED", ["Ramesh P"]]);
  fails(() => ask(sendBill, keeper, {}, { id }), 409);
  // Five pieces that came on 29 Nov are written down only now.
  const extra = hired("T-LATE");
  move("RECEIVE", "2026-11-29", [[extra, 5]]);
  fails(() => act("ramesh.p", id), 409, /movements changed/);
  act("ramesh.p", id, "return", "Look at the late papers");
  const back = ask(oneBill, keeper, undefined, { id });
  assert.deepEqual([back.state, back.sentBack, back.canChange], ["DRAFT", "Look at the late papers", true]);
  fails(() => ask(sendBill, keeper, {}, { id }), 409, /save it again/);
  const saved = ask(
    changeBill,
    keeper,
    {
      version: back.version,
      period: back.period,
      billNo: back.billNo,
      billOn: back.billOn,
      cgstPaise: back.cgstPaise,
      sgstPaise: back.sgstPaise,
      lines: back.lines.map((l) => ({ itemId: l.itemId, billedMilli: l.billedMilli, billedPaise: l.billedPaise })),
      send: true,
    },
    { id },
  );
  assert.deepEqual([saved.state, saved.lines.length, saved.passedPaise], ["SUBMITTED", back.lines.length + 1, 4496400]);
  fails(() => act("naresh.p", id), 403);
  act("ramesh.p", id);
  assert.deepEqual(queue(id), []);
  act("lakshmi.v", id);
  const total = 4496400 + 2 * 404676;
  assert.deepEqual(queue(id), [{ event_name: "shut.hire_bill.passed", amount_paise: total, party: "KEH" }]);
  assert.throws(() => act("lakshmi.v", id));
  assert.equal(queue(id).length, 1);
  assert.equal(one("SELECT approved_on d FROM shut_hire_bills WHERE id=?", id).d, "2026-12-18");
  assert.equal(one("SELECT final_act a FROM ntf_approval_alerts WHERE doc_id=?", id).a, "shut.hire_bill.approved");
  assert.equal(one("SELECT wbs_code w FROM core_posting_queue WHERE doc_id=?", id).w, "LVR-A.03.004");
  // What Accounts reads: rent, tax and the hirer, equal on both sides.
  const row = one("SELECT * FROM core_posting_queue WHERE doc_id=?", id),
    { parts, common } = postingEvents.get("shut.hire_bill.passed").read({ s, row, payload: {}, base: {} }),
    figure = Object.fromEntries(parts.map((p) => [p.figure, p.amountPaise]));
  const tds = one("SELECT tds_code code,tds_paise paise FROM shut_hire_bills WHERE id=?", id);
  assert.equal(tds.code, "194I-PLANT");
  assert.deepEqual(figure, { rent: 4496400, cgst: 404676, sgst: 404676, igst: 0, credit: total - tds.paise, tds: tds.paise });
  assert.deepEqual(common.partner, { code: "KEH", name: "Kurnool Equipment Hire" });
  // The rent counts for the TDS of the year, and is a cost of its work, once each.
  const counted = () =>
    all("SELECT partner_code p,section_code c,amount_paise a,tds_paise t FROM fin_ap_tds WHERE source_id=?", id).map((x) => ({ ...x }));
  assert.deepEqual(counted(), [{ p: "KEH", c: "194I-PLANT", a: 4496400, t: tds.paise }]);
  assert.deepEqual(
    all("SELECT wbs_code w,cost_code c,amount_paise a FROM bud_cost_entries WHERE doc_no=?", sent.reference).map((x) => ({ ...x })),
    [{ w: "LVR-A.03.004", c: "PLT-HIRE", a: 4496400 }],
  );
});

test("one bill is entered once, here or among the supplier bills of Accounts", () => {
  const accounts = (invoiceNo) =>
      enterBill(
        deps,
        actor("naveen.k"),
        {
          projectId: lake,
          kind: "DIRECT",
          place: "HO",
          department: "Accounts",
          expenseHead: "RENT",
          supplier: "KEH",
          invoiceNo,
          invoiceDate: "2026-12-02",
          totalPaise: 50000,
          lines: [{ costCode: "HOH-ADMIN", description: "Yard", amountPaise: 50000 }],
        },
        key(),
      ),
    ours = (billNo) =>
      ask(createBill, keeper, {
        projectId: lake,
        kind: "RENT",
        vendorId: partner("KEH"),
        period: "2026-10",
        wbsCode: "LVR-A.03.004",
        billNo,
        billOn: "2026-12-02",
        lines: [{ itemId: item("CUP-L 1.2M KEH").id, billedPaise: 1674000 }],
      });
  fails(() => accounts("keh inv 1126"), 409, /entered already: SHB-/);
  const theirs = accounts("KEH/0900");
  fails(() => ours("keh-900"), 409, new RegExp("there already: " + theirs.number));
});

test("the expected rent: the minimum period, a rate for a month and pieces that came later", () => {
  const a = hired("T-MIN", { minimumDays: 30 });
  move("RECEIVE", "2026-11-05", [[a, 10]]);
  move("RECEIVE", "2026-11-20", [[a, 6]]);
  // 8 leave on 25 Nov after 20 days, 4 on 10 Dec: two of the first and two of the second.
  move("RETURN", "2026-11-25", [[a, 8, { state: "READY" }]]);
  move("RETURN", "2026-12-10", [[a, 4, { state: "READY" }]]);
  const row = one("SELECT * FROM shut_items WHERE id=?", a),
    nov = rentOf(s, row, "2026-11"),
    dec = rentOf(s, row, "2026-12");
  assert.equal(nov.heldMilli, nos(10 * 20 + 6 * 5 + 8 * 6));
  assert.equal(nov.shortMilli, nos(8 * 10));
  assert.equal(nov.expectedPaise, (nov.heldMilli + nov.shortMilli) / 10);
  // The two of 5 Nov had 35 days, the two of 20 Nov only 20.
  assert.equal(dec.shortMilli, nos(2 * 10));
  assert.equal(shortDays(s, { projectId: lake, itemId: a, from: "2026-12-01", to: "2026-12-31", minimum: 0 }), 0);
  // A month is a whole month, a part of it goes by its days.
  const m = hired("T-MONTH", { rateBasis: "MONTH", ratePaise: 30000 });
  move("RECEIVE", "2026-10-16", [[m, 2]]);
  const monthly = one("SELECT * FROM shut_items WHERE id=?", m);
  assert.equal(rentOf(s, monthly, "2026-11").expectedPaise, 60000);
  assert.equal(rentOf(s, monthly, "2026-10").expectedPaise, Math.round((60000 * 16) / 31));
  // Moving a piece inside the yard changes no day, repair is not idle.
  move("REPAIR", "2026-11-11", [[m, 1]]);
  const mend = rentOf(s, monthly, "2026-11");
  assert.deepEqual([mend.expectedPaise, mend.idleMilli], [60000, nos(2 * 10 + 20)]);
  for (const id of [m]) {
    move("REPAIRED", "2026-12-01", [[id, 1]]);
    move("RETURN", "2026-12-02", [[id, 2, { state: "READY" }]]);
  }
});

test("a bill is checked: what is passed, reasons, one bill a month", () => {
  const start = ask(billStart, keeper, undefined, {}, { projectId: lake, period: "2026-10" }),
    ledger = item("CUP-L 1.2M KEH").id,
    vertical = item("CUP-V 3M KEH").id,
    body = (more = {}) => ({
      projectId: lake,
      kind: "RENT",
      vendorId: partner("KEH"),
      period: "2026-10",
      billNo: "KEH/INV/1026",
      billOn: "2026-11-02",
      wbsCode: "LVR-A.03.004",
      lines: [{ itemId: ledger, billedPaise: 1700000 }],
      ...more,
    }),
    raise = (more, who = keeper) => ask(createBill, who, body(more));
  assert.equal(start.items.find((i) => i.id === ledger).expectedPaise, 900 * 31 * 60);
  fails(() => raise({ period: "2026-13" }), 422, /month/);
  fails(() => raise({ period: "2026-12" }), 422, /month is not over/);
  fails(() => raise({ billNo: "" }), 422, /number of the bill/);
  fails(() => raise({ wbsCode: "LVR-A.99.999" }), 422, /carries the rent/);
  // Before 24 Nov none of the pieces stood on a component: the person names the work.
  fails(() => raise({ wbsCode: undefined }), 422, /carries the rent/);
  fails(() => raise({ billOn: "2026-12-19" }), 422);
  fails(() => raise({ lines: [] }), 422, /what the hirer billed/);
  fails(() => raise({ cgstPaise: 100, sgstPaise: 200 }), 422, /same amount/);
  fails(() => raise({ cgstPaise: 100, sgstPaise: 100, igstPaise: 5 }), 422, /or IGST/);
  fails(() => raise({ lines: [{ itemId: item("PROP 3M").id, billedPaise: 1 }] }), 422, /item of this hirer/);
  fails(() => raise({ lines: [{ itemId: ledger, billedPaise: 10, passedPaise: 11 }] }), 422, /more than the bill/);
  fails(() => raise({ lines: [{ itemId: ledger, billedPaise: 1700000, passedPaise: 1690000 }] }), 422, /say why/);
  fails(() => raise({ period: "2026-11", billNo: "X" }), 409, /has its bill already: SHB-/);
  fails(() => raise({ billNo: "keh/inv/1126" }), 409, /there already: SHB-/);
  const made = raise();
  // An item that we had and that is not on the bill stands there with nothing billed.
  assert.deepEqual(
    made.lines.filter((l) => l.itemId === vertical).map((l) => [l.heldMilli, l.billedPaise, l.passedPaise]),
    [[nos(640 * 31), 0, 0]],
  );
  assert.equal(made.passedPaise, 900 * 31 * 60);
  const changed = ask(changeBill, keeper, body({ version: made.version, lines: [{ itemId: ledger, billedPaise: 1700000, passedPaise: 1700000, reason: "Loading agreed on the phone" }] }), { id: made.id });
  assert.deepEqual([changed.passedPaise, changed.lines.length], [1700000, made.lines.length]);
  fails(() => ask(changeBill, keeper, body({ version: made.version }), { id: made.id }), 409, /Record changed/);
  // Only its maker changes or removes a draft, and the month is free again.
  fails(() => ask(dropBill, "raju.k", {}, { id: made.id }), 403);
  ask(dropBill, keeper, {}, { id: made.id });
  fails(() => ask(oneBill, keeper, undefined, { id: made.id }), 404);
});

test("returns and claims: our papers beside what the hirer asks", () => {
  const view = () => ask(returnsView, keeper, undefined, {}, { projectId: lake }).rows,
    rowOf = (code) => view().find((r) => r.code === code),
    cup = rowOf("CUP-V 3M KEH");
  assert.deepEqual(
    [cup.receivedMilli, cup.returnedMilli, cup.goodMilli, cup.lostMilli, cup.withUsMilli, cup.differenceMilli],
    [nos(640), nos(40), nos(40), 0, nos(600), 0],
  );
  assert.deepEqual(cup.papers.map((p) => [p.day, p.condition, p.photos, p.note]), [["2026-11-19", "Ready", 1, "Counted and photographed, all good"]]);
  const p = hired("T-CLAIM");
  move("RECEIVE", "2026-12-01", [[p, 20]]);
  const loss = move("LOSS", "2026-12-10", [[p, 3, { state: "READY", outcome: "SCRAP" }], [p, 2, { state: "READY", outcome: "LOST" }]], {
      responsiblePartnerId: partner("BHC"),
      reason: "Lorry turned over",
      photos: [photo("SHUT_DAMAGE")],
    }),
    claim = (lines, more = {}) =>
      ask(createBill, keeper, { projectId: lake, kind: "CLAIM", vendorId: partner("KEH"), billNo: "KEH/D/" + key().slice(0, 5), billOn: "2026-12-16", lines, ...more }),
    asked = { itemId: p, outcome: "SCRAP", billedMilli: nos(5), billedPaise: 25000 };
  // The paper of the loss is not approved: we know of nothing yet.
  const early = claim([asked]);
  assert.deepEqual([early.expectedPaise, early.passedPaise], [0, 0]);
  ask(dropBill, keeper, {}, { id: early.id });
  const flow = workflow(deps);
  for (const who of ["ramesh.p", "lakshmi.v"]) {
    const { taskId } = flow.protocol(actor(who), { docType: "SHUT_LOSS", docId: loss.id });
    flow.transition(actor(who), taskId, "act", { action: "approve", comment: "" }, key());
  }
  move("RETURN", "2026-12-18", [[p, 3, { state: "SCRAP" }], [p, 15, { state: "READY" }]], { reason: "Three are bent" });
  const back = rowOf("T-CLAIM");
  assert.deepEqual([back.returnedMilli, back.damagedMilli, back.lostMilli, back.withUsMilli, back.differenceMilli], [nos(18), nos(3), nos(2), 0, 0]);
  // Five are claimed and three are on our paper: three at the agreed rate.
  const made = claim([asked, { itemId: p, outcome: "LOST", billedMilli: nos(2), billedPaise: 18000 }], { igstPaise: 7740 }),
    [bent, gone] = made.lines;
  assert.deepEqual([bent.heldMilli, bent.expectedPaise, bent.passedPaise], [nos(3), 15000, 15000]);
  assert.deepEqual([gone.heldMilli, gone.expectedPaise, gone.passedPaise], [nos(2), 18000, 18000]);
  assert.ok(bent.papers.some((x) => x.note === "Three are bent" && x.photos === 1));
  assert.equal(made.totalPaise, 33000 + Math.round((7740 * 33000) / 43000));
  // The same pieces are not claimed twice.
  const again = claim([{ ...asked, billedMilli: nos(1), billedPaise: 5000 }]);
  assert.deepEqual([again.lines[0].heldMilli, again.passedPaise], [0, 0]);
  ask(dropBill, keeper, {}, { id: again.id });
  fails(() => claim([asked, asked]), 422, /once each/);
  fails(() => claim([{ ...asked, outcome: "READY" }]), 422, /damaged or missing/);
  ask(sendBill, keeper, {}, { id: made.id });
  act("ramesh.p", made.id);
  act("lakshmi.v", made.id);
  assert.deepEqual(queue(made.id).map((q) => q.amount_paise), [made.totalPaise]);
  assert.deepEqual([rowOf("T-CLAIM").claimedMilli, rowOf("T-CLAIM").agreedMilli], [nos(7), nos(5)]);
  assert.deepEqual(unexplained(s, lake), []);
});

test("the cost of our own: purchase, repair, one use and one m²", () => {
  const d = ask(costsView, keeper, undefined, {}, { projectId: lake }),
    plate = d.rows.find((r) => r.code === "PLATE 600X1200"),
    prop = d.rows.find((r) => r.code === "PROP 3M");
  // ₹1,850 over 75 uses, ₹2,774 of repairs over 1,030 uses, 0.72 m² a plate.
  assert.deepEqual([plate.buyPaise, plate.mendPaise, plate.usePaise, plate.squarePaise], [2467, 269, 2736, 3800]);
  assert.deepEqual([prop.usePaise, prop.squarePaise], [575, null]);
  // The columns of level 12 stand on the WBS code of the pour areas; steel and piles do not count.
  assert.deepEqual(d.months.map((m) => [m.project, m.month, m.squareMilli]), [[lake, "2026-12", 96000]]);
  const home = ask(shutHome, keeper, undefined, {}, { projectId: lake });
  assert.deepEqual([home.cost.item, home.cost.squarePaise], ["Shuttering plate 600 × 1200", 3800]);
  // A figure that is missing is named and not guessed.
  const bare = ask(createItem, keeper, { projectId: lake, ownership: "OWN", code: "T-OWN", name: "Own without a cost", kind: "OTHER", unit: "NOS" });
  ask(createMove, keeper, { projectId: lake, kind: "RECEIVE", source: "OPENING", toPlaceId: place("LVR-SY"), lines: [{ itemId: bare.id, quantityMilli: nos(2) }] });
  const row = ask(costsView, keeper, undefined, {}, { projectId: lake }).rows.find((r) => r.code === "T-OWN");
  assert.deepEqual([row.usePaise, row.squarePaise, row.missing], [null, null, ["No purchase cost", "No expected uses"]]);
  fails(() => move("REPAIRED", "2026-12-18", [[item("PLATE 600X1200").id, 1, { repairPaise: -5 }]]), 422, /repair cost/);
});

test("rights, the other project, the switches and the money", async () => {
  const { id } = bill(),
    q = { projectId: lake };
  // The Construction Manager sees the bill and no amounts.
  const plain = ask(oneBill, "ramya.d", undefined, { id });
  assert.ok(!("billedPaise" in plain) && !("ratePaise" in plain.lines[0]) && !("taxPaise" in plain));
  assert.ok(!("squarePaise" in ask(costsView, "ramya.d", undefined, {}, q).rows[0]));
  assert.equal(ask(shutHome, "ramya.d", undefined, {}, q).cost, null);
  assert.ok(ask(listBills, "ramya.d", undefined, {}, q).rows.every((r) => !("billedPaise" in r)));
  fails(() => ask(createBill, "ramya.d", { projectId: lake, kind: "RENT" }), 403);
  fails(() => ask(oneBill, "yadagiri.m", undefined, { id }), 404);
  for (const call of [listBills, returnsView, costsView]) {
    fails(() => ask(call, "yadagiri.m", undefined, {}, q), 403);
    fails(() => ask(call, "swathi.g", undefined, {}, {}), 403);
  }
  assert.equal(ask(listBills, "yadagiri.m", undefined, {}, { projectId: bridge }).rows.length, 0);
  // The server answers in the same way, and a replay makes no second bill.
  const user = await login(keeper),
    body = { projectId: lake, kind: "RENT", vendorId: partner("KEH"), period: "2026-10", wbsCode: "LVR-A.03.004", billNo: "KEH/INV/1026", billOn: "2026-11-02", lines: [{ itemId: item("CUP-L 1.2M KEH").id, billedPaise: 1674000 }] },
    same = key(),
    first = await user("shut/hire-bills", "POST", body, 201, same);
  assert.equal((await user("shut/hire-bills", "POST", body, 201, same)).id, first.id);
  assert.equal((await user("shut/hire-bills?projectId=" + lake)).rows.filter((r) => r.billNo === body.billNo).length, 1);
  for (const path of ["start", first.id]) await user("shut/hire-bills/" + path + "?projectId=" + lake);
  for (const path of ["returns", "costs"]) await user("shut/" + path + "?projectId=" + lake);
  const cm = await login("ramya.d"),
    history = async (who) => JSON.stringify(await who("core/audit/record?entityType=shut_hire_bills&entityId=" + first.id));
  assert.match(await history(user), /billed_paise/);
  assert.doesNotMatch(await history(cm), /billed_paise/);
  await user("shut/hire-bills/" + first.id + "/drop", "POST", {});
  // The switches of the project.
  switched("shut.opt.hire_bill_check", false);
  fails(() => ask(createBill, keeper, body), 409, /switched off/);
  assert.equal(ask(listBills, keeper, undefined, {}, q).off, true);
  assert.equal(ask(returnsView, keeper, undefined, {}, q).off, true);
  assert.deepEqual(ask(shutHome, keeper, undefined, {}, q).due, []);
  switched("shut.opt.hire_bill_check", null);
  switched("shut.opt.own_cost", false);
  assert.deepEqual([ask(costsView, keeper, undefined, {}, q).off, ask(shutHome, keeper, undefined, {}, q).cost], [true, null]);
  switched("shut.opt.own_cost", null);
});

test("the month close, the reports and the steps", async () => {
  // October has no bill, November is passed.
  assert.deepEqual(dueBills(s, lake, "2026-10"), ["Kurnool Equipment Hire · No hire bill for Oct 2026"]);
  assert.deepEqual(dueBills(s, lake, "2026-11"), []);
  assert.deepEqual(dueBills(s, bridge, "2026-11"), []);
  for (const report of ["hire-bills", "returns", "own-cost"]) {
    const data = shutReport(deps, actor(keeper), report, { projectId: lake });
    assert.ok(data.rows.length, report);
    for (const format of ["xlsx", "pdf"]) {
      const file = await reportFile(deps, { actor: actor(keeper), params: { key: report }, query: { projectId: lake, format } });
      assert.ok(file.bytes.length > 1000);
      if (format === "pdf") assert.equal(file.faults.length, 0, report + JSON.stringify(file.faults));
    }
  }
  const money = (who) => shutReport(deps, actor(who), "hire-bills", { projectId: lake }).columns.some((c) => c.key === "billed");
  assert.deepEqual([money(keeper), money("ramya.d")], [true, false]);
  assert.deepEqual(JSON.parse(one("SELECT steps FROM wf_definitions WHERE chain='SHUT_HIRE_BILL' AND active=1").steps), chains.SHUT_HIRE_BILL);
});
