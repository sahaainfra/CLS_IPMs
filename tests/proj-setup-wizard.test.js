import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
import { demoContract } from "../seeds/demo/proj-setup.js";
import {
  absent,
  amountWords,
  appointed,
  withTax,
  plus,
  period,
  share,
  guaranteeWarning,
  toClauses,
  fromClauses,
  checkTerms,
} from "../src/client/modules/proj/contractTerms.js";
test("LOA, dates, GST, withheld sums and commercial clauses round trip", () => {
  const p = demoContract(1, 18),
    c = p.contract;
  assert.equal(appointed(c), "2025-06-15");
  assert.deepEqual(period(c.start, c.completion), { months: 30, days: 16 });
  const end = plus(c.start, 0, 630),
    d = period(c.start, end);
  assert.equal(plus(c.start, d.months, d.days), end);
  assert.equal(share(c.valuePaise, 1.25), 1075000000);
  assert.equal(plus(c.start, 15.5), "2026-09-30");
  assert.equal(withTax(c), 101480000000);
  assert.equal(amountWords(c.valuePaise), "Rupees eighty-six crore only");
  assert.equal(guaranteeWarning(c), "Ends 92 days before completion");
  assert.match(
    guaranteeWarning({ ...c, guaranteeValidTo: "2028-01-01" }),
    /DLP/,
  );
  assert.deepEqual(fromClauses(toClauses(p.terms)), p.terms);
  assert.equal(p.terms["Secured advance"], absent);
  p.terms["Payment stages"][0].Weight = "24";
  assert.ok(checkTerms(p.terms, p).some((m) => m.includes("96 %")));
});
test("Setup saves a draft, verifies gaps and submits to standard approval", async () => {
  const get = await login("sravani.t"),
    deny = await login("swathi.g");
  for (const path of ["project-options", "award-candidates", "project-prefill"])
    await deny("proj/" + path, "GET", undefined, 403);
  const source = "proj/projects/NH44-B";
  const a = await get(source + "/setup-check");
  // The demo yard in Madhya Pradesh has no geofence yet.
  assert.equal(a.complete, 83);
  assert.ok(a.missing.includes("Performance guarantee ends before completion"));
  assert.equal((await get("proj/projects/LVR-A/setup-check")).complete, 100);
  assert.equal((await get("proj/award-candidates")).length, 0);
  await get("proj/project-prefill?tenderId=bad", "GET", undefined, 404);
  const p = demoContract(1, 18);
  p.basics.code = "BR-NEW";
  const path = "proj/projects/" + p.basics.code;
  await deny("proj/projects", "POST", p, 403);
  await get(
    "proj/projects",
    "POST",
    { ...p, contract: { ...p.contract, retentionPct: 101 } },
    422,
  );
  await get(
    "proj/projects",
    "POST",
    { ...p, contract: { ...p.contract, completion: "2025-01-01" } },
    422,
  );
  const bad = structuredClone(p);
  bad.terms["Payment stages"][0].Weight = "24";
  await get("proj/projects", "POST", bad, 422);
  const r = await get("proj/projects", "POST", p, 200, "new");
  assert.deepEqual(await get("proj/projects", "POST", p, 200, "new"), r);
  const draft = await get(path);
  assert.equal(draft.approval, "DRAFT");
  const ticked = draft.checklists.ACTIVATE;
  await get(
    path,
    "PATCH",
    { version: draft.version, team: {}, submit: true, ticked },
    422,
  );
  await get(
    path,
    "PATCH",
    { version: draft.version, submit: true, ticked: [] },
    422,
  );
  const submit = await get(path, "PATCH", {
    version: draft.version,
    submit: true,
    ticked,
  });
  assert.equal(submit.approval, "SUBMITTED");
  assert.equal((await get(path + "/history"))[0].step, "Project Manager");
});
