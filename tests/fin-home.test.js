import test from "node:test";
import assert from "node:assert/strict";
import { login as signIn } from "./helpers/catchup.js";
const sessions = new Map();
const login = (who) => {
  if (!sessions.has(who)) sessions.set(who, signIn(who));
  return sessions.get(who);
};
const home = async (who, project, status = 200) =>
  (await login(who))("fin/home?projectId=" + project, "GET", undefined, status);
const values = (h) => Object.fromEntries(h.tiles.map((x) => [x.key, x.value]));

test("tiles count the set-up for each project and for both", async () => {
  for (const [project, waiting] of [
    ["LVR-A", 1],
    ["NH44-B", 2],
    ["all", 2],
  ]) {
    const h = await home("lakshmi.v", project);
    assert.deepEqual(values(h), {
      accounts: 89,
      costCodes: 19,
      waiting,
      openYear: "FY 2026-27",
    });
    assert.ok(h.standard.approvals);
  }
});
test("the work list comes from the records with their approval state", async () => {
  const h = await home("lakshmi.v", "all");
  assert.deepEqual(
    h.chips.map((c) => [c.key, c.count]),
    [
      ["all", 7],
      ["waiting", 2],
      ["sent back", 0],
      ["withdrawn", 1],
    ],
  );
  const row = (reference) => h.work.find((r) => r.reference === reference);
  const account = row("FMC-6");
  assert.deepEqual(
    [account.label, account.owner, account.mine],
    ["Waiting for Finance", "Lakshmi V", true],
  );
  assert.ok(account.link.includes(account.id));
  assert.ok(
    account.changes.some((c) => c.field === "PROJECT" && c.new === "MANDATORY"),
  );
  const budget = row("BUD-0012");
  assert.deepEqual(
    [budget.title, budget.label, budget.owner, budget.project],
    [
      "Budget Rev 1 · Cost code mapping",
      "Waiting for PCMGR",
      "Sravani T",
      "NH44-B",
    ],
  );
  const form = row("FMC-4");
  assert.equal(form.label, "Withdrawn");
  assert.match(form.remark, /^Use SUB-CIV/);
  assert.equal(row("FMC-3").label, "Approved");
  assert.equal(row("FMC-3").updatedAt.slice(0, 10), "2026-12-16");
});
test("the chart adds the NH-44 budget by cost head after the mapping", async () => {
  const { chart, stats } = await home("sravani.t", "NH44-B");
  assert.equal(stats, undefined);
  const heads = Object.fromEntries(chart.data);
  assert.deepEqual(
    Object.entries(heads).map(([k, v]) => [k, v / 1e9]),
    [
      ["Material", 37.45],
      ["Labour", 11.4],
      ["Plant", 10.9],
      ["Subcontract", 10.2],
      ["Site overheads", 5.1],
      ["Held at project level", 1.85],
    ],
  );
  assert.equal(chart.notes[0].reference, "BUD-0012");
  // A person without the budget right sees the state, not the money.
  const cfo = await home("suresh.b", "all");
  assert.equal(cfo.chart, null);
  const waits = cfo.work.find((r) => r.reference === "BUD-0012");
  assert.deepEqual([waits.docType, waits.label], [null, "Waiting for PCMGR"]);
  assert.equal(values(cfo).waiting, 2);
});
test("the launchpad and needs-you know what waits for Finance", async () => {
  const get = await login("lakshmi.v");
  const tile = (await get("ui/launchpad")).modules.find(
    (m) => m.module === "fin",
  );
  assert.deepEqual([tile.path, tile.open], ["/finance/setup", 2]);
  assert.ok(
    (await get("ui/home/needs-you")).items.some(
      (r) => r.docType === "FMC_CHANGE" && r.docNo === "FMC-6",
    ),
  );
  const pages = (await get("ui/navigation")).paths;
  assert.ok(pages.includes("/finance/setup"));
  assert.ok(!pages.includes("/finance"));
});
test("a person without the right has no page", async () => {
  await home("kiran.j", "LVR-A", 403);
  const get = await login("kiran.j");
  assert.ok(!(await get("ui/navigation")).paths.includes("/finance/setup"));
  await get("bud/compare?module=fin", "GET", undefined, 403);
});
