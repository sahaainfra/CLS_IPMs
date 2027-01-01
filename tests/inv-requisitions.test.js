import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor, startAt } from "./helpers/catchup.js";
import {
  all,
  bridge,
  bring,
  decide,
  inside,
  itemRow,
  key,
  lake,
  moment,
  photo,
  postIt,
  receive,
  refuses,
  row,
  storeId,
  vendorId,
} from "./helpers/receipts.js";
import {
  allocate,
  askProcurement,
  cancelRequisition,
  createRequisition,
  listRequisitions,
  oneRequisition,
  releaseReserved,
  requisitionStock,
} from "../src/server/modules/inv/requisitions.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { gate } from "../src/server/modules/bud/ledger.js";
import { store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { seedReqRows } from "../seeds/demo/inv-work.js";
startAt("2027-01-02T06:00:00Z");
const now = moment("2026-12-18T06:00Z"),
  steel = "TMT Fe550D · Reinforcement",
  slabs = "LVR-A.04.002";
const facts = (id, who = "naresh.p", deps = now) =>
    oneRequisition(deps, actor(who), id),
  // A requisition of one line for the steel of the Lakeview slabs.
  ask = (quantityMilli, body = {}, line = {}, who = "kiran.j", deps = now) =>
    createRequisition(
      deps,
      actor(who),
      {
        projectId: lake,
        storeId: storeId("LVR-MS"),
        needBy: "2026-12-22",
        purpose: "Slab 13 Tower B",
        lines: [
          { wbsCode: slabs, itemId: itemRow(steel).id, quantityMilli, ...line },
        ],
        ...body,
      },
      key(),
    ),
  give = (id, quantityMilli, who = "naresh.p", deps = now) =>
    allocate(deps, actor(who), id, {
      lines: [{ lineId: facts(id, who, deps).lines[0].id, quantityMilli }],
    }),
  drop = (id, who, deps = now) =>
    cancelRequisition(deps, actor(who), id, key()),
  agreed = (quantityMilli, body, line) => {
    const r = ask(quantityMilli, body, line);
    if (r.state === "SUBMITTED") {
      decide(now, "naresh.p", "INV_REQ", r.id);
      decide(now, "ramesh.p", "INV_REQ", r.id);
    }
    return facts(r.id);
  };
const revision = () =>
  row(
    "SELECT * FROM bud_documents WHERE project_id=? AND kind='BUDGET' AND state='SUBMITTED'",
    lake,
  );
// Rev 1 of Lakeview with more steel than Rev 0.
const moreSteel = () =>
  db
    .prepare(
      "UPDATE bud_lines SET quantity_milli=2200000,amount_paise=amount_paise+60*rate_paise WHERE budget_id=? AND wbs_code=?",
    )
    .run(revision().id, slabs);
test("the demo requisitions: gate, plan, approval and allocation", () => {
  const first = facts("SRQ-0014"),
    [line] = first.lines;
  assert.deepEqual(
    [
      first.label,
      first.raisedBy,
      first.needBy,
      first.amountPaise,
      first.approval,
      line.quantityMilli,
      line.allocatedMilli,
      line.gateWords,
      line.planWords,
    ],
    [
      "Partly allocated",
      "Kiran J",
      "2026-12-20",
      120510000,
      ["₹5 lakh or more"],
      18000,
      11620,
      "Within budget · Rev 0",
      "In the December plan",
    ],
  );
  assert.deepEqual(
    all(
      `SELECT u.name,substr(t.updated_at,1,10) AS day FROM wf_tasks t JOIN wf_instances i ON i.id=t.instance_id JOIN iam_users u ON u.id=t.updated_by
       WHERE i.doc_id=? AND t.action='approve' ORDER BY t.seq`,
      first.id,
    ),
    [
      { name: "Naresh P", day: "2026-12-16" },
      { name: "Ramesh P", day: "2026-12-17" },
    ],
  );
  const second = facts("SRQ-0016", "gopal.k");
  assert.deepEqual(
    [
      second.label,
      second.lines[0].gateWords.split(" · ")[0],
      second.lines[0].planWords,
      second.lines[0].revision.reasonType,
      second.sent,
    ],
    [
      "Blocked by budget",
      "Not in the approved budget",
      "No approved plan for December",
      "NEW_ITEM",
      false,
    ],
  );
  assert.equal(seedReqRows(db, now.config), 0);
});
test("the four words of the budget at ALLOC count what the work has, not what was ordered", () => {
  inside(() => {
    const words = (milli) => ask(milli).lines[0].gateWords,
      person = actor("ramesh.p"),
      g = {
        deps: now,
        actor: person,
        s: store(now, person),
        projectId: lake,
      },
      asked = (stage) =>
        gate(
          g,
          {
            stage,
            wbsCode: slabs,
            item: steel,
            quantityMilli: 2000000,
            amountPaise: 0,
          },
          false,
          false,
        );
    // Every tonne of the line is ordered, so buying more is stopped.
    assert.equal(asked("PR").blocked, true);
    assert.equal(asked("ALLOC").blocked, false);
    assert.equal(words(2101580), "Within budget · Rev 0");
    assert.match(
      words(2101581),
      /^Over budget: blocked · 2101\.580 MT left in Rev 0/,
    );
    moreSteel();
    assert.match(
      words(2101581),
      /^Waiting for a revision · Allowed once Rev 1 is approved \(waiting with/,
    );
    assert.match(words(2300000), /^Over budget: blocked/);
    // What was issued counts at both stages of the store.
    const before = asked("ISSUE").quantityLeft;
    assert.equal(before, 2113200);
  });
  inside(() =>
    assert.match(
      ask(1000, {}, { wbsCode: "LVR-A.01" }).lines[0].gateWords,
      /^Not in the approved budget/,
    ),
  );
});
test("in the plan, within budget and under ₹5 lakh needs no approval", () => {
  inside(() => {
    // SRQ-0014 has the 18 MT of the month until it is cancelled.
    assert.equal(
      ask(7000).lines[0].planWords,
      "More than the December plan: 18.000 MT planned, 25.000 MT asked",
    );
  });
  inside(() => {
    drop("SRQ-0014", "naresh.p");
    const small = ask(7000);
    assert.deepEqual(
      [small.state, small.label, small.sent, small.approval],
      [
        "APPROVED",
        "To allocate",
        false,
        ["In the plan, within budget and below ₹5 lakh"],
      ],
    );
    drop(small.id, "kiran.j");
    // 7.468 MT is ₹4,99,982.60 and 7.469 MT is ₹5,00,049.55.
    const edge = ask(7468);
    assert.deepEqual([edge.amountPaise, edge.state], [49998260, "APPROVED"]);
    drop(edge.id, "kiran.j");
    const large = ask(7469);
    assert.deepEqual([large.amountPaise, large.state], [50004955, "SUBMITTED"]);
    refuses(
      () => give(large.id, 1000),
      422,
      /Not allocated and not issued until Ramesh P approves/,
    );
    assert.deepEqual(large.waitingWith.names.sort(), ["Naresh P", "Raju K"]);
    decide(now, "naresh.p", "INV_REQ", large.id);
    assert.deepEqual(facts(large.id).waitingWith.names, ["Ramesh P"]);
    decide(now, "ramesh.p", "INV_REQ", large.id);
    assert.equal(facts(large.id).label, "To allocate");
    drop(large.id, "naresh.p");
    // January has no approved plan yet.
    assert.deepEqual(
      [
        ask(1000, { needBy: "2027-01-10" }).state,
        ask(1000, { needBy: "2027-01-10" }).lines[0].planWords,
      ],
      ["SUBMITTED", "No approved plan for January"],
    );
  });
});
test("a stopped line is never approved or allocated", () => {
  inside(() => {
    refuses(
      () => give("SRQ-0016", 1000, "yadagiri.m"),
      409,
      /budget stops this requisition/,
    );
    // No approver was asked, and the protocol says what stops it.
    const stopped = workflow(now).protocol(actor("venkat.s"), {
      docType: "INV_REQ",
      docId: facts("SRQ-0016", "gopal.k").id,
    });
    assert.deepEqual(
      [stopped.instanceId, stopped.status, stopped.canAct, stopped.blocked],
      [null, "DRAFT", [], "The budget stops this requisition"],
    );
    // The budget can move while the paper waits: other work takes the steel.
    const waits = ask(2100000);
    assert.equal(waits.state, "SUBMITTED");
    decide(now, "naresh.p", "INV_REQ", waits.id);
    db.prepare(
      "UPDATE inv_reservations SET quantity_milli=60000 WHERE quantity_milli=11620",
    ).run();
    refuses(
      () => decide(now, "ramesh.p", "INV_REQ", waits.id),
      422,
      /Over budget: blocked/,
    );
    assert.equal(facts(waits.id).state, "SUBMITTED");
    // Sent back, it cannot come again before the budget has room.
    decide(now, "ramesh.p", "INV_REQ", waits.id, "return");
    const flow = workflow(now),
      raiser = actor("kiran.j"),
      { instanceId } = flow.protocol(raiser, {
        docType: "INV_REQ",
        docId: waits.id,
      });
    inside(() =>
      refuses(
        () => flow.transition(raiser, instanceId, "resubmit", {}, key()),
        422,
        /Over budget: blocked/,
      ),
    );
    assert.equal(drop(waits.id, "kiran.j").state, "CANCELLED");
  });
  // The gate is asked again when the stock is kept aside.
  inside(() => {
    const r = agreed(20000);
    db.prepare(
      "UPDATE inv_requisition_lines SET wbs_code='LVR-A.01' WHERE requisition_id=?",
    ).run(r.id);
    refuses(() => give(r.id, 1000), 422, /Not in the approved budget/);
  });
});
test("only free stock is kept aside: not reserved, not on hold", () => {
  inside(() => {
    bring(now, "LVR-MS", steel, 26800, 6695000);
    const r = agreed(40000),
      free = () => facts(r.id).lines[0].stock;
    assert.deepEqual(
      [free().stockMilli, free().reservedMilli, free().freeMilli],
      [38420, 11620, 26800],
    );
    refuses(
      () => give(r.id, 26801),
      422,
      /only 26\.800 MT is free\. In stock 38\.420, on hold 0\.000, reserved 11\.620/,
    );
    // New steel waits for its test.
    const load = receive(now, "naresh.p", {
      storeId: storeId("LVR-MS"),
      withoutOrder: true,
      kind: "PO_TO_COME",
      vendorId: vendorId("DTT"),
      lines: [{ itemCode: itemRow(steel).code, deliveredMilli: 5000 }],
    });
    photo(now, "naresh.p", load.id);
    postIt(now, "naresh.p", load.id);
    assert.deepEqual(
      [free().stockMilli, free().heldMilli, free().freeMilli],
      [43420, 5000, 26800],
    );
    refuses(() => give(r.id, 27000), 422, /on hold 5\.000/);
    refuses(() => give(r.id, 0), 422, /Enter a quantity/);
    refuses(() => give(r.id, 40001), 422, /only 40\.000 MT is left/);
    assert.equal(give(r.id, 20000).label, "Partly allocated");
    assert.equal(give(r.id, 6800).lines[0].allocatedMilli, 26800);
    assert.equal(free().freeMilli, 0);
    // One row of the ledger of reservations for each line.
    assert.equal(
      all(
        "SELECT quantity_milli FROM inv_reservations WHERE requisition_line_id=?",
        facts(r.id).lines[0].id,
      )[0].quantity_milli,
      26800,
    );
    refuses(() => give(r.id, 1000, "kiran.j"), 403, /./);
    // Released and cancelled, the stock is free again.
    const [line] = facts(r.id).lines;
    assert.equal(
      releaseReserved(now, actor("naresh.p"), r.id, line.id).label,
      "To allocate",
    );
    assert.equal(free().freeMilli, 26800);
    refuses(
      () => releaseReserved(now, actor("naresh.p"), r.id, line.id),
      409,
      /Nothing is reserved/,
    );
    give(r.id, 5000);
    assert.equal(drop(r.id, "naresh.p").state, "CANCELLED");
    assert.equal(facts("SRQ-0014").lines[0].stock.freeMilli, 26800);
    refuses(() => drop(r.id, "naresh.p"), 409, /cannot be cancelled/);
  });
});
test("a part without stock names what covers it; the rest can be asked for", () => {
  inside(() => {
    const { id, lines } = facts("SRQ-0014");
    assert.deepEqual(
      [lines[0].stock.freeMilli, lines[0].shortMilli, lines[0].missingMilli],
      [0, 6380, 0],
    );
    assert.deepEqual(
      lines[0].cover.map((c) => [c.reference, c.coversMilli, c.words]),
      [["PO-0415", 6380, "Waiting for a revision"]],
    );
    refuses(
      () => askProcurement(now, actor("naresh.p"), id, lines[0].id, key()),
      409,
      /covered already/,
    );
    // The form answers the same for a line that is being typed.
    const typed = requisitionStock(now, actor("kiran.j"), {
      projectId: lake,
      storeId: storeId("LVR-MS"),
      itemId: itemRow(steel).id,
      wbsCode: slabs,
      quantityMilli: 6380,
      needBy: "2026-12-22",
    });
    assert.deepEqual(
      [typed.shortMilli, typed.cover[0].reference, typed.inPlan],
      [6380, "PO-0415", false],
    );
    // More than the order and the indents on the way.
    const more = agreed(70000),
      [line] = more.lines,
      missing = line.missingMilli;
    assert.ok(missing > 0 && line.canAsk);
    const pressed = key(),
      before = row("SELECT count(*) n FROM proc_indents").n,
      send = () =>
        askProcurement(now, actor("kiran.j"), more.id, line.id, pressed);
    const { indent, requisition } = send();
    assert.equal(indent.with, "Sunil T");
    assert.deepEqual(
      all(
        `SELECT i.state,i.project_id,l.wbs_code,l.item_id,l.quantity_milli,l.unit,i.need_by FROM proc_indents i JOIN proc_indent_lines l ON l.indent_id=i.id WHERE i.id=?`,
        indent.id,
      ),
      [
        {
          state: "DRAFT",
          project_id: lake,
          wbs_code: slabs,
          item_id: itemRow(steel).id,
          quantity_milli: missing,
          unit: "MT",
          need_by: "2026-12-22",
        },
      ],
    );
    assert.equal(
      all("SELECT 1 FROM wf_instances WHERE doc_id=?", indent.id).length,
      0,
    );
    assert.equal(row("SELECT count(*) n FROM proc_indents").n, before + 1);
    assert.deepEqual(
      [
        requisition.lines[0].missingMilli,
        requisition.lines[0].cover.at(-1).reference,
      ],
      [0, indent.reference],
    );
    refuses(send, 409, /covered already/);
  });
});
test("an approved revision asks a waiting line again and sends it on", () => {
  inside(() => {
    moreSteel();
    const r = ask(2150000);
    assert.deepEqual([r.state, r.label], ["BLOCKED", "Waiting for a revision"]);
    const still = ask(2300000);
    for (const who of ["mahesh.r", "ravi.s"])
      decide(now, who, "BUD_BUDGET", revision()?.id ?? "");
    const after = facts(r.id);
    assert.deepEqual(
      [after.state, after.lines[0].gateWords, after.waitingWith.names],
      ["SUBMITTED", "Within budget · Rev 1", ["Naresh P", "Raju K"]],
    );
    assert.equal(facts(still.id).state, "BLOCKED");
    assert.equal(facts("SRQ-0016", "gopal.k").state, "BLOCKED");
  });
});
test("stock reserved for more than a week after its day comes to the Storekeeper", () => {
  const titles = (time, who) =>
    invNeeds(moment(time), actor(who), lake)
      .filter((n) => /Reserved stock/.test(n.title))
      .map((n) => n.detail);
  assert.deepEqual(titles("2026-12-27T06:00Z", "naresh.p"), []);
  assert.deepEqual(titles("2026-12-28T06:00Z", "naresh.p"), [
    steel + " · 11.620 MT · SRQ-0014",
  ]);
  assert.deepEqual(titles("2026-12-28T06:00Z", "ramesh.p"), []);
});
test("a requisition is checked before it is made", () => {
  inside(() => {
    refuses(() => ask(0), 422, /Enter a quantity/);
    refuses(() => ask(1.5), 422, /Enter a quantity/);
    refuses(() => ask(1000, { needBy: "2026-12-17" }), 422, /need-by date/);
    refuses(() => ask(1000, { purpose: " " }), 422, /what the material is/);
    refuses(() => ask(1000, { lines: [] }), 422, /Add a line/);
    refuses(
      () => ask(1000, { storeId: storeId("NH44-MS") }),
      422,
      /Choose a store/,
    );
    refuses(
      () => ask(1000, {}, { wbsCode: "NH44-B.05" }),
      422,
      /WBS code of this project/,
    );
    refuses(
      () => ask(1000, {}, { itemId: itemRow(steel, bridge).id }),
      422,
      /Choose an item/,
    );
    refuses(
      () => ask(1000, {}, { budgetLineId: "other" }),
      409,
      /budget line has changed/,
    );
    const two = { wbsCode: slabs, itemId: itemRow(steel).id };
    refuses(
      () =>
        ask(1000, {
          lines: [
            { ...two, quantityMilli: 1000 },
            { ...two, quantityMilli: 2000 },
          ],
        }),
      422,
      /twice/,
    );
  });
});
test("the routes: allowed, not allowed, other project, and one copy of a second press", async () => {
  const site = await login("kiran.j"),
    keeper = await login("naresh.p"),
    pm = await login("ramesh.p"),
    other = await login("gopal.k"),
    outside = await login("kavitha.n");
  const list = await site("inv/requisitions?projectId=LVR-A");
  assert.deepEqual(
    list.rows.map((r) => r.reference),
    ["SRQ-0014", "SRQ-0002", "SRQ-0001"],
  );
  assert.deepEqual(list.counts, { "Partly allocated": 1, Done: 2 });
  assert.deepEqual((await site("inv/requisitions?status=Done")).page, {
    page: 1,
    size: 50,
    total: 2,
  });
  await site("inv/requisitions?status=Lost", "GET", undefined, 422);
  await site("inv/requisitions?size=500", "GET", undefined, 422);
  await other("inv/requisitions?projectId=LVR-A", "GET", undefined, 403);
  await outside("inv/requisitions", "GET", undefined, 403);
  await other("inv/requisitions/SRQ-0014", "GET", undefined, 403);
  await site("inv/requisitions/SRQ-9999", "GET", undefined, 404);
  const answer = await site("bud/check", "POST", {
    projectId: lake,
    stage: "ALLOC",
    wbsCode: slabs,
    item: steel,
    quantityMilli: 1000,
    amountPaise: 0,
  });
  assert.equal(answer.blocked, false);
  await site(
    "bud/check",
    "POST",
    {
      projectId: lake,
      stage: "PO",
      wbsCode: slabs,
      item: steel,
      quantityMilli: 1000,
      amountPaise: 0,
    },
    403,
  );
  const [found] = await site(
    `inv/requisitions/search?projectId=LVR-A&kind=item&wbsCode=${slabs}&q=tmt`,
  );
  assert.deepEqual(
    [found.name, found.unit, found.inBudget],
    [steel, "MT", true],
  );
  assert.equal(
    (await site("inv/requisitions/search?projectId=LVR-A&kind=wbs&q=TMT"))[0]
      .code,
    slabs,
  );
  await pm(
    "inv/requisitions/search?projectId=LVR-A&kind=wbs",
    "GET",
    undefined,
    403,
  );
  const [place] = await site(
      "inv/requisitions/search?projectId=LVR-A&kind=store",
    ),
    body = {
      projectId: lake,
      storeId: place.id,
      needBy: "2027-01-20",
      purpose: "Slab 15 Tower B",
      lines: [
        {
          wbsCode: slabs,
          budgetLineId: found.budgetLineId,
          itemId: found.id,
          quantityMilli: 2000,
        },
      ],
    };
  await pm("inv/requisitions", "POST", body, 403);
  await other("inv/requisitions", "POST", body, 403);
  const made = await site("inv/requisitions", "POST", body, 201, "press-1"),
    again = await site("inv/requisitions", "POST", body, 201, "press-1");
  assert.equal(again.id, made.id);
  const stockPath = `inv/requisitions/stock?projectId=LVR-A&storeId=${place.id}&itemId=${encodeURIComponent(found.id)}&wbsCode=${slabs}&quantityMilli=1000`;
  assert.equal((await site(stockPath)).stock.stockMilli, 11620);
  await other(stockPath, "GET", undefined, 403);
  bring(now, "LVR-MS", steel, 1000, 6695000);
  const [line] = made.lines,
    path = "inv/requisitions/" + made.id,
    lines = [{ lineId: line.id, quantityMilli: 1000 }];
  await site(path + "/allocate", "POST", { lines }, 403);
  await keeper(path + "/allocate", "POST", { lines }, 422);
  decide(now, "naresh.p", "INV_REQ", made.id);
  decide(now, "ramesh.p", "INV_REQ", made.id);
  const held = await keeper(path + "/allocate", "POST", { lines });
  assert.equal(held.lines[0].reservedMilli, 1000);
  await pm(path + `/lines/${line.id}/release`, "POST", {}, 403);
  assert.equal(
    (await keeper(path + `/lines/${line.id}/release`, "POST", {})).label,
    "To allocate",
  );
  await site(path + `/lines/${line.id}/ask-procurement`, "POST", {}, 409);
  await other(path + `/lines/${line.id}/ask-procurement`, "POST", {}, 403);
  await pm(path + "/cancel", "POST", {}, 403);
  assert.equal((await site(path + "/cancel", "POST", {})).label, "Cancelled");
  assert.ok(
    all(
      "SELECT 1 FROM core_audit WHERE entity='inv_requisitions' AND record_id=?",
      made.id,
    ).length >= 3,
  );
});
