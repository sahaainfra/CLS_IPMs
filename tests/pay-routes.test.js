import { advance } from "./helpers/auth.js";
import test from "node:test";
import assert from "node:assert/strict";
import { db, login } from "./helpers/catchup.js";
import { pages } from "../src/shared/payPages.js";
const root = "pay/pages/";
test("each payroll list, record, create, edit and submit checks scope, rights and retry", async () => {
  const send = await login("swathi.g"),
    denied = await login("kiran.j"),
    pm = await login("ramesh.p");
  for (const [k, def] of Object.entries(pages)) {
    const path = root + k;
    await denied(path, "GET", undefined, 403);
    await pm(path + "?projectId=NH44-B", "GET", undefined, 403);
    const result = await send(path);
    assert.deepEqual(
      [...new Set(result.rows.map((x) => x.project_id))],
      ["LVR-A", "NH44-B"],
    );
    const r = result.rows[0];
    assert.ok(r.details && r.doc_no && r.title);
    const read = path + "/" + r.id;
    assert.deepEqual(await send(read), r);
    await denied(read, "GET", undefined, 403);
    if (def.view) continue;
    const b = {
      projectId: r.project_id,
      title: r.title,
      effectiveOn: r.effective_on,
      details: r.details,
    };
    for (const [url, method] of [
      [path, "POST"],
      [read, "PUT"],
      [read + "/submit", "POST"],
    ])
      await denied(url, method, b, 403);
    await send(path, "POST", { ...b, details: {} }, 422);
    const key = crypto.randomUUID(),
      draft = await send(path, "POST", b, 200, key);
    assert.equal((await send(path, "POST", b, 200, key)).id, draft.id);
    const edit = path + "/" + draft.id;
    if (k === "statutory") {
      await send(edit + "/submit", "POST", { version: draft.version }, 422);
      b.details.rateMilli = Number(process.env.TEST_RATE_MILLI || 1);
    }
    const changed = await send(edit, "PUT", {
      ...b,
      version: draft.version,
      title: "Revised",
    });
    await send(edit, "PUT", { ...b, version: draft.version }, 409);
    if (k === "posting") {
      await send(edit + "/submit", "POST", { version: changed.version }, 422);
      continue;
    }
    if (k === "wage-runs") {
      assert.equal(changed.amount_paise, 1092500);
      await send(
        path,
        "POST",
        { ...b, details: { ...r.details, paidDaysMilli: 16000 } },
        422,
      );
    }
    if (k === "contractor-wages")
      await send(
        path,
        "POST",
        {
          ...b,
          details: { ...r.details, amountPaise: r.details.claimedPaise + 1 },
        },
        422,
      );
    if (k === "compliance")
      await send(
        path,
        "POST",
        { ...b, details: { ...r.details, receipt: null } },
        422,
      );
    const sub = await send(edit + "/submit", "POST", {
      version: changed.version,
    });
    assert.equal(sub.status, "SUBMITTED");
    assert.ok(sub.taskId);
    await send(edit, "PUT", { ...b, version: changed.version }, 409);
  }
});
for (const [kind, register] of [
  ["runs", "register"],
  ["wage-runs", "wage-register"],
])
  test(
    kind + " approval and payment each queue once and update the register",
    async () => {
      advance(16 * 60 * 1000);
      const send = await login("swathi.g"),
        hr = await login("suresh.k"),
        dir = await login("ravi.s");
      const r = (await send(root + kind)).rows.find((r) => r.state === "DRAFT");
      const p = await send(root + kind + "/" + r.id + "/submit", "POST", {
        version: r.version,
      });
      const approve = (who, x, key) =>
        who(
          "workflow/tasks/" + x.taskId + "/act",
          "POST",
          { action: "approve" },
          200,
          key,
        );
      const q = await approve(hr, p),
        key = crypto.randomUUID();
      assert.equal((await approve(dir, q, key)).status, "APPROVED");
      await approve(dir, q, key);
      assert.equal(
        (await send(root + register + "/" + r.id)).state,
        "APPROVED",
      );
      assert.deepEqual(
        db
          .prepare("SELECT amount_paise FROM core_posting_queue WHERE doc_id=?")
          .all(r.id)
          .map((x) => x.amount_paise),
        [r.amount_paise],
      );

      const url = root + "posting";
      const body = {
        projectId: r.project_id,
        title: "Pay approved run",
        effectiveOn: r.effective_on,
        details: {
          source: r.doc_no,
          method: "Bank transfer",
          paymentReference: r.doc_no + "-PAY",
          amountPaise: 1,
        },
      };
      await send(url, "POST", { ...body, projectId: "NH44-B" }, 422);
      const source = (await send(url)).sources.find(
        (x) => x.doc_no === r.doc_no,
      );
      assert.equal(source.amount_paise, r.amount_paise);
      const request = await send(url, "POST", body);
      assert.equal(request.amount_paise, r.amount_paise);
      assert.equal(request.source_id, r.id);
      await send(url, "POST", body, 409);
      const sub = await send(url + "/" + request.id + "/submit", "POST", {
        version: request.version,
      });
      const final = await approve(hr, sub);
      const replayKey = crypto.randomUUID();
      await approve(dir, final, replayKey);
      await approve(dir, final, replayKey);
      await send(url, "POST", body, 409);
      assert.deepEqual(
        db
          .prepare(
            "SELECT amount_paise FROM core_posting_queue WHERE doc_id=? AND event_name='pay.payment.approved'",
          )
          .all(request.id)
          .map((x) => x.amount_paise),
        [r.amount_paise],
      );
    },
  );
test("My Payslips requires an employee link and never reveals another employee's record", async () => {
  advance(16 * 60 * 1000);
  const mine = await login("swathi.g"),
    other = await login("suresh.k"),
    unlinked = await login("kiran.j"),
    url = "pay/my-payslips";
  const { rows } = await mine(url);
  assert.deepEqual(rows.map((x) => x.project).sort(), ["LVR-A", "NH44-B"]);
  const r = rows[0];
  assert.equal(r.grossPaise - r.deductionsPaise, r.netPaise);
  assert.deepEqual(await mine(url + "/" + r.id), r);
  await other(url + "/" + r.id, "GET", undefined, 403);
  await unlinked(url, "GET", undefined, 403);
  assert.equal((await other(url)).rows.length, 0);
});
test("own letterhead downloads are logged, respect language settings and reject another employee", async () => {
  advance(16 * 60 * 1000);
  const me = await login("swathi.g"),
    other = await login("suresh.k");
  const { rows, languages, months } = await me("pay/my-payslips");
  assert.equal(months.length, 1);
  assert.equal(months[0].netPaise, 8500000);
  assert.deepEqual(languages, ["en", "hi", "te"]);
  const url = "pay/my-payslips/" + rows[0].id + "/pdf?lang=";
  await other(url + "en", "GET", undefined, 403);
  await me(
    "core/report-signoffs",
    "POST",
    { reportKey: "pay-payslip", projectId: rows[0].project },
    403,
  );
  for (const lang of languages) {
    const bytes = await me(url + lang);
    assert.equal(bytes.toString("ascii", 0, 4), "%PDF");
  }
  assert.equal(
    db
      .prepare(
        "SELECT count(*) n FROM core_report_signoffs WHERE report_key='pay-payslip' AND generated_by='CLS:swathi.g'",
      )
      .get().n,
    3,
  );
  const log = JSON.parse(
    db
      .prepare(
        "SELECT result_json FROM core_report_signoffs WHERE report_key='pay-payslip'",
      )
      .get().result_json,
  );
  assert.deepEqual(
    log.signOff.slice(1).map((x) => x.name),
    ["Suresh K", "Ravi S"],
  );
  db.exec(
    "UPDATE core_feature_flags SET enabled=0 WHERE flag='ff.pay.pack59' AND scope='company'",
  );
  assert.deepEqual((await me("pay/my-payslips")).languages, ["en", "hi"]);
  await me(url + "te", "GET", undefined, 422);
});
