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
    116,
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
