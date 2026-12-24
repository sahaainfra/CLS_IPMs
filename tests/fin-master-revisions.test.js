import test from "node:test";
import assert from "node:assert/strict";
import { db, deps, actor, login as signIn } from "./helpers/catchup.js";
import {
  createChange,
  readChange,
  withFinance,
} from "../src/server/modules/fin/changes.js";
import { masterRevisions } from "../src/server/modules/fin/revisions.js";
import { checkPosting } from "../src/server/modules/fin/postings.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { compareRevisions } from "../src/shared/finance.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const at = (time) =>
  withFinance({ ...deps, clock: () => Date.parse(time + "T06:00:00Z") });
let n = 0;
function change(day, items, more = {}, approvedOn = day) {
  const d = at(day),
    c = createChange(
      d,
      actor("naveen.k"),
      { reason: "Test of a revision", items, ...more },
      "revision-test-" + ++n,
    );
  for (const who of ["lakshmi.v", "suresh.b"]) {
    const seen = readChange(d, actor(who), c.id);
    workflow(at(approvedOn)).transition(
      actor(who),
      seen.protocol.taskId,
      "act",
      { action: "approve" },
      "revision-test-" + n + who,
    );
  }
  return c.id;
}
const revisions = async (type, key, status) =>
  (await login("naveen.k"))(
    "fin/masters/" + type + "/" + key + "/revisions",
    "GET",
    undefined,
    status,
  );
const line = (r) => [r.no, r.reference, r.approvedAt?.slice(0, 10), r.state];
test("the demo masters read as Rev 0, Rev 1 with their dates and approvers", async () => {
  const account = await revisions("accounts", "510001");
  assert.equal(account.entity, "fin.account");
  assert.deepEqual(account.revisions.map(line), [
    [0, null, "2026-12-01", "REPLACED"],
    [1, "FMC-1", "2026-12-02", "IN_FORCE"],
  ]);
  const [first, second] = account.revisions;
  assert.equal(first.reason, "Copied from the template");
  assert.equal(second.generatedBy, "Naveen K");
  assert.equal(second.effectiveFrom, "2026-12-02");
  assert.deepEqual(
    second.approvers.map((x) => x.name),
    ["Lakshmi V", "Suresh B"],
  );
  assert.deepEqual(second.changes, [
    { field: "PROJECT", old: "OPTIONAL", new: "MANDATORY" },
    { field: "WBS", old: "OPTIONAL", new: "MANDATORY" },
  ]);
  assert.deepEqual(compareRevisions(second, first), [
    { field: "PROJECT", old: "MANDATORY", new: "OPTIONAL" },
    { field: "WBS", old: "MANDATORY", new: "OPTIONAL" },
  ]);
  const code = await revisions("cost-codes", "MAT-RMC");
  assert.deepEqual(code.revisions.map(line), [
    [0, "FMC-3", "2026-12-16", "IN_FORCE"],
  ]);
  const mapping = await revisions("category-mappings", "PLANT_CONCRETE");
  assert.deepEqual(mapping.revisions.map(line), [
    [0, null, "2026-12-01", "REPLACED"],
    [1, "FMC-5", "2026-12-17", "IN_FORCE"],
  ]);
  assert.deepEqual(
    mapping.revisions[1].changes.find((c) => c.field === "costCode"),
    { field: "costCode", old: "MAT-OTH", new: "MAT-RMC" },
  );
});
test("each approved change holds its number and first day", () => {
  assert.deepEqual(
    db
      .prepare(
        "SELECT c.reference,i.record_key,i.rev_no,i.effective_from FROM fin_change_items i JOIN fin_changes c ON c.id=i.change_id WHERE i.rev_no IS NOT NULL AND c.reference IN ('FMC-2','FMC-3','FMC-5') ORDER BY c.reference,i.position",
      )
      .all()
      .map((r) => Object.values(r)),
    [
      ["FMC-2", "530001", 1, "2026-12-02"],
      ["FMC-2", "560005", 1, "2026-12-02"],
      ["FMC-3", "1.6", 0, "2026-12-16"],
      ["FMC-3", "MAT-RMC", 0, "2026-12-16"],
      ["FMC-5", "PLANT_CONCRETE", 1, "2026-12-17"],
    ],
  );
});
test("the cost code shows the budget lines a waiting mapping moves to it", async () => {
  const { budgets } = await revisions("cost-codes", "MAT-CEM");
  const row = budgets.find((b) => b.project === "NH44-B");
  assert.equal(row.state, "SUBMITTED");
  assert.equal(row.revision, 1);
  assert.ok(row.lines > 0);
});
test("a change from 18 Dec leaves a posting of 17 Dec as it was", () => {
  const id = change(
    "2026-12-10",
    [{ kind: "DIMENSIONS", key: "530002", values: { EMPLOYEE: "MANDATORY" } }],
    { effectiveFrom: "2026-12-18" },
  );
  assert.equal(
    readChange(at("2026-12-10"), actor("naveen.k"), id).effectiveFrom,
    "2026-12-18",
  );
  const wbs = db
    .prepare(
      "SELECT code FROM proj_wbs WHERE project_id='NH44-B' AND deleted_at IS NULL ORDER BY code LIMIT 1",
    )
    .get().code;
  const post = (date) =>
    checkPosting(at("2026-12-20"), actor("naveen.k"), {
      account: "530002",
      amountPaise: 100,
      date,
      dimensions: { PROJECT: "NH44-B", WBS: wbs },
    });
  assert.deepEqual(
    [post("2026-12-17").passes, post("2026-12-17").revision],
    [true, 1],
  );
  assert.equal(
    post("2026-12-18").text,
    "Blocked: Employee is required on 530002",
  );
  assert.equal(post(undefined).date, "2026-12-20");
  const seen = (day) =>
    masterRevisions(
      at(day),
      actor("naveen.k"),
      "accounts",
      "530002",
    ).revisions.map((r) => r.state);
  assert.deepEqual(seen("2026-12-17"), ["REPLACED", "IN_FORCE", "COMING"]);
  assert.deepEqual(seen("2026-12-18"), ["REPLACED", "REPLACED", "IN_FORCE"]);
  // The next one cannot start before the one it follows.
  assert.throws(
    () =>
      change(
        "2026-12-11",
        [{ kind: "DIMENSIONS", key: "530002", values: { SITE: "MANDATORY" } }],
        {
          effectiveFrom: "2026-12-12",
        },
      ),
    { status: 422 },
  );
});
test("the first day is never before the approval", () => {
  assert.throws(
    () =>
      change(
        "2026-12-19",
        [
          {
            kind: "DIMENSIONS",
            key: "560006",
            values: { PROJECT: "MANDATORY" },
          },
        ],
        {
          effectiveFrom: "2026-12-18",
        },
      ),
    { status: 422 },
  );
  change(
    "2026-12-19",
    [{ kind: "DIMENSIONS", key: "560006", values: { PROJECT: "MANDATORY" } }],
    { effectiveFrom: "2026-12-20" },
    "2026-12-22",
  );
  const list = masterRevisions(
    at("2026-12-22"),
    actor("naveen.k"),
    "accounts",
    "560006",
  ).revisions;
  assert.equal(list.at(-1).effectiveFrom, "2026-12-22");
});
test("a TDS section keeps the versions of its rate", async () => {
  const [before] = (await revisions("tds-sections", "194C")).revisions;
  change("2026-12-20", [
    {
      kind: "TDS_SECTION",
      key: "194C",
      values: { otherMilli: 1500, effectiveFrom: "2027-04-01" },
    },
  ]);
  const { revisions: list } = await revisions("tds-sections", "194C");
  assert.deepEqual(
    list.map((r) => [r.no, r.effectiveFrom, r.values.otherMilli, r.state]),
    [
      [0, before.effectiveFrom, 2000, "IN_FORCE"],
      [1, "2027-04-01", 1500, "COMING"],
    ],
  );
});
test("the right to see a master opens its history", async () => {
  await revisions("accounts", "999999", 404);
  await revisions("anything", "510001", 404);
  await (
    await login("raju.k")
  )("fin/masters/accounts/510001/revisions", "GET", undefined, 403);
  const bank = db
    .prepare("SELECT code FROM fin_bank_accounts LIMIT 1")
    .get().code;
  const { revisions: list } = await (
    await login("lakshmi.v")
  )("fin/masters/bank-accounts/" + bank + "/revisions");
  assert.equal(list[0].values.sealed, undefined);
  assert.match(list[0].values.last4, /^\d{4}$/);
});
