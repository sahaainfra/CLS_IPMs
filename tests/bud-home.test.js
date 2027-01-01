import assert from "node:assert/strict";
import test from "node:test";
import { login, startAt } from "./helpers/catchup.js";
import {
  value,
  rowToItem,
  marginWord,
} from "../src/client/modules/bud/home/homeConfig.js";
startAt("2027-01-02T06:00:00Z");
test("Budget dashboard uses approved costs and keeps pending revisions separate", async () => {
  const get = await login("sravani.t"),
    maker = await login("kavitha.n"),
    site = await login("kiran.j"),
    pm = await login("ramesh.p");
  const home = async (id, who = get) => who("bud/home?projectId=" + id);
  for (const [code, values, pct] of [
    ["all", [276120, 208300, 27950, 3], 11.94],
    ["LVR-A", [174640, 131400, 18040, 1], 12.19],
    ["NH44-B", [101480, 76900, 9910, 2], 11.52],
  ]) {
    const h = await home(code);
    assert.deepEqual(
      h.tiles.map((t) => (t.key === "waiting" ? t.value : t.value / 1e6)),
      values,
    );
    assert.equal(h.pct, pct);
    assert.equal(marginWord(h.warning), "Above target");
    assert.ok(h.cash.length && h.standard);
  }
  assert.equal(marginWord(true), "Below target");
  assert.equal(value("gst", 174640000000), "₹174.64 Cr");
  const launch = (await get("ui/launchpad")).modules.find(
    (m) => m.module === "bud",
  );
  assert.equal(launch.open, 5);
  assert.ok(
    (await get("ui/home/needs-you")).items.some(
      (r) => r.docType === "BUD_CHANGE",
    ),
  );
  const all = await home("all"),
    revision = all.work.find((r) => r.reference === "BUD-0011");
  assert.deepEqual(
    all.chips.map((r) => r.count),
    // The orders placed before the ERP are committed, so no line says that
    // costs come later.
    [6, 3, 2, 0],
  );
  assert.equal(rowToItem(revision).step, 2);
  assert.equal(revision.protocol.waitingWith.role, "PD");
  assert.deepEqual(
    (await home("LVR-A")).chart.totals.map((n) => n / 1e9),
    [46.8, 14.6, 24.3, 9.7, 19.4, 3.4, 9.4, 3.8],
  );
  assert.equal((await home("all", pm)).stats.length, 1);
  await pm("bud/home?projectId=NH44-B", "GET", undefined, 403);
  for (const path of [
    "home",
    "budgets",
    "changes",
    "cost-alerts",
    "budgets/BUD-0007/margin",
  ])
    await site("bud/" + path, "GET", undefined, 403);
  for (const path of [
    "budgets",
    "changes",
    "cost-alerts",
    "allocations",
    "departments",
    "check-config",
  ])
    assert.ok((await get("bud/" + path)).rows);
  const path = "bud/budgets/BUD-0009",
    projectId = "NH44-B";
  const current = await get(path);
  assert.equal((await get(path + "/margin")).contingency, 1040000000);
  await maker("bud/generate", "POST", { projectId }, 409);
  await maker(
    path + "/amend",
    "POST",
    { projectId, version: 0, reason: "Reprice costs" },
    409,
  );
  await site(
    path + "/amend",
    "POST",
    { projectId, reason: "Reprice costs" },
    403,
  );
  await maker(
    "bud/changes",
    "POST",
    { projectId, kind: "TRANSFER", amountPaise: -2000 },
    422,
  );
  const pending = (await get("bud/changes")).rows.find(
    (x) => x.reference === "BCR-0006",
  );
  await maker(
    path + "/amend",
    "POST",
    { projectId, reasonType: "RE_ESTIMATE", reason: "Pending change" },
    409,
  );
  const mapped = await get("bud/budgets/BUD-0012");
  for (const { protocol } of [pending, mapped])
    await get("workflow/tasks/" + protocol.taskId + "/act", "POST", {
      action: "reject",
      comment: "Revise the budget instead",
    });
  const d = await maker(path + "/amend", "POST", {
    reasonType: "RE_ESTIMATE",
    projectId,
    version: current.version,
    reason: "Reprice costs",
  });
  const id = "bud/budgets/" + d.id;
  assert.deepEqual(
    (await maker(id + "/billing-plan")).rows.map((r) => r.billing_paise),
    (await maker(path + "/billing-plan")).rows.map((r) => r.billing_paise),
  );
  const m = await maker(id + "/margin");
  await maker(id + "/adjust", "POST", {
    projectId,
    reason: "Updated inputs",
    lines: [{ id: m.lines[0].id, ratePaise: 23456 }],
  });
  await maker(id + "/phasing/generate", "POST", {
    projectId,
    profile: "SCURVE",
  });
  const phased = await get(id);
  assert.equal(
    phased.phases.reduce((n, r) => n + r.cost_paise, 0),
    phased.amountPaise,
  );
  await get("bud/documents/" + d.id + "/submit", "POST", { projectId }, 403);
  assert.equal(
    (await maker("bud/documents/" + d.id + "/submit", "POST", { projectId }))
      .status,
    "SUBMITTED",
  );
  const task = (await get(id)).protocol.taskId;
  const action = "workflow/tasks/" + task + "/act";
  await get(action, "POST", {
    action: "return",
    comment: "Check the updated rate",
  });
  assert.equal((await maker(id)).state, "RETURNED");
  assert.ok((await home(projectId,maker)).notices.some(n=>n.text.includes("Check the updated rate")));
  assert.ok(!(await home(projectId)).notices.some(n=>n.text.includes("Check the updated rate")));
  await maker(
    id + "/adjust",
    "POST",
    {
      projectId,
      reason: "Locked",
      lines: [{ id: m.lines[0].id, ratePaise: 24321 }],
    },
    409,
  );
  await maker(id + "/reopen", "POST", { projectId });
  await maker(id + "/adjust", "POST", {
    projectId,
    reason: "Rechecked supplier rate",
    lines: [{ id: m.lines[0].id, ratePaise: 24321 }],
  });
  const send = "bud/documents/" + d.id + "/submit";
  await maker(send, "POST", { projectId }, 422);
  await maker(id + "/phasing/generate", "POST", {
    projectId,
    profile: "SCURVE",
  });
  const again = await maker(send, "POST", { projectId });
  assert.equal(again.cycle, 2);
  const updated = await get(id);
  assert.notEqual(updated.amountPaise, phased.amountPaise);
  assert.equal(
    db
      .prepare("SELECT amount FROM wf_instances WHERE id=?")
      .get(again.instanceId).amount,
    updated.amountPaise,
  );
});
import { actor, db, deps } from "./helpers/catchup.js";
import { withUpdates } from "../src/server/modules/updates/index.js";
import { board, closeAct } from "../src/server/modules/updates/close.js";
import { atomic } from "../src/server/modules/updates/store.js";
test("Missing budget inputs block finalisation and notify the superior once", () => {
  let date = "2027-01-04";
  // A project without any committed or actual cost.
  db.exec("DELETE FROM bud_cost_entries");
  const ctx = withUpdates({
    ...deps,
    clock: () => Date.parse(date + "T06:00Z"),
  });
  const pm = actor("ramesh.p");
  const item = () =>
    board(ctx, pm, { projectId: "LVR-A", period: "2026-12" }).rows.find(
      (r) => r.code === "bud.review",
    );
  const pending = item();
  assert.equal(pending.state, "Pending");
  assert.ok(
    pending.checks.lines.includes("Committed and actual cost review missing"),
  );
  assert.throws(
    () =>
      atomic(db, () =>
        closeAct(
          ctx,
          pm,
          {
            reasons: Object.fromEntries(
              pending.checks.lines.map((_, i) => [
                pending.id + ":" + i,
                "Not available",
              ]),
            ),
          },
          pending.id,
          "finalise",
          crypto.randomUUID(),
        ),
      ),
    { status: 422 },
  );
  date = "2027-01-06";
  for (let i = 0; i < 2; i++) {
    const late = item();
    assert.equal(late.state, "Late");
    assert.ok(late.superior);
    assert.equal(
      late.alerts.filter(
        (r) => r.stage === "Superior" && r.recipient === late.superior,
      ).length,
      1,
    );
  }
});
