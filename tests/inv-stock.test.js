import test, { before } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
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
  storeId,
  use,
} from "./helpers/receipts.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { itemCard, itemCardFile } from "../src/server/modules/inv/itemCard.js";
import { labelsOf, printLabels } from "../src/server/modules/inv/labels.js";
import {
  dismissReorder,
  listReorder,
  proposeLevel,
  suggestNightly,
  suggestReorder,
} from "../src/server/modules/inv/reorder.js";
import { listStock } from "../src/server/modules/inv/stock.js";
import { files } from "../src/server/modules/core/files/service.js";
import { oneIndent, submitIndent } from "../src/server/modules/proc/indents.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { reorderType, stockWords } from "../src/shared/stores.js";
const deps = moment("2026-12-18T06:00Z"),
  tmt = "TMT Fe550D · Reinforcement",
  night = { companyId: "CLS", userId: "scheduler" };
const at = (code, name, project = lake) => ({
  storeId: storeId(code),
  itemId: itemRow(name, project).id,
});
const card = (who, place, q = {}) =>
  itemCard(deps, actor(who), {
    ...place,
    from: "2026-12-01",
    to: "2026-12-18",
    ...q,
  });
const reorder = (who = "naresh.p", projectId = "all", d = deps) =>
  listReorder(d, actor(who), { projectId }).rows;
const rowAt = ({ storeId, itemId }, rows) =>
  rows.find((r) => r.storeId === storeId && r.itemId === itemId);
const suggest = (who, p, d = deps) =>
  suggestReorder(d, actor(who), p.storeId, p.itemId, key());
let cement, sand, steel;
before(() => {
  cement = at("LVR-MS", "Cement OPC 53 grade");
  sand = at("LVR-YD", "M-sand");
  steel = at("LVR-MS", tmt);
});
test("the stock list has the figures and one word for each item", () => {
  const { rows, totalPaise } = listStock(deps, actor("mahesh.r"), {}),
    of = (code, name, project) => rowAt(at(code, name, project), rows);
  const words = (r) => [
    r.quantityMilli,
    r.freeMilli,
    r.days,
    stockWords[r.word],
  ];
  assert.deepEqual(words(of("LVR-MS", "Cement OPC 53 grade")), [
    94000,
    94000,
    5,
    "Runs out before the next receipt",
  ]);
  assert.deepEqual(words(of("LVR-YD", "M-sand")), [
    34000,
    34000,
    3,
    "Runs out before the next receipt",
  ]);
  const held = of("LVR-MS", tmt);
  assert.deepEqual(words(held), [11620, 0, null, "All reserved"]);
  assert.equal(held.reservedMilli, 11620);
  assert.deepEqual(words(of("LVR-YD", "20 mm aggregate")).slice(2), [5, "OK"]);
  assert.deepEqual(words(of("NH44-MS", tmt, bridge)), [9200, 9200, 14, "OK"]);
  assert.deepEqual(words(of("NH44-MS", "Bulk cement", bridge)), [
    132000,
    132000,
    15,
    "Use first",
  ]);
  assert.deepEqual(words(of("NH44-FT1", "HSD diesel", bridge)).slice(2), [
    10,
    "OK",
  ]);
  assert.equal(of("NH44-MS", "GI pipe 50 mm", bridge).word, "QUIET");
  const bags = of("LVR-MS", "Cement OPC 53 grade");
  assert.deepEqual(
    [bags.valuePaise, bags.ratePaise, bags.transitMilli, bags.minimumMilli],
    [58656000, 624000, 40000, 150000],
  );
  assert.equal(bags.lastIssue, "2026-12-17");
  assert.equal(
    totalPaise,
    row("SELECT sum(value_paise) AS n FROM inv_stock").n,
  );
  // One store, one word of the name.
  const some = listStock(deps, actor("naresh.p"), {
    storeId: storeId("LVR-YD"),
    q: "sand",
  });
  assert.deepEqual(
    [some.rows.map((r) => r.item), some.totalPaise],
    [["M-sand"], 3808000],
  );
  assert.equal(listStock(deps, actor("naresh.p"), { q: "100%" }).page.total, 0);
});
test("quantities without values for who sees no values", () => {
  const { rows, totalPaise } = listStock(deps, actor("kiran.j"), {});
  assert.ok(rows.length);
  assert.equal(totalPaise, null);
  assert.ok(rows.every((r) => r.valuePaise === null && r.ratePaise === null));
  const seen = card("kiran.j", cement);
  assert.deepEqual(
    [seen.values, seen.opening.valuePaise, seen.closing.averagePaise],
    [false, null, null],
  );
  refuses(() => listStock(deps, actor("kavitha.n"), {}), 403, /denied/);
  refuses(
    () => listStock(deps, actor("naresh.p"), { projectId: bridge }),
    403,
    /denied/,
  );
  refuses(() => card("venkat.s", cement), 403, /denied/);
});
test("the item card opens, moves and closes like the stock", () => {
  const december = card("naresh.p", cement);
  assert.deepEqual(december.opening, {
    quantityMilli: 412000,
    valuePaise: 257088000,
    averagePaise: 624000,
  });
  assert.deepEqual(december.totals, {
    inMilli: 0,
    outMilli: 318000,
    inPaise: 0,
    outPaise: 198432000,
  });
  assert.deepEqual(december.closing, {
    quantityMilli: 94000,
    valuePaise: 58656000,
    averagePaise: 624000,
  });
  assert.ok(december.rows.every((r) => r.averagePaise === 624000));
  assert.deepEqual(
    [december.days.length, december.days[0].milli, december.days.at(-1).milli],
    [18, 393300, 94000],
  );
  // Every card ends with what is in the store.
  for (const k of all(
    "SELECT k.*,s.project_id AS p FROM inv_stock k JOIN inv_stores s ON s.id=k.store_id",
  )) {
    const { closing } = card("mahesh.r", {
      storeId: k.store_id,
      itemId: k.item_id,
    });
    assert.deepEqual(
      [closing.quantityMilli, closing.valuePaise],
      [k.quantity_milli, k.value_paise],
    );
  }
  // A later period opens with the balance of the day before.
  const week = card("naresh.p", cement, { from: "2026-12-17" });
  assert.equal(
    week.opening.quantityMilli - week.totals.outMilli,
    week.closing.quantityMilli,
  );
  refuses(() => card("naresh.p", cement, { to: "2026-11-01" }), 422, /period/);
  refuses(() => card("naresh.p", cement, { from: "2024-01-01" }), 422, /year/);
});
test("the average moves with mixed receipts", () =>
  inside(() => {
    // 34 m³ at 1,120 and 66 m³ at 1,300 rupees.
    bring(deps, "LVR-YD", "M-sand", 66000, 130000);
    const mixed = card("naresh.p", sand);
    assert.deepEqual(mixed.closing, {
      quantityMilli: 100000,
      valuePaise: 12388000,
      averagePaise: 123880,
    });
    use(deps, "LVR-YD", "M-sand", 50000, "LVR-A.01");
    const last = card("naresh.p", sand);
    assert.equal(last.rows.at(-1).ratePaise, 123880);
    assert.equal(last.closing.valuePaise, 6194000);
  }));
test("days of stock are the free quantity over the last 14 days", () =>
  inside(() => {
    const daily = (r) => r.dailyMilli,
      first = rowAt(sand, reorder());
    assert.equal(first.days, Math.round(34000 / daily(first)));
    // An issue of today does not count yet; tomorrow it does.
    use(deps, "LVR-YD", "M-sand", 14000, "LVR-A.01");
    const now = rowAt(sand, reorder());
    assert.deepEqual([daily(now), now.freeMilli], [daily(first), 20000]);
    const next = rowAt(
      sand,
      reorder("naresh.p", "all", moment("2026-12-19T06:00Z")),
    );
    assert.ok(daily(next) > daily(first));
  }));
test("the reorder page: the day it runs out against the next receipt", () => {
  const rows = reorder("naresh.p");
  assert.deepEqual(
    rows.slice(0, 2).map((r) => [r.item, r.group]),
    [
      ["M-sand", 0],
      ["Cement OPC 53 grade", 0],
    ],
  );
  const [s, c] = rows;
  assert.deepEqual(
    [s.runsOutOn, s.receipts, s.plans.map((p) => [p.reference, p.orderBy])],
    ["2026-12-21", [], [["PPL-0005", "2026-12-25"]]],
  );
  assert.deepEqual(
    [c.withTransitDays, c.runsOutOn, c.nextOn, c.gapDays, c.leadDays],
    [7, "2026-12-25", "2027-01-04", 10, 14],
  );
  assert.deepEqual(
    c.receipts.slice(0, 2).map((r) => [r.reference, r.on, r.unit]),
    [
      ["STO-0001", null, "t"],
      ["PO-0412", "2027-01-04", "bag"],
    ],
  );
  // Bought in bags: the item has the factor, so the ERP can ask for it.
  assert.equal(c.askStop, null);
  const t = rowAt(steel, rows);
  assert.deepEqual([t.group, t.word], [1, "RESERVED"]);
  assert.ok(
    t.pending.some(
      (p) => p.reference === "PO-0415" && p.words === "Waiting for a revision",
    ),
  );
  // The late load of NH-44 counts from the day the vendor promised.
  const late = rowAt(at("NH44-MS", tmt, bridge), reorder("venkat.s"));
  assert.deepEqual(
    [late.receipts[0].reference, late.receipts[0].late, late.nextOn],
    ["OPN-0002", true, "2026-12-19"],
  );
  assert.equal(late.group, 2);
  // Nobody sees values here.
  assert.ok(rows.every((r) => !r.valuePaise && !r.ratePaise));
});
test("a proposed level waits for the Project Manager", () =>
  inside(() => {
    const put = (who, body) =>
      proposeLevel(deps, actor(who), sand.storeId, sand.itemId, body, key());
    refuses(() => put("kiran.j", { minQty: 1 }), 403, /denied/);
    refuses(() => put("naresh.p", { minQty: -1 }), 422, /minimum/);
    refuses(
      () => put("naresh.p", { minQty: 1, leadDays: 800 }),
      422,
      /lead days/,
    );
    const body = { minQty: 90000, reorderQty: 200000, leadDays: 6 },
      waiting = put("naresh.p", body);
    assert.equal(waiting.minimumMilli, 80000);
    assert.equal(waiting.proposal.minimumMilli, 90000);
    refuses(() => put("naresh.p", body), 409, /already waits/);
    assert.throws(() =>
      decide(deps, "naresh.p", reorderType, waiting.proposal.id),
    );
    // Sent back, corrected and sent again.
    decide(deps, "ramesh.p", reorderType, waiting.proposal.id, "return");
    assert.equal(rowAt(sand, reorder()).proposal.label, "Sent back");
    const again = put("naresh.p", { ...body, minQty: 85000 });
    assert.equal(again.proposal.id, waiting.proposal.id);
    decide(deps, "ramesh.p", reorderType, waiting.proposal.id);
    const now = rowAt(sand, reorder());
    assert.deepEqual(
      [now.minimumMilli, now.reorderMilli, now.leadDays, now.proposal],
      [85000, 200000, 6, null],
    );
    assert.deepEqual(
      all(
        "SELECT state,minimum_milli AS n FROM inv_reorder_levels WHERE store_id=? AND item_id=? ORDER BY n",
        sand.storeId,
        sand.itemId,
      ),
      [
        { state: "REPLACED", n: 80000 },
        { state: "APPROVED", n: 85000 },
      ],
    );
    assert.ok(
      row(
        "SELECT 1 AS n FROM core_audit WHERE entity='inv_reorder_levels' AND record_id=? LIMIT 1",
        waiting.proposal.id,
      ).n,
    );
  }));
// The items of the draft indents that the night made.
const asked = (list) =>
  list.map(({ id }) => oneIndent(deps, actor("sunil.t"), id).lines[0].item);
test("one draft indent for the buyer, and only one", () =>
  inside(() => {
    refuses(() => suggest("kiran.j", sand), 403, /denied/);
    const orders = row("SELECT count(*) AS n FROM proc_orders").n,
      first = suggest("naresh.p", sand),
      second = suggest("naresh.p", sand);
    assert.deepEqual(
      [first.already, second.already, second.indent],
      [false, true, first.indent],
    );
    assert.equal(first.indent.with, "Sunil T");
    assert.match(first.indent.reference, /^MR-\d{4}$/);
    const indent = oneIndent(deps, actor("sunil.t"), first.indent.id);
    assert.deepEqual(
      [indent.state, indent.needBy, indent.canEdit, indent.lines.length],
      ["DRAFT", "2026-12-21", true, 1],
    );
    const [line] = indent.lines;
    // The level is the quantity until the Storekeeper gives another.
    assert.deepEqual(
      [line.wbsCode, line.quantityMilli, line.unit, line.inBudget],
      ["LVR-A.01", 80000, "m³", true],
    );
    assert.equal(row("SELECT count(*) AS n FROM proc_orders").n, orders);
    assert.equal(
      row(
        "SELECT count(*) AS n FROM wf_outbox WHERE event='inv.reorder.suggested'",
      ).n,
      1,
    );
    const needs = invNeeds(deps, actor("sunil.t"), lake).map((n) => n.title);
    assert.ok(
      needs.includes(first.indent.reference + " · M-sand · Raise the indent"),
    );
    assert.ok(!needs.includes("M-sand · Runs out soon"));
    // The night finds the draft and adds nothing.
    assert.deepEqual(asked(suggestNightly(deps, night)), ["Cement OPC 53 grade"]);
    assert.deepEqual(suggestNightly(deps, night), []);
    // Raised: a person may ask again.
    submitIndent(deps, actor("sunil.t"), first.indent.id, key());
    assert.equal(rowAt(sand, reorder()).asked, null);
    assert.deepEqual(suggestNightly(deps, night), []);
    assert.equal(suggest("naresh.p", sand).already, false);
  }));
test("the buyer dismisses a draft he does not need", () =>
  inside(() => {
    const { indent } = suggest("naresh.p", sand),
      dismiss = (who) =>
        dismissReorder(deps, actor(who), sand.storeId, sand.itemId);
    refuses(() => dismiss("naresh.p"), 403, /denied|Only the person/);
    assert.equal(rowAt(sand, reorder("sunil.t")).canDismiss, true);
    assert.equal(dismiss("sunil.t").asked, null);
    assert.equal(
      oneIndent(deps, actor("sunil.t"), indent.id).state,
      "WITHDRAWN",
    );
    refuses(() => dismiss("sunil.t"), 409, /no suggestion/);
    // The night does not ask for it again until material has come in.
    assert.deepEqual(asked(suggestNightly(deps, night)), ["Cement OPC 53 grade"]);
    assert.deepEqual(suggestNightly(deps, night), []);
  }));
test("the night asks once for what runs out before its next receipt", () => {
  db.exec("SAVEPOINT nights");
  try {
    const count = () =>
        row("SELECT count(*) AS n FROM inv_reorder_suggestions").n,
      made = suggestNightly(deps, night);
    // The cement runs out before the load of 4 January. It is bought in bags.
    assert.deepEqual(asked(made).sort(), ["Cement OPC 53 grade", "M-sand"]);
    assert.deepEqual(
      [made.map((m) => m.with), count()],
      [["Sunil T", "Sunil T"], 2],
    );
    assert.deepEqual(
      all("SELECT DISTINCT source FROM inv_reorder_suggestions"),
      [{ source: "NIGHT" }],
    );
    assert.deepEqual(suggestNightly(deps, night), []);
    assert.deepEqual(suggestNightly(moment("2026-12-19T20:00Z"), night), []);
    assert.equal(count(), 2);
  } finally {
    db.exec("ROLLBACK TO nights;RELEASE nights");
  }
});
test("labels: 24 on a sheet, and the Scan button opens the card", async () => {
  const list = labelsOf(deps, actor("naresh.p"), {
    storeId: sand.storeId,
    itemIds: sand.itemId,
  });
  assert.deepEqual(
    list.labels.map((l) => [l.name, l.unit]),
    [["M-sand", "m³"]],
  );
  const { link, name } = files(deps).resolve(
    actor("naresh.p"),
    list.labels[0].qr,
  );
  assert.equal(name, "M-sand");
  assert.match(link, /^\/inv\/items\?id=/);
  assert.throws(() =>
    files(deps).resolve(actor("venkat.s"), list.labels[0].qr),
  );
  const paper = await printLabels(deps, actor("naresh.p"), {
    storeId: cement.storeId,
    itemIds: [cement.itemId, steel.itemId].join(),
    format: "pdf",
  });
  assert.equal((await PDFDocument.load(paper.bytes)).getPageCount(), 1);
  assert.deepEqual(paper.faults, []);
  refuses(
    () =>
      labelsOf(deps, actor("naresh.p"), {
        storeId: sand.storeId,
        itemIds: "unknown",
      }),
    422,
    /No item/,
  );
});
test("the item card as Excel and PDF", async () => {
  for (const format of ["xlsx", "pdf"]) {
    const file = await itemCardFile(deps, actor("naresh.p"), {
      ...cement,
      from: "2026-12-01",
      to: "2026-12-18",
      format,
    });
    assert.ok(file.bytes.length > 2000);
    assert.equal(file.fileName, "inv-item-card-2026-12-18-LVR-A." + format);
    assert.deepEqual(file.faults ?? [], []);
  }
});
test("every route answers with its right", async () => {
  const naresh = await login("naresh.p"),
    kiran = await login("kiran.j"),
    kavitha = await login("kavitha.n"),
    place = sand.storeId + "/" + encodeURIComponent(sand.itemId),
    q = new URLSearchParams(sand);
  assert.ok((await naresh("inv/stock?projectId=LVR-A")).rows.length);
  assert.ok((await naresh("inv/ledger?" + q)).closing.quantityMilli);
  assert.ok((await naresh("inv/reorder?projectId=all")).rows.length);
  assert.ok(
    (
      await naresh(
        "inv/labels?format=pdf&" +
          new URLSearchParams({ storeId: sand.storeId, itemIds: sand.itemId }),
      )
    ).length,
  );
  for (const path of ["inv/stock", "inv/reorder", "inv/ledger?" + q])
    await kavitha(path, "GET", undefined, 403);
  await kiran("inv/reorder-levels/" + place, "PUT", { minQty: 1 }, 403);
  await kiran("inv/reorder/" + place + "/suggest", "POST", {}, 403);
  const level = await naresh("inv/reorder-levels/" + place, "PUT", {
    minQty: 80000,
    reorderQty: 120000,
    leadDays: 7,
  });
  assert.equal(level.proposal.reorderMilli, 120000);
  assert.equal(
    workflow(deps).protocol(actor("ramesh.p"), {
      docType: reorderType,
      docId: level.proposal.id,
    }).status,
    "SUBMITTED",
  );
  const made = await naresh("inv/reorder/" + place + "/suggest", "POST", {});
  assert.equal(made.already, false);
  const sunil = await login("sunil.t");
  assert.equal(
    (await sunil("inv/reorder/" + place + "/dismiss", "POST", {})).asked,
    null,
  );
});
