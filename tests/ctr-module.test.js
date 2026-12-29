import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { moneyHolds } from "../scripts/subcontracts-walk.mjs";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { flags, isEnabled } from "../src/server/modules/core/flags.js";
import { subOptions } from "../src/shared/subcontracts.js";
import { db, deps, login } from "./helpers/catchup.js";
import { advance, clock, messages } from "./helpers/auth.js";
const server = new URL("../src/server/", import.meta.url).pathname,
  lake = "LVR-A",
  road = "NH44-B";
const one = (sql, ...args) => db.prepare(sql).get(...args);
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const copy = (table, row) =>
  db
    .prepare(
      `INSERT INTO ${table}(${Object.keys(row)}) VALUES(${Object.keys(row).map(() => "?")})`,
    )
    .run(...Object.values(row));
const start = () => {
  if (one("SELECT 1 FROM ctr_bills WHERE reference='SRA-0002'")) return;
  advance(Date.parse("2026-12-18T06:30:00Z") - clock());
  seedMaterial({ ...deps, clock });
};
// Another sheet of the same work, approved and on no bill.
const nextWork = () => {
  if (one("SELECT 1 FROM ctr_measurements WHERE id='next'")) return;
  const m = one("SELECT * FROM ctr_measurements WHERE reference='JMS-0001'"),
    l = one(
      "SELECT * FROM ctr_measurement_lines WHERE measurement_id=? ORDER BY position LIMIT 1",
      m.id,
    );
  copy("ctr_measurements", { ...m, id: "next", reference: "JMS-0099" });
  copy("ctr_measurement_lines", { ...l, id: "next-1", measurement_id: "next" });
};
const bill = { workOrderId: "WOP-0001", kind: "RA", lineIds: ["next-1"] };

test("the 18 parts of Subcontracts are on for the demo company", () => {
  const parts = flags.filter((f) => f.startsWith("ff.ctr.p17"));
  assert.deepEqual(
    parts,
    Array.from({ length: 18 }, (_, i) => "ff.ctr.p" + (1701 + i)),
  );
  for (const flag of parts)
    for (const mode of ["development", "test"]) {
      assert.ok(isEnabled(db, flag, mode), flag);
      assert.ok(isEnabled(db, flag, mode, "CLS"), flag);
    }
});
test("the money of every work order adds up", () => {
  start();
  assert.ok(moneyHolds(db) >= 5);
});
test("a work order reaches the committed cost by one way only", () => {
  const files = readdirSync(server, { recursive: true })
    .filter((f) => f.endsWith(".js"))
    .map((f) => [f, readFileSync(join(server, f), "utf8")]);
  // The ledger of the budget alone writes a commitment.
  const writers = files.filter(
    ([f, text]) =>
      f.startsWith("modules/ctr/") &&
      /save\(\s*"bud_cost_entries"|INTO\s+bud_cost_entries/.test(text),
  );
  assert.deepEqual(
    writers.map(([f]) => f),
    ["modules/ctr/billSources.js"],
  );
  assert.ok(!/kind:\s*"COMMITTED"/.test(writers[0][1]));
  const listeners = files.filter(([, text]) =>
    /["']ctr\.workorder\.approved["']\s*:|on\(\s*["']ctr\.workorder\.approved/.test(
      text,
    ),
  );
  assert.deepEqual(
    listeners.map(([f]) => f),
    ["modules/bud/ledger.js"],
  );
  for (const { reference, lines } of db
    .prepare(
      "SELECT o.reference,count(*) lines FROM ctr_work_orders o JOIN ctr_work_order_items i ON i.work_order_id=o.id AND i.deleted_at IS NULL WHERE o.state IN ('APPROVED','ISSUED') GROUP BY 1",
    )
    .all())
    assert.equal(
      one(
        "SELECT count(*) n FROM bud_cost_entries WHERE kind='COMMITTED' AND doc_no=?",
        reference,
      ).n,
      lines,
      reference,
    );
});
test("a tax that Finance changes is on the next bill", async () => {
  start();
  nextWork();
  const qs = await as("pavan.r"),
    fin = await as("lakshmi.v"),
    lines = "ctr/tax-lines",
    order = one("SELECT * FROM ctr_work_orders WHERE reference='WOP-0001'");
  const rows = async () =>
      Object.fromEntries(
        (await qs("ctr/sub-bills/preview", "POST", bill)).rows.map((r) => [
          r.code,
          r.amount,
        ]),
      ),
    change = (code, body) =>
      fin(lines + "/" + code, "PATCH", {
        projectId: lake,
        reason: "Note of the tax adviser",
        ...body,
      });
  const gross = 15748000,
    first = await rows();
  assert.deepEqual(
    [first.TDS, first.CGST, first.SGST],
    [gross / 50, (gross * 9) / 100, (gross * 9) / 100],
  );
  await change("TDS", {
    level: "SUBCONTRACTOR",
    subcontractorId: order.subcontractor_id,
    active: false,
  });
  await change("GST", {
    level: "WORK_ORDER",
    workOrderId: order.id,
    rateBp: 1200,
  });
  await fin(
    lines,
    "POST",
    {
      projectId: lake,
      level: "PROJECT",
      name: "Test levy",
      kind: "DEDUCT",
      base: "GROSS",
      rateBp: 25,
      reason: "A levy of the test",
    },
    201,
  );
  const next = await rows();
  assert.deepEqual(
    [next.TDS ?? 0, next.CGST, next.SGST, next.TEST_LEVY],
    [0, (gross * 6) / 100, (gross * 6) / 100, gross / 400],
  );
  // The bill that waits for Finance keeps the taxes it was made with.
  assert.equal((await qs("ctr/sub-bills/SRA-0001")).figures.net, 27336449);
});
test("each option goes for one project, and its data stays", async () => {
  start();
  nextWork();
  const chief = await as("anil.m"),
    qs = await as("mounika.s"),
    lakeQs = await as("pavan.r"),
    pm = await as("ramesh.p"),
    kiran = await as("kiran.j"),
    pile = one("SELECT * FROM ctr_work_orders WHERE reference='WOP-0002'"),
    board =
      "ctr/subcontractors/" +
      pile.subcontractor_id +
      "/dashboard?projectId=" +
      road;
  const off = async (name, projectId, check) => {
    const key = "ctr.opt." + name,
      data = () =>
        one(
          "SELECT (SELECT count(*) FROM ctr_sub_ratings)||'-'||(SELECT count(*) FROM ctr_debit_notes)||'-'||(SELECT count(*) FROM ctr_site_records)||'-'||(SELECT count(*) FROM ctr_measurement_lines) n",
        ).n,
      set = (value) =>
        chief("ctr/options", "PATCH", {
          projectId,
          key,
          level: "PROJECT",
          value,
          reason: "Try it without",
        });
    assert.ok(subOptions.some((o) => o.key === key));
    const kept = data(),
      on = await check();
    await set(false);
    const gone = await check();
    await set(null);
    assert.equal(data(), kept, name);
    assert.deepEqual(await check(), on, name);
    return [on, gone];
  };
  const [comparing, silent] = await off("client_compare", lake, async () => [
    (await lakeQs("ctr/client-compare?projectId=" + lake)).enabled,
    (await lakeQs("ctr/client-compare?projectId=" + lake)).rows.length > 0,
  ]);
  assert.deepEqual(
    [comparing, silent],
    [
      [true, true],
      [false, false],
    ],
  );
  const revisions = "ctr/work-orders/" + pile.id + "/revisions";
  assert.deepEqual(
    await off(
      "extra_item_prior_approval",
      road,
      async () => (await qs(revisions)).prior,
    ),
    [true, false],
  );
  assert.deepEqual(
    await off("hindrance_days", road, async () => [
      (await qs(revisions)).hindrance,
      (await qs(board)).rows[0].site.showHindrance,
    ]),
    [
      [true, true],
      [false, false],
    ],
  );
  assert.deepEqual(
    await off(
      "invoice_check",
      lake,
      async () =>
        (await lakeQs("ctr/sub-bills/preview", "POST", bill)).comparison
          .length > 0,
    ),
    [true, false],
  );
  assert.deepEqual(
    await off(
      "mb_detail",
      lake,
      async () =>
        (await kiran("ctr/measurements?projectId=" + lake + "&entry=1")).detail,
    ),
    [true, false],
  );
  assert.deepEqual(
    await off(
      "sub_rating",
      road,
      async () => (await qs(board)).rows[0].ratings.length > 0,
    ),
    [true, false],
  );
  const wages = () =>
    wagesAsked(pm, {
      projectId: lake,
      workOrderId: "WOP-0001",
      kind: "WAGES_ON_BEHALF",
      day: "2026-12-18",
      words: "Wages of the slab gang",
      working: { reason: "Wages of the slab gang", amountPaise: 100000 },
      fileIds: [],
    });
  assert.deepEqual(await off("wages_on_behalf", lake, wages), [
    "Add the proof of the wages paid",
    "Only the Project Manager records wages paid on behalf",
  ]);
});
// The words of a refused debit note.
async function wagesAsked(user, body) {
  for (const status of [422, 403])
    try {
      await user("ctr/debit-notes", "POST", body, status);
      return status === 422
        ? "Add the proof of the wages paid"
        : "Only the Project Manager records wages paid on behalf";
    } catch (e) {
      if (status === 403) throw e;
    }
}
test("without the test-check the sheet of the Quantity Surveyor is final", async () => {
  start();
  const chief = await as("anil.m"),
    se = await as("gopal.k"),
    qs = await as("mounika.s"),
    url = "ctr/measurements/JMS-0003",
    key = "ctr.opt.pm_test_check";
  await chief("ctr/options", "PATCH", {
    projectId: road,
    key,
    level: "PROJECT",
    value: false,
    reason: "Small project",
  });
  await se(url + "/send-for-signature", "POST", {});
  const m = await se(url + "/sign", "POST", {
    code: messages.at(-1).code,
    lat: 15.83,
    lng: 78.05,
  });
  const done = await qs(url + "/check", "POST", {
    lines: m.lines.map((l) => ({ id: l.id, quantityMilli: l.quantity_milli })),
  });
  assert.equal(done.state, "APPROVED");
  moneyHolds(db);
});
