import { offset } from "../src/server/modules/updates/store.js";
import test from "node:test";
import assert from "node:assert/strict";
import { db, deps, login } from "./helpers/catchup.js";
import { seedBills } from "../seeds/demo/subBills.js";
const root = "ctr/sub-bills",
  lake = root + "/SRA-0001",
  nh = root + "/SRA-0002";
test("RA certification, invoice checks, holds and commitment consumption", async () => {
  seedBills(deps);
  assert.equal(seedBills(deps), 0);
  const qs = await login("pavan.r"),
    fin = await login("lakshmi.v");
  const first = await qs(lake),
    second = await fin(nh);
  assert.equal(first.figures.net, 27336449);
  assert.equal(second.figures.net, 114420000);
  assert.match(second.hold, /bank change/i);
  assert.equal(second.due, "2027-01-16");
  assert.equal((await qs(root + "?projectId=LVR-A")).rows.length, 1);
  assert.equal(
    (await qs("ctr/client-compare?projectId=LVR-A&format=pdf&view=pages"))
      .faults,
    0,
  );
  assert.equal((await qs(lake + "/print?view=pages")).faults, 0);
  assert.deepEqual(
    first.figures.items.map((x) => [
      x.previousAmount,
      x.amount,
      x.cumulativeAmount,
    ]),
    [
      [994790000, 15748000, 1010538000],
      [587160000, 16737000, 603897000],
    ],
  );
  assert.deepEqual(
    first.figures.rows.map((x) => [x.code, x.amount]),
    [
      ["RETENTION", 1624250],
      ["ADVANCE", 3248500],
      ["MATERIAL", 4698551],
      ["DEBIT", 450000],
      ["CGST", 2923650],
      ["SGST", 2923650],
      ["TDS", 649700],
      ["CESS", 324850],
    ],
  );
  assert.equal(first.figures.rows[1].left, 49524500);
  assert.equal(second.figures.rows[1].left, 24321000);
  assert.equal(first.protocol.waitingWith.role, "ACCMGR");
  assert.equal(
    first.protocol.steps.find((x) => x.role === "SACC").state,
    "SKIPPED",
  );
  assert.equal((await fin(nh + "/print?view=pages")).faults, 0);
  await fin(nh + "/payment-check", "GET", undefined, 409);
  await qs(nh, "GET", undefined, 403);
  const denied = await login("naresh.p");
  for (const u of [
    root + "?projectId=LVR-A",
    "ctr/client-compare?projectId=LVR-A",
    lake,
  ])
    await denied(u, "GET", undefined, 403);
  assert.ok((await qs("ctr/client-compare?projectId=LVR-A")).rows.length);
  await qs("ctr/budget-comparison?projectId=LVR-A");
  const protocol = (id) => "workflow/protocol?docType=CTR_SUB_BILL&docId=" + id;
  const act = async (user, id, body = {}, status = 200) => {
    const p = await user(protocol(id));
    return user(
      "workflow/tasks/" + p.taskId + "/act",
      "POST",
      { action: "approve", comment: "Checked", ...body },
      status,
    );
  };
  assert.equal(
    db
      .prepare(
        "SELECT sum(amount_paise) n FROM bud_cost_entries WHERE kind='ACTUAL' AND doc_no='SRA-0002'",
      )
      .get().n,
    118020000,
  );
  await act(fin, first.id);
  const approved = await qs(lake);
  assert.equal(
    db
      .prepare(
        "SELECT sum(amount_paise) n FROM bud_cost_entries WHERE doc_no='SRA-0001' AND kind='ACTUAL' AND cost_code='MAT-OTH'",
      )
      .get().n,
    -4271410,
  );
  assert.equal(approved.state, "APPROVED");
  assert.equal(approved.msme, offset(approved.approved, 45));
  assert.equal(approved.due, offset(approved.approved, 30));
  assert.equal(
    db
      .prepare(
        "SELECT sum(amount_paise) n FROM bud_cost_entries WHERE kind='ACTUAL' AND consumes IS NOT NULL AND doc_no='SRA-0001'",
      )
      .get().n,
    32485000,
  );
  assert.equal((await fin(lake + "/payment-check")).amountPaise, 27336449);
  await qs(lake, "PATCH", {}, 409);
  assert.equal((await qs("ctr/ready-to-bill?projectId=LVR-A")).rows.length, 0);
  const { workOrderId } = first;
  const m = first.figures.chosen[1];
  db.prepare(
    `INSERT INTO ctr_measurements(id,company_id,project_id,created_at,created_by,updated_at,updated_by,reference,work_order_id,measured_to,checked_on,state,location,signed_at,signed_by,review_json)
 SELECT 'test-m',company_id,project_id,created_at,created_by,updated_at,updated_by,'JMS-8001',work_order_id,measured_to,checked_on,'APPROVED',location,signed_at,signed_by,review_json FROM ctr_measurements WHERE id=?`,
  ).run(m.measurementId);
  db.prepare(
    `INSERT INTO ctr_measurement_lines(id,company_id,project_id,created_at,created_by,updated_at,updated_by,measurement_id,work_order_item_id,description,activity_id,location,quantity_milli,amount_paise,rate_paise,part_bp,unit)
 SELECT 'test-line',company_id,project_id,created_at,created_by,updated_at,updated_by,'test-m',work_order_item_id,description,activity_id,location,10000,rate_paise*10,rate_paise,10000,unit FROM ctr_measurement_lines WHERE id=?`,
  ).run(m.id);
  const input = {
    workOrderId,
    lineIds: ["test-line"],
    kind: "RA",
    invoice: { taxable: 420000, cgst: 37800, sgst: 37800 },
  };
  const preview = (extra = {}, status = 200) =>
    qs(root + "/preview", "POST", { ...input, ...extra }, status);
  await preview({ lineIds: [] }, 422);
  await preview({ lineIds: [m.id] }, 422);
  await preview({ tds: 400 }, 422);
  await preview({ otherPaise: 5 }, 422);
  await denied(root, "POST", input, 403);
  const set = (sql, ...v) => db.prepare(sql).run(...v);
  set("UPDATE ctr_measurements SET signed_at=NULL WHERE id='test-m'");
  await preview({}, 422);
  set("UPDATE ctr_measurements SET signed_at=created_at WHERE id='test-m'");
  const se = await login("kiran.j"),
    qc = await login("deepa.s"),
    pm = await login("ramesh.p");
  const issue = await se(
    "qa/ncrs",
    "POST",
    {
      projectId: "LVR-A",
      itemId: m.itemId,
      reference: "SRA-NCR",
      location: m.location,
      defect: "Rework",
      severity: "Minor",
    },
    201,
  );
  await preview({}, 422);
  for (const status of ["RECTIFIED", "CLOSED"])
    await qc("qa/ncrs/" + issue.id, "POST", {
      projectId: "LVR-A",
      status,
      reinspectionPassed: true,
      reason: "Repaired",
    });
  const original = await preview();
  assert.equal(original.gross, 420000);
  assert.equal(original.items[0].previousAmount, 603897000);
  assert.equal(
    original.rows.some((x) => ["MATERIAL", "DEBIT"].includes(x.code)),
    false,
  );
  const setting = (key, value) =>
    set(
      `INSERT INTO ctr_options(id,company_id,project_id,key,value,reason,created_at,created_by,updated_at,updated_by) VALUES (?,'CLS','LVR-A',?,?,'Testing','2026-12-01','qs','2026-12-01','qs') ON CONFLICT(id) DO UPDATE SET value=excluded.value`,
      key,
      key,
      JSON.stringify(value),
    );
  set(
    "UPDATE proj_payment_parts SET basis='BOQ item rate' WHERE project_id='LVR-A'",
  );
  for (const mode of ["WARN", "BLOCK", "OFF"]) {
    setting("ctr.back_to_back", mode);
    const row = (await preview()).items[0];
    assert.equal(row.blocked, mode === "BLOCK");
    assert.equal(row.word, mode === "OFF" ? "Off" : "Paid ahead of the client");
  }
  const firm = db
    .prepare(
      "SELECT f.* FROM ctr_subcontractors f JOIN ctr_work_orders o ON o.subcontractor_id=f.id WHERE o.id=?",
    )
    .get(workOrderId);
  const change = (fields) =>
    set("UPDATE ctr_subcontractors SET " + fields + " WHERE id=?", firm.id);
  change("gst_state='Andhra Pradesh'");
  assert.equal((await preview()).split.igst, 75600);
  change("gst_status='NOT_REGISTERED'");
  assert.equal((await preview()).gst, 0);
  setting("ctr.tax.unregistered_rcm", 1);
  assert.equal((await preview()).rcm, 75600);
  change("gst_status='REGISTERED',gst_state='Telangana',pan_status='NOT_SEEN'");
  await preview({}, 422);
  setting("ctr.tax.tds_no_pan", 2000);
  assert.equal(
    (await preview()).rows.find((x) => x.code === "TDS").rateBp,
    2000,
  );
  change(
    "pan_status='SEEN',lower_tds_bp=50,lower_tds_no='LDC',lower_tds_from='2026-01-01',lower_tds_to='2027-12-31',lower_tds_limit_paise=900000000",
  );
  assert.equal((await preview()).rows.find((x) => x.code === "TDS").rateBp, 50);
  set(
    "UPDATE ctr_work_orders SET advance_paid_paise=advance_recovered_paise+3248500+25,security_bp=100 WHERE id=?",
    workOrderId,
  );
  assert.equal(
    (await preview()).rows.find((x) => x.code === "ADVANCE").amount,
    25,
  );
  const draft = await qs(root, "POST", input, 201),
    url = root + "/" + draft.id;
  await qs(root, "POST", input, 409);
  set(`INSERT INTO ctr_debit_notes(id,company_id,project_id,created_at,created_by,updated_at,updated_by,reference,work_order_id,kind,day,words,amount_paise,state,answer)
 SELECT 'rework',company_id,project_id,created_at,created_by,updated_at,updated_by,'SDN-8800',work_order_id,'REPAIR',day,'NCR rework',5000,'APPROVED','ACKNOWLEDGED' FROM ctr_debit_notes WHERE reference='SDN-0002'`);
  assert.equal((await qs(url)).updated, true);
  const submit = async () => qs(url + "/submit", "POST", {});
  const steps = async () => {
    await submit();
    await act(se, draft.id);
    await act(pm, draft.id);
  };
  await steps();
  await act(fin, draft.id, {}, 422);
  await act(fin, draft.id, {
    action: "return",
    comment: "Provide the invoice",
  });
  const back = await qs(url);
  assert.equal(back.state, "DRAFT");
  const updated = await qs(url, "PATCH", {
    ...input,
    version: back.version,
    invoice: {
      ...input.invoice,
      number: "TEST-01",
      date: "2026-12-18",
      cgst: 40000,
    },
    otherPaise: 500000,
    reason: "Recovery requested",
  });
  assert.ok(updated.figures.carry > 0);
  assert.equal(updated.figures.net, 0);
  await steps();
  await act(fin, draft.id, {}, 422);
  await act(fin, draft.id, {
    acceptDifference: true,
    comment: "Reviewed tax difference",
  });
  const done = await qs(url);
  assert.equal(done.protocol.cycle, 2);
  assert.equal(done.figures.acceptance.reason, "Reviewed tax difference");
  assert.equal(
    done.figures.rows.filter((x) => x.source === "SDN-8800").length,
    1,
  );
  assert.equal(
    db.prepare("SELECT bill_id FROM ctr_debit_notes WHERE id='rework'").get()
      .bill_id,
    draft.id,
  );
});
