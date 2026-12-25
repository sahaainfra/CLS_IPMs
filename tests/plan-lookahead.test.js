import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor, deps } from "./helpers/catchup.js";
import { store } from "../src/server/modules/updates/store.js";
import { asideIndents } from "./helpers/asideIndents.js";
import { checkMaterial } from "../src/server/modules/plan/field.js";
// The steel that the demo indents took from the budget is free here.
asideIndents(db);
test("Readiness, PPC, task replay and revision release", async () => {
  const api = await login("sravani.t"),
    projectId = "LVR-A",
    url = "?projectId=" + projectId;
  for (const [p, total, ready, done, ppc] of [
    [projectId, 64, 55, 41, 82],
    ["NH44-B", 38, 32, 17, 71],
  ]) {
    const { rows, groups } = await api("plan/lookahead/board?projectId=" + p);
    assert.equal(rows.length, total);
    assert.equal(rows.filter((a) => a.ready).length, ready);
    assert.equal(groups[0].weeks.length, 6);
    const week = (await api("plan/ppc?projectId=" + p + "&weeks=8")).rows[0];
    assert.equal(week.ppc, ppc);
    assert.equal(
      week.crew.reduce((v, c) => v + c.done, 0),
      done,
    );
    assert.equal(
      Object.values(week.misses).reduce((a, b) => a + b),
      week.total - week.done,
    );
  }
  const site = await login("kiran.j");
  const weekly = (await site("plan/weekly" + url)).rows[0];
  const data = {
    projectId,
    id: weekly.id,
    day: "2026-12-18",
    tasks: weekly.lines.slice(0, 3).map(({ id, version }, i) => ({
      id,
      version,
      percent: [100, 60, 0][i],
      reason: "Material",
    })),
  };
  for (let i = 0; i < 2; i++)
    await site("plan/weekly/record", "POST", data, 200, "phone");
  await site("plan/weekly/record", "POST", data, 409);
  const read = async () =>
    (await api("plan/lookahead/board" + url)).rows.find((a) =>
      a.code.endsWith("04.002-TB-S12"),
    );
  assert.match(
    (await read()).constraints[0].gateWord,
    /46.8 MT asked, 22.0 MT left in Rev 0/,
  );
  // The revision raises the rate, not the quantity. The orders placed before the
  // ERP left 22 tonnes, so only a request of 22 tonnes is released by it.
  const stopped = db
      .prepare(
        "SELECT id,gate_detail FROM plan_constraints WHERE json_extract(gate_detail,'$.request.quantityMilli')=46800",
      )
      .get(),
    detail = JSON.parse(stopped.gate_detail),
    whole = { ...detail.request };
  detail.request.quantityMilli = 22000;
  detail.request.amountPaise = 14180010000 + 22 * 6975000;
  db.prepare("UPDATE plan_constraints SET gate_detail=? WHERE id=?").run(
    JSON.stringify(detail),
    stopped.id,
  );
  for (const name of ["mahesh.r", "ravi.s"]) {
    const u = await login(name),
      { protocol } = await u("bud/budgets/BUD-0011");
    await u("workflow/tasks/" + protocol.taskId + "/act", "POST", {
      action: "approve",
      comment: "Reviewed the additional allowance",
    });
  }
  assert.equal((await read()).ready, true);
  const who = actor("sravani.t");
  const all = checkMaterial(
    { deps, actor: who, s: store(deps, who), projectId },
    whole,
  );
  assert.equal(all.state, "STOPPED");
  assert.equal(JSON.parse(all.gate_detail).quantityLeft, 22000);
});
test("Print only the current task count and actual approved weekly sign-off", async () => {
  const a = await login("sravani.t"),
    projectId = "LVR-A",
    row = (await a("plan/weekly?projectId=" + projectId)).rows[0];
  const print = {
    reportKey: "plan-weekly",
    projectId,
    period: "14 Dec 2026",
    filters: { weeklyId: row.id, version: row.version },
    rowCount: row.lines.length,
    docType: "PLAN_WEEKLY",
    docId: row.id,
    fileName: "plan-weekly-2026-12-18-LVR-A.pdf",
  };
  assert.ok((await a("core/report-signoffs", "POST", print)).approved);
  await a("core/report-signoffs", "POST", { ...print, rowCount: 1 }, 409);
  await a("core/report-signoffs", "POST", {
    reportKey: "plan-ppc",
    period: "7 Dec 2026",
    projectId,
    rowCount: 1,
    filters: {},
    fileName: "plan-ppc-2026-12-18-LVR-A.xlsx",
  });
});
