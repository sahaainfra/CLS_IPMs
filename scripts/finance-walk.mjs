import assert from "node:assert/strict";
// The finance set-up from the first change to the budget on real cost codes,
// through the real API only.
const nh = "NH44-B",
  total = 76_90_00_000_00;
export async function financeWalk(login) {
  const people = new Map();
  const as = async (user) => {
    if (!people.has(user)) people.set(user, await login(user));
    return people.get(user);
  };
  const say = (n, text) => console.log("PASS finance " + n + ": " + text);
  const act = async (user, path, comment) => {
    const api = await as(user),
      { protocol } = await api(path);
    assert.ok(protocol.taskId, user + " has a step on " + path);
    return api("workflow/tasks/" + protocol.taskId + "/act", {
      action: comment ? "return" : "approve",
      comment: comment || "Checked",
    });
  };
  const propose = async (user, reason, items) => {
    const { id } = await (
      await as(user)
    )("fin/changes", { reason, items }, { status: 202 });
    return "fin/changes/" + id;
  };
  const approve = async (path) => {
    await act("lakshmi.v", path);
    assert.equal((await act("suresh.b", path)).status, "APPROVED");
  };
  const naveen = await as("naveen.k"),
    sravani = await as("sravani.t"),
    kavitha = await as("kavitha.n");
  const both = { PROJECT: "MANDATORY", WBS: "MANDATORY" };

  // 1. A new account, checked by the Accounts Manager and approved by the CFO.
  await approve(
    await propose("naveen.k", "Site overheads of the extension of time", [
      {
        kind: "ACCOUNT",
        key: "560007",
        values: {
          name: "Prolongation site overheads (time extension)",
          group: "5600",
        },
      },
      { kind: "DIMENSIONS", key: "560007", values: both },
    ]),
  );
  const account = (await naveen("fin/accounts")).rows.find(
    (r) => r.code === "560007",
  );
  assert.equal(account.label, "Active");
  const first = (await naveen("fin/masters/accounts/560007/revisions"))
    .revisions;
  assert.deepEqual(
    first.map((r) => [r.no, r.state]),
    [[0, "IN_FORCE"]],
  );
  say(1, "account 560007 is Active, Rev 0");

  // 2. A cost code that the CFO sends back and approves in cycle 2.
  const code = {
    kind: "COST_CODE",
    key: "MAT-RMC",
    values: { name: "Concrete from own plant", head: "1.6" },
  };
  const lines = (account) => [
    {
      kind: "COST_HEAD",
      key: "1.6",
      values: { name: "Plant concrete", parent: "1", costClass: "DIRECT" },
    },
    { ...code, values: { ...code.values, account } },
  ];
  // The stock account is no expense account, so the server refuses it at once.
  await sravani(
    "fin/changes",
    { reason: "Own plant concrete", items: lines("130001") },
    { status: 422 },
  );
  const rmc = await propose(
    "sravani.t",
    "Own plant concrete seen separately",
    lines("530002"),
  );
  const remark = "Point it to 510001, not 530002";
  await act("lakshmi.v", rmc);
  assert.equal((await act("suresh.b", rmc, remark)).status, "RETURNED");
  const back = await sravani(rmc);
  assert.equal(
    back.protocol.history.find((h) => h.action === "return").remark,
    remark,
  );
  const items = lines("510001"),
    again = await sravani(rmc + "/resubmit", { items });
  assert.equal(again.protocol.cycle, 2);
  await approve(rmc);
  say(2, "MAT-RMC sent back by the CFO, corrected and approved in cycle 2");

  // 3. The mapping of own-plant concrete, and the posting test.
  await approve(
    await propose("naveen.k", "The new cost code is approved", [
      {
        kind: "CATEGORY_MAPPING",
        key: "PLANT_CONCRETE",
        values: {
          name: "Concrete from our plant",
          inventoryAccount: "130001",
          expenseAccount: "510001",
          costCode: "MAT-RMC",
          words: "own plant",
        },
      },
    ]),
  );
  await approve(
    await propose("naveen.k", "Every site cost needs its project and WBS", [
      { kind: "DIMENSIONS", key: "510001", values: both },
    ]),
  );
  const post = (dimensions) =>
    naveen("fin/postings/check", {
      account: "510001",
      amountPaise: 10000000,
      dimensions,
    });
  assert.equal(
    (await post({ PROJECT: nh })).text,
    "Blocked: WBS is required on 510001",
  );
  assert.equal(
    (await post({ PROJECT: nh, WBS: "NH44-B.04.001" })).text,
    "Passes",
  );
  say(3, "a posting on 510001 is blocked without WBS and passes with it");

  // 4. The NH-44 budget moves to the approved codes. No amount changes.
  const budgets = async (projectId) =>
    (await kavitha("bud/budgets?projectId=" + projectId)).rows;
  const wbsLedger = async () =>
    (await kavitha("bud/ledger?projectId=" + nh + "&by=wbs")).rows.map((r) => [
      r.code,
      r.budget,
    ]);
  const planner = await as("prasad.n");
  const gates = async () => {
    const plan = await planner("plan/material-plan?projectId=" + nh);
    return plan.rows.map((r) => [r.wbsCode, r.item, r.gate.result]);
  };
  const summary = async () => {
    const r = await kavitha("bud/reports/summary?projectId=" + nh);
    return r.rows.at(-1);
  };
  // A transfer that waits is decided first: the mapping carries its amounts.
  const waits = (await kavitha("bud/changes?projectId=" + nh)).rows.filter(
    (r) => r.state === "SUBMITTED" && r.reference.startsWith("BCR-"),
  );
  assert.deepEqual(
    waits.map((r) => r.reference),
    ["BCR-0006"],
  );
  const logins = {
    "Sravani T": "sravani.t",
    "Venkat S": "venkat.s",
    "Lakshmi V": "lakshmi.v",
    "Mahesh R": "mahesh.r",
    "Ravi S": "ravi.s",
  };
  for (const { id } of waits) {
    const query = "workflow/protocol?docType=BUD_CHANGE&docId=" + id;
    let p = await kavitha(query);
    while (p.status === "SUBMITTED") {
      const api = await as(logins[p.waitingWith.names[0]]);
      p = await api("workflow/tasks/" + (await api(query)).taskId + "/act", {
        action: "approve",
        comment: "Checked",
      });
    }
    assert.equal(p.status, "APPROVED");
  }
  const before = {
    wbs: await wbsLedger(),
    gates: await gates(),
    summary: await summary(),
  };
  const preview = (projectId, api = kavitha) =>
    api("fin/wbs-mapping/preview", { projectId });
  const look = await preview(nh);
  assert.equal(look.totalPaise, total);
  // The contingency and the reserve lose their code, the others take a new one.
  const moved = look.lines.filter((l) => l.changes).length;
  const made = await kavitha(
    "fin/wbs-mapping/apply",
    { projectId: nh },
    { status: 201 },
  );
  assert.deepEqual(
    [made.revision, made.totalPaise, made.marginPct, made.changed],
    [1, total, 11.52, moved],
  );
  const budget = "bud/budgets/" + made.id;
  await kavitha(budget + "/submit", { projectId: nh, version: made.version });
  // The report of the open revision carries the waiting word, not a name.
  const open = await sravani("fin/setup-reports/wbs-mapping?projectId=" + nh);
  assert.match(open.notes, /WAITING FOR APPROVAL/);
  let p;
  for (const user of [
    "sravani.t",
    "venkat.s",
    "lakshmi.v",
    "mahesh.r",
    "ravi.s",
  ])
    p = await act(user, budget);
  assert.equal(p.status, "APPROVED");
  assert.equal(
    (await budgets(nh)).find((b) => b.id === made.id).state,
    "APPROVED",
  );
  const after = await summary();
  for (const key of ["cost", "sale", "margin", "pct"])
    assert.equal(after[key], before.summary[key], key);
  assert.equal(after.cost, total);
  assert.deepEqual(await wbsLedger(), before.wbs);
  assert.deepEqual(await gates(), before.gates);
  say(
    4,
    moved +
      " of " +
      look.counts.lines +
      " lines moved, total and margin unchanged, " +
      before.gates.length +
      " gate results the same",
  );

  // 5. The ledger shows the approved codes, and the heads add to the total.
  const ledger = (await kavitha("bud/ledger?projectId=" + nh + "&by=cost_code"))
      .rows,
    { rows: codes } = await kavitha("fin/cost-codes"),
    known = new Set(codes.map((c) => c.code));
  for (const r of ledger.filter((r) => /^[A-Z]{3}-/.test(r.code)))
    assert.ok(known.has(r.code), r.code + " is a cost code");
  assert.ok(ledger.some((r) => r.code === "MAT-RMC"));
  const heads = (await preview(nh)).heads;
  assert.equal(
    heads.reduce((n, h) => n + h.afterPaise, 0),
    total,
  );
  say(5, "the ledger shows MAT-RMC and the cost heads add to the total");

  // 6. Lakeview waits for its own revision; the rules can still be saved.
  const lake = await preview("LVR-A");
  assert.equal(lake.open.revision, 1);
  await kavitha(
    "fin/wbs-mapping/apply",
    { projectId: "LVR-A" },
    { status: 409 },
  );
  await kavitha(
    "fin/wbs-mapping/rules",
    { projectId: "LVR-A", rules: [] },
    { method: "PUT" },
  );
  say(6, "Lakeview waits until its Rev 1 is decided");

  // 7. The two downloads with the names.
  const sign = async (key, type, names) => {
    const r = await naveen("fin/setup-reports/" + key);
    const done = await naveen("core/report-signoffs", {
      reportKey: "fin-" + key,
      projectId: "all",
      period: "Today",
      filters: { digest: r.digest },
      fileName: "fin-" + key + "-2026-12-18-all." + type,
      rowCount: r.rows.length,
    });
    assert.deepEqual(
      done.signOff.map((x) => x.name),
      names,
    );
  };
  await sign("cost-codes", "pdf", ["Naveen K", "Lakshmi V", "Suresh B"]);
  await sign("changes", "xlsx", ["Naveen K", "", ""]);
  say(7, "both downloads carry their sign-off");

  // 8. The GST of the masters is the one of the sale value.
  const gst = (await naveen("fin/gst-settings")).rows.map(
      (r) => r.worksRateMilli,
    ),
    sale = await (await as("lakshmi.v"))("bud/reports/summary?projectId=" + nh);
  const last = sale.rows.at(-1);
  assert.ok(gst.every((r) => r === 18000));
  assert.equal(last.gross, Math.round(last.sale * 1.18));
  say(8, "GST 18 % agrees with the sale value with GST");
  await (
    await as("raju.k")
  )("fin/accounts", undefined, { status: 403 });
}
