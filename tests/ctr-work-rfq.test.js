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
  const r = await api(root, "POST", body, 201),
    path = root + "/" + r.id;
  assert.equal((await api(path)).kind, "WORK");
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
  await api(path + "/quotes", "POST", quote, 201);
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
  } finally {
    db.exec("ROLLBACK");
  }
});
