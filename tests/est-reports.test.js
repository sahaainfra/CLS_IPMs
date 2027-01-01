import test from "node:test";
import assert from "node:assert/strict";
import { login, db, actor, deps } from "./helpers/catchup.js";
import { estimateReport } from "../src/server/modules/est/reports.js";
import { catalog } from "../src/server/modules/est/reportCatalog.js";
import { SIGN_OFF_CHAINS } from "../src/client/platform/print/printStandard.js";
import { inWords } from "../src/shared/rupees.js";
import { todayIST } from "../src/shared/today.js";
const base = "est/reports",
  p = "LVR-A",
  q = "?projectId=" + p;
test("All 20 reports use scoped rows, version and date filters, WBS, material tax and direct cost", async () => {
  const get = await login("lakshmi.k"),
    pm = await login("ramesh.p"),
    deny = await login("kiran.j");
  const menu = await get(base);
  assert.equal(catalog.length, 20);
  assert.equal(new Set(catalog.map((x) => x.group)).size, 6);
  assert.deepEqual(menu.tiles, {
    inProgress: 4,
    unpriced: 29,
    stale: 9,
    waiting: 3,
  });
  assert.ok((await get("ui/navigation")).paths.includes("/est/reports"));
  assert.equal(menu.reports.length, 19);
  const data = {};
  for (const entry of catalog) {
    const path = base + "/" + entry.key;
    await deny(path + q, "GET", undefined, 403);
    if (entry.key === "wage-rates") {
      await get(path + q, "GET", undefined, 403);
      const a = actor("lakshmi.k");
      a.roles.push({ code: "HRMGR", projectId: p });
      const report = estimateReport(deps, a, entry.key, { projectId: p });
      assert.equal(report.rows.length, 2);
      assert.equal(report.totals.quantity, 16782);
      assert.throws(() =>
        estimateReport(deps, a, entry.key, { projectId: "NH44-B" }),
      );
      continue;
    }
    // A take-off sheet stands under the day of its last change: here the day of the seed.
    const report = await get(
      path + (entry.key === "takeoff-bbs" ? "?from=2026-12-01&to=" + todayIST() : ""),
    );
    assert.ok(report.rows.length, entry.key);
    assert.ok(report.columns.length && report.digest && report.totals);
    assert.deepEqual(
      Object.keys(report.rows[0]),
      report.columns.map((c) => c.key),
    );
    data[entry.key] = report;
  }
  for (const k of [
    "priced-boq",
    "cost-abstract",
    "version-comparison",
    "client-comparison",
    "pricing-gaps",
  ])
    assert.equal(data[k].columns[0].label, "WBS code");
  assert.equal(
    data["priced-boq"].rows.find((r) => r.wbs === "LVR-A.03.004").rate,
    6651.56,
  );
  assert.equal(
    data["priced-boq"].totals.amount,
    data["cost-abstract"].totals.selling,
  );
  assert.equal(
    data["client-comparison"].rows.find((r) => r.wbs === "LVR-A.03.004")
      .percent,
    -6.3,
  );
  assert.equal(data["pricing-gaps"].rows.length, 38);
  const ra = data["rate-analysis"];
  assert.equal(ra.record.code, "RA-0231");
  assert.equal(ra.totals.amount, 6768.25);
  assert.equal(ra.rows.find((r) => r.name === "Direct cost").amount, 5834.7);
  assert.equal(data["plant-concrete"].rows[0].rate, 4860);
  assert.equal(data["plant-concrete"].rows[0].quantity, 19012.8);
  assert.equal(data["labour-days"].totals.quantity, 16782);
  assert.equal(data["takeoff-bbs"].totals.bars, 672);
  assert.equal(
    data["rate-library"].rows.find((x) => x.code === "EX-4").rate,
    1840,
  );
  assert.equal(data["rate-impact"].totals.impact, 840);
  const gst = data["material-gst"].rows[0];
  assert.equal(gst.taxable, 838800);
  assert.equal(gst.cgst + gst.sgst + gst.igst, (gst.taxable * gst.gst) / 100);
  assert.equal(gst.total, 989784);
  const bid = data["bid-summary"].rows.find((x) => x.project === p);
  assert.equal(bid.net, 1478500000);
  assert.equal(bid.words, inWords(bid.bid * 100));
  const options = (await get(base + q)).estimates;
  const lvr = options.find((x) => x.code === "EST-0012");
  const file =
    base + "/priced-boq" + q + "&estimateId=" + lvr.id + "&version=3";
  const client = await get(file + "&withWbs=false");
  assert.equal(client.rows.length, 412);
  assert.ok(!JSON.stringify(client.rows).includes("LVR-A.03.004"));
  assert.ok(!client.columns.some((x) => x.key === "wbs"));
  await get(file.replace("version=3", "version=8"), "GET", undefined, 422);
  await get(base + "/bid-summary" + q + "&from=invalid", "GET", undefined, 422);
  await get(base + "/unknown" + q, "GET", undefined, 422);
  await get(base + "?projectId=OTHER", "GET", undefined, 403);
  await get(
    base + "/rate-analysis?projectId=NH44-B&analysisId=" + ra.record.id,
    "GET",
    undefined,
    422,
  );
  assert.equal(
    (await get(base + "/priced-boq" + q + "&from=2020-01-01&to=2020-12-01"))
      .rows.length,
    0,
  );
  await pm(base + "/bid-summary" + q, "GET", undefined, 403);
  assert.ok(
    !(await pm(base + q)).reports.some((r) => r.key === "rate-analysis"),
  );
  assert.ok(!("margin" in (await pm(base + "/estimate-register" + q)).rows[0]));
});
test("Signed reports re-check digest and workflow identity, log once, and use blank draft signatures", async () => {
  const get = await login("lakshmi.k"),
    pm = await login("ramesh.p");
  const chains = await get("core/signoff-chains");
  for (const k of ["estimate", "rates"])
    assert.deepEqual(chains[k].roles, SIGN_OFF_CHAINS[k]);
  for (const key of ["rate-analysis", "priced-boq", "estimate-register"]) {
    const r = await get(base + "/" + key + q);
    const body = {
      reportKey: key,
      period: r.from + " – " + r.to,
      projectId: p,
      fileName: key + "-2026-12-" + p + ".xlsx",
      rowCount: r.rows.length,
      filters: { from: r.from, to: r.to, digest: r.digest },
      docId: r.single?.docId,
      docType: r.single?.docType,
    };
    const post = "core/report-signoffs";
    await get(post, "POST", { ...body, rowCount: 1 + body.rowCount }, 409);
    await get(post, "POST", { ...body, docId: "fake" }, 403);
    const result = await get(post, "POST", body, 200, "test-" + key);
    assert.deepEqual(await get(post, "POST", body, 200, "test-" + key), result);
    assert.equal(result.approved, key === "rate-analysis");
    assert.deepEqual(
      result.signOff.map((x) => x.role),
      ["Generated by", "Approved by", "Authorised by"],
    );
    assert.equal(result.company.name, "CLS Infra");
    if (result.approved) {
      assert.ok(result.signOff.every((s) => s.name));
      await pm(post, "POST", body, 403);
    } else assert.ok(result.signOff.every((s) => !s.name));
    assert.equal(
      db
        .prepare(
          "SELECT COUNT(*) n FROM core_report_signoffs WHERE request_key=?",
        )
        .get("test-" + key).n,
      1,
    );
  }
});
test("Company GST treatment is restricted and applies to new analyses and estimates", async () => {
  const manager = await login("anil.m"),
    get = await login("lakshmi.k");
  const b = { projectId: p, code: "est.gst.treatment", value: "LOAD" };
  await get("est/settings", "PUT", b, 403);
  await manager("est/settings", "PUT", { ...b, value: "wrong" }, 422);
  await manager("est/settings", "PUT", b);
  assert.equal(
    (await get("mdm/rate-analyses/new/builder" + q)).gstTreatment,
    "LOAD",
  );
  const { id } = await get("est/estimates", "POST", {
    projectId: p,
    title: "New project",
    region: "TS",
    due: "2031-01-01",
  });
  assert.equal(
    db.prepare("SELECT gst_treatment FROM est_documents WHERE id=?").get(id)
      .gst_treatment,
    "LOAD",
  );
});
