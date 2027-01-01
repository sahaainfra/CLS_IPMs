import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor, startAt } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { ledger } from "../src/server/modules/bud/ledger.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { on } from "../src/server/platform/events/index.js";
import {
  changeOrder,
  createOrder,
  listOrders,
  oneOrder,
  orderPdf,
  submitOrder,
} from "../src/server/modules/proc/orders.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
startAt("2027-01-02T06:00:00Z");
const deps = withProc(
  withBudget({
    db,
    clock: () => Date.parse("2026-12-18T06:00Z"),
    config: { mode: "test", demo: true },
  }),
);
const flow = workflow(deps),
  one = (id, who = "anand.k") => oneOrder(deps, actor(who), id);
let n = 0;
const protocol = (who, o) =>
    flow.protocol(actor(who), { docType: o.route, docId: o.id }),
  approve = (who, o) =>
    flow.transition(
      actor(who),
      protocol(who, o).taskId,
      "act",
      { action: "approve", comment: "Checked the order" },
      "act-" + n++,
    );
const make = (body) =>
    atomic(db, () => createOrder(deps, actor("anand.k"), body, "make-" + n++)),
  send = (id) =>
    atomic(db, () => submitOrder(deps, actor("anand.k"), id, "send-" + n++));
const refuses = (run, message) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, 422, e.message);
    assert.match(e.message, message);
    return true;
  });
const vendor = (code) =>
  db
    .prepare("SELECT id FROM mdm_catalog WHERE page='partners' AND code=?")
    .get(code).id;
const hire = (line = {}, fields = {}) => ({
  projectId: "NH44-B",
  type: "HIRE",
  vendorId: vendor("KEH"),
  reason: "The only machine free in this week",
  lines: [
    {
      wbsCode: "NH44-B.01",
      resource: "Equipment hire",
      detail: "Tipper 10 wheel",
      basis: "DAY",
      quantityMilli: 5000,
      ratePaise: 800000,
      startDate: "2027-01-05",
      machineType: "TIP",
      operator: true,
      fuelBy: "VENDOR",
      idleRule: "No hire is paid for a day of breakdown",
      gstCode: "GST18",
      ...line,
    },
  ],
  ...fields,
});
const service = (line = {}) => ({
  projectId: "NH44-B",
  type: "SERVICE",
  vendorId: vendor("SVT"),
  reason: "Only one approved testing firm",
  lines: [
    {
      wbsCode: "NH44-B.03.002",
      resource: "Routine load test on pile",
      detail: "Routine load test on pile P9",
      basis: "LUMP",
      ratePaise: 48000000,
      gstCode: "GST18",
      ...line,
    },
  ],
});
const committed = () => {
  const who = actor("mahesh.r");
  return ledger(
    { deps, actor: who, s: store(deps, who), projectId: "NH44-B" },
    { by: "wbs" },
  ).reduce((sum, r) => sum + r.committed, 0);
};
test("the demo hire and service orders have their figures and approvals", () => {
  const h = one("HO-0021"),
    s = one("SO-0009");
  assert.deepEqual(
    [h.label, h.amountPaise, h.route, h.waitingWith, h.gate.words, h.startsOn],
    [
      "Waiting for approval",
      32000000,
      "PROC_ORDER",
      ["Lakshmi V"],
      "Within budget · Rev 0",
      "2027-01-05",
    ],
  );
  assert.equal(h.constraint.title, "Pier P8 shaft: second concrete pump");
  assert.equal(h.constraint.cleared, false);
  assert.deepEqual(
    [h.lines[0].wbsCode, h.lines[0].costCode, h.lines[0].work.endDate],
    ["NH44-B.04.001", "PLT-HIRE", "2027-02-04"],
  );
  assert.deepEqual(
    [s.label, s.amountPaise, s.approvedOn, s.lines[0].costCode],
    ["Approved", 48000000, "2026-12-11", "SUB-CIV"],
  );
  // With what is open of WOP-0002.
  assert.equal(committed(), 1335588000 + 361230000);
  // The machine of the January plan is ordered with it.
  const planned = db
    .prepare(
      "SELECT l.state,l.order_id FROM proc_purchase_plan_lines l WHERE l.order_id=?",
    )
    .get(h.id);
  assert.equal(planned.state, "ORDERED");
  // Below ₹25 lakh the Project Director is not asked.
  const steps = protocol("rajesh.b", h).steps,
    pd = steps.find((x) => /Director/.test(x.label));
  assert.match(JSON.stringify(pd), /Below ₹25 lakh/);
});
test("the approval commits the hire, tells who gives the fuel and clears the constraint", () => {
  let told;
  const off = on("proc.hire_order.approved", (p) => (told = p)),
    h = one("HO-0021"),
    before = committed();
  approve("lakshmi.v", h);
  off();
  assert.deepEqual(
    [told.fuelBy, told.onSiteFrom, told.machineType, told.quantityMilli],
    ["US", "2027-01-05", "CPM", 1000],
  );
  assert.equal(told.constraintId, h.constraint.id);
  assert.equal(committed() - before, 32000000);
  assert.equal(one("HO-0021").constraint.cleared, true);
  assert.equal(
    db
      .prepare("SELECT state FROM plan_constraints WHERE id=?")
      .get(h.constraint.id).state,
    "CLOSED",
  );
  refuses(
    () => make(hire({}, { constraintId: h.constraint.id })),
    /open plant constraint/,
  );
});
test("a hire needs its basis, minimum period, rate and machine", () => {
  for (const [line, message] of [
    [{ basis: undefined }, /hire basis/],
    [{ quantityMilli: 0 }, /minimum period/],
    [{ ratePaise: 0 }, /rate/],
    [{ machineType: undefined }, /kind of machine/],
    [{ startDate: undefined }, /start date/],
    [{ startDate: "2026-12-01" }, /before the order date/],
    [{ operator: undefined }, /operator/],
    [{ fuelBy: "SOMEONE" }, /fuel/],
    [{ mobilisationPaise: -1 }, /charges/],
    [{ resource: "Cement" }, /not in the approved budget/],
  ])
    refuses(() => make(hire(line)), message);
  refuses(() => make(hire({}, { reason: "Urgent" })), /10 letters/);
  // The minimum period and the charges are the value that the budget sees.
  const h = make(
    hire({ mobilisationPaise: 500000, demobilisationPaise: 250000 }),
  );
  assert.equal(h.amountPaise, 5 * 800000 + 750000);
  assert.equal(h.lines[0].work.endDate, "2027-01-09");
  assert.match(h.reference, /^HO-\d{4}$/);
  const changed = atomic(db, () =>
    changeOrder(deps, actor("anand.k"), h.id, {
      version: h.version,
      reason: h.reason,
      lines: [{ ...hire().lines[0], id: h.lines[0].id, quantityMilli: 7000 }],
    }),
  );
  assert.equal(changed.amountPaise, 7 * 800000);
  assert.equal(send(h.id).label, "Waiting for approval");
});
test("the m³ carried is only for tippers, with the measured body", () => {
  const body = {
    basis: "M3",
    quantityMilli: 500000,
    ratePaise: 25000,
    bodyMilli: 14200,
    vehicle: "AP21 X 0001",
    measuredBy: "Gopal K",
    measuredOn: "2026-12-17",
  };
  refuses(() => make(hire({ ...body, bodyMilli: undefined })), /body volume/);
  refuses(() => make(hire({ ...body, machineType: "EXC" })), /tipper/);
  refuses(() => make(hire({ ...body, measuredOn: "2026-12-30" })), /measured/);
  // The item master says that the boom is a pump, whatever the form says.
  refuses(
    () =>
      make(
        hire({
          ...body,
          wbsCode: "NH44-B.04.001",
          resource: "Concrete boom pump 36 m, hire",
        }),
      ),
    /tipper/,
  );
  const h = make(hire(body));
  assert.equal(h.lines[0].unit, "m³ of body volume");
  assert.equal(h.amountPaise, 12500000);
  refuses(() => send(h.id), /photo/);
});
test("a service is a lump sum or a measurable quantity", () => {
  const before = committed(),
    lump = make(service());
  assert.deepEqual(
    [lump.amountPaise, lump.lines[0].unit, lump.lines[0].item],
    [48000000, "lump sum", "Routine load test on pile P9"],
  );
  refuses(
    () => make(service({ basis: "RATE", quantityMilli: 1000, unit: "lot" })),
    /can be measured/,
  );
  refuses(() => make(service({ ratePaise: 0 })), /lump sum/);
  refuses(() => make(service({ detail: "" })), /Describe/);
  const rate = make(
    service({
      basis: "RATE",
      quantityMilli: 2000,
      unit: "no.",
      ratePaise: 40000000,
    }),
  );
  assert.equal(rate.amountPaise, 80000000);
  const sent = send(rate.id);
  for (const who of ["rajesh.b", "venkat.s", "lakshmi.v"]) approve(who, sent);
  assert.equal(one(rate.id).label, "Approved");
  assert.equal(committed() - before, 80000000);
  // Four tests are in the budget: 4,80,000 + 8,00,000 are taken, a fifth lump sum of all is too much.
  const big = make(service({ ratePaise: 70000000 }));
  assert.equal(big.gate.blocked, true);
  assert.throws(() => send(big.id), { status: 409 });
});
test("the routes, the papers and the place of the work orders", async () => {
  const anand = await login("anand.k"),
    gopal = await login("gopal.k");
  const start = await anand("proc/orders/start?projectId=NH44-B&type=HIRE");
  assert.ok(start.items.every((i) => /hire|pump/i.test(i.item)));
  assert.equal(start.constraints.length, 0);
  await anand(
    "proc/orders/start?projectId=NH44-B&type=WORK",
    "GET",
    undefined,
    422,
  );
  await anand("proc/orders", "POST", { ...hire(), type: "WORK" }, 422);
  await gopal("proc/orders", "POST", hire(), 403);
  const made = await anand("proc/orders", "POST", hire(), 201);
  await anand(
    "proc/orders/" + made.id,
    "PATCH",
    {
      version: made.version,
      reason: made.reason,
      lines: [{ ...hire().lines[0], id: made.lines[0].id, basis: null }],
    },
    422,
  );
  await anand("proc/orders/" + made.id + "/submit", "POST", {}, 202);
  assert.ok(
    listOrders(deps, actor("rajesh.b"), { type: "HIRE" }).rows.length > 1,
  );
  assert.ok((await anand("proc/orders?type=SERVICE")).rows.length);
  await anand("proc/orders?type=WORK", "GET", undefined, 422);
  const words = async (id) => {
    const paper = await orderPdf(deps, actor("anand.k"), id, { view: "pages" });
    assert.equal(paper.faults, 0);
    return paper.pages.flatMap((p) => p.ops.map((o) => o.s ?? "")).join(" ");
  };
  const h = await words("HO-0021");
  for (const word of [
    "HIRE ORDER",
    "CLS/PUR/F-02",
    "Kurnool Equipment Hire",
    "Concrete pump",
    "1.000 month",
    "From 5 Jan 2027",
    "By us",
  ])
    assert.ok(h.includes(word), word);
  assert.ok(!h.includes("Delivery schedule"));
  const s = await words("SO-0009");
  for (const word of ["SERVICE ORDER", "CLS/PUR/F-03", "Lump sum", "pile P5"])
    assert.ok(s.includes(word), word);
});
