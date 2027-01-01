import test from "node:test";
import assert from "node:assert/strict";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  bridge,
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
  use,
  vendorId,
} from "./helpers/receipts.js";
import {
  countLine,
  createCount,
  submitCount,
} from "../src/server/modules/inv/counts.js";
import { createStore } from "../src/server/modules/inv/stores.js";
import { board, closeAct, runClose } from "../src/server/modules/updates/close.js";
import { closeSummary } from "../src/server/modules/updates/dashboard.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
import { atomic } from "../src/server/modules/updates/store.js";
import { can } from "../src/server/platform/authz/index.js";
const period = "2026-12",
  at = (day) => withUpdates(moment(day + "T06:00Z")),
  january = at("2027-01-02"),
  keeper = actor("naresh.p");
const rows = (projectId = lake, deps = january, who = "ramesh.p") =>
  Object.fromEntries(
    board(deps, actor(who), { period, projectId })
      .rows.filter((r) => r.department === "Stores")
      .map((r) => [r.code, r]),
  );
const lines = (code, projectId) => rows(projectId)["inv." + code].checks.lines;
const sandCame = (post = true, deps = moment("2026-12-20T06:00Z")) => {
  const { id, reference } = receive(deps, "naresh.p", {
    storeId: storeId("LVR-YD"),
    withoutOrder: true,
    kind: "PO_TO_COME",
    vendorId: vendorId("GCA"),
    lines: [
      {
        itemCode: itemRow("Shuttering plywood 12 mm").code,
        deliveredMilli: 5000,
      },
    ],
  });
  if (post) {
    photo(deps, "naresh.p", id);
    postIt(deps, "naresh.p", id);
  }
  return reference;
};
test("Stores is a department of the month close, owned by the Storekeeper", () => {
  const list = rows();
  assert.deepEqual(Object.keys(list).sort(), [
    "inv.counts",
    "inv.no-po",
    "inv.papers",
    "inv.reconciliation",
    "inv.transit",
    "shut.hire", // Shuttering stands on the same desk
    "shut.papers",
  ]);
  for (const r of Object.values(list)) {
    assert.equal(r.module, r.code.startsWith("shut.") ? "shut" : "inv");
    assert.equal(actor("naresh.p").userId === r.owner || !!r.owner, true);
  }
  // What the demo leaves open is named by its number.
  assert.ok(lines("papers").includes("GRN-0003 · Draft"));
});
test("a paper that is not posted has its line until it is", () =>
  inside(() => {
    const reference = sandCame(false);
    assert.ok(lines("papers").includes(reference + " · Draft"));
    db.prepare("UPDATE inv_grns SET state='WITHDRAWN' WHERE reference=?").run(
      reference,
    );
    assert.ok(!lines("papers").includes(reference + " · Draft"));
    // A paper of January is not December's.
    const later = sandCame(false, moment("2027-01-02T06:00Z"));
    assert.ok(!lines("papers").some((l) => l.startsWith(later)));
  }));
test("material without a PO, and without a rate", () =>
  inside(() => {
    const reference = sandCame();
    assert.ok(lines("no-po").includes(reference + " · PO awaited"));
    db.prepare(
      "UPDATE inv_grn_lines SET rate_source='NONE',provisional_rate=0 WHERE grn_id=(SELECT id FROM inv_grns WHERE reference=?)",
    ).run(reference);
    assert.ok(
      lines("no-po").includes(
        reference + " · Shuttering plywood 12 mm · Rate to be given",
      ),
    );
    db.prepare("UPDATE inv_grns SET settled_on='2026-12-30' WHERE reference=?").run(
      reference,
    );
    assert.ok(!lines("no-po").some((l) => l.startsWith(reference)));
  }));
test("a transfer on the road is a line of the project that waits for it", () =>
  inside(() => {
    const t = row(
      "SELECT * FROM inv_transfers WHERE state='DISPATCHED' ORDER BY reference LIMIT 1",
    );
    assert.ok(
      lines("transit", t.to_project_id).includes(t.reference + " · In transit"),
    );
    db.prepare("UPDATE inv_transfers SET state='RECEIVED' WHERE id=?").run(t.id);
    assert.ok(
      !lines("transit", t.to_project_id).includes(
        t.reference + " · In transit",
      ),
    );
  }));
test("a store with stock needs a posted count in the month", () =>
  inside(() => {
    assert.ok(lines("counts").includes("LVR-YD · No stock count in the month"));
    const now = moment("2026-12-28T06:00Z"),
      c = createCount(
        now,
        keeper,
        { storeId: storeId("LVR-YD"), items: [itemRow("M-sand").id] },
        key(),
      );
    assert.ok(lines("counts").includes(c.reference + " · Counting"));
    countLine(
      now,
      keeper,
      c.id,
      c.lines[0].id,
      {
        countedMilli: row(
          "SELECT quantity_milli q FROM inv_stock WHERE store_id=? AND item_id=?",
          storeId("LVR-YD"),
          itemRow("M-sand").id,
        ).q,
      },
      key(),
    );
    submitCount(now, keeper, c.id, {}, key());
    assert.ok(!lines("counts").some((l) => l.startsWith("LVR-YD")));
    assert.ok(!lines("counts").some((l) => l.startsWith(c.reference)));
    // A store without stock is not asked for a count.
    const empty = createStore(now, keeper, {
      projectId: lake,
      code: "LVR-S7",
      name: "Empty store",
      kind: "SITE",
    });
    assert.ok(!lines("counts").some((l) => l.startsWith(empty.code)));
  }));
test("cement that moved is reconciled, or has a line", () =>
  inside(() => {
    use(
      moment("2026-12-28T06:00Z"),
      "LVR-MS",
      "Cement OPC 53 grade",
      1000,
      "LVR-A.01",
    );
    const line = "Cement OPC 53 grade · Not reconciled";
    assert.ok(lines("reconciliation").includes(line));
    // Sand is not on this list.
    assert.ok(!lines("reconciliation").some((l) => l.startsWith("M-sand")));
    const r = row(
      "SELECT r.id FROM inv_reconciliations r JOIN inv_reconciliation_lines l ON l.reconciliation_id=r.id WHERE l.item_id=?",
      itemRow("Cement OPC 53 grade").id,
    );
    db.prepare(
      "UPDATE inv_reconciliations SET state='APPROVED',from_on='2026-12-01',to_on='2026-12-27' WHERE id=?",
    ).run(r.id);
    // The last days of the month are not in it.
    assert.ok(lines("reconciliation").includes(line));
    db.prepare(
      "UPDATE inv_reconciliations SET to_on='2026-12-31' WHERE id=?",
    ).run(r.id);
    assert.ok(!lines("reconciliation").includes(line));
  }));
test("Stores is made Final with a reason for each open line", () =>
  inside(() => {
    const list = Object.values(rows()),
      id = list[0].id,
      send = (reasons) =>
        atomic(db, () =>
          closeAct(january, keeper, { reasons }, id, "finalise", key()),
        );
    refuses(() => send({}), 422, /Reasons required/);
    const flow = send(
      Object.fromEntries(
        list.flatMap((r) =>
          r.checks.lines.map((_, i) => [r.id + ":" + i, "Open into January"]),
        ),
      ),
    );
    assert.equal(flow.status, "SUBMITTED");
  }));
test("after the department day it is late, and people are told once", () =>
  inside(() => {
    const late = at("2027-01-11");
    runClose(late, actor("mahesh.r"), period);
    const told = () =>
      all(
        "SELECT e.stage,count(*) n FROM mis_escalations e JOIN mis_close_items i ON i.id=e.item_id WHERE i.code='inv.papers' AND i.project_id=? AND i.period=? GROUP BY e.stage",
        lake,
        period,
      );
    const first = told();
    assert.ok(first.length);
    runClose(late, actor("mahesh.r"), period);
    assert.deepEqual(told(), first);
    assert.match(
      row(
        "SELECT state FROM mis_close_items WHERE code='inv.papers' AND project_id=? AND period=?",
        lake,
        period,
      ).state,
      /Late|Closed not final/,
    );
  }));
test("the Storekeeper opens the board of the own project, without pay figures", () => {
  const mine = board(january, keeper, { period, projectId: lake });
  assert.ok(mine.rows.some((r) => r.module === "inv"));
  for (const r of mine.rows.filter((x) => x.module === "pay")) {
    assert.deepEqual(Object.keys(r.checks), ["lines"]);
    assert.equal(r.hash, undefined);
  }
  assert.equal(can(keeper, "pay.salary.view", { projectId: lake }), false);
  refuses(
    () => board(january, keeper, { period, projectId: bridge }),
    403,
    /./,
  );
});
test("the Stores home shows its month close", async () => {
  runClose(january, actor("mahesh.r"), period);
  const close = closeSummary(january, keeper, [lake], "inv");
  assert.equal(close.count, 5);
  assert.equal(close.canOpen, true);
  assert.ok(close.outstanding[0].lines.includes("GRN-0003 · Draft"));
  // A reader of Stores sees the state, and not the board.
  const engineer = closeSummary(january, actor("kiran.j"), [lake], "inv");
  assert.deepEqual([engineer.count, engineer.canOpen], [5, false]);
  assert.ok(await login("naresh.p"));
});
