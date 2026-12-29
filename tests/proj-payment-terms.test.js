import test from "node:test";
import assert from "node:assert/strict";
import { login } from "./helpers/catchup.js";
import { demoContract } from "../seeds/demo/proj-setup.js";
import {
  termsOf,
  commercialChecks,
  toClauses,
  absent,
} from "../src/client/modules/proj/contractTerms.js";
test("Terms, sources, validity, releases, minimum deductions and LD", async () => {
  const get = await login("sravani.t"),
    deny = await login("kiran.j");
  for (const [i, id] of ["LVR-A", "NH44-B"].entries()) {
    const path = "proj/projects/" + id;
    const data = await get(path + "/terms"),
      term = (k) => data.items.find((r) => r.title === k);
    assert.equal(
      term("Performance guarantee").amountPaise,
      i ? 2580000000 : 7400000000,
    );
    assert.equal(term("Performance guarantee").source, "Client contract");
    assert.equal(data.gstPaise, i ? 15480000000 : 26640000000);
    assert.equal(
      term("Deductions from bills").value[0].amountPaise,
      i ? 20000000 : 10000000,
    );
    assert.equal(
      term("Defect liability").value[0].endsOn,
      i ? "2031-12-31" : "2028-09-30",
    );
    assert.equal((await get(path + "/dlp")).rows.length, i ? 2 : 3);
    assert.equal(
      term(i ? "Secured advance" : "Security deposit").value,
      absent,
    );
    assert.equal(
      (await get("ctr/bank-guarantees?projectId=" + id)).rows.length,
      i ? 3 : 2, // The performance guarantee and those of the mobilisation advance (ERP-130)
    );
    assert.equal(
      (await get("ctr/securities/exposure?projectId=" + id)).exposurePaise,
      term("Performance guarantee").amountPaise + (i ? 9460000000 : 8140000000),
    );
    assert.equal(
      (await get("ctr/contracts/prefill?projectId=" + id)).packId,
      data.pack.id,
    );
    assert.deepEqual(await get(path + "/terms/check"), data.checks);
    assert.deepEqual(
      data.warnings,
      i ? ["Ends 92 days before completion"] : [],
    );
    if (!i) assert.equal(data.ld.capPaise, 14800000000);
  }
  await deny("proj/projects/LVR-A/terms", "GET", undefined, 403);
  const p = demoContract(1, 18);
  p.terms["Defect liability"][1].Handover = "2026-10-01";
  p.terms["Payment stages"].find((s) => s.item === "05").Weight = "1";
  const terms = termsOf(p, null, "2027-08-16");
  assert.ok(terms.warnings.includes("Ends in 45 days"));
  assert.equal(
    terms.items.find((r) => r.title === "Defect liability").value[1].endsOn,
    "2027-10-01",
  );
  assert.ok(
    commercialChecks(terms).some((r) =>
      r.message.includes("96 %: 4 % missing"),
    ),
  );
  p.terms["Payment stages"] = [];
  assert.ok(
    commercialChecks(termsOf(p)).some((r) => r.message.includes("EPC with no")),
  );
});
test("Signed clauses require a reviewed amendment", async () => {
  const get = await login("sravani.t"),
    path = "proj/projects/LVR-A/terms",
    p = await get(path),
    pack = "proj/baseline-packs/" + p.pack.id;
  const body = {
    version: p.version,
    clauses: toClauses({
      "Points to raise": [
        { item: "Confirm rates", Status: "Raised", Date: "2026-12-18" },
      ],
    }),
  };
  await get(pack, "PATCH", body, 409);
  await get(pack + "/amend", "POST", body, 422);
  const saved = await get(pack + "/amend", "POST", {
    ...body,
    reason: "Confirm updated rates",
  });
  assert.equal(saved.state, "SUBMITTED");
  assert.equal((await get(path)).pack.id, p.pack.id);
  let task = saved.taskId;
  for (const user of ["ramesh.p", "lakshmi.v", "mahesh.r", "ravi.s"]) {
    const approver = await login(user);
    task = (
      await approver("workflow/tasks/" + task + "/act", "POST", {
        action: "approve",
      })
    ).taskId;
  }
  const fresh = await get(path);
  assert.equal(fresh.pack.id, saved.id);
  assert.equal(fresh.terms["Points to raise"][0].item, "Confirm rates");
});
