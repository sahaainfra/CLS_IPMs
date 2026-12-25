import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, login } from "./helpers/catchup.js";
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
  refuses,
  row,
  stock,
  storeId,
} from "./helpers/receipts.js";
import { files } from "../src/server/modules/core/files/service.js";
import {
  countLine,
  createCount,
  submitCount,
} from "../src/server/modules/inv/counts.js";
import { itemCard } from "../src/server/modules/inv/itemCard.js";
import {
  changeReconciliation,
  createReconciliation,
  judged,
  listReconciliations,
  oneReconciliation,
  refreshReconciliation,
  submitReconciliation,
} from "../src/server/modules/inv/reconciliations.js";
import { printReconciliation } from "../src/server/modules/inv/reconPrint.js";
import { storesReportData } from "../src/server/modules/inv/reports.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { seedReconRows } from "../seeds/demo/inv-work.js";
const samplePhoto = readFileSync(
  new URL("../seeds/demo/challan.png", import.meta.url),
);
const now = moment("2026-12-18T06:00Z"),
  naresh = actor("naresh.p"),
  type = "INV_RECON",
  cement = "Cement OPC 53 grade",
  sand = "M-sand",
  first = "2026-12-01",
  last = "2026-12-18";
const see = (id, who = "ramesh.p") => oneReconciliation(now, actor(who), id),
  draft = () => see("MRC-0001", "naresh.p");
const make = (code, names, body = {}, who = "naresh.p") =>
  createReconciliation(
    now,
    actor(who),
    {
      projectId: lake,
      storeId: code === "ALL" ? code : storeId(code),
      from: first,
      to: last,
      items: names === "ALL" ? names : names.map((n) => itemRow(n).id),
      ...body,
    },
    key(),
  );
const change = (r, line, who = "naresh.p") =>
  changeReconciliation(
    now,
    actor(who),
    r.id,
    { lines: [{ id: r.lines[0].id, ...line }] },
    key(),
  );
const send = (id, who = "naresh.p") =>
  submitReconciliation(now, actor(who), id, {}, key());
const shot = (purpose = "PHYSICAL_STOCK") => ({
  purpose,
  fileId: files(now).generatedSitePhoto(
    naresh,
    { projectId: lake, name: "stock.png", purpose },
    samplePhoto,
    key(),
  ).id,
});
const steps = (id) =>
  workflow(now)
    .protocol(actor("ramesh.p"), { docType: type, docId: id })
    .steps.filter((s) => s.state !== "SKIPPED")
    .map((s) => s.role);
const words = (paper) =>
  paper.pages
    .flatMap((p) => [...p.ops, ...(p.marks ?? [])])
    .filter((o) => o.s)
    .map((o) => o.s)
    .join(" ");

test("the demo reconciliation has the figures of the stock ledger", () => {
  const r = draft(),
    [c, steel] = r.lines;
  assert.deepEqual(
    [r.label, r.madeBy, r.store, r.from, r.to],
    ["Draft", "Naresh P", "All stores", first, last],
  );
  assert.deepEqual(
    [c, steel].map((l) => [
      l.opening.quantityMilli,
      l.received.quantityMilli,
      l.issued.quantityMilli,
      l.closing.quantityMilli,
      l.physicalMilli,
    ]),
    [
      [412000, 0, 318000, 94000, null],
      [38420, 0, 26800, 11620, null],
    ],
  );
  // On the road: told beside the line, and in no quantity of it.
  assert.deepEqual(
    c.road.map((t) => [t.reference, t.milli, t.incoming]),
    [["STO-0001", 40000, true]],
  );
  assert.equal(c.transferIn.quantityMilli, 0);
  // 186 m³ of the plant at 350 kg of cement, and 2.5 % more.
  assert.deepEqual(
    [c.shouldMilli, c.allowancePercent, c.allowedMilli, c.words],
    [65100, 2.5, 66728, "Over allowance"],
  );
  assert.equal(c.excessMilli, 318000 - 66728);
  assert.equal(c.excessPaise, 156793728);
  // No progress is recorded for the steel: no figure, and never "over".
  assert.deepEqual(
    [steel.shouldMilli, steel.excessMilli, steel.words],
    [null, null, "Needs progress quantities"],
  );
  assert.equal(seedReconRows(db, now.config), 0);
});
test("the figures of an item are the ones of its card", () => {
  inside(() => {
    bring(now, "LVR-YD", sand, 5000, 140000);
    const {
        lines: [l],
      } = make("LVR-YD", [sand]),
      card = itemCard(now, naresh, {
        storeId: storeId("LVR-YD"),
        itemId: itemRow(sand).id,
        from: first,
        to: last,
      });
    assert.equal(l.closing.quantityMilli, card.closing.quantityMilli);
    assert.equal(l.closing.valuePaise, card.closing.valuePaise);
    assert.equal(l.adjusted.quantityMilli, 5000);
    for (const of of ["quantityMilli", "valuePaise"])
      assert.equal(
        l.opening[of] +
          l.received[of] +
          l.transferIn[of] -
          l.transferOut[of] -
          l.issued[of] +
          l.returned[of] +
          l.adjusted[of],
        l.closing[of],
      );
    // A draft is no approval: the quick view names no reconciliation yet.
    const view = storesReportData(now, actor("ramesh.p"), "stock-movement", {
      projectId: lake,
      from: first,
      to: last,
    }).rows.find((r) => r.item === sand);
    assert.equal(view.closingValue, l.closing.valuePaise);
  });
});
test("all items that moved, and a wrong question is refused", () => {
  inside(() => {
    const yard = make("LVR-YD", "ALL");
    assert.deepEqual(yard.lines.map((l) => l.item).sort(), [
      "20 mm aggregate",
      sand,
      "TMT scrap and cut pieces",
    ]);
  });
  refuses(() => make("NH44-MS", [cement]), 422, /Choose a store/);
  refuses(() => make("ALL", [sand], { to: "2026-12-19" }), 422, /after today/);
  refuses(() => make("ALL", [sand], { from: "2026-12-19" }), 422, /period/);
  refuses(() => make("ALL", []), 422, /Choose the items/);
  refuses(() => make("ALL", [sand], {}, "ramesh.p"), 403, /denied/);
});
test("one open reconciliation for an item, a store and a period", () => {
  refuses(() => make("ALL", [cement]), 422, /MRC-0001/);
  refuses(() => make("LVR-MS", [cement]), 422, /MRC-0001/);
  inside(() => {
    const one = make("LVR-YD", [sand], { to: "2026-12-10" });
    refuses(() => make("LVR-YD", [sand]), 422, new RegExp(one.reference));
    assert.ok(make("LVR-YD", [sand], { from: "2026-12-11" }).id);
  });
});
test("another allowance needs its reason, and the maker alone writes", () => {
  inside(() => {
    const r = draft();
    refuses(() => change(r, { allowancePercent: 5 }), 422, /reason/);
    refuses(
      () => change(r, { allowancePercent: 101, allowanceReason: "Because" }),
      422,
      /allowance/,
    );
    const [l] = change(r, {
      allowancePercent: 5,
      allowanceReason: "Bags torn in the rain",
      remarks: "Seen with the plant",
    }).lines;
    assert.deepEqual(
      [l.allowancePercent, l.usualPercent, l.allowanceReason, l.allowedMilli],
      [5, 2.5, "Bags torn in the rain", 68355],
    );
    refuses(() => change(r, { remarks: "x" }, "kiran.j"), 403, /made it/);
    refuses(() => change(r, { remarks: "x" }, "ramesh.p"), 403, /denied/);
    // Pulled again: what a person wrote stays.
    const again = refreshReconciliation(now, naresh, r.id).lines[0];
    assert.deepEqual(
      [again.remarks, again.allowancePercent, again.allowanceReason],
      ["Seen with the plant", 5, "Bags torn in the rain"],
    );
  });
});
test("the physical stock is entered with a photo, and moves no stock", () => {
  inside(() => {
    const r = draft(),
      before = stock("LVR-MS", cement);
    refuses(() => change(r, { physicalMilli: 93600 }), 422, /photo/);
    const [l] = change(r, { physicalMilli: 93600, photos: [shot()] }).lines;
    assert.deepEqual(
      [l.physicalMilli, l.physicalFrom, l.gapMilli, l.gapPercent, l.gapPaise],
      [93600, "ENTERED", -400, -0.43, -249600],
    );
    assert.equal(l.photos.length, 1);
    assert.deepEqual(stock("LVR-MS", cement), before);
  });
});
test("an approved count of the period is the physical stock", () => {
  inside(() => {
    const c = createCount(
      now,
      naresh,
      { storeId: storeId("LVR-MS"), items: [itemRow(cement).id] },
      key(),
    );
    countLine(now, naresh, c.id, c.lines[0].id, { countedMilli: 94000 }, key());
    submitCount(now, naresh, c.id, {}, key());
    const state = row("SELECT state FROM inv_counts WHERE id=?", c.id).state;
    assert.equal(state, "POSTED");
    const r = refreshReconciliation(now, naresh, draft().id),
      [l] = r.lines;
    assert.deepEqual(
      [l.physicalMilli, l.physicalFrom, l.gapMilli, l.counts],
      [94000, "COUNT", 0, [c.reference]],
    );
    refuses(() => change(r, { physicalMilli: 1 }), 422, /from the count/);
    // What came after the count is added to it.
    bring(now, "LVR-MS", cement, 5000, 624000);
    const [later] = refreshReconciliation(now, naresh, r.id).lines;
    assert.deepEqual([later.physicalMilli, later.gapMilli], [99000, 0]);
  });
});
test("moved stock is pulled again before it is sent", () => {
  inside(() => {
    const { id } = draft();
    bring(now, "LVR-MS", cement, 5000, 624000);
    refuses(() => send(id), 409, /Refresh the figures/);
    refreshReconciliation(now, naresh, id);
    assert.equal(send(id).label, "Submitted");
  });
});
test("checked, approved and frozen; the Project Director from one lakh", async () => {
  const { id } = draft();
  assert.equal(send(id).state, "SUBMITTED");
  assert.deepEqual(steps(id), ["SE", "PM", "PD"]);
  refuses(() => refreshReconciliation(now, naresh, id), 409, /draft/);
  refuses(() => change(see(id), { remarks: "x" }), 409, /closed/);
  refuses(() => decide(now, "naresh.p", type, id), 403, /./);
  const mark = await printReconciliation(now, naresh, id, { view: "pages" });
  assert.match(words(mark), /DRAFT/);
  await assert.rejects(
    printReconciliation(now, naresh, id, { final: "true" }),
    (e) => e.status === 422 && /last approval/.test(e.message),
  );
  decide(now, "kiran.j", type, id);
  assert.equal(see(id).label, "Checked");
  decide(now, "ramesh.p", type, id);
  assert.equal(see(id).state, "CHECKED");
  decide(now, "mahesh.r", type, id);
  const done = see(id);
  assert.deepEqual([done.label, done.approvedOn], ["Approved", last]);
  // Frozen: what comes later does not change it.
  inside(() => {
    bring(now, "LVR-MS", cement, 5000, 624000);
    assert.equal(see(id).lines[0].closing.quantityMilli, 94000);
  });
  const event = JSON.parse(
    row(
      "SELECT payload FROM wf_outbox WHERE event='inv.reconciliation.approved' ORDER BY rowid DESC LIMIT 1",
    ).payload,
  );
  assert.match(JSON.stringify(event), /MRC-0001/);
  const paper = words(
    await printReconciliation(now, naresh, id, { view: "pages" }),
  );
  for (const name of ["Naresh P", "Kiran J", "Ramesh P", "Mahesh R"])
    assert.match(paper, new RegExp(name));
  assert.doesNotMatch(paper, /DRAFT/);
  const { bytes } = await printReconciliation(now, naresh, id, {
    format: "xlsx",
    final: "true",
  });
  assert.equal(bytes.subarray(0, 2).toString(), "PK");
  // The quick view names it, and a new one may begin.
  const [quick] = storesReportData(
    now,
    actor("ramesh.p"),
    "material-reconciliation",
    { projectId: lake, from: first, to: last },
  ).rows.filter((r) => r.item === cement);
  assert.equal(quick.made, "MRC-0001");
  inside(() => assert.ok(make("ALL", [cement]).id));
});
test("sent back, put right and sent again; below one lakh without the Director", () => {
  inside(() => {
    const r = make("LVR-YD", [sand]);
    send(r.id);
    assert.ok(!steps(r.id).includes("PD"));
    decide(now, "kiran.j", type, r.id, "return");
    const back = see(r.id, "naresh.p");
    assert.deepEqual([back.label, back.canEdit], ["Sent back", true]);
    change(back, { remarks: "Weighed again" });
    assert.equal(send(r.id).state, "SUBMITTED");
    decide(now, "kiran.j", type, r.id);
    decide(now, "ramesh.p", type, r.id);
    assert.equal(see(r.id).state, "APPROVED");
  });
});
test("the over-use of a work is shared by its subcontractors", () => {
  const work = (more) => ({
    netMilli: 10000,
    shouldMilli: 8000,
    why: null,
    subcontractors: [],
    ...more,
  });
  const two = judged(
    [
      work({
        subcontractors: [
          { id: "a", name: "A", netMilli: 7500 },
          { id: "b", name: "B", netMilli: 2500 },
        ],
      }),
    ],
    500,
    100000,
  );
  assert.equal(two.excessMilli, 1600);
  assert.deepEqual(two.recoveries, [
    { id: "a", name: "A", milli: 1200, paise: 120000 },
    { id: "b", name: "B", milli: 400, paise: 40000 },
  ]);
  // Without a standard nothing is over, and nobody pays.
  const none = judged(
    [work(), work({ shouldMilli: null, why: "NONE" })],
    500,
    100000,
  );
  assert.deepEqual([none.word, none.recoveries], ["NONE", []]);
  assert.equal(judged([work({ netMilli: 8000 })], 0, 1).word, "WITHIN");
});
test("the routes: rights, values and one draft for one key", async () => {
  const keeper = await login("naresh.p"),
    site = await login("kiran.j"),
    far = await login("yadagiri.m"),
    none = await login("kavitha.n"),
    { id } = row(
      "SELECT id FROM inv_reconciliations WHERE reference='MRC-0001'",
    ),
    path = "inv/reconciliations";
  const list = await keeper(path);
  assert.deepEqual(list.canCreate, [lake]);
  assert.ok(list.rows.some((r) => r.reference === "MRC-0001"));
  // A Site Engineer reads the quantities, and no value.
  const seen = await site(path + "/" + id);
  assert.equal(seen.lines[0].closing.quantityMilli, 94000);
  assert.equal(seen.lines[0].closing.valuePaise, null);
  assert.equal(seen.excessPaise, null);
  assert.doesNotMatch(JSON.stringify(seen), /[pP]aise":[1-9]/);
  const pdf = await keeper(path + "/" + id + "/print?format=pdf");
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  await far(path + "/" + id, "GET", undefined, 403);
  await none(path, "GET", undefined, 403);
  const body = {
    projectId: lake,
    storeId: storeId("LVR-YD"),
    from: first,
    to: last,
    items: [itemRow(sand).id],
  };
  const manager = await login("ramesh.p");
  for (const [p, method] of [
    [path, "POST"],
    [path + "/" + id, "PATCH"],
    [path + "/" + id + "/refresh", "POST"],
    [path + "/" + id + "/submit", "POST"],
  ])
    await manager(p, method, body, 403);
  assert.deepEqual((await manager(path)).canCreate, []);
  const made = await keeper(path, "POST", body, 201, "press-mrc"),
    again = await keeper(path, "POST", body, 201, "press-mrc");
  assert.equal(again.id, made.id);
  await keeper(path + "/" + made.id + "/refresh", "POST", {});
  await keeper(path + "/" + made.id, "PATCH", {
    lines: [{ id: made.lines[0].id, remarks: "Heap covered" }],
  });
  const sent = await keeper(path + "/" + made.id + "/submit", "POST", {});
  assert.deepEqual(sent.waitingWith.sort(), ["Harish M", "Kiran J"]);
  assert.equal(
    all("SELECT id FROM inv_reconciliations WHERE project_id=?", bridge).length,
    0,
  );
  assert.ok(listReconciliations(now, actor("mahesh.r")).rows.length >= 2);
});
