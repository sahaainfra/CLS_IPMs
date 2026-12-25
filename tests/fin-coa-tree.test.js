import test from "node:test";
import assert from "node:assert/strict";
import { db, login as signIn } from "./helpers/catchup.js";
import { csvRows, guessColumns } from "../src/client/modules/fin/readChart.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const total = () =>
  db
    .prepare(
      "SELECT (SELECT count(*) FROM fin_accounts)+(SELECT count(*) FROM fin_dimension_rules)+(SELECT count(*) FROM fin_changes) n",
    )
    .get().n;
test("the tree has five groups, their Schedule III groups and 87 accounts", async () => {
  const { rows, counts } = await (await login("naveen.k"))("fin/accounts");
  const at = (level) => rows.filter((r) => r.level === level);
  assert.deepEqual(
    at("GROUP").map((r) => r.code),
    ["1", "2", "3", "4", "5"],
  );
  assert.deepEqual(counts, { groups: 5, accounts: 88, waiting: 1 });
  const schedule = new Set(at("SCHEDULE").map((r) => r.code));
  assert.ok(at("ACCOUNT").every((r) => schedule.has(r.parent)));
  assert.ok(at("SCHEDULE").every((r) => r.code.startsWith(r.parent)));
});
test("dimension rules and status words", async () => {
  const get = await login("naveen.k");
  const { rows } = await get("fin/accounts"),
    find = (code) => rows.find((r) => r.code === code);
  assert.deepEqual(find("510001").dimensions, {
    PROJECT: "MANDATORY",
    WBS: "MANDATORY",
  });
  assert.equal(find("510001").label, "Active");
  assert.equal(find("560007").label, "Waiting for approval");
  assert.equal(find("560007").waiting.reference, "FMC-6");
  const { rows: rules } = await get("fin/accounts/510001/dimension-rules");
  assert.equal(rules.length, 9);
  assert.deepEqual(
    rules.filter((r) => r.label === "Mandatory").map((r) => r.name),
    ["Project", "WBS"],
  );
  await get("fin/accounts/999999/dimension-rules", "GET", undefined, 404);
  await (
    await login("kiran.j")
  )("fin/accounts/510001/dimension-rules", "GET", undefined, 403);
});
test("an account lists what points to it, by the rights of the person", async () => {
  const used = await (await login("naveen.k"))("fin/accounts/150002/used-by");
  assert.equal(used.bankAccounts.length, 2);
  assert.ok(used.postingRules.some((r) => r.key === "fin.receipt.posted"));
  const steel = await (await login("naveen.k"))("fin/accounts/510001/used-by");
  assert.ok(steel.categories.some((r) => r.name === "Cement"));
  assert.ok(steel.costCodes.some((r) => r.key === "MAT-CEM"));
  const other = await (await login("sravani.t"))("fin/accounts/150002/used-by");
  assert.deepEqual([other.bankAccounts, other.postingRules], [[], []]);
  await (
    await login("kiran.j")
  )("fin/accounts/150002/used-by", "GET", undefined, 403);
});
test("a test of a posting says Passes or why it is blocked, and posts nothing", async () => {
  const post = await login("naveen.k"),
    queue = () =>
      db.prepare("SELECT count(*) n FROM core_posting_queue").get().n,
    before = queue();
  const ask = async (account, dimensions, status = 200) =>
    post(
      "fin/postings/check",
      "POST",
      { account, amountPaise: 100000, dimensions },
      status,
    );
  assert.equal(
    (await ask("510001", { PROJECT: "NH44-B", WBS: "" })).text,
    "Blocked: WBS is required on 510001",
  );
  assert.equal(
    (await ask("510001", { PROJECT: "NH44-B", WBS: "NH44-B.04.001" })).text,
    "Passes",
  );
  assert.equal(
    (await ask("560005", { PROJECT: "NH44-B", DEPARTMENT: "Accounts" })).text,
    "Blocked: Project is not allowed on 560005",
  );
  // A WBS item of another project and an unknown dimension are mistakes.
  await ask("510001", { PROJECT: "LVR-A", WBS: "NH44-B.04.001" }, 422);
  await ask("510001", { COLOUR: "Blue" }, 422);
  assert.equal(queue(), before);
  await (
    await login("kiran.j")
  )(
    "fin/postings/check",
    "POST",
    { account: "510001", amountPaise: 1, dimensions: {} },
    403,
  );
});
test("nobody changes an account directly", async () => {
  const post = await login("lakshmi.v"),
    before = total();
  for (const path of [
    "fin/accounts/510001",
    "fin/accounts/510001/dimension-rules",
    "fin/cost-codes/MAT-CEM",
  ])
    for (const method of ["PUT", "PATCH", "DELETE"])
      await post(path, method, { name: "Other" }, 403);
  assert.equal(total(), before);
});
test("a file is checked first and comes in through a change request", async () => {
  const post = await login("naveen.k"),
    before = total();
  const rows = [
    { code: "510001", name: "Materials consumed", group: "5100" },
    {
      code: "510002",
      name: "Steel scrap adjustment",
      group: "Cost of materials",
    },
    {
      code: "560099",
      name: "Site welfare",
      group: "5600",
      PROJECT: "Mandatory",
    },
    { code: "560098", name: "No such group", group: "9999" },
    { code: "560007", name: "Prolongation", group: "5600" },
    { code: "560099", name: "Again", group: "5600" },
    { code: "12", name: "Short", group: "5600" },
  ];
  const { count, rows: read } = await post(
    "fin/accounts/import-check",
    "POST",
    {
      rows,
    },
  );
  assert.equal(count.errors, 4);
  assert.equal(read[0].result, "same");
  assert.equal(read[2].result, "new");
  assert.match(read[4].message, /FMC-6/);
  // Reading a file saves nothing.
  assert.equal(total(), before);
  const good = await post("fin/accounts/import-check", "POST", {
    rows: rows.slice(0, 3),
  });
  assert.equal(good.count.errors, 0);
  const change = await post(
    "fin/changes",
    "POST",
    { reason: "Accounts from the file", items: good.items },
    202,
  );
  assert.equal(change.state, "SUBMITTED");
  const { rows: chart } = await post("fin/accounts");
  assert.equal(chart.find((r) => r.code === "560099").state, "PROPOSED");
  // Project controls propose no accounts.
  await (
    await login("sravani.t")
  )("fin/accounts/import-check", "POST", { rows }, 403);
});
test("the columns of a file are read and matched", () => {
  const rows = csvRows(
    '\uFEFFCode,Name,Group\r\n"560099","Tea, ""site""",5600\r\n',
  );
  assert.deepEqual(rows[1], ["560099", 'Tea, "site"', "5600"]);
  const columns = guessColumns(["Account code", "Ledger", "WBS"]);
  assert.deepEqual(
    [columns.code, columns.name, columns.WBS, columns.group],
    [0, 1, 2, -1],
  );
});
