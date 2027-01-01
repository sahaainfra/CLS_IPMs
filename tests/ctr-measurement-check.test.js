import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { db, login, actor, deps } from "./helpers/catchup.js";
import { messages } from "./helpers/auth.js";
import { seedDashboard } from "../seeds/demo/ctrDashboard.js";
import { sample } from "../src/server/modules/ctr/jmsReview.js";
import { files } from "../src/server/modules/core/files/service.js";
import { withCtr } from "../src/server/modules/ctr/index.js";
const url = "ctr/measurements/JMS-0003",
  id = "NH44-B",
  order = "?workOrderId=WOP-0002",
  ready = "ctr/ready-to-bill" + order,
  abs = "ctr/measurement-abstract" + order + "&upTo=2026-12-18";
test("random sample, minimum and mandatory high value", () => {
  const rows = Array.from({ length: 20 }, (_, id) => ({ id, amount_paise: 0 }));
  assert.equal(sample(rows, 1000, 20000000).length, 2);
  assert.equal(sample(rows, 0, 20000000).length, 1);
  rows[0].amount_paise = 20000000;
  assert.ok(sample(rows, 1000, 20000000).includes(0));
});
const photo = (n) =>
  files(withCtr(deps)).generatedSitePhoto(
    actor("venkat.s"),
    {
      projectId: id,
      name: "check-" + n + ".png",
      takenAt: new Date(Date.now() - 60000).toISOString(),
      lat: 15830000,
      lng: 78050000,
    },
    readFileSync("seeds/demo/service-after.png"),
    randomUUID(),
  ).id;
test("QS and blind PM, return, approval, abstract, daily differences and NCR gates", async () => {
  seedDashboard(deps);
  assert.equal(seedDashboard(deps), 0);
  const qs = await login("mounika.s"),
    pm = await login("venkat.s"),
    se = await login("gopal.k"),
    qc = await login("deepa.s");
  const otherProject = await login("pavan.r"),
    otherSite = await login("kiran.j");
  for (const u of [abs, ready, "ctr/ncr-holds" + order]) {
    await otherProject(u, "GET", undefined, 403);
    await qc(u, "GET", undefined, 403);
  }
  await otherSite("qa/ncrs?projectId=" + id, "GET", undefined, 403);
  // The Quantity Surveyor reads the register (ERP-107) and raises nothing.
  await qs("qa/ncrs?projectId=" + id);
  await qs("qa/ncrs", "POST", { projectId: id }, 403);
  const data = await qs(abs);
  assert.deepEqual(
    data.rows.map((x) => [x.measured, x.billed, x.balance, x.done]),
    [
      [2002000, 2002000, 378000, 84.12],
      [118000, 118000, 42000, 73.75],
      [2404000, 2404000, 456000, 84.06],
    ],
  );
  assert.equal(data.rows[0].word, "Close to budget");
  assert.equal(data.rows[0].usage, 9517);
  assert.equal((await qs(ready)).rows.length, 0);
  db.prepare(
    `INSERT INTO bill_client_lines(id,company_id,project_id,bill_id,kind,amount_paise,created_at,created_by,updated_at,updated_by,boq_line_id,certified_milli)
    SELECT 'client-jms',company_id,project_id,id,'RA',amount_paise,created_at,created_by,updated_at,updated_by,?,2391600 FROM bill_client_bills WHERE project_id='NH44-B' LIMIT 1`,
  ).run(data.rows[2].boqId);
  const certified = await qs(abs);
  assert.equal(certified.rows[2].difference, 12400);
  assert.equal(certified.rows[0].client, null);
  assert.equal(
    certified.reconciliation.find((r) => r.unit === "m³").word,
    "Differs",
  );
  await qs("ctr/budget-comparison?projectId=NH44-B");
  const pages = await qs(abs + "&format=pdf&view=pages");
  assert.equal(pages.faults, 0);
  await se(url + "/send-for-signature", "POST", {});
  const m = await se(url + "/sign", "POST", {
    code: messages.at(-1).code,
    lat: 15.83,
    lng: 78.05,
  });
  const protocol = "workflow/protocol?docType=CTR_JMS&docId=" + m.id;
  const before = m.lines.map((l) => ({
    id: l.id,
    quantityMilli: l.quantity_milli,
  }));
  before[0].returned = true;
  before[0].reason = "Repeat this pile";
  const returned = await qs(url + "/check", "POST", {
    action: "return",
    lines: before,
  });
  assert.equal(returned.state, "NOT_AGREED");
  const fixed = await se(url, "PATCH", {
    version: returned.version,
    revision: m.order_revision,
    book: m.book_no,
    from: m.measured_from,
    to: m.measured_to,
    location: m.location,
    drawing: m.drawing,
    drawingRevision: m.drawing_revision,
    lines: m.lines.map((l) => ({
      itemId: l.work_order_item_id,
      activityId: l.activity_id,
      rows: l.working.rows,
    })),
  });
  await se(url + "/send-for-signature", "POST", {});
  await se(url + "/sign", "POST", {
    code: messages.at(-1).code,
    lat: 15.83,
    lng: 78.05,
  });
  const lines = fixed.lines.map((l) => ({
    id: l.id,
    quantityMilli: l.quantity_milli,
  }));
  await se(url + "/check", "POST", { lines }, 403);
  db.prepare(
    `INSERT INTO site_daily_measures(id,company_id,project_id,created_at,created_by,updated_at,updated_by,day,activity_id,location,boq_line_id,wbs_code,unit,quantity_milli,done_by,subcontractor_id,work_order_item_id,owner_id,proof_note,state)
 SELECT 'jms-day',l.company_id,l.project_id,l.created_at,l.created_by,l.updated_at,l.updated_by,?,l.activity_id,l.location,l.boq_line_id,l.wbs_code,l.unit,2010,'SUBCONTRACTOR',o.subcontractor_id,l.work_order_item_id,l.created_by,'Photo verified','SUBMITTED'
 FROM ctr_measurement_lines l JOIN ctr_work_orders o ON o.id=? WHERE l.id=?`,
  ).run(m.measured_from, m.work_order_id, fixed.lines[0].id);
  assert.equal((await qs(url + "/daily-match"))[0].status, "Differs");
  await qs(url + "/check", "POST", { lines }, 422);
  lines[0].quantityMilli = 95000;
  await qs(url + "/check", "POST", { lines }, 422);
  lines[0].reason = "Exclude 1 m overlap";
  const checked = await qs(url + "/check", "POST", { lines });
  assert.equal(checked.state, "CHECKED");
  assert.equal(messages.at(-1).lines[0].diff, -1000);
  const blind = await pm(url);
  assert.equal(blind.blind, true);
  assert.equal(blind.lines.length, 2);
  assert.equal(blind.lines[0].quantity_milli, undefined);
  await pm(url + "/print", "GET", undefined, 403);
  assert.ok(
    (await pm(url + "/daily-match")).every((l) => l.diff === undefined),
  );
  const act = async (status) =>
    pm(
      "workflow/tasks/" + (await pm(protocol)).taskId + "/act",
      "POST",
      { action: "approve", comment: "Site verified" },
      status,
    );
  await act(422);
  const run = async (qty) =>
    pm(url + "/test-check", "POST", {
      lines: lines.map((l, n) => ({
        ...l,
        quantityMilli: n ? 31000 : qty,
        fileId: photo(n),
      })),
    });
  assert.equal((await run(98000)).state, "TO_CHECK");
  assert.equal((await qs(protocol)).waitingWith.role, "QS");
  await qs(url + "/check", "POST", { lines });
  await run(95000);
  await act(200);
  assert.equal((await qs(url)).state, "APPROVED");
  await se(url, "PATCH", {}, 409);
  // Pile P8-3 has an NCR that waits for its closure: it holds the lines of its pier.
  assert.deepEqual(
    (await qs("ctr/ncr-holds" + order)).rows.map((r) => [r.reference, r.holds[0].reference]),
    [["JMS-0003", "NCR-0022"], ["JMS-0003", "NCR-0022"]],
  );
  db.prepare("UPDATE qa_ncrs SET status='CLOSED' WHERE reference='NCR-0022'").run();
  assert.equal((await qs(ready)).rows.length, 2);
  const page = await qs(ready + "&limit=1");
  assert.equal(page.total, 2);
  assert.equal(page.rows.length, 1);
  assert.notEqual((await qs(ready + "&offset=1")).rows[0].id, page.rows[0].id);
  const correction = {
    projectId: id,
    workOrderId: m.work_order_id,
    revision: m.order_revision,
    book: m.book_no,
    from: m.measured_from,
    to: m.measured_to,
    location: m.location,
    drawing: m.drawing,
    drawingRevision: m.drawing_revision,
    lines: [
      {
        itemId: fixed.lines[0].work_order_item_id,
        activityId: fixed.lines[0].activity_id,
        correctionOf: fixed.lines[0].id,
        rows: [fixed.lines[0].working.rows[0]],
      },
    ],
  };
  await se("ctr/measurements", "POST", correction, 422);
  correction.lines[0].reason = "Duplicate pile mark";
  const credit = await se("ctr/measurements", "POST", correction, 201);
  assert.equal(credit.lines[0].correction_of, fixed.lines[0].id);
  assert.equal((await qs(url)).lines[0].quantity_milli, 95000);
  // Simulate a signed entry from ERP-068 without a workflow.
  db.prepare(
    "UPDATE ctr_measurements SET state='TO_CHECK',signed_at=?,signed_by=? WHERE id=?",
  ).run(m.signed_at, m.signed_by, credit.id);
  const legacy = "ctr/measurements/" + credit.id;
  assert.equal((await se(legacy)).canSubmitReview, true);
  await se(legacy + "/sign", "POST", { submitForReview: true });
  assert.equal((await qs(legacy)).step, "QS");
  await se(legacy + "/sign", "POST", { submitForReview: true }, 409);
  const item = (await se("qa/ncrs/draft?projectId=" + id)).works.find(
    (x) => x.id === m.lines[0].work_order_item_id,
  );
  const issue = {
    projectId: id,
    originKind: "OTHER",
    kind: "WORKMANSHIP",
    workOrderItemId: item.id,
    location: m.location,
    severity: "MAJOR",
    defect: "Inspection failed",
  };
  const raise = async (b) => se("qa/ncrs", "POST", b, 201);
  // Its steps are in tests/qa-ncr.test.js. Here counts what each state does to the lines.
  const change = (n, status, ratePaise = null) =>
    db
      .prepare("UPDATE qa_ncrs SET status=?,reduced_rate_paise=? WHERE id=?")
      .run(status, ratePaise, n.id);
  // A draft bill that took a part of the line before the NCR cannot be sent after it.
  db.prepare("UPDATE ctr_bills SET state='DRAFT' WHERE work_order_id=?").run(
    m.work_order_id,
  );
  const billed = db
    .prepare("SELECT * FROM ctr_bill_lines WHERE work_order_item_id=?")
    .get(item.id);
  db.prepare(
    "UPDATE ctr_bill_lines SET measurement_id=?,quantity_milli=10 WHERE id=?",
  ).run(m.id, billed.id);
  const n = await raise(issue);
  assert.throws(
    () =>
      db
        .prepare("UPDATE ctr_bills SET state='SUBMITTED' WHERE work_order_id=?")
        .run(m.work_order_id),
    /not ready to bill/,
  );
  db.prepare(
    "UPDATE ctr_bill_lines SET measurement_id=?,quantity_milli=? WHERE id=?",
  ).run(billed.measurement_id, billed.quantity_milli, billed.id);
  assert.equal((await qs(ready)).rows.length, 1);
  assert.throws(
    () =>
      db
        .prepare(
          "UPDATE ctr_bill_lines SET measurement_id=?,quantity_milli=10 WHERE work_order_item_id=?",
        )
        .run(m.id, item.id),
    /not ready to bill/,
  );
  assert.equal(
    (await qs("ctr/ncr-holds" + order)).rows[0].holds[0].severity,
    "MAJOR",
  );
  change(n, "RECTIFIED");
  assert.equal((await qs(ready)).rows.length, 1);
  change(n, "CLOSURE_REVIEW");
  assert.equal((await qs(ready)).rows.length, 1);
  change(n, "CLOSED");
  assert.equal((await qs(ready)).rows.length, 2);
  const n2 = await raise({
    ...issue,
    workOrderItemId: undefined,
    activityId: m.lines[0].activity_id,
    subcontractorId: db
      .prepare("SELECT subcontractor_id id FROM ctr_work_orders WHERE id=?")
      .get(m.work_order_id).id,
  });
  change(n2, "CONCESSION_REVIEW");
  assert.ok((await qs(ready)).rows.length < 2);
  change(n2, "CONCESSION_APPROVED", 100);
  assert.equal((await qs(ready)).rows[0].rate, 100);
  // ERP-103: approved work whose hold point is open waits for its RFI. The point stands
  // at the place of one approved line; the site name in front of the place does not hide it.
  const now = await qs(ready),
    line = db.prepare("SELECT * FROM ctr_measurement_lines WHERE id=?").get(now.rows[0].id),
    point = db.prepare("SELECT * FROM qa_planned_points WHERE project_id=? AND title='Pile cap P8 shuttering'").get(id),
    key = line.location.toLowerCase().replace(/[\s,;·]+/g, " ").trim(),
    hold = (state) =>
      db.prepare("UPDATE qa_planned_points SET wbs_code=?,location_key=?,activity_id=?,state=? WHERE id=?").run(line.wbs_code, key, line.activity_id, state, point.id);
  assert.deepEqual(now.waiting, []);
  hold("PLANNED");
  const held = await qs(ready);
  assert.ok(!held.rows.some((r) => r.id === line.id));
  assert.equal(held.total, now.total - held.waiting.length);
  assert.deepEqual(
    held.waiting.filter((r) => r.id === line.id).map((r) => [r.word, r.reason, r.rfi]),
    [["Waiting for RFI", "Pile cap P8 shuttering", null]],
  );
  hold("DONE");
  assert.equal((await qs(ready)).rows.length, now.rows.length);
});
