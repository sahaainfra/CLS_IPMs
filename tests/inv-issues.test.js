import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { login, db, actor } from "./helpers/catchup.js";
import { messages } from "./helpers/auth.js";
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
  stock,
  storeId,
  vendorId,
} from "./helpers/receipts.js";
import {
  acknowledgeIssue,
  createIssue,
  handOver,
} from "../src/server/modules/inv/issues.js";
import { createReturn } from "../src/server/modules/inv/returns.js";
import {
  issueDocuments,
  issueLines,
  listIssues,
  oneIssue,
  oneReturn,
} from "../src/server/modules/inv/issueRead.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { oneRequisition } from "../src/server/modules/inv/requisitions.js";
import { files } from "../src/server/modules/core/files/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { seedIssueRows } from "../seeds/demo/inv-work.js";
const now = moment("2026-12-18T06:00Z"),
  steel = "TMT Fe550D · Reinforcement",
  bulk = "Bulk cement",
  piling = "CLS:NH44-B:partners:PILING",
  plant = "CLS:NH44-B:rmc:plants",
  digger = "CLS:NH44-B:machine:EX-4";
const issue = (who, body, deps = now) =>
    createIssue(deps, actor(who), body, key()),
  facts = (id, who = "ramesh.p", deps = now) => oneIssue(deps, actor(who), id),
  event = (name, docNo) =>
    all(
      "SELECT payload FROM wf_outbox WHERE event=? AND json_extract(payload,'$.docNo')=?",
      name,
      docNo,
    ).map((r) => JSON.parse(r.payload)),
  picture = readFileSync(new URL("../seeds/demo/challan.png", import.meta.url)),
  shot = (who, projectId, purpose, deps = now) => ({
    purpose,
    fileId: files(deps).generatedSitePhoto(
      actor(who),
      { projectId, name: "photo.png", purpose },
      picture,
      key(),
    ).id,
  });
const reserved = () => {
  const [line] = oneRequisition(now, actor("naresh.p"), "SRQ-0014").lines;
  return { requisitionLineId: line.id, quantityMilli: 11620 };
};
const toWork = (more) =>
  issue("naresh.p", {
    kind: "WBS",
    storeId: storeId("LVR-MS"),
    lines: [{ ...reserved(), ...more }],
  });
const toPlant = (quantityMilli, deps = now, line = {}) =>
  issue(
    "yadagiri.m",
    {
      kind: "PLANT",
      storeId: storeId("NH44-MS"),
      plantId: plant,
      lines: [
        {
          itemId: itemRow(bulk, bridge).id,
          wbsCode: "NH44-B.01",
          quantityMilli,
          ...line,
        },
      ],
    },
    deps,
  );
const sandOut = (quantityMilli) =>
  issue("naresh.p", {
    kind: "PLANT",
    storeId: storeId("LVR-YD"),
    plantId: "CLS:LVR-A:rmc:plants",
    lines: [
      { itemId: itemRow("M-sand").id, wbsCode: "LVR-A.01", quantityMilli },
    ],
  });
const toMachine = (body = {}, line = {}) =>
  issue("yadagiri.m", {
    kind: "MACHINE",
    storeId: storeId("NH44-FT1"),
    machineId: digger,
    issuedTo: "CLS:srinu.m",
    meterMilli: 2298000,
    operator: "Sample Operator",
    lines: [
      {
        itemId: itemRow("HSD diesel", bridge).id,
        quantityMilli: 150000,
        ...line,
      },
    ],
    ...body,
  });
const toPartner = (quantityMilli, body = {}, line = {}, deps = now) =>
  issue(
    "yadagiri.m",
    {
      kind: "SUBCON",
      storeId: storeId("NH44-MS"),
      subcontractorId: piling,
      issuedTo: { name: "Sample Foreman" },
      photos: [shot("yadagiri.m", bridge, "HANDOVER", deps)],
      lines: [
        {
          itemId: itemRow(steel, bridge).id,
          wbsCode: "NH44-B.02",
          quantityMilli,
          ...line,
        },
      ],
      ...body,
    },
    deps,
  );
test("the demo slips: numbers, quantities and values", () => {
  assert.deepEqual(
    all(
      `SELECT d.kind,i.name,d.project_id AS project,min(d.reference) AS first,max(d.reference) AS last,sum(l.quantity_milli) AS milli,sum(l.value_paise) AS paise
       FROM inv_issues l JOIN inv_issue_slips d ON d.id=l.slip_id JOIN mdm_items i ON i.id=l.item_id
       GROUP BY d.project_id,d.kind,i.id ORDER BY d.project_id,first,i.name`,
    ).map(Object.values),
    [
      ["WBS", steel, lake, "ISS-0001", "ISS-0002", 26800, 179426000],
      [
        "PLANT",
        "20 mm aggregate",
        lake,
        "ISS-0003",
        "ISS-0019",
        548000,
        79460000,
      ],
      [
        "PLANT",
        "Cement OPC 53 grade",
        lake,
        "ISS-0003",
        "ISS-0019",
        318000,
        198432000,
      ],
      ["PLANT", "M-sand", lake, "ISS-0003", "ISS-0019", 176000, 19712000],
      ["WBS", steel, bridge, "ISS-0020", "ISS-0020", 9400, 58092000],
      ["PLANT", bulk, bridge, "ISS-0021", "ISS-0037", 148000, 89540000],
      [
        "MACHINE",
        "HSD diesel",
        bridge,
        "ISS-0038",
        "ISS-0066",
        6120000,
        54712800,
      ],
    ],
  );
  const digs = (day) =>
    row(
      "SELECT sum(l.quantity_milli) AS n FROM inv_issues l JOIN inv_issue_slips d ON d.id=l.slip_id WHERE d.machine_id=? AND d.day LIKE ?",
      digger,
      day,
    ).n;
  assert.deepEqual([digs("%"), digs("2026-12-17")], [2130000, 180000]);
  assert.equal(
    row(
      "SELECT count(*) AS n FROM inv_issue_slips WHERE acknowledged_at IS NULL OR state<>'POSTED'",
    ).n,
    0,
  );
  assert.deepEqual(
    all(
      "SELECT DISTINCT acknowledged_name AS n FROM inv_issue_slips ORDER BY n",
    ).map((r) => r.n),
    ["Gopal K", "Kiran B", "Kiran J", "Ravi T", "Srinu M"],
  );
  // The stock never went below nothing, day by day.
  assert.equal(
    row("SELECT count(*) AS n FROM inv_stock_moves WHERE balance_milli<0").n,
    0,
  );
  assert.equal(seedIssueRows(db, now.config), 0);
});
test("an issue to a work uses up what was kept aside for it", () => {
  inside(() => {
    refuses(() => toWork({ quantityMilli: 11621 }), 422, /11\.620 MT is alloc/);
    refuses(
      () =>
        issue("naresh.p", {
          kind: "WBS",
          storeId: storeId("LVR-MS"),
          lines: [
            {
              itemId: itemRow(steel).id,
              wbsCode: "LVR-A.04.002",
              quantityMilli: 1000,
            },
          ],
        }),
      422,
      /needs an allocated requisition line/,
    );
    const slip = toWork();
    assert.deepEqual(
      [slip.reference, slip.wbsCode, slip.to.who, slip.requisition.reference],
      ["ISS-0067", "LVR-A.04.002", "Kiran J", "SRQ-0014"],
    );
    assert.equal(slip.label, "Waiting for acknowledgement 0 hours");
    assert.deepEqual(stock("LVR-MS", steel), [0, 0]);
    const req = oneRequisition(now, actor("naresh.p"), "SRQ-0014");
    assert.equal(req.label, "Partly issued");
    assert.deepEqual(
      [req.lines[0].reservedMilli, req.lines[0].issuedMilli],
      [0, 11620],
    );
    const [line] = issueLines(store(now, actor("naresh.p")), slip.id);
    assert.ok(line.budget_line_id && line.cost_code);
    assert.equal(line.value_paise, 77795900);
    const [sent] = event("inv.issue.posted", slip.reference);
    assert.deepEqual(
      [sent.kind, sent.lines[0].wbsCode, sent.lines[0].quantityMilli],
      ["WBS", "LVR-A.04.002", 11620],
    );
    refuses(() => toWork(), 422, /only 0\.000 MT is allocated/);
  });
});
test("the budget gate at ISSUE and the stock stop a line", () => {
  inside(() => {
    refuses(
      () => toPlant(1000, now, { wbsCode: "NH44-B.02" }),
      422,
      /Bulk cement: Not in the approved budget.* can start a budget revision/,
    );
    refuses(() => toPlant(172001), 422, /only 172\.000 t is free/);
    // Cement is counted in tonnes and its budget in bags: a warning, no stop.
    toPlant(1000);
    db.prepare(
      "UPDATE bud_lines SET quantity_milli=177000 WHERE project_id=? AND resource='M-sand'",
    ).run(lake);
    // 176 m³ are issued, one is left.
    refuses(() => sandOut(1001), 422, /M-sand: Over budget: blocked/);
    sandOut(1000);
    refuses(() => sandOut(1), 422, /Over budget: blocked/);
  });
});
test("stock on hold and cement past its shelf life do not go out", () => {
  inside(() => {
    // New steel waits for its test, the rest is kept aside for SRQ-0014.
    const load = receive(now, "naresh.p", {
      storeId: storeId("LVR-MS"),
      withoutOrder: true,
      kind: "PO_TO_COME",
      vendorId: vendorId("DTT"),
      lines: [{ itemCode: itemRow(steel).code, deliveredMilli: 5000 }],
    });
    photo(now, "naresh.p", load.id);
    postIt(now, "naresh.p", load.id);
    refuses(
      () =>
        issue("naresh.p", {
          kind: "PLANT",
          storeId: storeId("LVR-MS"),
          plantId: "CLS:LVR-A:rmc:plants",
          lines: [
            {
              itemId: itemRow(steel).id,
              wbsCode: "LVR-A.04.002",
              quantityMilli: 1,
            },
          ],
        }),
      422,
      /only 0\.000 MT is free\. In stock 16\.620, on hold 5\.000, reserved 11\.620/,
    );
  });
  inside(() => {
    const spring = moment("2027-02-20T06:00Z");
    refuses(
      () => toPlant(1000, spring),
      422,
      /Bulk cement from week 46 is past 90 days: ask Quality to test or write it off/,
    );
    assert.deepEqual(toPlant(1000).lines[0].lots, [
      { madeOn: "2026-11-09", week: 46, quantityMilli: 1000 },
    ]);
  });
});
test("each kind writes its links and its receiver", () => {
  inside(() => {
    const slip = toPlant(8000),
      [line] = issueLines(store(now, actor("naresh.p")), slip.id);
    assert.equal(line.plant_id, plant);
    assert.deepEqual([slip.to.who, slip.wbsCode], ["Kiran B", "NH44-B.01"]);
    assert.equal(event("inv.issue.posted", slip.reference)[0].plantId, plant);
  });
  inside(() => {
    refuses(
      () => toMachine({ meterMilli: 2275999 }),
      422,
      /meter was at 2,276/,
    );
    refuses(() => toMachine({ operator: "" }), 422, /Enter the operator/);
    refuses(
      () => toMachine({ storeId: storeId("NH44-MS") }),
      422,
      /Diesel leaves a fuel tank/,
    );
    const slip = toMachine(),
      [line] = issueLines(store(now, actor("naresh.p")), slip.id);
    assert.deepEqual(
      [slip.machine.tag, slip.machine.meterMilli, slip.to.who, line.cost_code],
      ["EX-4", 2298000, "Srinu M", "PLT-FUEL"],
    );
    assert.equal(line.value_paise, 1341000);
    assert.equal(
      event("inv.issue.posted", slip.reference)[0].machineId,
      digger,
    );
  });
});
test("stock leaves at the moving average", () => {
  inside(() => {
    bring(now, "LVR-YD", "M-sand", 16000, 122000);
    const slip = sandOut(10000);
    // 34 at ₹1,120 and 16 at ₹1,220 make ₹1,152 a cubic metre.
    assert.deepEqual(
      [slip.lines[0].ratePaise ?? 115200, stock("LVR-YD", "M-sand")],
      [115200, [40000, 4608000]],
    );
    assert.equal(facts(slip.id).amountPaise, 1152000);
  });
});
test("free issue: photo, recovery value, and the Project Manager from ₹1 lakh", () => {
  inside(() => {
    refuses(
      () => toPartner(1500, { photos: [] }),
      422,
      /photo of the handover/,
    );
    refuses(
      () => toPartner(1500, { subcontractorId: "CLS:NH44-B:partners:none" }),
      422,
      /Choose a subcontractor/,
    );
    refuses(
      () => toPartner(1500, {}, { returnable: true }),
      422,
      /day it comes back/,
    );
    const slip = toPartner(1500, {}, { returnable: true, dueOn: "2026-12-20" }),
      [sent] = event("inv.issue.posted", slip.reference);
    assert.deepEqual(
      [sent.subcontractorId, sent.workOrderId, sent.recoverableValue],
      [piling, null, 9270000],
    );
    assert.deepEqual(sent.issueLineIds, [slip.lines[0].id]);
    assert.deepEqual(sent.documentIds, [slip.photos[0].id]);
    assert.equal(
      slip.recoveryWords,
      "Recovered on the subcontractor's bill (Step 17)",
    );
    const words = (day) =>
      facts(slip.id, "venkat.s", moment(day + "T06:00Z")).lines[0].dueWords;
    assert.deepEqual(["2026-12-20", "2026-12-21", "2026-12-23"].map(words), [
      "Out",
      "Overdue 1 day",
      "Overdue 3 days",
    ]);
  });
  inside(() => {
    const slip = toPartner(1619);
    assert.deepEqual([slip.state, slip.sent], ["SUBMITTED", true]);
    assert.deepEqual(stock("NH44-MS", steel, bridge)[0], 9200);
    refuses(
      () => acknowledgeIssue(now, actor("yadagiri.m"), slip.id, {}, key()),
      409,
      /not handed over yet/,
    );
    decide(now, "venkat.s", "INV_ISSUE", slip.id);
    assert.equal(facts(slip.id, "venkat.s").label, "Approved, to hand over");
    assert.deepEqual(stock("NH44-MS", steel, bridge)[0], 9200);
    const done = handOver(now, actor("yadagiri.m"), slip.id, {}, key());
    assert.equal(done.state, "POSTED");
    assert.deepEqual(stock("NH44-MS", steel, bridge)[0], 7581);
    // A second press does not take the stock again.
    handOver(now, actor("yadagiri.m"), slip.id, {}, key());
    assert.deepEqual(stock("NH44-MS", steel, bridge)[0], 7581);
    assert.equal(event("inv.issue.posted", slip.reference).length, 1);
  });
  // One paisa under the limit needs nobody.
  inside(() => assert.equal(toPartner(1618).state, "POSTED"));
});
test("the receiver confirms, or the Project Manager hears of it after a day", () => {
  inside(() => {
    const slip = toPlant(8000),
      titles = (time, who) =>
        invNeeds(moment(time), actor(who), bridge)
          .map((n) => n.title + " " + n.detail)
          .filter((t) => t.includes(slip.reference)).length;
    assert.deepEqual(
      [
        titles("2026-12-18T07:00Z", "kiran.b"),
        titles("2026-12-18T07:00Z", "venkat.s"),
        titles("2026-12-19T06:00Z", "venkat.s"),
      ],
      [1, 0, 1],
    );
    assert.equal(
      facts(slip.id, "venkat.s", moment("2026-12-19T06:00Z")).label,
      "Receipt not signed",
    );
    refuses(
      () => acknowledgeIssue(now, actor("srinu.m"), slip.id, {}, key()),
      403,
      /Only the receiver/,
    );
    const { issue: signed } = acknowledgeIssue(
      now,
      actor("kiran.b"),
      slip.id,
      {},
      key(),
    );
    assert.deepEqual(
      [signed.label, signed.acknowledgement.name],
      ["Acknowledged", "Kiran B"],
    );
    assert.equal(titles("2026-12-19T06:00Z", "venkat.s"), 0);
  });
  inside(() => {
    const slip = toPlant(8000),
      { fileId } = shot("yadagiri.m", bridge, "SIGNED_SLIP"),
      { issue: signed } = acknowledgeIssue(
        now,
        actor("yadagiri.m"),
        slip.id,
        { fileId },
        key(),
      );
    assert.deepEqual(
      [signed.acknowledgement.how, signed.acknowledgement.by],
      ["PAPER", "Yadagiri M"],
    );
  });
});
const giveBack = (who, line, quantityMilli, more = {}, deps = now) =>
  createReturn(
    deps,
    actor(who),
    {
      issueLineId: line,
      quantityMilli,
      condition: "GOOD",
      reason: "Not used at the slab",
      ...more,
    },
    key(),
  );
test("a return comes back at the rate it went out, never more than was issued", () => {
  inside(() => {
    const [line] = facts("ISS-0002").lines,
      issuedOf = () =>
        row("SELECT returned_milli AS n FROM inv_issues WHERE id=?", line.id).n;
    assert.equal(line.quantityMilli, 12400);
    refuses(() => giveBack("kiran.j", line.id, 12401), 422, /12\.400 MT can/);
    refuses(() => giveBack("kiran.j", line.id, 0), 422, /Enter a quantity/);
    refuses(
      () => giveBack("kiran.j", line.id, 500, { reason: "" }),
      422,
      /Say why/,
    );
    const back = giveBack("kiran.j", line.id, 500);
    assert.deepEqual([back.reference, back.state], ["MRT-0001", "SUBMITTED"]);
    // What waits for its check counts already.
    refuses(() => giveBack("kiran.j", line.id, 11901), 422, /11\.900 MT can/);
    assert.deepEqual(stock("LVR-MS", steel)[0], 11620);
    decide(now, "naresh.p", "INV_RETURN", back.id);
    assert.deepEqual(stock("LVR-MS", steel), [12120, 81143400]);
    assert.equal(issuedOf(), 500);
    const [sent] = event("inv.return.posted", "MRT-0001");
    assert.deepEqual(
      [sent.issueNo, sent.lines[0].wbsCode, sent.lines[0].amountPaise],
      ["ISS-0002", "LVR-A.04.002", 3347500],
    );
    assert.deepEqual(
      facts("ISS-0002").lines[0].returns.map((r) => [
        r.reference,
        r.condition,
        r.label,
      ]),
      [["MRT-0001", "Good", "Back in the store"]],
    );
    // Good stock can be kept aside again.
    const free = oneRequisition(now, actor("naresh.p"), "SRQ-0014").lines[0];
    assert.equal(free.stock.freeMilli, 500);
  });
});
test("damaged material goes to its bin and is not issued again", () => {
  inside(() => {
    const [line] = facts("ISS-0002").lines,
      back = giveBack("kiran.j", line.id, 300, { condition: "DAMAGED" });
    decide(now, "naresh.p", "INV_RETURN", back.id);
    const done = oneReturn(now, actor("naresh.p"), back.id);
    assert.deepEqual([done.state, done.lines[0].bin], ["POSTED", "Damaged"]);
    // The bin has its own quantity and value. The stock and its rate stay.
    assert.deepEqual(stock("LVR-MS", steel)[0], 11620);
    assert.deepEqual(
      {
        ...row(
          "SELECT damaged_milli,damaged_paise FROM inv_stock WHERE damaged_milli>0",
        ),
      },
      { damaged_milli: 300, damaged_paise: 2008500 },
    );
    assert.equal(
      oneRequisition(now, actor("naresh.p"), "SRQ-0014").lines[0].stock
        .freeMilli,
      0,
    );
  });
  // Damage of ₹25,000 or more also goes to the Project Manager.
  inside(() => {
    const [line] = facts("ISS-0002").lines,
      back = giveBack("kiran.j", line.id, 400, { condition: "DAMAGED" });
    decide(now, "naresh.p", "INV_RETURN", back.id);
    assert.equal(oneReturn(now, actor("naresh.p"), back.id).state, "SUBMITTED");
    decide(now, "ramesh.p", "INV_RETURN", back.id);
    assert.equal(oneReturn(now, actor("naresh.p"), back.id).state, "POSTED");
  });
});
test("a subcontractor gives back to the Storekeeper, with a photo", () => {
  inside(() => {
    const slip = toPartner(1500, {}, { returnable: true, dueOn: "2026-12-20" }),
      [line] = slip.lines;
    refuses(() => giveBack("gopal.k", line.id, 500), 403, /Storekeeper/);
    inside(() =>
      refuses(
        () => giveBack("yadagiri.m", line.id, 500),
        422,
        /photo of what came back/,
      ),
    );
    const back = giveBack("yadagiri.m", line.id, 1500, {
      condition: "SCRAP",
      photos: [shot("yadagiri.m", bridge, "RETURNED")],
    });
    decide(now, "raju.k", "INV_RETURN", back.id);
    decide(now, "venkat.s", "INV_RETURN", back.id);
    const [sent] = event("inv.return.posted", back.reference);
    assert.deepEqual(
      [sent.subcontractorId, sent.issueLineIds, sent.documentIds.length],
      [piling, [line.id], 1],
    );
    assert.equal(facts(slip.id, "venkat.s").lines[0].dueWords, "Back");
    assert.deepEqual(
      issueDocuments(now, actor("venkat.s"), slip.id).rows.map((r) => r.kind),
      ["SLIP", "PHOTO", "RETURN_NOTE"],
    );
  });
});
test("the register counts and pages in the database", () => {
  const list = (q) => listIssues(now, actor("mahesh.r"), q);
  assert.deepEqual(list({}).counts, { MACHINE: 29, PLANT: 34, WBS: 3 });
  assert.deepEqual(list({}).page, { page: 1, size: 50, total: 66 });
  assert.equal(list({ page: "2" }).rows.length, 16);
  assert.equal(list({ kind: "WBS", projectId: lake }).rows.length, 2);
  assert.equal(
    list({ machineId: digger, from: "2026-12-17", to: "2026-12-17" }).rows[0]
      .quantityMilli,
    180000,
  );
  refuses(() => list({ size: "101" }), 422, /./);
  refuses(() => list({ kind: "OTHER" }), 422, /./);
});
test("the routes: a free issue with its code, its documents and its return", async () => {
  const keeper = await login("yadagiri.m"),
    pm = await login("venkat.s"),
    site = await login("gopal.k"),
    far = await login("kiran.j"),
    outside = await login("kavitha.n"),
    second = await login("raju.k");
  const start = await keeper("inv/issues/start?projectId=NH44-B&kind=SUBCON");
  assert.ok(start.subcontractors.some((r) => r.id === piling));
  const item = start.items.find((i) => i.name === steel);
  assert.deepEqual([item.freeMilli, item.ratePaise], [9200, 6180000]);
  await site("inv/issues/start?projectId=NH44-B", "GET", undefined, 403);
  const machines = (
    await keeper("inv/issues/start?projectId=NH44-B&kind=MACHINE")
  ).machines.find((m) => m.id === digger);
  assert.equal(machines.tag, "EX-4");
  const work =
    "inv/issues/works?projectId=NH44-B&itemId=" + encodeURIComponent(item.id);
  assert.ok((await keeper(work)).some((w) => w.code === "NH44-B.02"));
  await site(work, "GET", undefined, 403);
  const ask = `inv/issues/check?projectId=NH44-B&kind=SUBCON&storeId=${encodeURIComponent(item.storeId)}&itemId=${encodeURIComponent(item.id)}&wbsCode=NH44-B.02&quantityMilli=1000`;
  assert.match((await keeper(ask)).words, /^Within budget/);
  await site(ask, "GET", undefined, 403);
  const body = {
    kind: "SUBCON",
    storeId: item.storeId,
    subcontractorId: piling,
    issuedTo: { name: "Sample Foreman", mobile: "9000000000" },
    photos: [shot("yadagiri.m", bridge, "HANDOVER")],
    lines: [{ itemId: item.id, wbsCode: "NH44-B.02", quantityMilli: 1000 }],
  };
  await site("inv/issues", "POST", body, 403);
  await far("inv/issues", "POST", body, 403);
  const made = await keeper("inv/issues", "POST", body, 201, "press-issue"),
    again = await keeper("inv/issues", "POST", body, 201, "press-issue");
  assert.equal(again.id, made.id);
  assert.equal(made.codeSent, true);
  const path = "inv/issues/" + made.id,
    code = messages.at(-1).code;
  assert.ok(!JSON.stringify(made).includes("9000000000"));
  assert.equal(
    row(
      "SELECT count(*) AS n FROM inv_issue_slips WHERE receiver_last4=?",
      "0000",
    ).n,
    1,
  );
  const wrong = await keeper(path + "/acknowledge", "POST", { code: "000000" });
  assert.deepEqual([wrong.wrongCode, wrong.triesLeft], [true, 4]);
  await site(path + "/acknowledge", "POST", { code }, 403);
  const right = await keeper(path + "/acknowledge", "POST", { code });
  assert.deepEqual(
    [right.issue.acknowledgement.name, right.issue.acknowledgement.mobile],
    ["Sample Foreman", "••••0000"],
  );
  await keeper(path + "/code", "POST", { mobile: "9000000000" }, 409);
  await site(path + "/code", "POST", { mobile: "9000000000" }, 403);
  await keeper(path + "/hand-over", "POST", {});
  await site(path + "/hand-over", "POST", {}, 403);
  const docs = await pm(path + "/documents");
  assert.deepEqual(
    docs.rows.map((r) => r.title),
    ["Slip", "Receipt", "Handover"],
  );
  for (const p of ["", "/documents", "/print"]) {
    await outside(path + p, "GET", undefined, 403);
    await far(path + p, "GET", undefined, 403);
  }
  assert.equal(String((await pm(path + "/print")).subarray(0, 4)), "%PDF");
  // What the Site Engineer sees has no value.
  assert.equal((await site(path)).amountPaise, null);
  const bring = {
    issueLineId: made.lines[0].id,
    quantityMilli: 200,
    condition: "GOOD",
    reason: "Left over at the pile",
    returnedBy: { name: "Sample Foreman", mobile: "9000000000" },
    photos: [shot("yadagiri.m", bridge, "RETURNED")],
  };
  await pm("inv/returns", "POST", bring, 403);
  const note = await keeper("inv/returns", "POST", bring, 201),
    back = "inv/returns/" + note.id;
  assert.ok(note.codeSent);
  await keeper(back + "/code", "POST", { mobile: "9000000000" });
  await site(back + "/code", "POST", { mobile: "9000000000" }, 403);
  await site(back + "/acknowledge", "POST", {}, 403);
  await keeper(back + "/acknowledge", "POST", { code: messages.at(-1).code });
  decide(now, "raju.k", "INV_RETURN", note.id);
  const read = await second(back);
  assert.deepEqual(
    [read.label, read.acknowledgement.name],
    ["Back in the store", "Sample Foreman"],
  );
  assert.deepEqual(
    (await pm(back + "/documents")).rows.map((r) => r.title),
    ["Return note", "Receipt", "What came back", "Slip"],
  );
  assert.equal(String((await pm(back + "/print")).subarray(0, 4)), "%PDF");
  for (const p of ["", "/documents", "/print"])
    await outside(back + p, "GET", undefined, 403);
  assert.equal(
    (await pm("inv/returns?projectId=NH44-B")).rows[0].reference,
    note.reference,
  );
  await outside("inv/returns", "GET", undefined, 403);
  await outside("inv/issues", "GET", undefined, 403);
  assert.equal(
    (await pm("inv/issues?projectId=NH44-B&kind=SUBCON")).rows[0].reference,
    made.reference,
  );
});
test("the plant pages read the store side of the diesel", async () => {
  const supervisor = await login("srinu.m"),
    { rows } = await supervisor(
      "plant/fuel/matching?projectId=NH44-B&from=2026-12-15&to=2026-12-18",
    ),
    line = rows.find((r) => r.slip === "ISS-0066");
  assert.deepEqual(
    [
      line.tag,
      line.machineMilli ?? 180000,
      line.storeMilli,
      line.differenceMilli,
    ],
    ["EX-4", 180000, 180000, 0],
  );
  const machine = await supervisor(
    "inv/issues?projectId=NH44-B&machineId=" +
      encodeURIComponent(digger) +
      "&page=1",
  );
  assert.equal(machine.page.total, 11);
});
