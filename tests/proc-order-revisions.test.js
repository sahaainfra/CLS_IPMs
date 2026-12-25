import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor } from "./helpers/catchup.js";
import { asideReceipts } from "./helpers/asideReceipts.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { entries, ledger } from "../src/server/modules/bud/ledger.js";
import { withProc } from "../src/server/modules/proc/index.js";
import {
  amendOrder,
  compareOrder,
  dropRevision,
  endOrder,
  orderEnding,
  orderRevisions,
} from "../src/server/modules/proc/orderRevisions.js";
import {
  changeOrder,
  oneOrder,
  orderPdf,
  submitOrder,
} from "../src/server/modules/proc/orders.js";
import { revisionType } from "../src/shared/procurement.js";
import { atomic, store } from "../src/server/modules/updates/store.js";
import { workflow } from "../src/server/platform/workflow/service.js";
const deps = withProc(
  withBudget({
    db,
    clock: () => Date.parse("2026-12-18T06:00Z"),
    config: { mode: "test", demo: true },
  }),
);
// The vendor brought two loads in the demo. These tests bring their own.
db.exec("UPDATE proc_order_schedules SET vendor_milli=0");
const flow = workflow(deps),
  po = "PO-0398",
  one = (who, id = po) => oneOrder(deps, actor(who), id);
let n = 0;
const key = () => "rev-" + n++;
const act = (who, change, action = "approve") =>
  flow.transition(
    actor(who),
    flow.protocol(actor(who), { docType: revisionType, docId: change.id })
      .taskId,
    "act",
    { action, comment: "Checked the change" },
    key(),
  );
const refuses = (run, status, message) =>
  assert.throws(run, (e) => {
    assert.equal(e.status, status, e.message);
    assert.match(e.message, message);
    return true;
  });
const inside = (run) => {
  db.exec("SAVEPOINT trial");
  try {
    return run();
  } finally {
    db.exec("ROLLBACK TO trial;RELEASE trial");
  }
};
const scope = (projectId = "LVR-A") => {
  const who = actor("mahesh.r");
  return { deps, actor: who, s: store(deps, who), projectId };
};
const committed = () =>
  ledger(scope(), { by: "wbs" }).reduce((sum, r) => sum + r.committed, 0);
const amend = (reasonType, id = po) =>
  amendOrder(
    deps,
    actor("sunil.t"),
    id,
    { reasonType, reason: "The site asked for this change" },
    key(),
  );
const change = (line = {}, fields = {}, id = po) => {
  const { change: c } = one("sunil.t", id);
  return atomic(db, () =>
    changeOrder(
      deps,
      actor("sunil.t"),
      id,
      {
        version: c.version,
        paymentTermId: c.paymentTermId,
        priceBasis: c.priceBasis,
        lines: c.lines.map((l) => ({ ...l, ...line })),
        ...fields,
      },
      key(),
    ),
  );
};
const send = (id = po) => submitOrder(deps, actor("sunil.t"), id, key()).change;
const approveOpen = (id = po) => {
  for (const who of ["rajesh.b", "ramesh.p", "lakshmi.v"]) {
    const { change: c } = one("rajesh.b", id);
    if (c?.waitingWith.includes(actor(who).name)) act(who, c);
  }
  return one("sunil.t", id);
};
// The order without the change of the demo story.
const free = () => {
  const { change: c } = one("rajesh.b");
  act("ramesh.p", c, "reject");
};
const milli = (...rows) =>
  rows.map(([dueOn, quantityMilli]) => ({ dueOn, quantityMilli }));

asideReceipts(db);
test("the demo order is Rev 0 in force, with Rev 1 waiting", () => {
  const o = one("ramesh.p"),
    c = o.change;
  assert.deepEqual(
    [o.revision, o.amountPaise, o.lines[0].quantityMilli],
    [0, 162400000, 1120000],
  );
  assert.deepEqual(
    [c.title, c.reasonType, c.route, c.amountPaise, c.changePaise],
    ["Rev 1", "QTY_CHANGE", "PROC_ORDER", 191400000, 29000000],
  );
  assert.deepEqual(c.quantities, [{ unit: "m³", milli: 200000 }]);
  assert.deepEqual(c.waitingWith, ["Ramesh P"]);
  assert.deepEqual(c.gate, {
    result: "Allowed",
    words: "Within budget · Rev 0",
  });
  const { revisions } = orderRevisions(deps, actor("ramesh.p"), po);
  assert.deepEqual(
    revisions.map((r) => [r.revNo, r.status, r.reason]),
    [
      [1, "SUBMITTED", "Slabs 12 to 14 Tower B brought forward"],
      [0, "APPROVED_IN_FORCE", "Baseline"],
    ],
  );
});
test("the compare shows the one line that changed", () => {
  const c = compareOrder(deps, actor("ramesh.p"), po, { from: "0", to: "1" });
  assert.equal(c.lines.length, 1);
  const [l] = c.lines;
  assert.deepEqual(
    [l.changeKind, l.old.quantityMilli, l.new.quantityMilli, l.difference],
    ["CHANGED", 1120000, 1320000, 29000000],
  );
  assert.deepEqual(
    [c.totals.fromPaise, c.totals.toPaise],
    [162400000, 191400000],
  );
  // Without a choice the last revision is compared with the one before it.
  assert.deepEqual([compareOrder(deps, actor("ramesh.p"), po).to], [1]);
  refuses(
    () => compareOrder(deps, actor("ramesh.p"), po, { from: "0", to: "7" }),
    422,
    /Choose two revisions/,
  );
});
test("a second change is refused while one is open, and no route edits an approved order", () => {
  refuses(() => amend("RATE_CHANGE"), 409, /^Rev 1 is already open$/);
  for (const kind of ["CLOSE", "CANCEL"])
    refuses(
      () =>
        endOrder(
          deps,
          actor("sunil.t"),
          po,
          kind,
          { reason: "Not needed any more" },
          key(),
        ),
      409,
      /^Rev 1 is already open$/,
    );
  // The one on its way is locked, and an order without a revision too.
  refuses(() => change(), 409, /Rev 1 is on its way/);
  const o = one("sunil.t", "PO-0412");
  refuses(
    () =>
      changeOrder(deps, actor("sunil.t"), o.id, {
        version: o.version,
        paymentTermId: o.paymentTerm.id,
        lines: o.lines,
      }),
    409,
    /changes only through a revision/,
  );
  refuses(
    () => submitOrder(deps, actor("sunil.t"), o.id, key()),
    409,
    /changes only through a revision/,
  );
});
test("the approval moves the ledger by the difference and supersedes Rev 0", () =>
  inside(() => {
    // ₹52,77,300 is what is open of the work order placed before the ERP.
    assert.equal(committed(), 1488_52_200_00 + 5277300_00);
    const o = approveOpen();
    assert.equal(o.change, null);
    assert.deepEqual(
      [o.revision, o.state, o.amountPaise, o.lines[0].quantityMilli],
      [1, "APPROVED", 191400000, 1320000],
    );
    assert.equal(committed(), 1491_42_200_00 + 5277300_00);
    assert.deepEqual(
      o.lines[0].schedule.map((x) => x.quantityMilli),
      [280000, 280000, 280000, 280000, 200000],
    );
    assert.deepEqual(
      orderRevisions(deps, actor("sunil.t"), po).revisions.map((r) => [
        r.revNo,
        r.status,
      ]),
      [
        [1, "APPROVED_IN_FORCE"],
        [0, "SUPERSEDED"],
      ],
    );
    // The history does not move with the order.
    assert.equal(
      compareOrder(deps, actor("sunil.t"), po).lines[0].old.quantityMilli,
      1120000,
    );
  }));
test("only the increase asks the budget, and a decrease always passes", () =>
  inside(() => {
    free();
    amend("QTY_CHANGE");
    const { change: huge } = change({
      quantityMilli: 90000000,
      schedule: milli(
        ["2026-12-05", 280000],
        ["2026-12-12", 280000],
        ["2027-01-20", 89440000],
      ),
    });
    assert.equal(huge.gate.result, "Blocked");
    refuses(() => send(), 409, /Over budget: blocked/);
    // Less than before passes, whatever the budget has left.
    const { change: less } = change({
      quantityMilli: 900000,
      schedule: milli(["2026-12-05", 280000], ["2027-01-20", 620000]),
    });
    assert.equal(less.gate.result, "Allowed");
    const g = scope();
    db.prepare(
      "UPDATE bud_lines SET amount_paise=1,quantity_milli=1 WHERE company_id=? AND project_id='LVR-A'",
    ).run(g.s.c);
    send();
    const before = committed(),
      o = approveOpen();
    assert.deepEqual([o.revision, o.lines[0].quantityMilli], [2, 900000]);
    // 220 m³ less on the order at ₹1,450.00. The indent has them again at the
    // rate of the budget.
    const back = entries(g).find(
      (r) => r.doc_no === "MR-0198" || r.event_id === indentLine(),
    );
    assert.equal(committed(), before - 220 * 1450_00 + (back?.open ?? 0));
    assert.equal(back.openQty, 220000);
  }));
const indentLine = () =>
  db
    .prepare(
      "SELECT l.indent_line_id AS id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference=?",
    )
    .get(po).id;
test("the route follows what changes", () =>
  inside(() => {
    free();
    amend("DATE_CHANGE");
    refuses(() => send(), 422, /nothing differs/);
    const dates = change({
      schedule: milli(["2026-12-05", 280000], ["2027-01-10", 840000]),
    });
    assert.deepEqual(
      [dates.change.route, dates.change.changePaise],
      ["PROC_RELEASE", 0],
    );
    // A lower rate stays inside the statement, a higher one does not.
    assert.equal(change({ ratePaise: 144000 }).change.route, "PROC_RELEASE");
    assert.equal(change({ ratePaise: 146000 }).change.route, "PROC_ORDER");
    change({ ratePaise: 145000 });
    const sent = send();
    assert.deepEqual(sent.waitingWith, ["Rajesh B"]);
    const o = approveOpen();
    // Released by the Procurement Manager and Finance only.
    assert.deepEqual(
      [o.revision, o.change, o.lines[0].schedule.length],
      [2, null, 2],
    );
  }));
test("a new line starts a commitment of its own", () =>
  inside(() => {
    free();
    const before = committed();
    amend("NEW_ITEM");
    const { change: c } = one("sunil.t");
    const wbsCode = c.lines[0].wbsCode;
    const next = change(undefined, {
      lines: [
        ...c.lines,
        {
          wbsCode,
          itemCode: c.lines[0].itemCode,
          quantityMilli: 10000,
          ratePaise: 145000,
          schedule: milli(["2027-01-10", 10000]),
        },
      ],
    });
    assert.equal(next.change.lines.length, 2);
    send();
    const o = approveOpen();
    assert.deepEqual(
      [o.lines.length, o.amountPaise, committed() - before],
      [2, 163850000, 1450000],
    );
  }));
test("a change is dropped by its maker, and the next one has the next number", () =>
  inside(() => {
    free();
    // The refused revision gave the line of the purchase plan back.
    assert.equal(
      db
        .prepare(
          "SELECT state FROM proc_purchase_plan_lines WHERE quantity_milli=200000 AND need_by='2027-01-02'",
        )
        .get().state,
      "TO_INDENT",
    );
    assert.equal(amend("TERMS_CHANGE").change.title, "Rev 2");
    refuses(
      () => dropRevision(deps, actor("rajesh.b"), po, key()),
      403,
      /Only the person/,
    );
    const o = dropRevision(deps, actor("sunil.t"), po, key());
    assert.deepEqual([o.change, o.canAmend, o.revision], [null, true, 0]);
  }));
const end = (kind, who = "sunil.t") =>
  endOrder(
    deps,
    actor(who),
    po,
    kind,
    { reason: "The quarry has closed its gate" },
    key(),
  );
const deliver = (paid) =>
  db
    .prepare(
      "UPDATE proc_order_schedules SET vendor_milli=quantity_milli WHERE due_on<=? AND order_line_id IN (SELECT l.id FROM proc_order_lines l JOIN proc_orders o ON o.id=l.order_id WHERE o.reference=?)",
    )
    .run(paid, po);
test("a cancellation releases everything and gives the indent back", () =>
  inside(() => {
    free();
    refuses(() => end("CLOSE"), 409, /Cancel the order instead/);
    const before = committed(),
      { change: c } = end("CANCEL");
    assert.deepEqual(
      [c.title, c.route, c.waitingWith],
      ["Cancellation", "PROC_ORDER", ["Rajesh B"]],
    );
    const o = approveOpen();
    assert.equal(o.state, "CANCELLED");
    const indent = entries(scope()).find((r) => r.event_id === indentLine());
    assert.deepEqual([indent.openQty, indent.consumed], [1120000, 0]);
    assert.equal(committed(), before - 162400000 + indent.amount_paise);
    assert.equal(
      db
        .prepare("SELECT ordered_milli AS n FROM proc_indent_lines WHERE id=?")
        .get(indentLine()).n,
      0,
    );
    assert.ok(o.lines[0].schedule.every((x) => x.state === "CANCELLED"));
  }));
test("after a delivery only a short close is left, and it releases the rest", () =>
  inside(() => {
    free();
    deliver("2026-12-12");
    refuses(() => end("CANCEL"), 409, /Part of the order is delivered/);
    assert.equal(
      orderEnding(deps, actor("sunil.t"), po).CLOSE.paise,
      560 * 1450_00,
    );
    const before = committed(),
      { change: c } = end("CLOSE");
    assert.deepEqual([c.title, c.route], ["Short close", "PROC_RELEASE"]);
    const o = approveOpen();
    assert.equal(o.state, "CLOSED");
    const indent = entries(scope()).find((r) => r.event_id === indentLine());
    assert.equal(indent.openQty, 560000);
    assert.equal(committed(), before - 560 * 1450_00 + indent.open);
    // A delivered quantity cannot be amended away either.
    assert.deepEqual(
      [o.canAmend, o.canClose, o.canCancel],
      [false, false, false],
    );
  }));
test("a delivery during the approval stops the cancellation", () =>
  inside(() => {
    free();
    const { change: c } = end("CANCEL");
    deliver("2026-12-05");
    refuses(() => act("rajesh.b", c), 409, /Part of the order is delivered/);
  }));
test("rights: maker, buyer of another project and the site", () => {
  const { change: c } = one("rajesh.b");
  refuses(() => act("sunil.t", c), 403, /./);
  for (const who of ["ramesh.p", "anand.k"])
    refuses(
      () =>
        amendOrder(
          deps,
          actor(who),
          po,
          { reasonType: "QTY_CHANGE", reason: "Ten letters or more" },
          key(),
        ),
      403,
      /denied/,
    );
  refuses(() => orderRevisions(deps, actor("anand.k"), po), 403, /denied/);
});
test("the routes answer, and the paper is the amendment", async () => {
  const buyer = await login("sunil.t"),
    path = "proc/orders/" + one("sunil.t").id;
  await buyer(path + "/amend", "POST", { reasonType: "QTY_CHANGE" }, 409);
  assert.equal((await buyer(path + "/revisions")).revisions.length, 2);
  assert.equal((await buyer(path + "/compare?from=0&to=1")).lines.length, 1);
  assert.ok((await buyer(path + "/ending")).CANCEL.paise > 0);
  await buyer(
    path + "/short-close",
    "POST",
    { reason: "Ten letters or more" },
    409,
  );
  await buyer(path + "/cancel", "POST", { reason: "Ten letters or more" }, 409);
  await buyer(path, "PATCH", { version: 1, lines: [] }, 409);
  await buyer(path + "/submit", "POST", {}, 409);
  await buyer(path + "/withdraw-revision", "POST", {}, 403);
  const engineer = await login("kiran.j");
  for (const [url, method] of [
    ["/amend", "POST"],
    ["/short-close", "POST"],
    ["/cancel", "POST"],
    ["/revisions", "GET"],
    ["/compare", "GET"],
  ])
    await engineer(path + url, method, method === "POST" ? {} : undefined, 403);
  const paper = await orderPdf(deps, actor("sunil.t"), po, { revision: "1" });
  assert.ok(paper);
  await assert.rejects(
    orderPdf(deps, actor("sunil.t"), po, { revision: "4" }),
    { status: 404 },
  );
});
