import test from "node:test";
import assert from "node:assert/strict";
import { db, login as signIn } from "./helpers/catchup.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const values = { name: "Site signage", head: "1.6", account: "510001" };
const create = async (who, key, more = {}) =>
  (await login(who))(
    "fin/changes",
    "POST",
    {
      reason: "Test of the approval",
      items: [{ kind: "COST_CODE", key, values: { ...values, ...more } }],
    },
    202,
  );
const act = async (who, change, action, comment, status) =>
  (await login(who))(
    "workflow/tasks/" + change.protocol.taskId + "/act",
    "POST",
    { action, comment },
    status,
  );
const read = async (who, id) => (await login(who))("fin/changes/" + id);
const byReference = async (who, reference) => {
  const { rows } = await (await login(who))("fin/changes");
  return read(who, rows.find((r) => r.reference === reference).id);
};
test("FMC-6 waits with the Accounts Manager, then with the CFO", async () => {
  const c = await byReference("lakshmi.v", "FMC-6");
  assert.deepEqual(
    c.protocol.steps.map((s) => [s.code, s.label, s.names]),
    [
      ["ACCMGR", "Accounts Manager (Finance) check", ["Lakshmi V"]],
      ["CFO", "CFO", ["Suresh B"]],
    ],
  );
  assert.equal(c.protocol.generatedBy.name, "Naveen K");
  assert.deepEqual(c.protocol.waitingWith.names, ["Lakshmi V"]);
  assert.equal(c.protocol.cycle, 1);
  assert.deepEqual(c.items[0].changes[0], {
    field: "name",
    old: null,
    new: "Prolongation site overheads (time extension)",
  });
});
test("the demo requests show who decided and why", async () => {
  const done = await byReference("naveen.k", "FMC-3"),
    gone = await byReference("naveen.k", "FMC-4");
  assert.deepEqual(
    done.protocol.steps.map((s) => [s.by, s.state]),
    [
      ["Lakshmi V", "APPROVED"],
      ["Suresh B", "APPROVED"],
    ],
  );
  assert.equal(gone.state, "WITHDRAWN");
  assert.match(
    gone.protocol.history.find((h) => h.action === "return").remark,
    /^Use SUB-CIV with the WBS code/,
  );
});
test("the first step is skipped when the Accounts Manager is the maker", async () => {
  const c = await create("lakshmi.v", "MAT-SKP");
  const [first, second] = c.protocol.steps;
  assert.deepEqual(
    [first.state, first.reason, second.state],
    ["SKIPPED", "maker is the Accounts Manager", "WAITING"],
  );
  // The maker cannot approve an own change.
  assert.deepEqual(c.protocol.canAct, []);
  const seen = await read("suresh.b", c.id);
  await act("lakshmi.v", seen, "approve", "", 403);
  assert.equal((await act("suresh.b", seen, "approve")).status, "APPROVED");
  assert.ok(
    db.prepare("SELECT 1 FROM fin_cost_codes WHERE code='MAT-SKP'").get(),
  );
});
test("send back, correct in cycle 2, and withdraw with a reason", async () => {
  const c = await create("sravani.t", "MAT-SGN");
  const seen = await read("lakshmi.v", c.id);
  assert.equal(seen.protocol.waitingWith.names[0], "Lakshmi V");
  await act("lakshmi.v", seen, "return", "", 422);
  await act("lakshmi.v", seen, "return", "Name the kind of signage");
  const row = (await (await login("sravani.t"))("fin/home")).work.find(
    (r) => r.docId === c.id,
  );
  assert.deepEqual(
    [row.label, row.mine, row.remark],
    ["Sent back to you", true, "Name the kind of signage"],
  );
  const maker = await login("sravani.t"),
    path = "fin/changes/" + c.id;
  // Only the maker can correct it.
  await (
    await login("naveen.k")
  )(path + "/resubmit", "POST", {}, 403);
  const again = await maker(path + "/resubmit", "POST", {
    items: [
      { kind: "COST_CODE", key: "MAT-SGN", values: { name: "Road signage" } },
    ],
  });
  assert.deepEqual(
    [again.state, again.protocol.cycle, again.items[0].values.name],
    ["SUBMITTED", 2, "Road signage"],
  );
  // A value that is not sent again stays as it was.
  assert.equal(again.items[0].values.head, "1.6");
  await act(
    "lakshmi.v",
    await read("lakshmi.v", c.id),
    "return",
    "Use MAT-OTH for signage",
  );
  // The general workflow call cannot leave out the reason.
  await maker(
    "workflow/instances/" + again.protocol.instanceId + "/withdraw",
    "POST",
    {},
    422,
  );
  const gone = await maker(path + "/withdraw", "POST", {
    reason: "MAT-OTH is used",
  });
  assert.deepEqual(
    [gone.state, gone.withdrawReason],
    ["WITHDRAWN", "MAT-OTH is used"],
  );
});
test("the effect names what a record touches", async () => {
  const change = async (kind, key, values, who = "naveen.k") => {
    const c = await (
      await login(who)
    )(
      "fin/changes",
      "POST",
      { reason: "Test of the effect", items: [{ kind, key, values }] },
      202,
    );
    return Object.fromEntries(c.effect.map((e) => [e.label, e]));
  };
  const code = await change("COST_CODE", "MAT-OTH", {
    description: "Other direct materials",
  });
  const lines = db
    .prepare(
      `SELECT count(*) n FROM bud_lines l JOIN bud_documents d ON d.id=l.budget_id
 WHERE d.kind='BUDGET' AND d.state='APPROVED' AND l.cost_code='MAT-OTH' AND l.deleted_at IS NULL`,
    )
    .get().n;
  assert.equal(code["Budget lines"].count, lines);
  assert.equal(code["Budget lines"].names.length, 2);
  const cement = await change("CATEGORY_MAPPING", "CEMENT", {
    name: "Cement of all grades",
  });
  assert.ok(cement.Items.count > 0);
  const bank = await change(
    "BANK_ACCOUNT",
    db
      .prepare(
        "SELECT code FROM fin_bank_accounts WHERE projects LIKE '%NH44-B%'",
      )
      .get().code,
    { type: "DEPOSIT" },
    "lakshmi.v",
  );
  assert.ok(
    bank["Projects paid from it"].names.includes("NH-44 Bridge Package"),
  );
  const tds = db
    .prepare(
      "SELECT json_extract(details,'$.tds') code,count(DISTINCT code) n FROM mdm_catalog WHERE page='partners' AND state='APPROVED' AND json_extract(details,'$.tds')<>'' GROUP BY 1 LIMIT 1",
    )
    .get();
  const section = await change(
    "TDS_SECTION",
    tds.code,
    { nature: "Checked with the tax adviser" },
    "naveen.k",
  );
  assert.equal(section.Vendors.count, tds.n);
  const fresh = await create("naveen.k", "MAT-NEW");
  assert.ok(fresh.effect.every((e) => e.count === 0));
  await (
    await login("kiran.j")
  )("fin/changes/" + fresh.id, "GET", undefined, 403);
});
