import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { db, deps, login, actor } from "./helpers/catchup.js";
import { advance, clock, messages } from "./helpers/auth.js";
import { seedMaterial } from "../seeds/demo/subMaterial.js";
import { files } from "../src/server/modules/core/files/service.js";
import { recoveryRate } from "../src/server/modules/ctr/materialLedger.js";
const one = (q, ...args) => db.prepare(q).get(...args);
const photo = (purpose, who = "naresh.p") => ({
  purpose,
  fileId: files({ ...deps, clock }).generatedSitePhoto(
    actor(who),
    { projectId: "LVR-A", name: "photo.png", purpose },
    readFileSync(new URL("../seeds/demo/challan.png", import.meta.url)),
    crypto.randomUUID(),
  ).id,
});
const root = "ctr/material-recons",
  order = "ctr/work-orders/WOP-0001/material-",
  period = "?from=2026-12-01&to=2026-12-17";
test("Free issue bases", () => {
  assert.equal(
    recoveryRate({ basis: "FIXED", fixed_rate_paise: 7878 }, 1000),
    7878,
  );
  assert.equal(
    recoveryRate({ basis: "ISSUE_RATE_PLUS_PCT", markup_bp: 1100 }, 1000),
    1110,
  );
  assert.equal(recoveryRate({ basis: "ISSUE_RATE" }, 1000), 1000);
});
test("Live Stores material, proof, reservations and approvals", async () => {
  advance(Date.parse("2026-12-18T06:30:00Z") - clock());
  const d = { ...deps, clock };
  seedMaterial(d);
  assert.equal(seedMaterial(d), 0);
  const qs = await login("pavan.r"),
    sk = await login("naresh.p"),
    pm = await login("ramesh.p"),
    se = await login("kiran.j"),
    other = await login("gopal.k");
  const list = await qs(root + "?projectId=LVR-A"),
    o = list.orders.find((x) => x.reference === "WOP-0001");
  assert.ok(list.total >= 1);
  assert.equal((await qs(root + "?projectId=LVR-A&offset=50")).rows.length, 0);
  await qs(root + "?projectId=LVR-A&offset=-1", "GET", undefined, 422);
  const doc = await qs(root + "/SMR-0001");
  assert.equal(doc.state, "APPROVED");
  const protocol = await qs(
    "workflow/protocol?docType=CTR_MAT_RECON&docId=" + doc.id,
  );
  assert.equal(protocol.steps.filter((x) => x.state === "SKIPPED").length, 1);
  const data = await qs(order + "account" + period),
    steel = data.rows.find((r) => r.unit === "MT"),
    concrete = data.rows.find((r) => r.unit === "m³");
  assert.deepEqual(
    [
      steel.issued,
      steel.work,
      steel.allowance,
      steel.allowed,
      steel.excess,
      steel.recovery,
      steel.scrap,
    ],
    [26800, 25400, 762, 26162, 638, 4698551, 640],
  );
  assert.deepEqual(
    [concrete.issued, concrete.work, concrete.saving, concrete.recovery],
    [404200, 398500, 2270, 0],
  );
  assert.ok(!data.noDues.clear);
  // A correction of 2 MT takes away work and its allowance.
  db.exec("SAVEPOINT correction");
  try {
    const source = (wbs) =>
      one(
        "SELECT l.*,m.location place FROM ctr_measurement_lines l JOIN ctr_measurements m ON m.id=l.measurement_id WHERE m.work_order_id=? AND l.wbs_code=? AND m.checked_on IS NOT NULL ORDER BY l.quantity_milli DESC",
        data.workOrderId,
        wbs,
      );
    const correct = (id, wbs, quantity, day, state) => {
      const l = source(wbs);
      const row = "'CLS','LVR-A',?,?,'CLS:kiran.j','CLS:kiran.j'";
      db.prepare(
        `INSERT INTO ctr_measurements(id,company_id,project_id,created_at,updated_at,created_by,updated_by,work_order_id,reference,location,measured_from,measured_to,checked_on,state) VALUES (?,${row},?,?,?,?,?,?,?)`,
      ).run(
        id,
        day,
        day,
        data.workOrderId,
        "JMS-" + id,
        l.place,
        day,
        day,
        day,
        state,
      );
      db.prepare(
        `INSERT INTO ctr_measurement_lines(id,company_id,project_id,created_at,updated_at,created_by,updated_by,measurement_id,work_order_item_id,wbs_code,unit,quantity_milli,working,location,correction_of) VALUES (?,${row},?,?,?,?,?,?,?,?)`,
      ).run(
        id + "-1",
        day,
        day,
        id,
        l.work_order_item_id,
        wbs,
        l.unit,
        quantity,
        l.working,
        l.location,
        l.id,
      );
    };
    const figures = async (q = period) =>
      (await qs(order + "account" + q)).rows;
    const steelOf = (rows) => {
      const r = rows.find((x) => x.unit === "MT");
      return [r.issued, r.work, r.allowance, r.allowed, r.excess];
    };
    correct("cut", steel.wbs, 2000, "2026-12-16", "TO_CHECK");
    assert.deepEqual(steelOf(await figures()), [26800, 25400, 762, 26162, 638]);
    db.prepare(
      "UPDATE ctr_measurements SET state='APPROVED' WHERE id='cut'",
    ).run();
    assert.deepEqual(
      steelOf(await figures()),
      [26800, 23400, 702, 24102, 2698],
    );
    // The approved account keeps what was signed.
    const kept = (await qs(root + "/SMR-0001")).rows.find(
      (r) => r.unit === "MT",
    );
    assert.deepEqual([kept.work, kept.excess], [25400, 638]);
    // A correction is no new pour: the plant's deliveries stay.
    correct("pour", concrete.wbs, 1000, "2026-12-15", "APPROVED");
    const poured = (await figures()).find((r) => r.unit === "m³");
    assert.deepEqual(
      [poured.issued, poured.work, poured.tickets.length],
      [concrete.issued, concrete.work - 1000, concrete.tickets.length],
    );
    // In a later period of its own it takes away there, and brings no delivery.
    const later = (await figures("?from=2026-12-15&to=2026-12-15")).find(
      (r) => r.unit === "m³",
    );
    assert.deepEqual([later.work, later.tickets.length], [-1000, 0]);
  } finally {
    db.exec("ROLLBACK TO correction; RELEASE correction");
  }
  assert.equal((await qs(order + "issues" + period)).rows.length, 2);
  const docs = await qs("inv/issues/ISS-0002/documents");
  assert.equal(docs.rows.filter((x) => x.kind === "PHOTO").length, 2);
  assert.equal(
    docs.rows.find((x) => x.kind === "CONFIRMATION").by,
    "Srinivas B",
  );
  await other(order + "account", "GET", undefined, 403);
  await other("inv/issues/ISS-0002/documents", "GET", undefined, 403);
  await other(root + "/SMR-0001", "GET", undefined, 403);
  await se(root, "POST", { workOrderId: o.id }, 403);
  assert.ok((await qs("inv/issues/ISS-0002/print?format=pdf")).length > 500);
  assert.ok((await qs(root + "/SMR-0001/print?format=pdf")).length > 500);
  const book = await qs(root + "/SMR-0001/print?format=xlsx");
  assert.equal(book.subarray(0, 4).toString("hex"), "504b0304");
  assert.ok(book.length > 500);
  await other(root + "/SMR-0001/print?format=xlsx", "GET", undefined, 403);
  const create = {
    workOrderId: o.id,
    from: "2026-12-18",
    to: "2026-12-18",
    itemIds: [steel.itemId],
  };
  await sk(root, "POST", { ...create, from: "2026-12-01" }, 409);
  const payload = {
    kind: "SUBCON",
    storeId: one(
      "SELECT store_id FROM inv_issue_slips WHERE reference='ISS-0001'",
    ).store_id,
    workOrderId: o.id,
    subcontractorId: o.partnerId,
    issuedTo: { name: "Srinivas B", mobile: "9000003150" },
    photos: [photo("HANDOVER")],
    lines: [
      {
        requisitionLineId: one(
          "SELECT requisition_line_id id FROM inv_reservations WHERE item_id=? AND quantity_milli>0",
          steel.itemId,
        ).id,
        itemId: steel.itemId,
        quantityMilli: 2000,
        wbsCode: steel.wbs,
      },
    ],
  };
  const issue = await sk("inv/issues", "POST", payload, 201);
  const act = async (user, type, id) => {
    const t = await user("workflow/protocol?docType=" + type + "&docId=" + id);
    await user("workflow/tasks/" + t.taskId + "/act", "POST", {
      action: "approve",
      comment: "Checked the material",
    });
  };
  const finance = await login("lakshmi.v");
  const bill = await qs("ctr/sub-bills/SRA-0001");
  const billProof = await qs("ctr/sub-bills/SRA-0001/sources/" + doc.id);
  assert.deepEqual(billProof.slips.map((x) => x.reference).sort(), [
    "ISS-0001",
    "ISS-0002",
  ]);
  await act(finance, "CTR_SUB_BILL", bill.id);
  assert.equal(
    one(
      "SELECT sum(amount_paise) n FROM bud_cost_entries WHERE doc_no='SRA-0001' AND kind='ACTUAL' AND cost_code='MAT-OTH'",
    ).n,
    -4271410,
  );
  assert.equal(
    one(
      "SELECT json_extract(payload,'$.aboveCost') n FROM wf_outbox WHERE event='ctr.post.material_recovered' AND json_extract(payload,'$.source')='SMR-0001'",
    ).n,
    427141,
  );
  if (issue.state === "SUBMITTED") await act(pm, "INV_ISSUE", issue.id);
  if (issue.state !== "POSTED")
    await sk("inv/issues/" + issue.id + "/hand-over", "POST", {
      mobile: payload.issuedTo.mobile,
    });
  const pending = await sk(root, "POST", create, 201),
    path = root + "/" + pending.id;
  assert.equal(pending.rows[0].issued, 2000);
  await sk(path + "/submit", "POST", {}, 409);
  await sk("inv/issues/" + issue.id + "/acknowledge", "POST", {
    code: messages.at(-1).code,
  });
  const line = issue.lines[0];
  await se("ctr/work-orders/WOP-0001/ask-return", "POST", {
    lineId: line.id,
    quantity: 300,
    due: "2026-12-18",
  });
  const back = await sk(
    "inv/returns",
    "POST",
    {
      issueLineId: line.id,
      quantityMilli: 300,
      condition: "GOOD",
      returnedBy: payload.issuedTo,
      reason: "Unused at the slab",
      photos: [photo("RETURNED")],
    },
    201,
  );
  await sk("inv/returns/" + back.id + "/acknowledge", "POST", {
    code: messages.at(-1).code,
  });
  if (back.state === "SUBMITTED")
    await act(await login("raju.k"), "INV_RETURN", back.id);
  const proof = await qs("inv/returns/" + back.id + "/documents");
  assert.ok(proof.rows.some((x) => x.kind === "RETURN_NOTE"));
  await other("inv/returns/" + back.id + "/documents", "GET", undefined, 403);
  const fresh = await sk(path + "/refresh", "POST", {});
  assert.deepEqual(
    [fresh.rows[0].good, fresh.rows[0].pending, fresh.rows[0].excess],
    [300, 0, 1700],
  );
  await sk(path, "PATCH", { remark: "Stock checked" });
  await sk(path + "/submit", "POST", {});
  await act(se, "CTR_MAT_RECON", pending.id);
  await act(pm, "CTR_MAT_RECON", pending.id);
  await act(finance, "CTR_MAT_RECON", pending.id);
  if ((await sk(path)).state === "SUBMITTED")
    await act(await login("mahesh.r"), "CTR_MAT_RECON", pending.id);
  assert.equal((await sk(path)).state, "APPROVED");
  const linked = await sk(
    "inv/issues",
    "POST",
    {
      kind: "WBS",
      storeId: payload.storeId,
      lines: [
        {
          requisitionLineId: payload.lines[0].requisitionLineId,
          quantityMilli: 500,
        },
      ],
    },
    201,
  );
  const link = "inv/issues/" + linked.id + "/assign-subcontractor";
  const stock = () =>
    one(
      "SELECT (SELECT count(*) FROM inv_stock_moves) moves,(SELECT sum(amount_paise) FROM bud_cost_entries) ledger,(SELECT amount_paise FROM inv_issue_slips WHERE id=?) amount",
      linked.id,
    );
  const before = stock();
  const proposal = {
    subcontractorId: o.partnerId,
    workOrderId: o.id,
    reason: "Earlier WBS issue",
  };
  await se(link, "POST", proposal, 403);
  assert.ok((await sk(link, "POST", proposal)).pending);
  const code = messages.at(-1).code;
  await sk(link, "POST", { code: "x" }, 422);
  assert.ok((await sk(link, "POST", { code })).confirmed);
  await sk(link, "POST", { code }, 409);
  assert.deepEqual(stock(), before);
  const history = (await qs(order + "issues?from=2026-12-18")).rows;
  assert.ok(
    history.some(
      (x) => x.slipId === linked.id && x.confirmedBy === "Srinivas B",
    ),
  );
  const count = () => one("SELECT count(*) n FROM ctr_material_claims").n;
  const mrc = one(
    "SELECT * FROM inv_reconciliations WHERE reference='MRC-0001'",
  );
  db.prepare("UPDATE inv_reconciliations SET state='APPROVED' WHERE id=?").run(
    mrc.id,
  );
  const { emit } = await import("../src/server/platform/events/index.js");
  const event = {
    docId: mrc.id,
    docNo: mrc.reference,
    projectId: "LVR-A",
    recoveries: [
      {
        itemId: steel.itemId,
        subcontractorId: o.partnerId,
        amountPaise: 55000,
      },
    ],
  };
  const old = count();
  emit(d, actor("ramesh.p"), "inv.reconciliation.approved", event);
  assert.equal(count(), old + 1);
  emit(d, actor("ramesh.p"), "inv.reconciliation.approved", event);
  assert.equal(count(), old + 1);
  assert.equal(
    one(
      "SELECT kind FROM ctr_material_claims WHERE issue_line_id=?",
      linked.lines[0].id,
    ).kind,
    "MRC",
  );
  const loan = await sk(
    "inv/issues",
    "POST",
    {
      ...payload,
      photos: [photo("HANDOVER")],
      lines: [
        {
          ...payload.lines[0],
          quantityMilli: 1000,
          returnable: true,
          dueOn: "2026-12-19",
        },
      ],
    },
    201,
  );
  advance(2 * 86400000);
  const later = await login("pavan.r"),
    keeper = await login("naresh.p");
  const late = (await later(order + "issues")).rows.find(
    (x) => x.slipId === loan.id,
  );
  assert.deepEqual(
    [late.pending, late.late, late.pendingWord],
    [1000, 1, "Overdue"],
  );
  for (const condition of ["DAMAGED", "SCRAP"]) {
    const ret = await keeper(
      "inv/returns",
      "POST",
      {
        issueLineId: loan.lines[0].id,
        quantityMilli: 100,
        condition,
        reason: "Off cuts",
        returnedBy: payload.issuedTo,
        photos: [photo("RETURNED")],
      },
      201,
    );
    await keeper("inv/returns/" + ret.id + "/acknowledge", "POST", {
      code: messages.at(-1).code,
    });
    await act(await login("raju.k"), "INV_RETURN", ret.id);
  }
  const reduced = (await later(order + "issues")).rows.find(
    (x) => x.slipId === loan.id,
  );
  assert.equal(reduced.pending, 800);
  assert.deepEqual(reduced.returns.map((x) => x.condition).sort(), [
    "DAMAGED",
    "SCRAP",
  ]);

  db.prepare(
    "UPDATE ctr_wo_free_issue SET replacement_paise=9000000 WHERE id=?",
  ).run(steel.freeId);
  const final = await keeper(
    root,
    "POST",
    { ...create, from: "2026-12-19", to: "2026-12-20", final: true },
    201,
  );
  assert.equal(final.rows[0].replacement, 7200000);
  assert.equal(final.rows[0].pending, 800);
  assert.equal(final.rows[0].excess, 800);
  assert.equal(final.rows[0].recovery, 7200000);
  for (const name of ["deepa.s", "gopal.k"]) {
    const denied = await login(name);
    for (const path of [
      root + "?projectId=LVR-A",
      root + "/SMR-0001",
      root + "/SMR-0001/print?format=pdf",
      order + "account",
      order + "issues",
      "inv/issues/ISS-0001/documents",
      "inv/returns/" + back.id + "/documents",
    ])
      await denied(path, "GET", undefined, 403);
  }
});
