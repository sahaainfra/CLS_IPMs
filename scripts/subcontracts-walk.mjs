import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { postings } from "../src/server/modules/ctr/events.js";
// Subcontracts from the registration to the retention on the demo story of
// 18 Dec 2026, through the real API only. The money of every work order is
// checked before the walk, on the way and at the end.
const lake = "LVR-A",
  road = "NH44-B",
  picture = readFileSync(
    new URL("../seeds/demo/service-before.png", import.meta.url),
  );
const dead = "'REJECTED','CANCELLED','WITHDRAWN'";
const total = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
// What must hold for every work order, whatever was done to it.
export function moneyHolds(db) {
  const all = (sql, ...args) => db.prepare(sql).all(...args),
    one = (sql, ...args) => db.prepare(sql).get(...args);
  const orders = all(
    "SELECT * FROM ctr_work_orders WHERE deleted_at IS NULL ORDER BY reference",
  );
  for (const o of orders) {
    const items = all(
        "SELECT * FROM ctr_work_order_items WHERE work_order_id=? AND deleted_at IS NULL",
        o.id,
      ),
      bills = all(
        "SELECT * FROM ctr_bills WHERE work_order_id=? AND state='APPROVED' AND deleted_at IS NULL",
        o.id,
      ),
      live = ["APPROVED", "ISSUED"].includes(o.state);
    const gross = total(bills, "gross_paise"),
      certified = total(items, "certified_paise") + gross;
    const events = items.map((i) => i.event_id).filter(Boolean),
      committed = one(
        "SELECT coalesce(sum(CASE WHEN kind='COMMITTED' THEN amount_paise ELSE -amount_paise END),0) n FROM bud_cost_entries WHERE project_id=? AND doc_no=? AND deleted_at IS NULL",
        o.project_id,
        o.reference,
      ).n,
      actual = total(
        events.flatMap((id) =>
          all(
            "SELECT amount_paise FROM bud_cost_entries WHERE kind='ACTUAL' AND consumes=? AND deleted_at IS NULL",
            id,
          ),
        ),
        "amount_paise",
      );
    if (o.source === "OPENING" || live) {
      assert.equal(actual, gross, o.reference + " actual");
      assert.equal(
        committed - gross,
        live ? total(items, "amount_paise") - certified : 0,
        o.reference + " committed is the open value",
      );
    }
    // The last bill tells the work certified to date.
    const last = bills
      .toSorted((a, b) => a.running_no - b.running_no)
      .map((b) => JSON.parse(b.bill_json))
      .at(-1);
    if (last)
      for (const i of last.items) {
        const item = items.find((x) => x.id === i.id),
          billed = all(
            "SELECT l.amount_paise FROM ctr_bill_lines l JOIN ctr_bills b ON b.id=l.bill_id WHERE l.work_order_item_id=? AND b.state='APPROVED' AND l.deleted_at IS NULL AND b.deleted_at IS NULL",
            i.id,
          );
        assert.equal(
          i.cumulativeAmount,
          item.certified_paise + total(billed, "amount_paise"),
          o.reference + " certified to date",
        );
      }
  }
  const bills = all(
    `SELECT * FROM ctr_bills WHERE bill_json IS NOT NULL AND deleted_at IS NULL AND state NOT IN (${dead})`,
  );
  for (const b of bills) {
    const f = JSON.parse(b.bill_json),
      added = total(
        f.rows.filter((r) => ["CGST", "SGST", "IGST"].includes(r.code)),
        "amount",
      ),
      taken = total(
        f.rows.filter((r) => !["CGST", "SGST", "IGST"].includes(r.code)),
        "amount",
      );
    assert.equal(b.net_paise, b.gross_paise + added - taken, b.reference);
    assert.equal(total(f.items, "amount"), b.gross_paise, b.reference);
  }
  // One recovery is on one bill only.
  assert.deepEqual(
    all(
      `SELECT a.source_id FROM ctr_bill_adjustments a JOIN ctr_bills b ON b.id=a.bill_id WHERE a.source_id IS NOT NULL AND a.code IN ('MATERIAL','DEBIT','WAGES') AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND b.state NOT IN (${dead}) GROUP BY a.source_id HAVING count(DISTINCT a.bill_id)>1`,
    ),
    [],
  );
  // Every step of money went to Accounts once.
  assert.deepEqual(
    all(
      "SELECT doc_id,event_name,amount_paise,count(*) n FROM core_posting_queue WHERE module='ctr' AND deleted_at IS NULL AND event_name NOT IN ('ctr.post.debit_note','ctr.post.other_recovery') GROUP BY 1,2 HAVING n>1",
    ),
    [],
  );
  assert.equal(
    one(
      "SELECT count(*) n FROM core_posting_queue WHERE module='ctr' AND event_name NOT IN (" +
        postings.map(() => "?").join() +
        ")",
      ...postings,
    ).n,
    0,
  );
  return orders.length;
}
export async function subcontractsWalk(login, db, config, clock, letters) {
  let people = new Map();
  const as = async (user) => {
    if (!people.has(user)) people.set(user, await login(user));
    return people.get(user);
  };
  const say = (n, text) => console.log("PASS subcontracts " + n + ": " + text);
  const loginOf = (name) => name.toLowerCase().replace(" ", ".");
  const protocol = (reader, docType, docId) =>
    reader("workflow/protocol?docType=" + docType + "&docId=" + docId);
  const act = async (user, docType, docId, body = {}, answer = {}) => {
    const { taskId } = await protocol(user, docType, docId);
    assert.ok(taskId, docType + " waits for " + user.person);
    return user(
      "workflow/tasks/" + taskId + "/act",
      { action: "approve", comment: "Checked the papers", ...body },
      answer,
    );
  };
  // Everybody who is asked approves, in turn. Gives their names, then the
  // steps that were skipped with their reason.
  const approve = async (reader, docType, docId) => {
    const names = [];
    for (;;) {
      const p = await protocol(reader, docType, docId);
      if (p.status !== "SUBMITTED") {
        assert.equal(p.status, "APPROVED", docType);
        return [
          names.join(", "),
          p.steps
            .filter((s) => s.state === "SKIPPED")
            .map((s) => s.role + ": " + s.reason)
            .join(", "),
        ];
      }
      const [name] = p.waitingWith.names;
      names.push(name);
      assert.ok(names.length < 9, docType + " ends");
      await act(await as(loginOf(name)), docType, docId);
    }
  };
  const upload = async (user, projectId, more = {}, name = "photo") => {
    const form = new FormData();
    form.append(
      "facts",
      JSON.stringify({
        projectId,
        taken_at: new Date(clock.now).toISOString(),
        ...more,
      }),
    );
    form.append(
      "file",
      new Blob([picture], { type: "image/png" }),
      name + ".png",
    );
    return (await user("core/files", form)).id;
  };
  const place = {
    [lake]: { lat: 17448000, lng: 78391000, accuracy: 8 },
    [road]: { lat: 15830000, lng: 78050000, accuracy: 8 },
  };
  const sitePhoto = (user, projectId) =>
    upload(user, projectId, { purpose: "PROGRESS", ...place[projectId] });
  const signed = { lat: 15.83, lng: 78.05 };

  const sunil = await as("sunil.t"),
    lakshmi = await as("lakshmi.v"),
    mahesh = await as("mahesh.r"),
    mounika = await as("mounika.s"),
    pavan = await as("pavan.r"),
    gopal = await as("gopal.k"),
    venkat = await as("venkat.s"),
    ramesh = await as("ramesh.p");
  const ledger = async (projectId, wbs = "") => {
    const { rows } = await mahesh(
        "bud/ledger?projectId=" + projectId + "&by=wbs",
      ),
      mine = rows.filter((r) => !wbs || r.code.startsWith(wbs));
    return [total(mine, "committed"), total(mine, "actual")];
  };
  const tiles = async (projectId) =>
    Object.fromEntries(
      (await mahesh("ctr/sub/home?projectId=" + projectId)).tiles.map((t) => [
        t.key,
        t.value,
      ]),
    );
  const spend = async () => (await mahesh("ui/home")).totals.spendThisMonth;
  const register = await lakshmi("ctr/work-orders?projectId=all"),
    firms = [];
  for (const projectId of [lake, road])
    firms.push(
      ...(await lakshmi("ctr/subcontractors?projectId=" + projectId)).rows,
    );
  const orderOf = Object.fromEntries(
      register.rows.map((r) => [r.reference, r.id]),
    ),
    firmOf = Object.fromEntries(firms.map((r) => [r.name, r]));
  const krishna = firmOf["Krishna Piling"].id,
    bhavani = firmOf["Bhavani Constructions"].id;
  const retentionOf = async (projectId) =>
    total(
      (await lakshmi("ctr/retention?projectId=" + projectId)).rows.flatMap(
        (r) => r.parts,
      ),
      "balance",
    );
  const advancesOf = async (projectId) =>
    total((await lakshmi("ctr/advances?projectId=" + projectId)).rows, "left");

  // 0. The figures of the two projects before anything moves.
  const story = ({ retention, advances, certified, committed, waiting }) => [
    retention,
    advances,
    certified,
    committed,
    waiting,
  ];
  assert.deepEqual(
    story(await tiles(lake)),
    [79097500, 52773000, 0, 527730000, 3],
  );
  assert.deepEqual(
    story(await tiles(road)),
    [71849500, 24321000, 118020000, 243210000, 3],
  );
  assert.deepEqual(
    story(await tiles("all")),
    [150947000, 77094000, 118020000, 770940000, 6],
  );
  assert.deepEqual(await ledger(lake), [15332301000, 80649000]);
  // The debit note of our crane went back to its cost code: 36,000.00.
  assert.deepEqual(await ledger(road), [1578798000, 118020000 - 3600000]);
  assert.deepEqual(
    [await retentionOf(lake), await retentionOf(road)],
    [79097500, 71849500],
  );
  assert.deepEqual(
    [await advancesOf(lake), await advancesOf(road)],
    [52773000, 24321000],
  );
  const spentBefore = await spend();
  assert.equal(spentBefore, 605920000);
  moneyHolds(db);
  say(0, "tiles, ledger, retention, advances and spend agree");

  // The one budget comparison, read in five places.
  const comparison = async (wbs) => {
    const day = "2026-12-18",
      about = "projectId=" + road + "&subcontractorId=" + krishna;
    const page = (
        await lakshmi("ctr/budget-comparison?projectId=" + road)
      ).rows.find((r) => r.wbs === wbs && r.orderPaise),
      board = (
        await lakshmi(
          "ctr/subcontractors/" +
            krishna +
            "/dashboard?projectId=" +
            road +
            "&day=" +
            day,
        )
      ).rows[0].budget.rows[0],
      paper = (
        await lakshmi(
          "ctr/budget-comparison?projectId=" +
            road +
            "&workOrderId=" +
            orderOf["WOP-0002"],
        )
      ).rows[0],
      statement = (
        await lakshmi(
          "ctr/statements/workorder?" + about + "&from=2026-12-01&to=" + day,
        )
      ).budget[0].lines.find((l) => l.wbs === wbs),
      report = (
        await lakshmi("ctr/sub-reports/budget-vs-subcontract?projectId=" + road)
      ).rows.find((r) => r.wbs === wbs);
    const read = [
      [page.orderPaise, page.billedPaise, page.usedBp],
      [board.orderPaise, board.billedPaise, board.usedBp],
      [paper.orderPaise, paper.billedPaise, paper.usedBp],
      [statement.ordered, statement.billed, page.usedBp],
      [
        report.ordered,
        report.before + report.certified,
        Math.round(parseFloat(report.used) * 100),
      ],
    ];
    for (const r of read) assert.deepEqual(r, read[0], wbs);
    return read[0];
  };
  assert.deepEqual(
    await comparison("NH44-B.03.002"),
    [1455400000, 1212190000, 8984],
  );

  // 1. The registration, the comparison and the work order from it.
  await act(
    lakshmi,
    "CTR_SUB_REG",
    firms.find((r) => r.reference === "SCR-0005").id,
  );
  const quotes = await sunil("proc/comparisons/CS-0023"),
    wiring = await ledger(lake, "LVR-A.06.003");
  assert.deepEqual([quotes.state, quotes.blocked], ["DRAFT", ""]);
  await sunil("proc/comparisons/" + quotes.id + "/submit", {}, { status: 202 });
  const quotesBy = await approve(sunil, "CTR_WORK_CS", quotes.id);
  assert.equal(quotesBy[0], "Anil M, Rajesh B, Ramesh P, Lakshmi V, Mahesh R");
  const wire = await sunil(
    "ctr/work-orders/from-comparison/" + quotes.id,
    { projectId: lake, startsOn: "2026-12-28", endsOn: "2027-06-30" },
    { status: 201 },
  );
  assert.deepEqual(
    [wire.reference, wire.amountPaise, wire.route],
    ["WO-0007", 486000000, "CTR_WO_RELEASE"],
  );
  assert.ok(wire.items.every((i) => i.gate.result === "Within budget"));
  await sunil("ctr/work-orders/" + wire.id + "/submit", {});
  assert.deepEqual(await approve(sunil, "CTR_WO_RELEASE", wire.id), [
    "Rajesh B, Lakshmi V",
    "DIR: No negative margin",
  ]);
  assert.equal((await ledger(lake, "LVR-A.06.003"))[0] - wiring[0], 486000000);
  assert.equal((await ledger(lake))[0], 15332301000 + 486000000);
  moneyHolds(db);
  say(1, "CS-0023 and WO-0007 are approved, committed rises by 48,60,000.00");

  // 2. The order of Godavari, its signed copy and its advance.
  const piers = await ledger(road, "NH44-B.05.003"),
    big = "ctr/work-orders/" + orderOf["WO-0005"];
  const [byDirector] = await approve(mahesh, "CTR_WO", orderOf["WO-0005"]);
  assert.equal(byDirector, "Mahesh R");
  assert.equal((await ledger(road, "NH44-B.05.003"))[0] - piers[0], 828000000);
  const anand = await as("anand.k");
  await anand(big + "/issue", {});
  clock.now += 61000;
  const accepted = await anand(big + "/accept", {
    fileId: await upload(anand, road),
  });
  assert.equal(accepted.state, "ACCEPTED");
  const advance = await mounika("ctr/advances/SAD-0001"),
    cover = (validTo) =>
      mounika(
        "ctr/sub-guarantees",
        {
          workOrderId: orderOf["WO-0005"],
          bank: "Test Bank",
          number: "BG-DEMO-" + validTo.slice(0, 7),
          purpose: "ADVANCE",
          amountPaise: 82800000,
          validTo,
        },
        { status: 201 },
      ),
    ask = (guaranteeId, status = 200) =>
      mounika(
        "ctr/advances/" + advance.id + "/submit",
        { guaranteeId },
        { status },
      );
  // The work runs to 30 Sep 2027: a guarantee that ends before is refused.
  await ask((await cover("2027-06-30")).id, 409);
  assert.equal((await ask((await cover("2027-09-30")).id)).state, "SUBMITTED");
  const advanceBy = await approve(mounika, "CTR_ADVANCE", advance.id);
  assert.match(advanceBy[0], /Venkat S, Lakshmi V$/);
  assert.match(advanceBy[1], /PD: below ₹10,00,000\.00/);
  say(2, "WO-0005 is accepted, SAD-0001: " + advanceBy.join(" · "));

  // 3. The measurement of pier P8 and the change of the order.
  const url = "ctr/measurements/JMS-0003",
    sheet = await gopal(url),
    rock = sheet.lines[1];
  const more = await gopal("ctr/measurements/preview", {
    projectId: road,
    itemId: rock.work_order_item_id,
    rows: [
      {
        mark: "P8-5",
        cutoff: 0,
        founding: -24,
        bored: 24,
        rock: 12,
        theoretical: 27,
        actual: 0,
      },
    ],
  });
  assert.equal(
    more.error,
    "Needs an amendment: 149.000 + 12.000 m would pass 160.000 m",
  );
  assert.equal(rock.quantity_milli, 31000);
  await gopal(url + "/send-for-signature", {});
  await gopal(url + "/sign", { code: letters.get("latest"), ...signed });
  const checked = await mounika(url + "/check", {
    lines: sheet.lines.map((l) => ({
      id: l.id,
      quantityMilli: l.quantity_milli,
    })),
  });
  assert.deepEqual(
    [checked.state, checked.amount_paise],
    ["CHECKED", 68880000],
  );
  const testCheck = async (user, path, projectId, factor = 1) => {
    const { selected, rows } = JSON.parse(
      db
        .prepare("SELECT review_json j FROM ctr_measurements WHERE id=?")
        .get((await user(path)).id).j,
    );
    assert.ok(selected.length);
    const lines = [];
    for (const id of selected)
      lines.push({
        id,
        quantityMilli: Math.round(rows.find((r) => r.id === id).qty * factor),
        fileId: await sitePhoto(user, projectId),
      });
    return user(path + "/test-check", { lines });
  };
  await testCheck(venkat, url, road);
  await act(venkat, "CTR_JMS", sheet.id);
  const change = await lakshmi(
      "ctr/work-orders/" + orderOf["WOP-0002"] + "/revisions/1/compare",
    ),
    piles = await ledger(road, "NH44-B.03.002");
  assert.equal(change.changePaise, 86400000);
  await lakshmi("workflow/tasks/" + change.protocol.taskId + "/act", {
    action: "approve",
    comment: "Rock level confirmed",
  });
  assert.equal((await ledger(road, "NH44-B.03.002"))[0] - piles[0], 86400000);
  assert.equal(
    (await lakshmi("ctr/work-orders/" + orderOf["WOP-0002"])).items[1]
      .quantityMilli,
    280000,
  );
  say(3, "JMS-0003 is approved at 6,88,800.00, the rock is 280.000 m");

  // 4. RA 13 of Krishna Piling. The app takes the rest of an advance once 80 %
  // of the work is certified. The story takes 10 %, so Finance sets the point
  // of this project to 100 % first.
  const pool = (await mounika("ctr/ready-to-bill?workOrderId=WOP-0002")).rows,
    bill = {
      workOrderId: "WOP-0002",
      kind: "RA",
      lineIds: pool.map((r) => r.id),
      invoice: {
        number: "KP/RA-13",
        date: "2026-12-18",
        taxable: 68880000,
        cgst: 6199200,
        sgst: 6199200,
      },
    };
  const taken = (b, code) => b.rows.find((r) => r.code === code);
  assert.equal(
    taken(await mounika("ctr/sub-bills/preview", bill), "ADVANCE").amount,
    24321000,
  );
  await lakshmi(
    "ctr/options",
    {
      projectId: road,
      key: "ctr.advance_full_by_pct",
      value: 10000,
      level: "PROJECT",
      reason: "The advance goes back at 10 % of each bill",
    },
    { method: "PATCH" },
  );
  const ra = await mounika("ctr/sub-bills", bill, { status: 201 });
  assert.equal(ra.reference, "SRA-0003");
  assert.deepEqual(
    ra.figures.rows.map((r) => [r.code, r.amount]),
    [
      ["RETENTION", 3444000],
      ["ADVANCE", 6888000],
      ["CGST", 6199200],
      ["SGST", 6199200],
      ["TDS", 1377600],
      ["CESS", 688800],
    ],
  );
  assert.deepEqual(
    [ra.figures.net, taken(ra.figures, "ADVANCE").left],
    [68880000, 17433000],
  );
  await mounika("ctr/sub-bills/" + ra.id + "/submit", {});
  const billBy = await approve(mounika, "CTR_SUB_BILL", ra.id);
  assert.equal(billBy[0], "Gopal K, Venkat S, Lakshmi V");
  const billNow = (reference) => lakshmi("ctr/sub-bills/" + reference);
  assert.match((await billNow("SRA-0003")).hold, /^Bank change not checked/);
  assert.equal((await billNow("SRA-0003")).state, "APPROVED");
  await lakshmi("ctr/sub-bills/SRA-0003/payment-check", undefined, {
    status: 409,
  });
  // The same measurement a second time.
  await mounika(
    "ctr/sub-bills",
    { ...bill, invoice: { ...bill.invoice, number: "KP/RA-14" } },
    { status: 422 },
  );
  moneyHolds(db);
  say(4, "SRA-0003 is approved at 6,88,800.00 net, its payment is on hold");

  // 5. The bank change of Krishna Piling is checked a second time.
  const padma = await as("padma.l"),
    bank = db
      .prepare(
        "SELECT id FROM mdm_work WHERE project_id=? AND kind='bank' AND deleted_at IS NULL",
      )
      .get(road).id,
    asked = await protocol(padma, "MDM_WORK", bank);
  assert.equal(asked.status, "RETURNED");
  await padma("workflow/instances/" + asked.instanceId + "/resubmit", {});
  const bankBy = await approve(padma, "MDM_WORK", bank);
  for (const reference of ["SRA-0002", "SRA-0003"]) {
    const b = await billNow(reference);
    assert.deepEqual([b.state, b.hold], ["APPROVED", ""], reference);
    assert.equal(
      (await lakshmi("ctr/sub-bills/" + reference + "/payment-check"))
        .amountPaise,
      b.figures.net,
    );
  }
  say(
    5,
    "the bank change is checked by " + bankBy[0] + ", both bills are free",
  );

  // 6. RA 1 of Bhavani at Lakeview.
  const before = await ledger(lake),
    parts = async () => [
      ...(await ledger(lake, "LVR-A.04.002")),
      ...(await ledger(lake, "LVR-A.03.004")),
    ],
    old = await parts();
  await act(lakshmi, "CTR_SUB_BILL", (await billNow("SRA-0001")).id);
  const now = await parts();
  // Steel of 42,714.10 and the debit note of 4,500.00 go back to their codes.
  assert.deepEqual(
    now.map((n, i) => n - old[i]),
    [-15748000, 15748000 - 4271410, -16737000, 16737000 - 450000],
  );
  assert.equal((await ledger(lake))[0] - before[0], -32485000);
  const first = await billNow("SRA-0001");
  assert.deepEqual(
    [first.due, first.msme, first.figures.net],
    ["2027-01-17", "2027-02-01", 27336449],
  );
  assert.deepEqual(
    [await retentionOf(lake), await advancesOf(lake)],
    [80721750, 49524500],
  );
  // The month end of Stores finds the steel taken already.
  const month = await mahesh("inv/reconciliations/MRC-0001"),
    steel = month.lines.find((l) => /TMT/.test(l.item));
  assert.ok(steel);
  assert.equal(month.recoveryPaise, 0);
  moneyHolds(db);
  say(6, "SRA-0001 is approved, its steel is taken once");

  // 7. The debit note, the closing that is refused, and the budget line.
  const note = await ramesh("ctr/debit-notes/SDN-0003");
  await act(ramesh, "CTR_DEBIT_NOTE", note.id, {
    amountPaise: 930000,
    comment: "Shared fault: slump 60 mm on the ticket",
  });
  const reduced = await ramesh("ctr/debit-notes/SDN-0003");
  assert.deepEqual([reduced.status, reduced.amount], ["Approved", 930000]);
  await pavan("ctr/work-orders/WOP-0001/close", {}, { status: 409 });
  const closing = await pavan("ctr/work-orders/WOP-0001/closure");
  assert.ok(closing.blockers.some((b) => b.startsWith("Advance recovered")));
  for (const why of [
    "Final measurement not approved",
    "No-dues not approved",
    "Final bill not approved",
  ])
    assert.ok(closing.blockers.includes(why), why);
  // Another change of this budget waits for the Project Director. It is
  // decided first, because one budget has one change at a time.
  const waiting = db
    .prepare(
      "SELECT t.id FROM wf_tasks t JOIN wf_instances w ON w.id=t.instance_id WHERE w.doc_no='BUD-0011' AND t.action IS NULL",
    )
    .get();
  await mahesh("workflow/tasks/" + waiting.id + "/act", {
    action: "reject",
    comment: "Send it with the revised quantities",
  });
  const blocked = "ctr/work-orders/" + orderOf["WO-0006"],
    [line] = (await pavan(blocked)).items;
  assert.equal(line.gate.result, "Not in the approved budget");
  const budget = await pavan(
    blocked + "/revision",
    { itemId: line.id },
    { status: 201 },
  );
  assert.equal(budget.state, "DRAFT");
  assert.ok(budget.lineId);
  say(7, "SDN-0003 is 9,300.00, WOP-0001 stays open, WO-0006 has its line");

  // 8. A new subcontractor, section by section.
  const like = JSON.parse(
      db
        .prepare(
          "SELECT proposal p FROM ctr_subcontractor_requests WHERE id=? OR subcontractor_id=? LIMIT 1",
        )
        .get(bhavani, bhavani).p,
    ),
    name = "Sample Waterproofing Works",
    trades = ["Waterproofing"];
  await sunil(
    "ctr/subcontractors",
    { projectId: lake, name, constitution: "FIRM", trades, pan: like.pan },
    { status: 422 },
  );
  const fresh = await sunil(
      "ctr/subcontractors",
      { projectId: lake, name, constitution: "FIRM", trades },
      { status: 201 },
    ),
    path = "ctr/subcontractors/" + fresh.id;
  await sunil(path + "/submit", {}, { status: 422 });
  const documents = {};
  for (const [kind, d] of Object.entries(like.documents))
    documents[kind] = { ...d, fileId: await upload(sunil, lake, {}, kind) };
  const sections = [
    {
      tradeName: name,
      address: like.address,
      city: like.city,
      state: like.state,
      pin: like.pin,
      siteAddress: like.siteAddress,
      owner: like.owner,
      site: like.site,
      documents: { deed: documents.deed },
    },
    {
      pan: "DEMOF0099A",
      panName: name,
      panSeen: true,
      gstStatus: "REGISTERED",
      gst: [
        { state: "Telangana", gstin: "36DEMOF0099A1Z5", from: "2020-01-01" },
      ],
      documents: {
        deed: documents.deed,
        panCard: documents.panCard,
        gst0: documents.gst0,
      },
    },
    {
      accountName: name,
      accountNumber: "000009900011",
      ifsc: like.ifsc,
      bank: like.bank,
      branch: like.branch,
      documents: Object.fromEntries(
        ["deed", "panCard", "gst0", "cheque"].map((k) => [k, documents[k]]),
      ),
    },
    {
      licenceNo: "DEMO-CL-99",
      issuer: like.issuer,
      licenceTo: like.licenceTo,
      insurer: like.insurer,
      policyNo: "WC-99",
      policyTo: like.policyTo,
      class: "B",
      approvedTrades: trades,
      manpower: [
        { trade: "Waterproofing", skilled: 4, semiSkilled: 4, unskilled: 4 },
      ],
      documents,
    },
  ];
  for (const section of sections)
    await sunil(
      path,
      { version: (await sunil(path)).version, ...section },
      { method: "PATCH" },
    );
  await sunil(path + "/submit", {});
  const newBy = await approve(sunil, "CTR_SUB_REG", fresh.id);
  assert.equal((await sunil(path)).state, "APPROVED");
  say(8, fresh.reference + " is approved by " + newBy.join(" · "));

  // 9. Krishna Piling: the dashboard and the statement tell the same.
  const board = (
      await lakshmi(
        "ctr/subcontractors/" +
          krishna +
          "/dashboard?projectId=" +
          road +
          "&day=2026-12-18",
      )
    ).rows[0],
    account = await lakshmi(
      "ctr/statements/account?projectId=" +
        road +
        "&subcontractorId=" +
        krishna +
        "&from=2026-12-01&to=2026-12-18",
    );
  assert.equal(account.closing, board.balances.payable);
  assert.equal(board.balances.payable, 114420000 + 68880000);
  assert.deepEqual(
    [account.held.retention, account.held.advance],
    [board.balances.retention, board.balances.left],
  );
  assert.deepEqual(
    [board.balances.retention, board.balances.left],
    [64053500, 17433000],
  );
  assert.deepEqual(await comparison("NH44-B.03.002"), [
    1541800000,
    1281070000,
    board.budget.rows[0].usedBp,
  ]);
  say(9, "the dashboard, the order, the statement and the report agree");

  // 10. A new measurement of Lakeview, tested by the Project Manager who does
  // not see the quantity.
  const kiran = await as("kiran.j"),
    entry = await kiran("ctr/measurements?projectId=" + lake + "&entry=1"),
    slab = entry.orders.find((o) => o.reference === "WOP-0001"),
    concrete = slab.items[1];
  const made = await kiran(
      "ctr/measurements",
      {
        projectId: lake,
        workOrderId: slab.id,
        revision: slab.revision,
        book: "MB-LVR-99",
        location: entry.sites[0],
        drawing: "S1",
        drawingRevision: "C",
        from: "2026-12-18",
        to: "2026-12-18",
        fileIds: [await sitePhoto(kiran, lake), await sitePhoto(kiran, lake)],
        lines: [
          {
            itemId: concrete.id,
            activityId: concrete.activities[0].id,
            rows: [
              {
                number: 1,
                description: "Slab 14",
                length: 20,
                breadth: 10,
                depth: 0.15,
              },
            ],
          },
        ],
      },
      { status: 201 },
    ),
    slabUrl = "ctr/measurements/" + made.id;
  clock.now += 61000;
  await kiran(slabUrl + "/send-for-signature", {});
  await kiran(slabUrl + "/sign", { code: letters.get("latest"), ...signed });
  await pavan(slabUrl + "/check", {
    lines: made.lines.map((l) => ({
      id: l.id,
      quantityMilli: l.quantity_milli,
    })),
  });
  const blind = await ramesh(slabUrl);
  assert.equal(blind.blind, true);
  assert.ok(blind.lines.every((l) => l.quantity_milli === undefined));
  const again = await testCheck(ramesh, slabUrl, lake, 0.97);
  assert.equal(again.state, "TO_CHECK");
  assert.deepEqual(
    (await protocol(pavan, "CTR_JMS", made.id)).waitingWith.names,
    ["Pavan R"],
  );
  say(10, made.reference + " differs by 3 %, it is back with Pavan R");

  // 11. The labour of Bhavani, and the balance that Krishna Piling confirms.
  const men = (
    await ramesh(
      "ctr/sub-manpower?projectId=" + lake + "&subcontractorId=" + bhavani,
    )
  ).firms[0].days.find((d) => d.day === "2026-12-17");
  assert.deepEqual([men.actual, men.committed], [58, 80]);
  const letter = await lakshmi(
    "ctr/balance-confirmations",
    {
      projectId: road,
      subcontractorId: krishna,
      from: "2026-12-01",
      asOf: "2026-12-18",
    },
    { status: 201 },
  );
  await lakshmi("ctr/balance-confirmations/" + letter.id + "/send", {});
  const token = letters.get("link").split("#statement?")[1],
    outside = await login(null);
  const open = await outside("ctr/balance-answers/open", { token });
  assert.equal(open.balance, account.closing);
  assert.doesNotMatch(JSON.stringify(open), /bank change/i);
  await outside("ctr/balance-answers/code", { token });
  await outside("ctr/balance-answers/answer", {
    token,
    agreed: true,
    code: letters.get("latest"),
  });
  assert.equal(
    (await lakshmi("ctr/balance-confirmations/" + letter.id)).state,
    "AGREED",
  );
  say(11, "58 of 80 on 17 Dec, " + letter.reference + " is answered Agreed");

  // 12. The two files of the bills.
  const book = await lakshmi(
    "ctr/sub-reports/ra-bill-register?projectId=all&from=2026-12-01&to=2026-12-31&format=xlsx",
  );
  assert.equal(book.subarray(0, 2).toString(), "PK");
  const query =
    "ctr/sub-reports/ra-bill-print?projectId=" + lake + "&id=" + first.id;
  const pages = await lakshmi(query + "&format=pdf&view=pages");
  assert.equal(pages.faults, 0);
  const words = JSON.stringify(pages);
  for (const who of ["Pavan R", "Kiran J", "Ramesh P", "Lakshmi V"])
    assert.ok(words.includes(who), who + " signs SRA-0001");
  assert.equal(
    (await lakshmi(query + "&format=pdf")).subarray(0, 4).toString(),
    "%PDF",
  );
  say(12, "the bill register and the print of SRA-0001 carry their names");

  // 13. The server refuses who has no right and who is of another project.
  const lists =
      "sub/home sub-reports/ra-bill-register sub-approvals my-day statements/account balance-confirmations closures no-dues completion-certificates sub-labour sub-manpower sub-compliance debit-notes material-recons advances retention sub-guarantees defect-liability sub-bills client-compare measurement-abstract ready-to-bill ncr-holds measurement-books measurements work-orders subcontractors opening-work-orders options tax-lines posting-queue budget-comparison".split(
        " ",
      ),
    clerk = await as("kavitha.n");
  for (const list of lists)
    for (const [person, projectId] of [
      [clerk, lake],
      [clerk, road],
      [pavan, road],
      [gopal, lake],
    ])
      await person("ctr/" + list + "?projectId=" + projectId, undefined, {
        status: 403,
      });
  say(13, lists.length + " lists are refused without the right or the project");

  // 14. The no-dues, and the retention on its day.
  const dues = await mounika("ctr/no-dues/NDC-0001"),
    duesBy = await approve(mounika, "CTR_NO_DUES", dues.id);
  assert.match(duesBy[0], /^Deepa S/);
  assert.match(duesBy[0], /Lakshmi V$/);
  const release = await mounika("ctr/retention-releases/RTR-0001");
  assert.equal(release.checklist.ready, false);
  clock.now = Date.parse("2026-12-31T05:00:00Z");
  people = new Map();
  const later = await as("mounika.s");
  await later("ctr/retention-releases/" + release.id + "/submit", {});
  const releaseBy = await approve(later, "CTR_RET_RELEASE", release.id);
  assert.match(releaseBy[0], /Venkat S, Lakshmi V$/);
  say(14, "RTR-0001 gives 1,12,400.00 back: " + releaseBy.join(" · "));

  // 15. The figures after the walk.
  const director = await as("mahesh.r"),
    finance = await as("lakshmi.v");
  const read = async (projectId) => {
    const { rows } = await director(
        "bud/ledger?projectId=" + projectId + "&by=wbs",
      ),
      held = (await finance("ctr/retention?projectId=" + projectId)).rows,
      given = (await finance("ctr/advances?projectId=" + projectId)).rows;
    return [
      total(rows, "committed"),
      total(
        held.flatMap((r) => r.parts),
        "balance",
      ),
      total(given, "left"),
    ];
  };
  assert.deepEqual(await read(lake), [15785816000, 80721750, 49524500]);
  assert.deepEqual(await read(road), [2424318000, 64053500, 100233000]);
  assert.equal(
    db
      .prepare(
        "SELECT sum(amount_paise) n FROM bud_cost_entries WHERE project_id=? AND kind='ACTUAL' AND consumes IS NOT NULL AND doc_no LIKE 'SRA-%'",
      )
      .get(road).n,
    186900000,
  );
  assert.equal((await director("ui/home")).totals.spendThisMonth, 2006320000);
  const queue = async (projectId) =>
    (await finance("ctr/posting-queue?projectId=" + projectId)).rows;
  const events = [...(await queue(lake)), ...(await queue(road))];
  const amounts = (reference) =>
    Object.fromEntries(
      events
        .filter((e) => e.docNo === reference)
        .map((e) => [e.event.replace("ctr.post.", ""), e.amountPaise]),
    );
  assert.deepEqual(amounts("SRA-0001"), {
    bill_approved: 32485000,
    retention_held: 1624250,
    advance_recovered: 3248500,
    material_recovered: 4698551,
    debit_note: 450000,
    tds_deducted: 649700,
    labour_cess: 324850,
    net_payable: 27336449,
  });
  assert.deepEqual(amounts("SRA-0002"), {
    bill_approved: 118020000,
    retention_held: 5901000,
    advance_recovered: 11802000,
    debit_note: 3600000,
    tds_deducted: 2360400,
    labour_cess: 1180200,
    net_payable: 114420000,
  });
  assert.deepEqual(amounts("RTR-0001"), { retention_released: 11240000 });
  const recovered = events.find(
    (e) => e.event === "ctr.post.material_recovered",
  ).data;
  assert.deepEqual(
    [recovered.wbsCode, recovered.atCost, recovered.aboveCost],
    ["LVR-A.04.002", 4271410, 427141],
  );
  // Each event names the work order, the firm, and the budget lines.
  for (const { data, event } of events) {
    assert.ok(data.workOrderId && data.subcontractorId, event);
    if (data.docNo.startsWith("SRA-"))
      for (const l of data.wbsCode ? [data] : data.lines) {
        assert.ok(l.wbsCode && l.costCode, event);
        // Our own crane has a cost code and no line of its own in the budget.
        assert.ok(l.budgetLineId || l.costCode === "PLT-OWN", event);
      }
  }
  const count = moneyHolds(db);
  say(15, "the money of " + count + " work orders holds after the walk");
}
