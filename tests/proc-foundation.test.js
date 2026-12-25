import test from "node:test";
import assert from "node:assert/strict";
import { asideIndents } from "./helpers/asideIndents.js";
import { login, db, actor } from "./helpers/catchup.js";
import { chains, applies } from "../src/server/platform/workflow/chains.js";
import { emit } from "../src/server/platform/events/index.js";
import { transaction } from "../src/server/platform/db/index.js";
import { availability } from "../src/server/modules/bud/ledger.js";
import { store } from "../src/server/modules/updates/store.js";
import { nextNumber } from "../src/server/modules/proc/service.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withProc } from "../src/server/modules/proc/index.js";
import { seedDemo } from "../seeds/demo/index.js";
const url = "proc/opening-orders",
  tmt = "LVR-A.04.002",
  steel = "TMT Fe550D · Reinforcement";
const deps = withBudget(withProc({ db, config: { mode: "test", demo: true } }));
const scope = (who, projectId) => ({
  deps,
  actor: actor(who),
  s: store(deps, actor(who)),
  projectId,
});
const left = (projectId, wbsCode) =>
  availability(scope("lakshmi.v", projectId), { wbsCode, item: steel });
const item = (projectId) =>
  db
    .prepare("SELECT code FROM mdm_items WHERE project_id=? AND name=?")
    .get(projectId, steel).code;
const row = (more) => ({
  vendor: "DTT",
  item: item("LVR-A"),
  wbs: tmt,
  quantity: "10.000",
  unit: "MT",
  rate: "66,000.00",
  orderedOn: "2026-11-02",
  open: "4",
  dueOn: "2026-12-28",
  ...more,
});
// The demo indents have their own test.
asideIndents(db);
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
test("the opening orders of the demo are approved and committed", async () => {
  const rajesh = await as("rajesh.b");
  for (const [project, wbs, reference, amount, milli, still] of [
    ["LVR-A", tmt, "OPN-0001", 14_18_00_100_00, 22000, 0],
    ["NH44-B", "NH44-B.02", "OPN-0002", 99_49_800_00, 69400, 12000],
  ]) {
    const { rows, canImport } = await rajesh(url + "?projectId=" + project);
    assert.ok(canImport);
    assert.deepEqual(
      rows.map((r) => [r.reference, r.state, r.amountPaise]),
      [[reference, "APPROVED", amount]],
    );
    assert.equal(rows[0].lines[0].openMilli, still);
    const line = left(project, wbs);
    assert.equal(line.committed, amount);
    assert.equal(line.quantityLeft, milli);
  }
  assert.equal(left("LVR-A", tmt).balance, 14_72_900_00);
  assert.equal(left("NH44-B", "NH44-B.02").balance, 46_80_600_00);
  const people = db
    .prepare(
      "SELECT u.name,a.role_code AS role,a.project_id AS project FROM iam_users u JOIN iam_assignments a ON a.user_id=u.id WHERE a.role_code IN ('PROCMGR','PROCIC') ORDER BY u.name",
    )
    .all();
  assert.deepEqual(
    people.map((p) => ({ ...p })),
    [
      { name: "Anand K", role: "PROCIC", project: "NH44-B" },
      { name: "Rajesh B", role: "PROCMGR", project: null },
      { name: "Sunil T", role: "PROCIC", project: "LVR-A" },
    ],
  );
  assert.equal(
    db.prepare("SELECT count(*) n FROM proc_vendor_categories").get().n,
    10,
  );
  process.env.DEMO_PASSWORD ??= "Local-Demo-1a";
  assert.equal(
    seedDemo(db, {
      mode: "test",
      demo: true,
      password: process.env.DEMO_PASSWORD,
    }),
    0,
  );
});
test("each number series starts where the demo documents start", () => {
  db.exec("BEGIN");
  try {
    for (const [prefix, who, number] of [
      ["MR", "kiran.j", "MR-0211"],
      ["RFQ", "sunil.t", "RFQ-0031"],
      ["CS", "sunil.t", "CS-0016"],
      ["PO", "sunil.t", "PO-0398"],
      ["HO", "sunil.t", "HO-0021"],
      ["SO", "sunil.t", "SO-0009"],
      ["PPL", "sunil.t", "PPL-0007"],
      ["OPN", "rajesh.b", "OPN-0003"],
    ])
      assert.equal(
        nextNumber(scope(who, "LVR-A"), prefix, "try-" + prefix),
        number,
      );
  } finally {
    db.exec("ROLLBACK");
  }
});
test("the chains skip and add steps by maker and amount", () => {
  const run = (chain, context) =>
    chains[chain].filter((s) => applies(s, context)).map((s) => s.code);
  const buyer = { makerRole: "PROCIC", money: true };
  assert.deepEqual(run("PROC_ORDER", { ...buyer, amount: 249999999 }), [
    "PROCMGR",
    "PM",
    "FIN",
  ]);
  assert.deepEqual(run("PROC_ORDER", { ...buyer, amount: 250000000 }), [
    "PROCMGR",
    "PM",
    "FIN",
    "PD",
  ]);
  assert.deepEqual(
    run("PROC_ORDER", { ...buyer, makerRole: "PROCMGR", amount: 5000000000 }),
    ["PM", "FIN", "PD", "DIR"],
  );
  assert.deepEqual(run("PROC_RELEASE", { ...buyer, makerRole: "PROCMGR" }), [
    "FIN",
  ]);
  assert.deepEqual(run("PROC_PLAN", { ...buyer, money: false }), [
    "PROCMGR",
    "PM",
  ]);
  assert.deepEqual(run("PROC_INDENT", buyer), ["PM", "FIN"]);
  assert.deepEqual(run("PROC_OPENING", buyer), ["FIN", "PD"]);
  for (const chain of Object.keys(chains).filter((c) => /^PROC_/.test(c)))
    assert.deepEqual(
      JSON.parse(
        db
          .prepare(
            "SELECT steps FROM wf_definitions WHERE chain=? AND active=1",
          )
          .get(chain).steps,
      ),
      chains[chain],
    );
});
test("the check of a file gives the word of every row and saves nothing", async () => {
  const rajesh = await as("rajesh.b");
  const words = [
    [{}, "OK"],
    [{ vendor: "NONE" }, "Unknown vendor"],
    [{ vendor: "PILING" }, "Vendor on hold"],
    [{ item: "ABC-1" }, "Unknown item"],
    [{ wbs: "LVR-A.99" }, "Unknown WBS code"],
    [{ wbs: "LVR-A.05.007" }, "Not in the budget"],
    [{ unit: "bag" }, "The budget uses the unit MT"],
    [{ quantity: "10.0001" }, "Check the quantity"],
    [{ quantity: "-1" }, "Check the quantity"],
    [{ open: "11" }, "Check the quantity still to come"],
    [{ rate: "0" }, "Check the rate"],
    [{ orderedOn: "2027-13-01" }, "Check the order date"],
    [{ dueOn: "" }, "Check the due date"],
    [{}, "Already imported"],
  ];
  const before = db.prepare("SELECT total_changes() n").get().n;
  const answer = await rajesh(url + "/import", "POST", {
    projectId: "LVR-A",
    dryRun: true,
    rows: words.map(([more]) => row(more)),
  });
  assert.equal(db.prepare("SELECT total_changes() n").get().n, before);
  assert.deepEqual(
    answer.rows.map((r) => r.word),
    words.map(([, word]) => word),
  );
  assert.equal(answer.rows[0].uses, "Uses 10.000 MT of 2,140.000 MT in Rev 0");
  assert.equal(answer.totalPaise, 6_60_000_00);
  assert.equal(answer.ready, 1);
});
test("the import makes one order per vendor and is approved by Finance and the Project Director", async () => {
  const rajesh = await as("rajesh.b"),
    lakshmi = await as("lakshmi.v"),
    mahesh = await as("mahesh.r"),
    before = left("LVR-A", tmt).committed;
  const body = {
    projectId: "LVR-A",
    dryRun: false,
    rows: [row(), row({ item: "ABC-1" }), row({ quantity: "20" })],
  };
  const key = crypto.randomUUID();
  const made = await rajesh(url + "/import", "POST", body, 202, key);
  assert.deepEqual(await rajesh(url + "/import", "POST", body, 202, key), made);
  assert.equal(made.orders.length, 1);
  assert.equal(made.orders[0].amountPaise, 19_80_000_00);
  const [order] = (await lakshmi(url + "?projectId=LVR-A")).rows;
  assert.equal(order.reference, "OPN-0003");
  assert.deepEqual(order.waitingWith, ["Lakshmi V"]);
  assert.equal(order.lines.length, 2);
  // Nothing is committed before the last approval, and the maker cannot decide.
  assert.equal(left("LVR-A", tmt).committed, before);
  const path =
    "workflow/protocol?docType=PROC_OPENING&docId=" + made.orders[0].id;
  const task = (await lakshmi(path)).taskId;
  await rajesh(
    "workflow/tasks/" + task + "/act",
    "POST",
    { action: "approve", comment: "Mine" },
    403,
  );
  for (const who of [lakshmi, mahesh])
    await who("workflow/tasks/" + (await who(path)).taskId + "/act", "POST", {
      action: "approve",
      comment: "Checked",
    });
  // The order is more than the 22 MT that were left: it happened already.
  const now = left("LVR-A", tmt);
  assert.equal(now.committed, before + 19_80_000_00);
  assert.equal(now.quantityLeft, -8000);
  const again = await rajesh(url + "/import", "POST", {
    ...body,
    dryRun: true,
  });
  assert.equal(again.rows[0].word, "Already imported");
});
test("the server refuses people without the right", async () => {
  const body = { projectId: "LVR-A", dryRun: true, rows: [row()] };
  for (const who of ["sunil.t", "lakshmi.v", "kiran.j"])
    await (
      await as(who)
    )(url + "/import", "POST", body, 403);
  await (
    await as("kiran.j")
  )(url + "?projectId=LVR-A", "GET", undefined, 403);
  await (
    await as("sunil.t")
  )(url + "?projectId=NH44-B", "GET", undefined, 403);
  await (
    await as("rajesh.b")
  )(url + "/import", "POST", { ...body, rows: [] }, 422);
});
test("the ledger listens to every procurement event", () => {
  const { actor: who } = scope("rajesh.b", "NH44-B"),
    count = () => db.prepare("SELECT count(*) n FROM bud_cost_entries").get().n;
  for (const name of [
    "proc.pr.consumed",
    "proc.po.amended",
    "proc.po.closed",
    "proc.po.cancelled",
  ]) {
    const before = count();
    const id = transaction(db, () =>
      emit(deps, who, name, { projectId: "NH44-B", docNo: "TEST-1" }),
    );
    assert.ok(
      db.prepare("SELECT delivered_at FROM wf_outbox WHERE id=?").get(id)
        .delivered_at,
    );
    assert.equal(count(), before);
    assert.throws(() =>
      transaction(db, () => emit(deps, who, name, { projectId: "NH44-B" })),
    );
  }
  const send = (name, more) =>
    transaction(db, () =>
      emit(deps, who, name, {
        projectId: "NH44-B",
        docNo: "TEST-2",
        eventId: "test-" + name,
        wbsCode: "NH44-B.02",
        costCode: "MAT-OTH",
        item: steel,
        quantityMilli: 1000,
        amountPaise: 6350000,
        ...more,
      }),
    );
  for (const name of [
    "proc.pr.approved",
    "proc.po.approved",
    "proc.hire_order.approved",
    "proc.service_order.approved",
  ]) {
    const before = count();
    send(name);
    assert.equal(count(), before + 1);
  }
});
