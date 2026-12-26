import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
const projectId = "LVR-A";
test("work RFQs check project, trade, registration, quotes and the RFQ lifecycle", async () => {
  const api = await login("sunil.t"),
    root = "proc/rfqs";
  const { boq, firms } = await api(
    root + "/start?projectId=" + projectId + "&kind=WORK",
  );
  const rows = boq.filter((r) => r.wbsCode.startsWith("LVR-A.06.003"));
  assert.equal(rows.length, 3);
  const ids = firms
    .filter((f) => f.trades.includes("Electrical"))
    .map((f) => f.id);
  assert.equal(ids.length, 3);
  const body = {
    kind: "WORK",
    projectId,
    trade: "Electrical",
    scope: "Internal wiring",
    closesOn: "2027-10-10",
    lines: rows.map((row) => ({
      boqLineId: row.id,
      budgetLineId: row.budgets[0]?.id,
    })),
    subcontractorIds: ids,
  };
  await api(root, "POST", { ...body, subcontractorIds: ["unknown"] }, 422);
  await api(root, "POST", { ...body, trade: "Earthwork" }, 422);
  await (
    await login("naresh.p")
  )(root, "POST", body, 403);
  const key = crypto.randomUUID();
  const r = await api(root, "POST", body, 201, key),
    path = root + "/" + r.id;
  assert.equal((await api(path)).kind, "WORK");
  assert.equal((await api(root, "POST", body, 201, key)).id, r.id);
  await api(root, "POST", { ...body, scope: "changed" }, 409, key);
  assert.ok((await api(root + "?kind=WORK")).rows.some((x) => x.id === r.id));
  assert.equal((await api(path + "/send", "POST", {})).state, "SENT");
  const quote = {
    subcontractorId: ids[0],
    gstRegistered: true,
    mobilisationDays: 10,
    manpower: 25,
    validTo: "2027-12-15",
    lines: [{ lineId: r.lines[0].id, ratePaise: 65000 }],
  };
  await api(
    path + "/quotes",
    "POST",
    { ...quote, subcontractorId: "unknown" },
    422,
  );
  await api(path + "/quotes", "POST", { ...quote, validTo: "2020-01-01" }, 422);
  await api(path + "/quotes", "POST", quote, 201);
  await api(path + "/close", "POST", {}, 409);
  await api(
    path + "/quotes",
    "POST",
    {
      ...quote,
      subcontractorId: ids[2],
      lines: r.lines.map((l) => ({ lineId: l.id, ratePaise: 68000 })),
    },
    201,
  );
  assert.equal((await api(path + "/close", "POST", {})).state, "CLOSED");
  const c = await api(path + "/comparison", "POST", {}, 201);
  assert.equal(c.lines[1].offers[0].rank, null);
  assert.equal(c.lines[0].offers[0].rank, 1);
  assert.equal(c.chosenId, ids[2]);
  assert.equal(c.needsReason, false);
  assert.equal(c.vendors[0].totalPaise, null);
  await api(
    "proc/comparisons/" + c.id,
    "PATCH",
    { version: c.version, subcontractorId: ids[0] },
    422,
  );
});
test("approved budgets, client margin, registration hold, choice and signed comparison PDF", async () => {
  const api = await login("sunil.t"),
    finance = await login("lakshmi.v"),
    root = "proc/comparisons/";
  const result = await api("proc/comparisons?kind=WORK");
  assert.ok(result.rows.some((x) => x.reference === "CS-0023"));
  const c = await api(root + "CS-0023");
  assert.equal(c.marginPct, 16.32);
  assert.equal(c.marginPaise, 94800000);
  assert.deepEqual(
    c.lines.map((l) => l.clientRatePaise),
    [79000, 115000, 530000],
  );
  assert.deepEqual(
    c.lines.map((l) => l.budgetRatePaise),
    [70000, 105000, 483333],
  );
  assert.equal(c.gates[0].words, "Within budget");
  assert.equal(c.gates[0].usagePct, 93.46);
  assert.match(c.blocked, /SCR-0005 with Lakshmi V/);
  const path = root + c.id;
  await api(path + "/submit", "POST", {}, 409);
  const next = { version: c.version, subcontractorId: c.vendors[2].id };
  await api(path, "PATCH", next, 422);
  const chosen = await api(path, "PATCH", {
    ...next,
    reason: "Greater site capacity",
  });
  assert.equal(chosen.gates[0].words, "Over budget: blocked");
  await api(path + "/submit", "POST", {}, 409);
  await api(path, "PATCH", {
    version: chosen.version,
    subcontractorId: c.chosenId,
  });
  const approved = await finance(root + "CS-0024");
  assert.equal(approved.state, "APPROVED");
  assert.equal(approved.amountPaise, 828000000);
  assert.equal(approved.clientPaise, null);
  const noCost = await (await login("naveen.k"))(path, "GET", undefined, 403);
  assert.equal(noCost, undefined);
  for (const [read, id] of [
    [api, c.id],
    [finance, approved.id],
  ]) {
    const pdf = await read(root + id + "/pdf");
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  }
  await finance("bud/check", "POST", { ...c.gates[0].query, projectId });
  await api("ctr/subcontractors?projectId=" + projectId);
});

import { db, actor } from "./helpers/catchup.js";
import { workflow } from "../src/server/platform/workflow/service.js";
import { chains, applies } from "../src/server/platform/workflow/chains.js";
import { chainContext } from "../src/server/modules/ctr/service.js";
import { store } from "../src/server/modules/updates/store.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
import {
  oneComparison,
  chooseVendors,
  submitComparison,
} from "../src/server/modules/proc/comparisons.js";
test("a loss on one BOQ item requires Director review even if the whole package has a margin", () => {
  const a = actor("sunil.t"),
    deps = withCtr({
      db,
      config: { mode: "test" },
      clock: () => Date.parse("2026-12-18T06:00Z"),
    }),
    s = store(deps, a);
  const steps = (amount, belowCost = false) => {
    const context = {
      amount,
      makerRole: "PROCIC",
      ...chainContext(s, projectId, "CTR_WORK_CS", {
        amountPaise: amount,
        belowCost,
      }),
    };
    return chains.CTR_WORK_CS.filter((x) => applies(x, context)).map(
      (x) => x.code,
    );
  };
  assert.deepEqual(steps(249999999), ["COMMGR", "PROCMGR", "PM", "FIN"]);
  assert.deepEqual(steps(250000000), ["COMMGR", "PROCMGR", "PM", "FIN", "PD"]);
  assert.ok(steps(5000000000).includes("DIR"));
  db.exec("BEGIN");
  try {
    const id = "CS-0023",
      original = oneComparison(deps, a, id);
    db.prepare("UPDATE proj_boq_items SET rate_paise=68000 WHERE id=?").run(
      original.lines[0].boqLineId,
    );
    const next = chooseVendors(deps, a, id, {
      version: original.version,
      subcontractorId: original.vendors[1].id,
      reason: "Can staff all floors",
    });
    assert.ok(next.lines[0].negative);
    assert.ok(next.marginPaise > 0);
    const sent = submitComparison(deps, a, id, "work-test-negative");
    assert.equal(sent.state, "SUBMITTED");
    const ctx = JSON.parse(
      s.one(
        "SELECT context FROM wf_instances WHERE doc_id=? AND doc_type='CTR_WORK_CS'",
        sent.id,
      ).context,
    );
    assert.ok(
      applies(
        chains.CTR_WORK_CS.find((r) => r.code === "DIR"),
        ctx,
      ),
    );
    const flow = workflow(deps),
      reviewer = actor("anil.m");
    const task = flow.protocol(reviewer, {
      docType: "CTR_WORK_CS",
      docId: sent.id,
    }).taskId;
    flow.transition(
      reviewer,
      task,
      "act",
      { action: "return", comment: "Check the higher rate" },
      "work-return",
    );
    const returned = oneComparison(deps, a, sent.id);
    assert.equal(returned.state, "RETURNED");
    assert.ok(returned.protocol.history.some((h) => h.action === "return"));
    const again = submitComparison(deps, a, sent.id, "work-resubmit");
    assert.equal(again.state, "SUBMITTED");
    assert.ok(again.protocol.waitingWith.names.includes("Anil M"));
    assert.equal(again.protocol.cycle, 2);
  } finally {
    db.exec("ROLLBACK");
  }
});

test("work records, PDFs and list pages respect project grants, commercial access and the work flag", async () => {
  const sunil = await login("sunil.t"),
    site = await login("kiran.j"),
    other = await login("anand.k");
  const paths = [
    "proc/rfqs?kind=WORK&projectId=LVR-A",
    "proc/rfqs/start?kind=WORK&projectId=LVR-A",
    "proc/rfqs/RFQ-0036",
    "proc/comparisons?kind=WORK&projectId=LVR-A",
    "proc/comparisons/CS-0023",
    "proc/comparisons/CS-0023/pdf",
  ];
  for (const read of [site, other])
    for (const p of paths) await read(p, "GET", undefined, 403);
  const menu = await sunil("ui/navigation");
  assert.ok(
    menu.groups
      .find((g) => g.title === "Subcontracts")
      .pages.some((p) => p.path === "/ctr/work-rfqs"),
  );
  assert.ok(!(await site("ui/navigation")).paths.includes("/ctr/work-rfqs"));
  const page = await sunil(paths[0] + "&size=1&page=1");
  assert.equal(page.rows.length, 1);
  assert.equal(page.rows[0].projectId, "LVR-A");
  assert.ok(page.page.total >= 1);
  await sunil(paths[0] + "&size=101", "GET", undefined, 422);
  assert.ok((await sunil("proc/rfqs")).workEnabled);
  assert.ok((await sunil("proc/comparisons")).workEnabled);
  assert.equal(
    (await sunil("proc/comparisons")).rows.some(
      (c) => c.reference === "CS-0023",
    ),
    false,
  );
  db.exec("BEGIN");
  try {
    db.exec(
      "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.ctr.p1705'",
    );
    for (const p of paths) await sunil(p, "GET", undefined, 404);
    assert.ok(!(await sunil("ui/navigation")).paths.includes("/ctr/work-rfqs"));
    assert.equal((await sunil("proc/rfqs")).workEnabled, false);
    assert.equal((await sunil("proc/comparisons")).workEnabled, false);
  } finally {
    db.exec("ROLLBACK");
  }
});

test("the chosen firm and its quote must remain eligible, and submission follows the budget in force without reserving it", () => {
  const a = actor("sunil.t"),
    deps = withCtr({
      db,
      config: { mode: "test" },
      clock: () => Date.parse("2026-12-18T06:00Z"),
    });
  const read = () => oneComparison(deps, a, "CS-0023");
  const block = (words) => {
    const c = read();
    assert.match(c.blocked, words);
    assert.throws(() => submitComparison(deps, a, c.id, "held-work"), {
      status: 409,
    });
  };
  db.exec("BEGIN");
  try {
    const c = read(),
      v = c.vendors[1];
    assert.throws(
      () =>
        chooseVendors(deps, actor("rajesh.b"), c.id, {
          version: c.version,
          subcontractorId: v.id,
          reason: "Team available now",
        }),
      { status: 403 },
    );
    chooseVendors(deps, a, c.id, {
      version: c.version,
      subcontractorId: v.id,
      reason: "Team available now",
    });
    assert.throws(
      () =>
        chooseVendors(deps, a, c.id, {
          version: c.version,
          subcontractorId: c.chosenId,
        }),
      { status: 409 },
    );
    db.prepare("UPDATE proc_quotes SET valid_to='2026-12-17' WHERE id=?").run(
      v.quote.id,
    );
    block(/Quotation expired/);
    db.prepare("UPDATE proc_quotes SET valid_to='2026-12-31' WHERE id=?").run(
      v.quote.id,
    );
    db.prepare(
      "UPDATE ctr_subcontractors SET categories=json_set(categories,'$.validTo','2026-12-17') WHERE id=?",
    ).run(v.id);
    block(/Registration expired/);
    db.prepare(
      "UPDATE ctr_subcontractors SET categories=json_set(categories,'$.validTo','2027-12-17') WHERE id=?",
    ).run(v.id);
    const id = c.lines[0].budgetLineId;
    db.prepare("UPDATE bud_lines SET amount_paise=100 WHERE id=?").run(id);
    block(/Waiting for a revision/);
    assert.match(read().gates[0].waiting.reference, /BUD-0011/);
    db.exec(
      "UPDATE bud_documents SET state='APPROVED' WHERE reference='BUD-0011'",
    );
    assert.match(read().gates[0].revision, /BUD-0011/);
    assert.equal(read().blocked, "");
    db.exec(
      "UPDATE bud_lines SET deleted_at='2026-12-18' WHERE wbs_code='LVR-A.06.003'",
    );
    block(/Not in the approved budget/);
  } finally {
    db.exec("ROLLBACK");
  }
});
