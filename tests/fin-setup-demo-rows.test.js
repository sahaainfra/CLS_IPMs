import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, deps as base, actor, login } from "./helpers/catchup.js";
import { withBudget } from "../src/server/modules/bud/service.js";
import { withFinance } from "../src/server/modules/fin/index.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { seedFinSetupRows } from "../seeds/demo/fin.js";
import { changeType } from "../src/shared/finance.js";

const deps = withBudget(withFinance(base));
const one = (sql, ...v) => db.prepare(sql).get(...v);
const sessions = new Map();
const as = (who) => {
  if (!sessions.has(who)) sessions.set(who, login(who));
  return sessions.get(who);
};
const act = (who, type, id, action = "approve") => {
  const flow = workflow(deps),
    a = actor(who);
  return flow.transition(
    a,
    flow.protocol(a, { docType: type, docId: id }).taskId,
    "act",
    { action, ...(action === "approve" ? {} : { comment: "Check it" }) },
    randomUUID(),
  );
};
const change = async (reference, who = "lakshmi.v") =>
  (await (await as(who))("fin/changes")).rows.find(
    (r) => r.reference === reference,
  );

test("the finance rows are made once", () => {
  assert.equal(seedFinSetupRows(db, base.config), 0);
  assert.deepEqual(
    db
      .prepare(
        "SELECT year_code,state FROM core_financial_years WHERE project_id='LVR-A' ORDER BY year_code",
      )
      .all()
      .map((r) => r.year_code + " " + r.state),
    ["2024-25 Closed", "2025-26 Closed", "2026-27 Open"],
  );
});
test("the chart, cost codes and mapping hold the approved changes", async () => {
  const get = await as("lakshmi.v");
  const chart = await get("fin/accounts");
  assert.deepEqual(chart.counts, { groups: 5, accounts: 87, waiting: 1 });
  const account = (code) => chart.rows.find((r) => r.code === code);
  assert.deepEqual(account("510001").dimensions, {
    PROJECT: "MANDATORY",
    WBS: "MANDATORY",
  });
  assert.deepEqual(account("560005").dimensions, {
    DEPARTMENT: "MANDATORY",
    PROJECT: "NOT_ALLOWED",
  });
  assert.equal(account("560007").label, "Waiting for approval");
  assert.equal(account("560007").waiting.reference, "FMC-6");
  const codes = await get("fin/cost-codes");
  assert.deepEqual(codes.counts, { heads: 6, codes: 19 });
  const rmc = codes.rows.find((r) => r.code === "MAT-RMC");
  assert.deepEqual(
    [rmc.head, rmc.account, rmc.state],
    ["1.6", "510001", "ACTIVE"],
  );
  assert.ok(!codes.rows.some((r) => r.code === "SUB-FORM"));
  const mapping = (await get("fin/category-mappings")).rows;
  assert.equal(mapping.length, 11);
  assert.equal(
    mapping.find((r) => r.category === "PLANT_CONCRETE").costCode,
    "MAT-RMC",
  );
});
test("each change request shows who made it and where it waits", async () => {
  const get = await as("lakshmi.v"),
    read = async (ref) => get("fin/changes/" + (await change(ref)).id);
  const rmc = await read("FMC-3");
  assert.equal(rmc.state, "APPROVED");
  assert.deepEqual(
    rmc.protocol.steps.map((x) => [x.by, x.at.slice(0, 10)]),
    [
      ["Lakshmi V", "2026-12-12"],
      ["Suresh B", "2026-12-16"],
    ],
  );
  const form = await read("FMC-4");
  assert.deepEqual([form.state, form.maker], ["WITHDRAWN", "Sravani T"]);
  assert.match(
    form.protocol.history.find((h) => h.action === "return").remark,
    /^Use SUB-CIV with the WBS code/,
  );
  const account = await read("FMC-6");
  assert.equal(account.maker, "Naveen K");
  assert.deepEqual(account.protocol.waitingWith.names, ["Lakshmi V"]);
});
test("a change is decided by Finance and the CFO and then applied", async () => {
  const waiting = await change("FMC-6");
  // The maker cannot decide, and nobody saves an account directly.
  assert.deepEqual(
    workflow(deps).protocol(actor("naveen.k"), {
      docType: changeType,
      docId: waiting.id,
    }).canAct,
    [],
  );
  db.exec("SAVEPOINT t");
  try {
    act("lakshmi.v", changeType, waiting.id);
    assert.equal(
      one("SELECT 1 FROM fin_accounts WHERE code='560007'"),
      undefined,
    );
    act("suresh.b", changeType, waiting.id);
    assert.equal(
      one("SELECT name FROM fin_accounts WHERE code='560007'").name,
      "Prolongation site overheads (time extension)",
    );
    assert.equal(
      one(
        "SELECT count(*) n FROM fin_dimension_rules r JOIN fin_accounts a ON a.id=r.account_id WHERE a.code='560007' AND r.rule='MANDATORY'",
      ).n,
      2,
    );
  } finally {
    db.exec("ROLLBACK TO t; RELEASE t");
  }
});
test("the Accounts Manager's own change goes straight to the CFO", async () => {
  const post = await as("lakshmi.v");
  const item = {
    kind: "EXCHANGE_RATE",
    key: "USD 2026-12-21",
    values: { ratePaise: 8470, source: "Bank card rate" },
  };
  const made = await post(
    "fin/changes",
    "POST",
    { reason: "Weekly rate", items: [item] },
    202,
  );
  assert.equal(made.reference, "FMC-7");
  assert.equal(made.protocol.steps[0].state, "SKIPPED");
  assert.deepEqual(made.protocol.waitingWith.names, ["Suresh B"]);
  act("suresh.b", changeType, made.id);
  const usd = (await post("mdm/common/currencies")).rows.find(
    (r) => r.code === "USD",
  );
  assert.deepEqual(
    usd.rates.map((r) => r.ratePaise),
    [8470, 8462],
  );
  // Wrong or empty changes stop before a number is used.
  for (const [items, status] of [
    [[], 422],
    [[{ ...item, values: { ratePaise: 8470 } }], 422],
    [
      [
        {
          kind: "ACCOUNT",
          key: "999999",
          values: { name: "X", group: "5600" },
        },
      ],
      422,
    ],
    [
      [
        {
          kind: "COST_CODE",
          key: "MAT-NEW",
          values: { name: "N", head: "1.1", account: "130001" },
        },
      ],
      422,
    ],
  ])
    await post("fin/changes", "POST", { reason: "Try", items }, status);
  assert.equal(one("SELECT count(*) n FROM fin_changes").n, 7);
});
test("a change sent back is corrected and sent again", async () => {
  const maker = await as("sravani.t");
  const items = (name) => [
    {
      kind: "COST_CODE",
      key: "SUB-PNT",
      values: { name, head: "4.1", account: "560001" },
    },
  ];
  const made = await maker(
    "fin/changes",
    "POST",
    { reason: "Painting work", items: items("Paint") },
    202,
  );
  act("lakshmi.v", changeType, made.id, "return");
  const path = "fin/changes/" + made.id;
  await (
    await as("naveen.k")
  )(path + "/resubmit", "POST", {}, 403);
  const again = await maker(path + "/resubmit", "POST", {
    items: items("Painting subcontract"),
  });
  assert.equal(again.protocol.cycle, 2);
  assert.equal(again.items[0].values.name, "Painting subcontract");
  await maker(path + "/withdraw", "POST", {}, 422);
  const done = await maker(path + "/withdraw", "POST", {
    reason: "Not needed",
  });
  assert.deepEqual(
    [done.state, done.withdrawReason],
    ["WITHDRAWN", "Not needed"],
  );
});
test("the common masters, bank accounts and GST settings are there", async () => {
  const get = await as("lakshmi.v");
  const tds = (await get("mdm/common/tds-sections")).rows;
  assert.deepEqual(
    [
      ...new Set(
        tds.filter((r) => r.law === "INCOME_TAX").map((r) => r.section),
      ),
    ],
    ["194C", "194H", "194I", "194J", "194Q"],
  );
  const c = tds.find((r) => r.code === "194C");
  assert.deepEqual([c.individualMilli, c.otherMilli], [1000, 2000]);
  assert.equal((await get("mdm/common/payment-terms")).rows.length, 5);
  assert.equal((await get("mdm/common/banks")).rows.length, 3);
  const accounts = await get("fin/bank-accounts");
  assert.deepEqual(
    accounts.rows.map((r) => [r.bank, r.ending, r.main]),
    [
      ["HDFC Bank", "0417", true],
      ["State Bank of India", "2290", false],
    ],
  );
  assert.ok(!JSON.stringify(accounts).includes("0000000000"));
  assert.ok(
    !one(
      "SELECT number_sealed n FROM fin_bank_accounts WHERE code='HDFC-MAIN'",
    ).n.includes("0417"),
  );
  assert.ok("number" in (await get("fin/bank-accounts/HDFC-MAIN")));
  assert.ok(
    !(
      "number" in (await (await as("naveen.k"))("fin/bank-accounts/HDFC-MAIN"))
    ),
  );
  const gst = await get("fin/gst-settings");
  assert.equal(gst.clientTdsMilli, 2000);
  assert.deepEqual(
    gst.rows.map((r) => [r.gstin, r.worksRateMilli, r.clientTdsProjects]),
    [
      ["36AAKCC4821M1Z3", 18000, []],
      ["37AAKCC4821M1Z1", 18000, ["NH44-B"]],
    ],
  );
});
test("a person without the right gets 403", async () => {
  const site = await as("kiran.j");
  for (const path of [
    "fin/accounts",
    "fin/cost-codes",
    "fin/category-mappings",
    "fin/bank-accounts",
    "fin/bank-accounts/HDFC-MAIN",
    "fin/gst-settings",
    "fin/changes",
    "mdm/common/tds-sections",
    "mdm/common/currencies",
    "mdm/common/banks",
    "mdm/common/payment-terms",
  ])
    await site(path, "GET", undefined, 403);
  await site("fin/changes", "POST", { reason: "x", items: [] }, 403);
  // Project controls may propose a cost code, not a bank account.
  await (
    await as("sravani.t")
  )(
    "fin/changes",
    "POST",
    {
      reason: "Try",
      items: [
        { kind: "BANK_ACCOUNT", key: "X-1", values: { number: "123456789" } },
      ],
    },
    403,
  );
});
const budgets = () =>
  db
    .prepare(
      "SELECT * FROM bud_documents WHERE project_id='NH44-B' AND kind='BUDGET' ORDER BY revision",
    )
    .all();
const lines = (id) =>
  db.prepare("SELECT * FROM bud_lines WHERE budget_id=?").all(id);
test("the NH-44 mapping revision keeps the total and waits with Project Controls", async () => {
  const [rev0, rev1] = budgets();
  assert.deepEqual(
    [rev1.reference, rev1.revision, rev1.state, rev1.reason_type],
    ["BUD-0012", 1, "SUBMITTED", "COST_CODE_MAPPING"],
  );
  assert.equal(rev1.amount_paise, rev0.amount_paise);
  assert.equal(rev1.amount_paise, 76900000000);
  const get = await as("sravani.t"),
    page = await get("bud/budgets/BUD-0012");
  assert.equal(page.owner, "Kavitha N");
  assert.deepEqual(page.protocol.waitingWith.names, ["Sravani T"]);
  assert.equal((await get("bud/budgets/BUD-0012/margin")).marginPct, 11.52);
  const sum = (code) =>
    lines(rev1.id)
      .filter((l) => l.cost_code === code)
      .reduce((n, l) => n + l.amount_paise, 0);
  // ₹12.80 crore and the approved ₹35 lakh from contingency.
  assert.equal(sum("MAT-RMC"), 13150000000);
  assert.equal(sum("MAT-CEM"), 3500000000);
  assert.deepEqual(
    lines(rev1.id)
      .filter((l) => l.cost_code === "")
      .map((l) => l.category)
      .sort(),
    ["CONTINGENCY", "RESERVE"],
  );
});
test("a transfer approved meanwhile stays in the mapped budget", () => {
  const [rev0, rev1] = budgets();
  const approve = (id, type) => {
    for (;;) {
      const [step] = workflow(deps)
        .protocol(actor("ravi.s"), {
          docType: type,
          docId: id,
        })
        .steps.filter((x) => x.state === "WAITING");
      if (!step) return;
      act(
        {
          PCMGR: "sravani.t",
          PM: "venkat.s",
          ACCMGR: "lakshmi.v",
          PD: "mahesh.r",
          DIR: "ravi.s",
        }[step.role],
        type,
        id,
      );
    }
  };
  const transfer = one(
    "SELECT * FROM bud_documents WHERE reference='BCR-0006'",
  );
  db.exec("SAVEPOINT t");
  try {
    assert.throws(() => approve(rev1.id, "BUD_BUDGET"), {
      status: 409,
      message: "Resolve pending changes first",
    });
    db.exec("ROLLBACK TO t");
    approve(transfer.id, "BUD_CHANGE");
    approve(rev1.id, "BUD_BUDGET");
    assert.equal(budgets()[0].state, "SUPERSEDED");
    const { to } = JSON.parse(transfer.payload),
      old = lines(rev0.id).find((l) => l.id === to),
      now = lines(rev1.id).find((l) => l.source_line_id === to);
    assert.equal(now.cost_code, "MAT-RMC");
    assert.equal(
      now.amount_paise,
      old.amount_paise + 350000000 + transfer.amount_paise,
    );
    assert.equal(
      lines(rev1.id).reduce((n, l) => n + l.amount_paise, 0),
      rev0.amount_paise,
    );
  } finally {
    db.exec("ROLLBACK TO t; RELEASE t");
  }
});
