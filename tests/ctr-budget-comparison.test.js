import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { subcontractRows } from "./helpers/subcontractRows.js";
import { wordOf } from "../src/server/modules/ctr/budgetComparison.js";
import { budgetWords, comparisonWays } from "../src/shared/subcontracts.js";
const url = "ctr/budget-comparison";
const { billed, itemsOf, measured, newOrder, placed, s } = subcontractRows(db);
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const ask = async (who, q, status = 200) =>
  (await as(who))(url + "?" + new URLSearchParams(q), "GET", undefined, status);
const lineOf = (data, wbs, name) =>
  data.rows.find((r) => r.wbs === wbs && (!name || r.name === name));
const figures = (r) => [
  r.budgetPaise,
  r.orderPaise,
  r.pendingPaise,
  r.forecastPaise,
  r.measuredPaise,
  r.billedPaise,
  r.balancePaise,
  r.leftPaise,
  r.usedBp,
  budgetWords[r.word],
];
const steel = "LVR-A.04.002",
  concrete = "LVR-A.03.004",
  wiring = "LVR-A.06.003",
  girders = "NH44-B.05.003",
  piles = "NH44-B.03.002";
const project = "LVR-A";

test("the word changes just above the warning and just above the budget", () => {
  for (const [budget, forecast, word] of [
    [10000, 9500, "WITHIN"],
    [10000, 9501, "CLOSE"],
    [10000, 10000, "CLOSE"],
    [10000, 10001, "OVER"],
    [10000, 0, "WITHIN"],
    [0, 1, "OVER"],
    [null, 0, "MISSING"],
  ])
    assert.equal(wordOf(budget, forecast, 9500), word, budget + "/" + forecast);
});

test("a work order of before the ERP is ordered, measured and billed", async () => {
  const data = await ask("pavan.r", { projectId: project });
  assert.deepEqual(figures(lineOf(data, steel)), [
    1391000000,
    1326800000,
    0,
    1326800000,
    994790000,
    994790000,
    332010000,
    64200000,
    9538,
    "Close to budget",
  ]);
  assert.deepEqual(figures(lineOf(data, concrete)), [
    838800000,
    782880000,
    0,
    782880000,
    587160000,
    587160000,
    195720000,
    55920000,
    9333,
    "Within budget",
  ]);
  // A line that nobody works on yet stands there with its budget.
  assert.deepEqual(figures(lineOf(data, wiring)), [
    520000000,
    0,
    0,
    0,
    0,
    0,
    0,
    520000000,
    0,
    "Within budget",
  ]);
  assert.equal(lineOf(data, steel).paidPaise, null);
  assert.equal(data.paidWord, "Not posted yet (Step 23)");
  const { check } = lineOf(data, steel);
  assert.deepEqual(
    [check.unit, check.budgetMilli, check.orderedMilli, check.over],
    ["MT", 2140000, 2140000, false],
  );
  const nh = await ask("mounika.s", { projectId: "NH44-B", by: "workorder" });
  assert.equal(
    nh.rows.find((r) => r.title === "WOP-0002").balancePaise,
    361230000,
  );
});

test("work that waits is in the forecast and not in the order value", async () => {
  const wop = placed("WOP-0001"),
    line = lineOf(await ask("pavan.r", { projectId: project }), wiring);
  const electrical = newOrder(wop, "WO-9001", [
    { wbs_code: wiring, budget_line_id: line.id, amount_paise: 494000000 },
  ]);
  const read = async () =>
    lineOf(await ask("pavan.r", { projectId: project }), wiring, line.name);
  let r = await read();
  assert.deepEqual(
    [r.orderPaise, r.pendingPaise, r.forecastPaise, r.word],
    [0, 494000000, 494000000, "WITHIN"],
  );
  const amount = (n) =>
    db
      .prepare(
        "UPDATE ctr_work_order_items SET amount_paise=? WHERE work_order_id=?",
      )
      .run(n, electrical.id);
  amount(494000001);
  assert.equal((await read()).word, "CLOSE");
  amount(520000000);
  assert.equal((await read()).word, "CLOSE");
  amount(520000001);
  r = await read();
  assert.deepEqual([r.word, r.leftPaise], ["OVER", -1]);
  // Approved, the same work moves from pending to the order value.
  db.prepare(
    "UPDATE ctr_work_orders SET state='APPROVED',approved_on='2026-12-18' WHERE id=?",
  ).run(electrical.id);
  r = await read();
  assert.deepEqual(
    [r.orderPaise, r.pendingPaise, r.forecastPaise, r.word],
    [520000001, 0, 520000001, "OVER"],
  );
  for (const state of ["REJECTED", "WITHDRAWN", "CANCELLED"]) {
    db.prepare("UPDATE ctr_work_orders SET state=? WHERE id=?").run(
      state,
      electrical.id,
    );
    assert.equal((await read()).forecastPaise, 0, state);
  }
});

test("work without a budget line says so and has no budget", async () => {
  newOrder(placed("WOP-0001"), "WO-9002", [
    {
      wbs_code: wiring,
      description: "Chasing of walls",
      unit: "m",
      amount_paise: 24000000,
    },
  ]);
  const data = await ask("pavan.r", { projectId: project }),
    r = lineOf(data, wiring, "Chasing of walls");
  assert.deepEqual(figures(r), [
    null,
    0,
    24000000,
    24000000,
    0,
    0,
    0,
    null,
    null,
    "Not in the approved budget",
  ]);
  assert.equal(data.totals.missing, 2);
  // The node has a line with money. The warning is still there.
  const node = (
    await ask("pavan.r", { projectId: project, by: "wbs" })
  ).rows.find((x) => x.title === wiring);
  assert.equal(node.word, "MISSING");
  assert.equal(node.budgetPaise, 520000000);
  assert.equal(node.leftPaise, 520000000);
});

test("measured and billed follow the checked measurements and approved bills", async () => {
  const wop = placed("WOP-0001"),
    [item] = itemsOf(wop),
    line = { work_order_item_id: item.id, quantity_milli: 25400 };
  const read = async () =>
    lineOf(await ask("pavan.r", { projectId: project }), steel);
  const before = await read();
  const draft = measured(
    wop,
    "JMS-9001",
    [{ ...line, amount_paise: 15748000 }],
    {
      state: "SUBMITTED",
    },
  );
  assert.equal((await read()).measuredPaise, before.measuredPaise);
  db.prepare("UPDATE ctr_measurements SET state='APPROVED' WHERE id=?").run(
    draft,
  );
  let r = await read();
  assert.equal(r.measuredPaise, 1010538000);
  assert.equal(r.unbilledPaise, 15748000);
  assert.equal(r.check.measuredMilli, 25400 + item.certified_milli);
  const bill = billed(wop, "SRA-9001", [{ ...line, amount_paise: 15748000 }], {
    state: "SUBMITTED",
  });
  assert.equal((await read()).billedPaise, before.billedPaise);
  const approve = db.prepare("UPDATE ctr_bills SET state='APPROVED' WHERE id=?");
  assert.throws(() => approve.run(bill), /Measurement not ready to bill/);
  db.prepare(
    "UPDATE ctr_bill_lines SET measurement_id=? WHERE bill_id=? AND work_order_item_id=?",
  ).run(draft, bill, item.id);
  approve.run(bill);
  r = await read();
  assert.deepEqual(
    [r.billedPaise, r.unbilledPaise, r.balancePaise],
    [1010538000, 0, 316262000],
  );
});

test("a closed order counts with what was billed on it", async () => {
  const wop = placed("WOP-0002"),
    line = lineOf(await ask("mounika.s", { projectId: "NH44-B" }), girders);
  const order = newOrder(
    wop,
    "WO-9003",
    [{ wbs_code: girders, budget_line_id: line.id, amount_paise: 90000000 }],
    { state: "ISSUED", approved_on: "2026-12-01", issued_at: "2026-12-02", accepted_at: "2026-12-03" },
  );
  billed(order, "SRA-9002", [
    {
      work_order_item_id: itemsOf(order)[0].id,
      quantity_milli: 500,
      amount_paise: 45000000,
    },
  ]);
  const read = async () =>
    lineOf(await ask("mounika.s", { projectId: "NH44-B" }), girders);
  assert.equal((await read()).balancePaise, 45000000);
  db.prepare("UPDATE ctr_work_orders SET state='CLOSED' WHERE id=?").run(
    order.id,
  );
  const r = await read();
  assert.deepEqual([r.orderPaise, r.balancePaise], [45000000, 0]);
});

test("a revision of the budget keeps the work on its line", async () => {
  const line = lineOf(
    await ask("mounika.s", { projectId: "NH44-B" }),
    piles,
    "Bored piling, cages and concrete by us",
  );
  const old = db.prepare("SELECT * FROM bud_lines WHERE id=?").get(line.id);
  // The line of today is the copy of one that the order was made on.
  const { id: _, ...copy } = old,
    parent = s.save("bud_lines", {
      ...copy,
      deleted_at: null,
      source_line_id: null,
    });
  db.prepare("UPDATE bud_lines SET source_line_id=? WHERE id=?").run(
    parent,
    line.id,
  );
  db.prepare(
    "UPDATE ctr_work_order_items SET budget_line_id=? WHERE budget_line_id=?",
  ).run(parent, line.id);
  db.prepare(
    "UPDATE bud_lines SET budget_id=(SELECT id FROM bud_documents WHERE project_id='NH44-B' AND kind='BUDGET' AND state<>'APPROVED' LIMIT 1) WHERE id=?",
  ).run(parent);
  const now = lineOf(
    await ask("mounika.s", { projectId: "NH44-B" }),
    piles,
    line.name,
  );
  assert.deepEqual(figures(now), figures(line));
  assert.equal(now.id, line.id);
});

test("every way to add up has the same totals", async () => {
  for (const projectId of ["all", project, "NH44-B"]) {
    const [first, ...others] = await Promise.all(
      comparisonWays.map(([by]) => ask("mahesh.r", { projectId, by })),
    );
    for (const other of others) assert.deepEqual(other.totals, first.totals);
    // The rows add up to the totals, but for budget that two orders share.
    for (const data of [first, ...others])
      for (const key of ["orderPaise", "pendingPaise", "billedPaise"])
        assert.equal(
          data.rows.reduce((n, r) => n + r[key], 0),
          data.totals[key],
          data.by + " " + key,
        );
  }
  const by = await ask("mahesh.r", { projectId: project, by: "subcontractor" });
  assert.equal(
    by.rows.filter((r) => r.title === "Bhavani Constructions").length,
    1,
  );
  assert.ok(by.rows.some((r) => r.title === "No work order yet"));
});

test("the filters keep one WBS item, one order or one subcontractor", async () => {
  const wop = placed("WOP-0001");
  const wbs = await ask("pavan.r", { projectId: project, wbs: "LVR-A.04" });
  assert.deepEqual(
    wbs.rows.map((r) => r.wbs),
    [steel],
  );
  const one = await ask("pavan.r", { projectId: project, workOrderId: wop.id });
  assert.deepEqual(one.rows.map((r) => r.wbs).sort(), [concrete, steel]);
  const firm = await ask("pavan.r", {
    projectId: project,
    subcontractorId: wop.subcontractor_id,
  });
  assert.ok(firm.rows.length >= 2);
  await ask("pavan.r", { projectId: project, by: "vendor" }, 422);
});

test("rights: no page, no money, no budget", async () => {
  await ask("kavitha.n", { projectId: project }, 403);
  await ask("pavan.r", { projectId: "NH44-B" }, 403);
  await ask("kiran.j", { projectId: project, format: "xlsx" }, 403);
  const site = await ask("kiran.j", { projectId: project }),
    r = lineOf(site, steel);
  assert.equal(r.word, "CLOSE");
  assert.equal(r.check.unit, "MT");
  assert.deepEqual(
    Object.entries(r).filter(([k, v]) => /Paise|usedBp/.test(k) && v !== null),
    [],
  );
  assert.deepEqual(
    Object.entries(site.totals).filter(
      ([k, v]) => /Paise|usedBp/.test(k) && v !== null,
    ),
    [],
  );
  // Procurement orders the work and has no right to the budget.
  const buyer = lineOf(await ask("sunil.t", { projectId: project }), steel);
  assert.equal(buyer.orderPaise, 1326800000);
  assert.equal(buyer.budgetPaise, undefined);
  assert.equal(buyer.leftPaise, undefined);
});

test("Excel and PDF come through the report kit and are in the log", async () => {
  const pavan = await as("pavan.r");
  const count = () =>
    db
      .prepare(
        "SELECT count(*) n FROM core_report_signoffs WHERE report_key='ctr-budget-comparison'",
      )
      .get().n;
  const from = count(),
    q = url + "?projectId=" + project + "&by=workorder&format=";
  assert.equal((await pavan(q + "pdf")).subarray(0, 4).toString(), "%PDF");
  assert.equal(count(), from + 1);
  const pages = await pavan(q + "pdf&view=pages");
  assert.equal(pages.faults, 0);
  assert.equal(count(), from + 1);
  await pavan(q + "doc", "GET", undefined, 422);
});
