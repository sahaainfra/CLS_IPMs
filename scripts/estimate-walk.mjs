import assert from "node:assert/strict";
const projectId = "LVR-A",
  q = "?projectId=" + projectId;
export async function prepareTender(login) {
  const make = await login("lakshmi.k");
  const { rows } = await make("est/rate-sources?date=2026-12-22");
  for (const [code, expected] of [
    ["EX-4", 196000],
    ["BP-1-M30", 486000],
  ]) {
    const source = rows.find((r) => r.code === code);
    assert.equal(source.current, expected);
    await make(
      "est/resource-rates/" + source.id,
      { projectId: source.projectId, date: "2026-12-22" },
      { method: "PUT" },
    );
    assert.equal(
      (
        await make(
          "est/resource-rates/lookup?projectId=" +
            source.projectId +
            "&date=2026-12-22&itemId=" +
            code,
        )
      ).ratePaise,
      expected,
    );
  }
  const analyses = "mdm/rate-analyses";
  const original = (await make(analyses + q)).rows.find(
    (r) => r.code === "RA-0231",
  );
  const path = analyses + "/" + original.id;
  const a = await make(path + "/builder" + q);
  const input = { ...a, projectId, unit: a.unitName };
  assert.equal((await make(path + "/recalculate", input)).direct, 583470);
  const { id: analysisId } = await make(path + "/amend", input);
  await make(analyses + "/" + analysisId + "/submit", {
    projectId,
    version: 1,
  });
  const manager = await login("ramesh.p");
  const task = await manager(
    "workflow/protocol?docType=MDM_RATE_ANALYSIS&docId=" + analysisId,
  );
  await manager("workflow/tasks/" + task.taskId + "/act", {
    action: "approve",
    comment: "Checked the plant cost and labour.",
  });
  const engineer = await login("lakshmi.k");
  assert.equal(
    (await engineer(analyses + "/" + analysisId + "/builder" + q)).state,
    "RELEASED",
  );
  const old = (await engineer("est/estimates" + q)).rows.find(
    (r) => r.code === "EST-0012",
  );
  const { id } = await engineer("est/estimates/" + old.id + "/version", {
    projectId,
    type: "Tender",
  });
  const url = "est/estimates/" + id + "/";
  const version = async () =>
    (await engineer("est/estimates" + q + "&id=" + id)).record.version;
  assert.ok(
    (await engineer(url + "reprice", { projectId, version: await version() }))
      .updated > 0,
  );
  const body = {
    projectId,
    version: await version(),
    replace: true,
    rows: ["01", "02", "03", "04", "05"].map((n, i) => ({
      code: "03." + n,
      title: "RCC slab and beam " + n,
      unit: "m³",
      quantity: 1000 * (i + 1),
      rate: 710000,
    })),
  };
  assert.equal(
    (await engineer(url + "boq", { ...body, commit: false })).count,
    5,
  );
  await engineer(url + "boq", { ...body, commit: true });
  const grid = async () =>
    (await engineer(url + "items" + q)).sections.flatMap((s) => s.items);
  const items = (await grid()).map(({ id }) => ({
    id,
    mode: "ANALYSIS",
    analysisId,
    markup: 14000,
  }));
  assert.equal(items.length, 5);
  await engineer(
    url + "items",
    { projectId, version: await version(), items },
    { method: "PUT" },
  );
  const priced = (await grid()).find((i) => i.code === "03.04");
  assert.equal(priced.wbs, "LVR-A.03.004");
  assert.equal(priced.rate, 665156);
  return { engineer, id, analysisId, url, version };
}
export async function estimateWalk(login) {
  const { engineer, id, analysisId, url, version } = await prepareTender(login);
  const review = await engineer(url + "review" + q);
  await engineer(url + "reviews", {
    projectId,
    checks: review.items,
    version: await version(),
    reviewVersion: review.reviewVersion,
    sensitivity: 0,
    assumptions: ["Local supply"],
  });
  await engineer(url + "submit", { projectId, version: await version() });
  const reviewer = await login("anil.m"),
    director = await login("mahesh.r");
  const protocol = "workflow/protocol?docType=EST_ESTIMATE&docId=" + id;
  const returned = await reviewer(protocol);
  await reviewer("workflow/tasks/" + returned.taskId + "/act", {
    action: "return",
    comment: "Confirm the five quantities.",
  });
  await engineer("workflow/instances/" + returned.instanceId + "/resubmit", {});
  for (const person of [reviewer, director]) {
    const task = await person(protocol);
    await person("workflow/tasks/" + task.taskId + "/act", {
      action: "approve",
      comment: "Quantities checked.",
    });
  }
  for (const person of [engineer, reviewer, director]) {
    assert.equal((await person(protocol)).status, "APPROVED");
    assert.ok(
      (await person("proj/projects" + q))[0].wbs.some(
        (x) => x.code === "LVR-A.03.004",
      ),
    );
  }
  for (const [key, filters] of [
    ["priced-boq", { estimateId: id }],
    ["rate-analysis", { analysisId }],
  ]) {
    const r = await engineer(
      "est/reports/" + key + q + "&" + new URLSearchParams(filters),
    );
    assert.ok(r.single);
    for (const ext of ["xlsx", "pdf"]) {
      const signed = await engineer("core/report-signoffs", {
        reportKey: key,
        period: r.from + " – " + r.to,
        projectId,
        fileName: key + "-" + r.to.slice(0, 7) + "-" + projectId + "." + ext,
        rowCount: r.rows.length,
        filters: { ...filters, from: r.from, to: r.to, digest: r.digest },
        docId: r.single.docId,
        docType: r.single.docType,
      });
      assert.ok(signed.approved);
      assert.ok(signed.signOff[1].name);
    }
  }
}
