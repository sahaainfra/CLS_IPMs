import test from "node:test";
import assert from "node:assert/strict";
import { login as signIn } from "./helpers/catchup.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
// Each route the set-up pages call: the fields the page reads for an allowed
// person, and 403 for a person without the right.
const routes = [
  [
    "fin/accounts",
    ["code", "name", "level", "parent", "kind", "dimensions", "label"],
    "lakshmi.v",
    117,
  ],
  [
    "fin/cost-codes",
    ["code", "name", "head", "account", "state", "label"],
    "naveen.k",
    19,
  ],
  [
    "fin/category-mappings",
    ["category", "name", "expenseAccount", "costCode", "label"],
    "sravani.t",
    11,
  ],
  [
    "fin/bank-accounts",
    ["code", "bank", "branch", "ending", "account", "projects", "label"],
    "lakshmi.v",
    2,
  ],
  [
    "fin/gst-settings",
    ["gstin", "stateName", "projects", "worksRateMilli", "label"],
    "lakshmi.v",
    2,
  ],
  [
    "fin/posting-rules",
    [
      "event",
      "name",
      "debit",
      "debitName",
      "credit",
      "creditName",
      "queued",
      "label",
    ],
    "naveen.k",
    8,
  ],
  [
    "mdm/common/tds-sections",
    [
      "code",
      "section",
      "nature",
      "individualMilli",
      "otherMilli",
      "history",
      "label",
    ],
    "padma.l",
    8,
  ],
  [
    "mdm/common/tds-forms",
    ["code", "name", "kindName", "oldCode", "effectiveFrom", "label"],
    "padma.l",
    7,
  ],
  [
    "mdm/common/currencies",
    ["code", "name", "base", "rates", "waitingRates", "label"],
    "padma.l",
    3,
  ],
  [
    "mdm/common/banks",
    ["ifsc", "bank", "branch", "city", "label"],
    "padma.l",
    3,
  ],
  [
    "mdm/common/payment-terms",
    ["code", "name", "days", "event", "advanceMilli", "label"],
    "padma.l",
    5,
  ],
  [
    "fin/changes",
    ["id", "reference", "title", "state", "label", "items"],
    "lakshmi.v",
    6,
  ],
];
for (const [path, fields, who, count] of routes)
  test(path + " answers its page and refuses others", async () => {
    const data = await (await login(who))(path);
    assert.equal(data.rows.length, count);
    for (const row of data.rows)
      for (const field of fields) assert.ok(field in row, field);
    await (
      await login("kiran.j")
    )(path, "GET", undefined, 403);
  });
test("rights to propose follow the role", async () => {
  const may = async (who, path) => (await (await login(who))(path)).canPropose;
  assert.equal(await may("sravani.t", "fin/cost-codes"), true);
  assert.equal(await may("sravani.t", "fin/accounts"), false);
  assert.equal(await may("lakshmi.v", "fin/bank-accounts"), true);
  assert.equal(await may("naveen.k", "fin/bank-accounts"), false);
  // Project controls see no posting rule.
  await (
    await login("sravani.t")
  )("fin/posting-rules", "GET", undefined, 403);
});
test("a new record shows on its page while it waits", async () => {
  const post = await login("lakshmi.v");
  const change = await post(
    "fin/changes",
    "POST",
    {
      reason: "Deposit for the guarantee margin",
      items: [
        {
          kind: "BANK_ACCOUNT",
          key: "ICICI-FD",
          values: {
            ifsc: "ICIC0DEMO03",
            type: "DEPOSIT",
            number: "000000001199",
            account: "150003",
            main: false,
            projects: ["LVR-A"],
          },
        },
      ],
    },
    202,
  );
  // The number is nowhere in the answer.
  assert.ok(!JSON.stringify(change).includes("00001199"));
  const { rows } = await post("fin/bank-accounts"),
    row = rows.find((r) => r.code === "ICICI-FD");
  assert.deepEqual(
    [row.state, row.label, row.ending, row.waiting.reference],
    ["PROPOSED", "Waiting for approval", "1199", change.reference],
  );
  assert.ok(!JSON.stringify(rows).includes("sealed"));
  const { rows: changes } = await post("fin/changes?key=ICICI-FD");
  assert.equal(changes.length, 1);
});
test("a posting rule needs two different active accounts", async () => {
  const post = await login("naveen.k");
  const item = (values) => ({
    reason: "Correct the rule",
    items: [{ kind: "POSTING_RULE", key: "pay.run.approved", values }],
  });
  await post("fin/changes", "POST", item({ credit: "530001" }), 422);
  await post("fin/changes", "POST", item({ credit: "240099" }), 422);
  const made = await post(
    "fin/changes",
    "POST",
    item({ credit: "240003" }),
    202,
  );
  assert.deepEqual(made.items[0].changes, [
    { field: "credit", old: "240002", new: "240003" },
  ]);
});
test("a rate waits on its currency and is used after approval", async () => {
  const post = await login("lakshmi.v");
  const made = await post(
    "fin/changes",
    "POST",
    {
      reason: "Rate of the day",
      items: [
        {
          kind: "EXCHANGE_RATE",
          key: "USD 2026-12-21",
          values: { ratePaise: 8471, source: "Bank advice" },
        },
      ],
    },
    202,
  );
  const usd = (await post("mdm/common/currencies")).rows.find(
    (r) => r.code === "USD",
  );
  assert.deepEqual(
    usd.rates.map((r) => r.ratePaise),
    [8462],
  );
  assert.equal(usd.waitingRates[0].reference, made.reference);
  const { rows } = await post("fin/changes?key=USD");
  assert.ok(rows.some((r) => r.reference === made.reference));
});
test("financial years are open or closed", async () => {
  const get = await login("sridhar.v");
  const { rows } = await get("core/financial-years?projectId=LVR-A");
  const state = (year) => rows.find((r) => r.title.includes(year))?.label;
  assert.deepEqual(["2024-25", "2025-26", "2026-27"].map(state), [
    "Closed",
    "Closed",
    "Open",
  ]);
  await (
    await login("kiran.j")
  )("core/financial-years?projectId=LVR-A", "GET", undefined, 403);
});
test("every page is in the menu of a person who may open it", async () => {
  const paths = async (who) =>
    (await (await login(who))("ui/navigation")).paths;
  const mine = await paths("lakshmi.v");
  for (const path of [
    "chart-of-accounts",
    "accounts/account",
    "cost-codes",
    "category-mapping",
    "bank-accounts",
    "gst-settings",
    "posting-rules",
  ])
    assert.ok(mine.includes("/finance/" + path), path);
  assert.ok(
    !(await paths("kiran.j")).some((p) => p.startsWith("/finance/chart")),
  );
});
