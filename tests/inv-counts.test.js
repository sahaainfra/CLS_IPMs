import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { actor, db, login } from "./helpers/catchup.js";
import {
  all,
  bring,
  cost,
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
  use,
} from "./helpers/receipts.js";
import { files } from "../src/server/modules/core/files/service.js";
import {
  oneAdjustment,
  writeOffStock,
} from "../src/server/modules/inv/adjustments.js";
import {
  changeCount,
  countLine,
  createCount,
  listCounts,
  oneCount,
  submitCount,
} from "../src/server/modules/inv/counts.js";
import { invNeeds } from "../src/server/modules/inv/home.js";
import { itemCard } from "../src/server/modules/inv/itemCard.js";
import {
  listScraps,
  recordScrap,
  seeScrap,
} from "../src/server/modules/inv/scraps.js";
import { receiveTransfer } from "../src/server/modules/inv/transfers.js";
import { settleTransfer } from "../src/server/modules/inv/transferLoss.js";
import { oneTransfer } from "../src/server/modules/inv/transferRead.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { seedCountRows } from "../seeds/demo/inv-work.js";
const now = moment("2026-12-18T06:00Z"),
  tmt = "TMT Fe550D · Reinforcement",
  cut = "TMT scrap and cut pieces",
  stone = "20 mm aggregate",
  sand = "M-sand",
  type = "INV_ADJUST";
const start = (code, items, body = {}, who = "naresh.p", deps = now) =>
  createCount(
    deps,
    actor(who),
    {
      storeId: storeId(code),
      items: items === "ALL" ? items : items.map((name) => itemRow(name).id),
      ...body,
    },
    key(),
  );
const write = (count, countedMilli, more = {}, who = "naresh.p", line = 0) =>
  countLine(
    now,
    actor(who),
    count.id,
    count.lines[line].id,
    { countedMilli, ...more },
    key(),
  );
const send = (count, body = {}, who = "naresh.p") =>
  submitCount(now, actor(who), count.id, body, key());
const adjustment = (id, who = "ramesh.p") => oneAdjustment(now, actor(who), id);
const stepsOf = (id) =>
  workflow(now)
    .protocol(actor("ramesh.p"), { docType: type, docId: id })
    .steps.map((s) => [s.role, s.state]);
const entries = (docNo) =>
  all(
    "SELECT wbs_code w,amount_paise a,item i FROM bud_cost_entries WHERE doc_no=? AND deleted_at IS NULL",
    docNo,
  );
const queued = (docNo) =>
  row("SELECT amount_paise a FROM core_posting_queue WHERE doc_no=?", docNo);

test("the demo count is short, over its allowance and waits for the Project Manager", () => {
  const c = oneCount(now, actor("ramesh.p"), "CNT-0001"),
    a = adjustment("ADJ-0001"),
    [line] = a.lines;
  assert.deepEqual(
    [c.label, c.blind, c.by, c.store, c.countedAt],
    [
      "Waiting for approval",
      true,
      actor("naresh.p").name,
      "Lakeview aggregate yard",
      "2026-12-18T01:30:00.000Z",
    ],
  );
  assert.deepEqual(
    [
      line.bookMilli,
      line.countedMilli,
      line.differenceMilli,
      line.percent,
      line.allowancePercent,
      line.within,
      line.valuePaise,
      line.ratePaise,
      line.reasonLabel,
    ],
    [168200, 161800, -6400, -3.8, 2, false, 928000, 145000, "Measurement"],
  );
  assert.equal(line.photos.length, 1);
  assert.deepEqual(a.waitingWith, [actor("ramesh.p").name]);
  assert.deepEqual(
    stepsOf(a.id)
      .map(([role]) => role)
      .slice(2, 5),
    ["PM", "ACCMGR", "PD"],
  );
  assert.deepEqual(stock("LVR-YD", stone), [168200, 24389000]);
  assert.equal(seedCountRows(db, now.config), 0);
});
test("stock and cost change with the last approval only", () =>
  inside(() => {
    const { id } = adjustment("ADJ-0001"),
      before = cost();
    refuses(() => decide(now, "naresh.p", type, id), 403, /./);
    decide(now, "ramesh.p", type, id);
    assert.deepEqual(stock("LVR-YD", stone), [168200, 24389000]);
    assert.equal(entries("ADJ-0001").length, 0);
    decide(now, "lakshmi.v", type, id);
    // Below one lakh the Project Director is not asked.
    assert.deepEqual(stock("LVR-YD", stone), [161800, 23461000]);
    assert.deepEqual(entries("ADJ-0001"), [
      { w: "LVR-A.01", a: 928000, i: entries("ADJ-0001")[0].i },
    ]);
    assert.equal(cost()[1] - before[1], 928000);
    assert.equal(cost()[0], before[0]);
    assert.equal(queued("ADJ-0001").a, 928000);
    assert.equal(adjustment(id).label, "Posted");
    assert.equal(oneCount(now, actor("naresh.p"), "CNT-0001").label, "Posted");
    const { rows, closing } = itemCard(now, actor("ramesh.p"), {
      storeId: storeId("LVR-YD"),
      itemId: itemRow(stone).id,
      from: "2026-12-01",
      to: "2026-12-18",
    });
    assert.deepEqual(
      [rows.at(-1).reference, rows.at(-1).outMilli, rows.at(-1).path],
      ["ADJ-0001", 6400, "/inv/adjustments"],
    );
    assert.equal(closing.valuePaise, 23461000);
  }));
test("the books are frozen, and what moves after is shown beside", () =>
  inside(() => {
    const c = start("LVR-YD", [sand]);
    use(now, "LVR-YD", sand, 4000, "LVR-A.01");
    const [line] = oneCount(now, actor("ramesh.p"), c.id).lines;
    assert.deepEqual([line.bookMilli, line.movedMilli], [34000, -4000]);
    write(c, 33000);
    const { adjustment: made } = send(c);
    decide(now, "ramesh.p", type, made.id);
    decide(now, "lakshmi.v", type, made.id);
    // One was missing; four went out on their own paper.
    assert.equal(stock("LVR-YD", sand)[0], 29000);
  }));
test("a count may name a moment that is over", () =>
  inside(() => {
    const later = moment("2026-12-18T09:00Z");
    bring(later, "LVR-YD", sand, 5000, 112000);
    const c = start(
      "LVR-YD",
      [sand],
      { countedAt: "2026-12-18T06:30:00Z" },
      "naresh.p",
      moment("2026-12-18T10:00Z"),
    );
    const [line] = oneCount(now, actor("ramesh.p"), c.id).lines;
    assert.deepEqual([line.bookMilli, line.movedMilli], [34000, 5000]);
    refuses(
      () => start("LVR-MS", "ALL", { countedAt: "2026-12-19T06:30:00Z" }),
      422,
      /time/,
    );
  }));
test("a blind count keeps the books from whoever counts", () =>
  inside(() => {
    const c = start("LVR-MS", "ALL");
    assert.equal(c.booksHidden, true);
    assert.ok(c.lines.length >= 3);
    const hidden = JSON.stringify([
      c,
      write(c, 90000),
      oneCount(now, actor("naresh.p"), c.id),
      oneCount(now, actor("kiran.j"), c.id),
      listCounts(now, actor("naresh.p"), { projectId: lake }).rows.find(
        (r) => r.id === c.id,
      ),
    ]);
    assert.doesNotMatch(hidden, /bookMilli|differenceMilli|movedMilli/);
    // Only the Project Manager turns it off, for this count.
    refuses(
      () => start("LVR-YD", [sand], { blind: false }),
      403,
      /Project Man/,
    );
    refuses(
      () => changeCount(now, actor("naresh.p"), c.id, { blind: false }),
      403,
      /Project Man/,
    );
    changeCount(now, actor("ramesh.p"), c.id, { blind: false });
    const open = oneCount(now, actor("naresh.p"), c.id);
    assert.ok(open.lines.every((l) => l.bookMilli >= 0));
  }));
test("only the counter writes, and nothing is sent half counted", () =>
  inside(() => {
    const c = start("LVR-YD", [stone, sand].slice(1));
    refuses(() => start("LVR-YD", [sand]), 409, /already/);
    refuses(() => start("LVR-YD", [stone]), 409, /CNT-0001/);
    refuses(() => send(c), 422, /1 item is not counted/);
    refuses(() => write(c, -1), 422, /counted/);
    refuses(() => write(c, 100, { reason: "GUESS" }), 422, /reason/);
    refuses(() => write(c, 100, {}, "kiran.j"), 403, /./);
    refuses(() => start("LVR-YD", [stone], {}, "ramesh.p"), 403, /./);
    refuses(
      () => listCounts(now, actor("kavitha.n"), { projectId: lake }),
      403,
      /denied/,
    );
    refuses(() => oneCount(now, actor("yadagiri.m"), c.id), 403, /denied/);
  }));
test("a count that agrees ends without an adjustment", () =>
  inside(() => {
    const c = start("LVR-YD", [sand]);
    write(c, 34000);
    const done = send(c);
    assert.deepEqual(
      [done.label, done.adjustment],
      ["No difference", undefined],
    );
    assert.equal(
      listCounts(now, actor("naresh.p"), { projectId: lake }).counts.Posted,
      1,
    );
    refuses(() => write(c, 33000), 409, /closed/);
  }));
test("the allowance is wider for aggregate and sand, and a setting changes it", () =>
  inside(() => {
    const lines = (body) => {
      const c = start("LVR-MS", ["Cement OPC 53 grade"]);
      write(c, body);
      return adjustment(send(c).adjustment.id).lines[0];
    };
    // Half a percent of 94 t is 0.470 t.
    const edge = inside(() => lines(93530)),
      over = inside(() => lines(93529));
    assert.deepEqual([edge.within, edge.allowancePercent], [true, 0.5]);
    assert.equal(over.within, false);
    const c = start("LVR-YD", [sand]);
    write(c, 33320);
    assert.equal(adjustment(send(c).adjustment.id).lines[0].within, true);
    db.prepare(
      "INSERT INTO core_parameters(id,company_id,project_id,code,setting_value,state,created_at,created_by,updated_at,updated_by) VALUES('allow','CLS','LVR-A','inv.count.allowance_pct','1','Live','2026-12-18','test','2026-12-18','test')",
    ).run();
    assert.equal(lines(93100).within, true);
  }));
test("from one lakh the Project Director decides as well", () =>
  inside(() => {
    // 16 t of cement are 99,840 rupees; 17 t are 1,06,080 rupees.
    const ask = (counted) => {
        const c = start("LVR-MS", ["Cement OPC 53 grade"]);
        write(c, counted);
        return send(c).adjustment.id;
      },
      state = (id) => Object.fromEntries(stepsOf(id)).PD;
    assert.equal(
      inside(() => state(ask(78000))),
      "SKIPPED",
    );
    const id = ask(77000);
    decide(now, "ramesh.p", type, id);
    decide(now, "lakshmi.v", type, id);
    assert.equal(stock("LVR-MS", "Cement OPC 53 grade")[0], 94000);
    decide(now, "mahesh.r", type, id);
    assert.equal(stock("LVR-MS", "Cement OPC 53 grade")[0], 77000);
  }));
test("what is found more comes in at the average and lowers the cost", () =>
  inside(() => {
    const before = cost()[1],
      c = start("LVR-YD", [sand]);
    write(c, 35000, { reason: "ENTRY", note: "One tipper was not entered" });
    const { adjustment: made } = send(c),
      [line] = adjustment(made.id).lines;
    assert.deepEqual(
      [line.differenceMilli, line.valuePaise, line.reasonLabel],
      [1000, -112000, "Entry mistake"],
    );
    decide(now, "ramesh.p", type, made.id);
    decide(now, "lakshmi.v", type, made.id);
    assert.deepEqual(stock("LVR-YD", sand), [35000, 3920000]);
    assert.equal(cost()[1] - before, -112000);
    assert.equal(queued(made.reference).a, -112000);
  }));
test("what comes back is corrected and sent again, or ends when it agrees", () =>
  inside(() => {
    const c = start("LVR-YD", [sand]);
    write(c, 30000);
    const { adjustment: made } = send(c);
    refuses(() => write(c, 31000), 409, /closed/);
    decide(now, "ramesh.p", type, made.id, "return");
    assert.equal(oneCount(now, actor("naresh.p"), c.id).label, "Sent back");
    assert.equal(adjustment(made.id, "naresh.p").canCorrect, true);
    write(c, 33000, { reason: "WASTAGE" });
    const again = send(c);
    assert.deepEqual(
      [again.adjustment.id, again.label],
      [made.id, "Waiting for approval"],
    );
    const a = adjustment(made.id);
    assert.deepEqual(
      [a.amountPaise, a.lines.length, a.lines[0].reasonLabel],
      [112000, 1, "Wastage"],
    );
    assert.deepEqual(
      row(
        "SELECT cycle,amount,status FROM wf_instances WHERE doc_id=?",
        made.id,
      ),
      { __proto__: null, cycle: 2, amount: 112000, status: "SUBMITTED" },
    );
    decide(now, "ramesh.p", type, made.id, "return");
    write(c, 34000);
    assert.equal(send(c).label, "No difference");
    assert.equal(adjustment(made.id).label, "Withdrawn");
    assert.equal(stock("LVR-YD", sand)[0], 34000);
  }));
test("scrap of the slabs is back at no value and under the limit", () => {
  const { rows, start: form } = listScraps(now, actor("naresh.p"), {
    projectId: lake,
  });
  assert.equal(
    rows.reduce((n, r) => n + r.quantityMilli, 0),
    640,
  );
  assert.deepEqual(rows[0].share, {
    issuedMilli: 26800,
    scrapMilli: 640,
    percent: 2.39,
    limitPercent: 3,
    over: false,
  });
  assert.deepEqual(stock("LVR-YD", cut), [640, 0]);
  assert.deepEqual(
    form.items.map((i) => i.name),
    [tmt],
  );
  assert.equal(
    form.items[0].issues.find((i) => i.reference === "ISS-0001").restMilli,
    14056,
  );
  assert.equal(
    all("SELECT id FROM wf_outbox WHERE event='inv.scrap.recorded'").length,
    2,
  );
});
test("scrap over three percent asks the Project Manager once", () =>
  inside(() => {
    const issue = row(
        "SELECT id FROM inv_issue_slips WHERE reference='ISS-0001'",
      ).id,
      scrap = (quantityMilli, body = {}, who = "naresh.p") =>
        recordScrap(
          now,
          actor(who),
          {
            storeId: storeId("LVR-YD"),
            itemId: itemRow(tmt).id,
            quantityMilli,
            fromIssueId: issue,
            ...body,
          },
          key(),
        ),
      asked = (who) =>
        invNeeds(now, actor(who), lake).filter((r) =>
          r.id.startsWith("inv-scrap:"),
        );
    const before = cost();
    // Three percent of 26.800 are 0.804.
    scrap(164);
    assert.equal(asked("ramesh.p").length, 0);
    const over = scrap(10);
    assert.equal(over.share.over, true);
    assert.deepEqual(cost(), before);
    assert.match(asked("ramesh.p")[0].detail, /0\.814 MT of 26\.800 MT/);
    assert.equal(asked("naresh.p").length, 0);
    refuses(() => seeScrap(now, actor("naresh.p"), over.id), 403, /Project/);
    seeScrap(now, actor("ramesh.p"), over.id);
    assert.equal(asked("ramesh.p").length, 0);
    scrap(1);
    assert.equal(asked("ramesh.p").length, 1);
    refuses(() => scrap(20000), 422, /Only 13\.881 MT/);
    refuses(() => scrap(10, { itemId: itemRow(sand).id }), 422, /no scrap/);
    refuses(() => scrap(10, { fromIssueId: "" }), 422, /issue/);
    refuses(() => scrap(10, {}, "kiran.j"), 403, /./);
  }));
const picture = readFileSync(
  new URL("../seeds/demo/challan.png", import.meta.url),
);
test("what came damaged is written off from the Damaged bin", () =>
  inside(() => {
    const photo = files(now).generatedSitePhoto(
        actor("naresh.p"),
        { projectId: lake, name: "truck.png", purpose: "ARRIVAL" },
        picture,
        key(),
      ),
      sto = () => oneTransfer(now, actor("ramesh.p"), "STO-0001"),
      { id, lines } = sto();
    receiveTransfer(
      now,
      actor("naresh.p"),
      id,
      {
        lines: [
          {
            lineId: lines[0].id,
            goodMilli: 39600,
            damagedMilli: 400,
            shortMilli: 0,
            note: "8 torn bags",
          },
        ],
        costs: [],
        photos: [{ purpose: "ARRIVAL", fileId: photo.id }],
      },
      key(),
    );
    const cement = "Cement OPC 53 grade",
      bin = () =>
        row(
          "SELECT damaged_milli q,damaged_paise v FROM inv_stock WHERE store_id=? AND item_id=?",
          storeId("LVR-MS"),
          itemRow(cement).id,
        ),
      good = stock("LVR-MS", cement),
      settle = (who, how) =>
        settleTransfer(
          now,
          actor(who),
          id,
          { lineId: lines[0].id, part: "DAMAGED", how, note: "Torn bags" },
          key(),
        );
    assert.deepEqual({ ...bin() }, { q: 400, v: 242000 });
    refuses(() => settle("yadagiri.m", "WRITE_OFF"), 403, /LVR-A/);
    const asked = settle("naresh.p", "WRITE_OFF").lines[0].damageOff,
      made = row(
        "SELECT id FROM inv_adjustments WHERE reference=?",
        asked.reference,
      );
    refuses(() => settle("ramesh.p", "CLAIM"), 409, /on its way/);
    // The same bags cannot be written off twice.
    refuses(
      () =>
        writeOffStock(
          now,
          actor("naresh.p"),
          {
            storeId: storeId("LVR-MS"),
            itemId: itemRow(cement).id,
            source: "DAMAGED",
            quantityMilli: 1,
            note: "Torn bags",
          },
          key(),
        ),
      422,
      /Only 0\.000/,
    );
    decide(now, "ramesh.p", type, made.id);
    decide(now, "lakshmi.v", type, made.id);
    assert.deepEqual({ ...bin() }, { q: 0, v: 0 });
    assert.deepEqual(stock("LVR-MS", cement), good);
    assert.equal(sto().lines[0].settled.damaged.words, "Written off");
    assert.equal(sto().label, "Received");
    assert.equal(entries(asked.reference)[0].a, 242000);
  }));
test("cement past its shelf life is written off after the Quality Engineer's check", () =>
  inside(() => {
    const cement = itemRow("Cement OPC 53 grade"),
      off = (quantityMilli) =>
        writeOffStock(
          now,
          actor("naresh.p"),
          {
            storeId: storeId("LVR-MS"),
            itemId: cement.id,
            source: "EXPIRED",
            quantityMilli,
            note: "Lumps in the bags",
          },
          key(),
        );
    refuses(() => off(1000), 422, /Only 0\.000/);
    db.prepare(
      "UPDATE inv_lots SET made_on='2026-08-01' WHERE store_id=? AND item_id=?",
    ).run(storeId("LVR-MS"), cement.id);
    const a = off(1000);
    assert.deepEqual(
      [a.kindLabel, a.amountPaise ?? a.lines[0].differenceMilli],
      ["Write-off", a.values ? 624000 : -1000],
    );
    assert.equal(Object.fromEntries(stepsOf(a.id)).QCE, "WAITING");
    decide(now, "deepa.s", type, a.id);
    decide(now, "ramesh.p", type, a.id);
    decide(now, "lakshmi.v", type, a.id);
    assert.equal(stock("LVR-MS", cement.name)[0], 93000);
  }));
test("the routes ask for the right and answer once per key", async () => {
  const keeper = await login("naresh.p"),
    other = await login("kavitha.n"),
    engineer = await login("kiran.j");
  const yard = { storeId: storeId("LVR-YD") },
    list = "inv/counts?projectId=LVR-A";
  assert.equal((await keeper(list)).counts["Waiting approval"], 1);
  for (const path of [
    list,
    "inv/counts/CNT-0001",
    "inv/adjustments/ADJ-0001",
    "inv/scrap?projectId=LVR-A",
  ])
    await other(path, "GET", undefined, 403);
  // A Site Engineer sees quantities without values.
  const seen = await engineer("inv/adjustments/ADJ-0001");
  assert.deepEqual([seen.amountPaise, seen.lines[0].valuePaise], [null, null]);
  for (const path of ["inv/counts", "inv/scrap", "inv/adjustments"])
    await engineer(path, "POST", yard, 403);
  const once = crypto.randomUUID(),
    body = { ...yard, items: [itemRow(sand).id] },
    made = await keeper("inv/counts", "POST", body, 201, once),
    same = await keeper("inv/counts", "POST", body, 201, once);
  assert.equal(same.id, made.id);
  const line = "inv/counts/" + made.id + "/lines/" + made.lines[0].id;
  await engineer(line, "PUT", { countedMilli: 1 }, 403);
  await keeper(line, "PUT", { countedMilli: 34000 });
  const done = await keeper("inv/counts/" + made.id + "/submit", "POST", {});
  assert.equal(done.label, "No difference");
});
