import assert from "node:assert/strict";
import { demoContract } from "../seeds/demo/proj-setup.js";
import { demoParts } from "../seeds/demo/proj-billing.js";
import { sitePhoto } from "../seeds/demo/site-photo.js";
import { checkSchedule } from "../src/client/modules/proj/billingBasis.js";
import { toClauses } from "../src/client/modules/proj/contractTerms.js";
export async function projectWalk(login) {
  const users = new Map();
  const as = (who) => {
    if (!users.has(who)) users.set(who, login(who));
    return users.get(who);
  };
  const get = await as("sravani.t"),
    projectId = "NH44-C",
    q = "?projectId=" + projectId,
    path = "proj/projects/" + projectId;
  const pm = "venkat.s",
    fin = "lakshmi.v",
    pd = "mahesh.r",
    dir = "ravi.s",
    hr = "suresh.k",
    commercial = "anil.m",
    est = "lakshmi.k";
  async function approve(id, people) {
    for (const who of people) {
      assert.ok(id, "No approval pending for " + who);
      const result = await (
        await as(who)
      )("workflow/tasks/" + id + "/act", {
        action: "approve",
        comment: "Verified supporting details",
      });
      id = result.taskId;
    }
    assert.ok(!id, "Approval incomplete");
  }
  const p = demoContract(1, 18);
  p.basics.code = projectId;
  p.basics.name = "NH-44 Bridge extension";
  p.milestones = p.milestones
    .filter((r) => !r.code.startsWith("F-"))
    .slice(0, 6)
    .map(({ actual, ...r }) => r);
  const review = await get("proj/setup-check", p);
  assert.ok(
    review.missing.includes("Performance guarantee ends before completion"),
  );
  await get("proj/projects", p);
  const draft = await get(path);
  console.log(
    "PASS EPC wizard without tender, six milestones, guarantee warning",
  );
  const activation = await get(
    path,
    { version: draft.version, submit: true, ticked: draft.checklists.ACTIVATE },
    { method: "PATCH" },
  );
  await approve(activation.taskId, [pm, fin, pd, dir]);
  assert.equal((await get(path)).approval, "APPROVED");
  console.log("PASS project activation with PM, Finance, PD and Director");
  for (const [who, role] of [
    [est, "EST"],
    [commercial, "COMMGR"],
  ]) {
    const request = await (
      await as(fin)
    )("iam/requisitions", {
      projectId,
      subjectId: "CLS:" + who,
      role,
      kind: "role",
      reason: "Prepare bridge estimate",
    });
    await approve(request.taskId, [hr, pd]);
    await (
      await as("it.admin")
    )("iam/requisitions/" + request.id + "/fulfil", {
      checked: true,
      evidence: request.id,
      done: "Project access granted",
    });
  }
  console.log("PASS assign estimation and commercial roles via IT");
  const engineer = await as(est);
  const { id } = await engineer("est/estimates", {
    projectId,
    title: "Bridge works",
    region: "AP",
    due: "2027-01-31",
    basisDay: "2026-12-01",
    overhead: 0,
    escalation: 0,
    contingency: 0,
    reason: "Contract rates include overheads",
  });
  const record = async () =>
    (await engineer("est/estimates" + q + "&id=" + id)).record;
  for (const [code, title, quantity, rate] of [
    ["01.01", "Mobilisation", 1000000, 10000000],
    ["02.01", "Earthworks", 1000000, 20000000],
    ["03.02", "Bridge piles", 2000000, 28000000],
  ]) {
    await engineer("est/import", {
      projectId,
      id,
      version: (await record()).version,
      action: "add",
      rows: [{ code, title, unit: "m", quantity, rate }],
    });
  }
  const pre = await engineer("est/review" + q + "&id=" + id);
  await engineer("est/review", {
    id,
    projectId,
    version: (await record()).version,
    checks: pre.items,
    reviewVersion: 0,
    sensitivity: 0,
    assumptions: [],
  });
  await engineer("est/submit", {
    projectId,
    id,
    version: (await record()).version,
  });
  async function protocol(user, type, docId, people) {
    const task = await user(
      "workflow/protocol?docType=" + type + "&docId=" + docId,
    );
    await approve(task.taskId, people);
  }
  await protocol(engineer, "EST_ESTIMATE", id, [commercial, pd]);
  assert.equal((await record()).selling_paise, 86000000000);
  const versionId = (
    await engineer("proj/versions/import-from-estimate", {
      projectId,
      estimateId: id,
      commit: true,
    })
  ).id;
  console.log("PASS approved estimate imported as contract BOQ");
  await get(path + "/wbs/from-boq", { versionId });
  assert.deepEqual(
    (await engineer("proj/versions/" + versionId + "/unmapped")).rows,
    [],
  );
  const codes = (await get("proj/reports/wbs-with-codes" + q)).rows.map(
    (r) => r.wbs,
  );
  assert.ok(
    codes.includes(projectId + ".03") && codes.includes(projectId + ".03.002"),
  );
  async function freeze(user, url, type, recordId, people) {
    const page = "proj/" + url;
    const r = (await user(page + q + "&id=" + recordId)).rows[0];
    await user(page, {
      action: "submit",
      projectId,
      id: recordId,
      version: r.version,
    });
    await protocol(user, type, recordId, people);
  }
  await freeze(engineer, "versions", "PROJ_VERSION", versionId, [pm, pd]);
  console.log(
    "PASS WBS hierarchy, zero unmapped lines and frozen contract BOQ",
  );
  const parts = demoParts(true);
  for (const s of parts[0].stages)
    s.wbs = (s.wbs || []).map((k) => k.replace("NH44-B", projectId));
  assert.deepEqual(checkSchedule(parts, 86000000000).errors, []);
  const pack = await get("proj/baseline-packs", { projectId, versionId });
  await freeze(get, "baseline-pack", "PROJ_PACK", pack.id, [pm, fin, pd, dir]);
  const terms = () => get(path + "/terms");
  const change = await get(
    path + "/payment-stages",
    {
      parts,
      version: (await terms()).version,
      reason: "Adopt stage-wise bridge schedule",
    },
    { method: "PUT" },
  );
  await approve(change.taskId, [pm, fin, pd, dir]);
  const stages = (await get(path + "/payment-stages")).parts[0].stages;
  const piles = stages.find((r) => r.code === "01-P-P1");
  assert.equal(piles.amountPaise, 1548000000);
  console.log(
    "PASS commercial baseline and bridge schedule with balanced stage totals",
  );
  async function photo(entityId, name, baseline = false) {
    const target = {
      entityType: baseline ? "proj_baseline_packs" : "proj_milestones",
      entityId,
      projectId,
    };
    const data = new FormData();
    data.append(
      "facts",
      JSON.stringify({
        ...target,
        purpose: baseline ? "OTHER" : "MILESTONE",
        lat: 15830000,
        lng: 78050000,
        accuracy_m: 5,
        taken_at: new Date().toISOString(),
      }),
    );
    data.append(
      "file",
      new Blob([await sitePhoto()], { type: "image/jpeg" }),
      name + ".jpg",
    );
    const { id: fileId } = await get("core/files", data);
    await get("core/record-files", {
      ...target,
      fileId,
      kind: baseline ? "CLAUSE_PHOTO" : "MILESTONE",
    });
  }
  await photo(pack.id, "Baseline", true);
  assert.equal(
    (
      await get(
        "core/record-files?entityType=proj_baseline_packs&entityId=" + pack.id,
      )
    ).length,
    1,
  );
  console.log("PASS baseline evidence attached through the file protocol");
  const proof = await get("proj/payment-stages/" + piles.id + "/proof", {});
  await photo(proof.id, "Piles-P1");
  const patch = (m, actual) =>
    get(
      "proj/milestones/" + m.id,
      {
        version: m.version,
        actual,
        note: "Photo and site inspection verified",
      },
      { method: "PATCH" },
    );
  await patch(proof, "2026-10-20");
  assert.equal((await get(path + "/billing-basis")).achievedPaise, 1548000000);
  console.log("PASS P1 piles photo and ₹1,54,80,000.00 achieved");
  const milestone = async (code) =>
    (await get(path + "/milestones")).rows.find((r) => r.code === code);
  const m = await milestone("M-04");
  await photo(m.id, "Piling");
  await patch(m, "2026-10-20");
  const achieved = await milestone(m.code);
  assert.deepEqual(
    [achieved.lateDays, achieved.toWithholdPaise],
    [20, 860000000],
  );
  console.log(
    "PASS M-04 photo, 20 days late and 1% withholding of ₹86,00,000.00",
  );
  const micro = path + "/milestones/micro";
  const rows = (await get(micro, { preview: true })).rows.map((r, i) => ({
    ...r,
    name: "Site progress " + (i + 1),
  }));
  await get(micro, { rows });
  const first = await milestone(rows[0].code);
  await patch(first, "2026-12-18");
  assert.equal((await get(path + "/milestones")).micro.kept, 1);
  console.log("PASS fortnight list with one commitment kept");
  const report = (k) => get("proj/reports/" + k + q);
  const left = async () =>
    (await report("completion-time-and-extensions")).rows.at(-1).daysLeft;
  const before = await left();
  const eot = await get(path + "/eot", {
    newCompletion: "2028-03-31",
    cause: "Design",
    reason: "EOT: Additional foundation drawings",
  });
  assert.equal(await left(), before);
  await approve(eot.taskId, [pm, pd]);
  assert.equal(await left(), before + 91);
  console.log("PASS EOT adds 91 days only after approval");
  const t = await terms();
  const points = t.terms["Points to raise"];
  const point = points.find((r) => r.Status !== "Answered");
  point.Status = "Answered";
  point.Answer = "Confirmed in the revised design";
  const amended = await get("proj/baseline-packs/" + t.pack.id + "/amend", {
    version: t.version,
    reason: "Client confirmation",
    clauses: toClauses({ "Points to raise": points }),
  });
  await approve(amended.taskId, [pm, fin, pd, dir]);
  assert.ok(
    (await report("points-to-raise")).rows.some(
      (r) => r.answer === point.Answer,
    ),
  );
  assert.ok((await get(path + "/money")).securities);
  console.log("PASS answered point and securities");
  for (const key of [
    "guarantees-and-expiry",
    "dlp-register",
    "project-data-sheet",
    "boq-with-wbs-codes",
  ]) {
    const d = await report(key);
    assert.ok(d.rows.length);
    for (const format of ["xlsx", "pdf"]) {
      const period = d.asOf.slice(0, 7);
      const signed = await get("core/report-signoffs", {
        projectId,
        period,
        filters: { digest: d.digest },
        reportKey: key,
        fileName: [key, period, projectId].join("-") + "." + format,
        rowCount: d.rows.length,
        ...d.single,
      });
      assert.equal(signed.signOff.length, 3);
    }
    console.log("PASS report data and signed download log", key);
  }
  const budget = await get("bud/generate", { projectId });
  assert.equal(budget.amountPaise, 86000000000);
  await get("bud/budgets/" + budget.id + "/phasing/generate", {
    profile: "SCURVE",
    projectId,
  });
  assert.equal(
    (await get("bud/budgets/" + budget.id + "/margin")).costPaise,
    86000000000,
  );
  console.log(
    "PASS new budget generated from approved contract BOQ and phased",
  );
  const existing = await get("proj/reports/wbs-with-codes?projectId=NH44-B");
  assert.ok(existing.rows.some((r) => r.wbs === "NH44-B.03.002"));
}
