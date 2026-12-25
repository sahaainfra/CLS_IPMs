import assert from "node:assert/strict";
// Procurement from the purchase plan to the order, the amendment and the
// reports, on the demo story of 18 Dec 2026, through the real API only.
const lake = "LVR-A",
  bridge = "NH44-B";
export async function procurementWalk(login) {
  const people = new Map();
  const as = async (user) => {
    if (!people.has(user)) people.set(user, await login(user));
    return people.get(user);
  };
  const say = (n, text) => console.log("PASS procurement " + n + ": " + text);
  const loginOf = (name) => name.toLowerCase().replace(" ", ".");
  // Reads an approval as its maker, who may always see it.
  const protocol = async (reader, docType, docId) =>
    (await as(reader))(
      "workflow/protocol?docType=" + docType + "&docId=" + docId,
    );
  const act = async (user, docType, docId, remark) => {
    const { taskId } = await protocol(user, docType, docId);
    assert.ok(taskId, user + " has a step on " + docType);
    return (await as(user))("workflow/tasks/" + taskId + "/act", {
      action: remark ? "return" : "approve",
      comment: remark ?? "Checked",
    });
  };
  // Everybody who is asked approves, in turn. Gives their names.
  const approve = async (maker, docType, docId) => {
    const names = [];
    let p = await protocol(maker, docType, docId);
    while (p.status === "SUBMITTED") {
      const [name] = p.waitingWith.names;
      names.push(name);
      assert.ok(names.length < 9, docType + " ends");
      p = await act(loginOf(name), docType, docId);
    }
    assert.equal(p.status, "APPROVED", docType);
    return names;
  };
  const sunil = await as("sunil.t"),
    anand = await as("anand.k"),
    kiran = await as("kiran.j"),
    mahesh = await as("mahesh.r");
  const committed = async (projectId, by = "cost_head") =>
    (await mahesh("bud/ledger?projectId=" + projectId + "&by=" + by)).rows;
  const total = async (projectId) =>
    (await committed(projectId)).reduce((n, r) => n + r.committed, 0);
  const find = async (api, path, reference, projectId) => {
    const { rows } = await api(path + "?projectId=" + projectId);
    const row = rows.find((r) => r.reference === reference);
    assert.ok(row, reference);
    return api(path + "/" + row.id);
  };

  // 0. The same figures everywhere before anything moves.
  const home = async (projectId) =>
    Object.fromEntries(
      (await mahesh("proc/home?projectId=" + projectId)).tiles.map((t) => [
        t.key,
        t.value,
      ]),
    );
  const tiles = (
    indents,
    blocked,
    statements,
    orders,
    spend,
    due,
    late,
    by,
  ) => ({
    indents,
    blocked,
    comparisons: statements,
    orders,
    spend,
    due,
    late,
    orderBy: by,
  });
  assert.deepEqual(await home(lake), tiles(2, 3, 0, 1, 557920000, 2, 0, 1));
  assert.deepEqual(await home(bridge), tiles(1, 0, 1, 1, 48000000, 0, 1, 1));
  assert.deepEqual(await home("all"), tiles(3, 3, 1, 2, 605920000, 2, 1, 2));
  // What Stores has received of PO-0398 is actual cost and no commitment.
  const received = 80649000,
    // What is open of the work orders placed before the ERP.
    placed = 527730000,
    piling = 361230000;
  assert.equal(await total(lake), 14885220000 - received + placed);
  assert.equal(await total(bridge), 1335588000 + piling);
  const register = await sunil("proc/reports/po-register?projectId=" + lake);
  assert.equal(register.totals.taxable, 557920000);
  const months = await mahesh("proc/reports/budget-vs-committed");
  // The report shows the lines that Procurement has an order on.
  assert.equal(
    months.totals.committed,
    14885220000 - received + 1335588000 + piling,
  );
  // What the material plan of Planning says about buying.
  const buying = async () =>
    (
      await mahesh("plan/material-plan?projectId=" + lake + "&month=2027-01")
    ).rows.map((x) => [x.item, x.buying]);
  assert.deepEqual(await buying(), [
    ["Concrete M30 from own plant BP-1", null],
    ["TMT Fe550D · Reinforcement", "Blocked"],
    ["APP waterproofing membrane 4 mm", "Not in budget"],
  ]);
  say(0, "home, ledger and reports give the same figures");

  // 1. An indent from the purchase plan, sent back once.
  const free = await kiran("proc/indents/search?kind=plan&projectId=" + lake),
    sand = free.find((l) => l.reference === "PPL-0005" && l.item === "M-sand");
  assert.equal(sand.quantityMilli, 860000);
  let indent = await kiran(
    "proc/indents",
    { planLineId: sand.id },
    { status: 201 },
  );
  assert.match(indent.lines[0].gateWords, /^Within budget/);
  const url = "proc/indents/" + indent.id;
  await kiran(url + "/submit", {}, { status: 202 });
  await act("ramesh.p", "PROC_INDENT", indent.id);
  const remark = "Add the delivery split: 430 m³ on 29 Dec and 430 m³ on 5 Jan";
  assert.equal(
    (await act("lakshmi.v", "PROC_INDENT", indent.id, remark)).status,
    "RETURNED",
  );
  const before = await total(lake);
  indent = await kiran(url);
  assert.equal(indent.canEdit, true);
  indent = await kiran(
    url,
    {
      version: indent.version,
      needBy: indent.needBy,
      purpose: "M-sand: 430 m³ on 29 Dec and 430 m³ on 5 Jan",
      lines: indent.lines.map((l) => ({
        id: l.id,
        wbsCode: l.wbsCode,
        itemCode: l.itemCode,
        quantityMilli: l.quantityMilli,
        unit: l.unit,
      })),
    },
    { method: "PATCH" },
  );
  await kiran(url + "/submit", {}, { status: 202 });
  const indentNames = await approve("kiran.j", "PROC_INDENT", indent.id);
  const told = await protocol("kiran.j", "PROC_INDENT", indent.id);
  assert.equal(told.cycle, 2);
  assert.ok(told.history.some((h) => h.remark === remark));
  indent = await kiran(url);
  const [need] = indent.lines,
    value = Math.round((need.quantityMilli * need.ratePaise) / 1000);
  assert.equal(await total(lake), before + value);
  say(
    1,
    indent.reference +
      " approved in cycle 2 by " +
      indentNames.join(", ") +
      ", committed up by " +
      value / 100,
  );

  // 2. Request, quotation, statement and order from one vendor.
  const start = await sunil("proc/rfqs/start?projectId=" + lake);
  const line = start.lines.find((l) => l.indent === indent.reference),
    vendor = start.vendors.find((v) => v.name === "Sai Krishna Aggregates");
  assert.ok(line && vendor, "the line and the vendor can be chosen");
  const rfq = await sunil(
    "proc/rfqs",
    {
      projectId: lake,
      lines: [line.id],
      vendors: [vendor.id],
      closesOn: "2026-12-21",
      reason: "Only approved quarry with M-sand near the site",
    },
    { status: 201 },
  );
  await sunil("proc/rfqs/" + rfq.id + "/send", {});
  // The rate is made up for this walk: ₹20.00 below the budget rate.
  const rate = need.ratePaise - 2000;
  await sunil(
    "proc/rfqs/" + rfq.id + "/quotes",
    {
      vendorId: vendor.id,
      creditDays: 45,
      deliveryDays: 7,
      validTo: "2027-01-31",
      lines: [
        {
          lineId: rfq.lines[0].id,
          ratePaise: rate,
          gstCode: rfq.lines[0].gstCode,
        },
      ],
    },
    { status: 201 },
  );
  await sunil("proc/rfqs/" + rfq.id + "/close", {});
  let statement = await sunil(
    "proc/rfqs/" + rfq.id + "/comparison",
    {},
    { status: 201 },
  );
  statement = await sunil(
    "proc/comparisons/" + statement.id,
    {
      version: statement.version,
      lines: [
        {
          lineId: statement.lines[0].id,
          quoteLineId: statement.lines[0].offers[0].quoteLineId,
          quantityMilli: 860000,
        },
      ],
    },
    { method: "PATCH" },
  );
  await sunil(
    "proc/comparisons/" + statement.id + "/submit",
    {},
    { status: 202 },
  );
  const chosen = await approve("sunil.t", "PROC_COMPARISON", statement.id);
  const {
    orders: [made],
  } = await sunil(
    "proc/orders/from-comparison/" + statement.id,
    {},
    { status: 201 },
  );
  assert.equal(made.route, "PROC_RELEASE");
  const order = "proc/orders/" + made.id;
  await sunil(order + "/submit", {}, { status: 202 });
  const signed = await approve("sunil.t", "PROC_RELEASE", made.id);
  await sunil(order + "/issue", {});
  const po = await sunil(order);
  assert.equal(po.state, "ISSUED");
  assert.equal(po.amountPaise, 860 * rate);
  assert.equal(po.cgstPaise, po.sgstPaise);
  assert.equal(po.cgstPaise + po.sgstPaise, po.gstPaise);
  assert.equal(po.totalPaise, po.amountPaise + po.gstPaise);
  // The indent gave its commitment back and the order holds its own.
  assert.equal(await total(lake), before + po.amountPaise);
  const papers = async (id, words) => {
    const pages = JSON.stringify(
      await sunil("proc/orders/" + id + "/pdf?view=pages"),
    );
    for (const w of words) assert.ok(pages.includes(w), "the paper has " + w);
    const pdf = await sunil("proc/orders/" + id + "/pdf");
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  };
  await papers(made.id, ["Sunil T", ...signed, "CGST", "SGST"]);
  say(
    2,
    made.reference +
      " from " +
      statement.reference +
      " (" +
      chosen.join(", ") +
      "), order signed by " +
      signed.join(", "),
  );

  // 3. Rev 1 of the Lakeview budget lets PO-0415 go.
  const waits = await mahesh("proc/home?projectId=" + lake);
  assert.ok(waits.releases.some((r) => r.documents.includes("PO-0415")));
  let steel = await find(sunil, "proc/orders", "PO-0415", lake);
  assert.equal(steel.gate.result, "Blocked");
  await sunil("proc/orders/" + steel.id + "/submit", {}, { status: 409 });
  const { rows: budgets } = await mahesh("bud/budgets?projectId=" + lake),
    rev = budgets.find((b) => b.state === "SUBMITTED");
  assert.equal(rev.revision, 1);
  const budgetNames = await approve("mahesh.r", "BUD_BUDGET", rev.id);
  steel = await sunil("proc/orders/" + steel.id);
  assert.match(steel.gate.words, /^Within budget · Rev 1/);
  const held = await total(lake);
  await sunil("proc/orders/" + steel.id + "/submit", {}, { status: 202 });
  const steelNames = await approve("sunil.t", steel.route, steel.id);
  assert.equal(await total(lake), held - 147290000 + 153780000);
  const after = await mahesh("proc/home?projectId=" + lake);
  assert.ok(!after.releases.some((r) => r.documents.includes("PO-0415")));
  say(
    3,
    "budget Rev 1 by " +
      budgetNames.join(", ") +
      ", PO-0415 by " +
      steelNames.join(", ") +
      ": 14,72,900.00 released, 15,37,800.00 committed",
  );

  // 4. NH-44: the statement, its order, and the pump on hire.
  const cs = await find(anand, "proc/comparisons", "CS-0021", bridge);
  const csNames = await approve("anand.k", "PROC_COMPARISON", cs.id);
  const {
    orders: [girder],
  } = await anand("proc/orders/from-comparison/" + cs.id, {}, { status: 201 });
  await anand("proc/orders/" + girder.id + "/submit", {}, { status: 202 });
  const girderNames = await approve("anand.k", girder.route, girder.id);
  const pump = async () =>
    (await (await as("prasad.n"))("plan/constraints?projectId=" + bridge)).rows
      .flatMap((r) => r.rows ?? [r])
      .find((r) => /second concrete pump/.test(JSON.stringify(r)));
  const hire = await find(anand, "proc/orders", "HO-0021", bridge);
  assert.equal(hire.constraint.cleared, false);
  assert.ok(await pump());
  const hireNames = await approve("anand.k", hire.route, hire.id);
  assert.equal(
    (await anand("proc/orders/" + hire.id)).constraint.cleared,
    true,
  );
  say(
    4,
    "CS-0021 by " +
      csNames.join(", ") +
      "; " +
      girder.reference +
      " by " +
      girderNames.join(", ") +
      "; HO-0021 by " +
      hireNames.join(", ") +
      " clears the pump",
  );

  // 5. The amendment of PO-0398.
  const stone = await find(sunil, "proc/orders", "PO-0398", lake),
    held5 = await total(lake);
  const amendNames = await approve(
    "sunil.t",
    "PROC_ORDER_REV",
    stone.change.id,
  );
  assert.equal(await total(lake), held5 + 29000000);
  const compare = await sunil("proc/orders/" + stone.id + "/compare");
  assert.equal(compare.lines.length, 1);
  assert.deepEqual([compare.from, compare.to], [0, 1]);
  say(5, "PO-0398 Rev 1 by " + amendNames.join(", ") + ", one changed line");

  // 6. The item code of the bearings.
  const gopal = await as("gopal.k");
  let bearing = await find(gopal, "proc/indents", "MR-0207", bridge);
  await gopal("proc/indents/" + bearing.id + "/submit", {}, { status: 409 });
  const codeNames = await approve(
    "gopal.r",
    "MDM_WORK",
    bearing.lines[0].request.id,
  );
  bearing = await gopal("proc/indents/" + bearing.id);
  assert.equal(bearing.state === "ITEM_CODE", false);
  const [word] = bearing.lines.map((l) => l.gateWords);
  if (bearing.canSubmit)
    await gopal("proc/indents/" + bearing.id + "/submit", {}, { status: 202 });
  else
    await gopal("proc/indents/" + bearing.id + "/submit", {}, { status: 409 });
  say(
    6,
    "BRG-00012 by " +
      codeNames.join(", ") +
      "; MR-0207 is " +
      bearing.label +
      ", budget: " +
      word,
  );

  // 7. The late steel has come.
  const late = async () =>
    (await anand("proc/follow-up?projectId=" + bridge)).counts.LATE;
  assert.equal(await late(), 1);
  const { rows } = await anand("proc/follow-up?projectId=" + bridge),
    due = rows.find((r) => r.reference === "OPN-0002" && r.state === "LATE");
  await anand(
    "proc/orders/" + due.orderId + "/follow-ups",
    {
      scheduleId: due.id,
      note: "Delivered 19 Dec",
      vendorDeliveredQty: "12.000",
    },
    { status: 201 },
  );
  assert.equal(await late(), 0);
  say(7, "OPN-0002 leaves Late after the call");

  // 8. The two downloads and their names.
  const cement = await find(sunil, "proc/orders", "PO-0412", lake);
  await papers(cement.id, ["Sunil T", "Rajesh B", "Lakshmi V"]);
  const list = await sunil("proc/reports/po-register?projectId=" + lake);
  const done = await sunil("core/report-signoffs", {
    reportKey: list.logKey,
    projectId: lake,
    period: "Dec 2026",
    filters: { digest: list.digest },
    fileName: list.logKey + "-2026-12-18-" + lake + ".xlsx",
    rowCount: list.rows.length,
  });
  assert.deepEqual(
    done.signOff.map((x) => x.name),
    ["Sunil T", "", ""],
  );
  assert.equal(
    list.totals.taxable,
    557920000 + po.amountPaise + 153780000 + 29000000,
  );
  say(8, "both downloads carry their sign-off");

  // 9. Nobody sees the papers of another project or without the right.
  const raju = await as("raju.k"),
    ramesh = await as("ramesh.p");
  for (const path of [
    "home",
    "orders",
    "comparisons",
    "rfqs",
    "reports",
    "follow-up",
    "last-rates",
  ])
    await raju("proc/" + path, undefined, { status: 403 });
  for (const path of [
    "orders/" + girder.id,
    "comparisons/" + cs.id,
    "orders/" + hire.id + "/match",
  ])
    await ramesh("proc/" + path, undefined, { status: 403 });
  const seen = JSON.stringify([
    await ramesh("proc/orders"),
    await ramesh("proc/follow-up"),
    await ramesh("proc/last-rates"),
    await ramesh("proc/reports/vendor-purchases"),
    await ramesh("proc/home"),
  ]);
  for (const secret of [
    girder.reference,
    "HO-0021",
    "SO-0009",
    "OPN-0002",
    "CS-0021",
  ])
    assert.ok(!seen.includes(secret), secret + " stays in its project");
  say(9, "another project's orders, rates and vendors stay closed");
}
