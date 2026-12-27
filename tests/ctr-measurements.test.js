import test from "node:test";
import assert from "node:assert/strict";
import { measure, price } from "../src/server/modules/ctr/quantity.js";
test("dimensions round once, deductions, steel, marks, piles and milestones", () => {
  const row = {
    description: "Beam",
    number: 2,
    length: 2,
    breadth: 3,
    depth: 0.125,
  };
  const q = (unit, rows, description = "") =>
    measure({ unit, description }, rows, { 12: 888 });
  assert.equal(q("m³", [row, { ...row, deduct: true, number: 1 }]), 750);
  assert.equal(q("m²", [row]), 12000);
  assert.equal(q("m", [row]), 4000);
  assert.equal(
    q("MT", [{ mark: "A", diameter: 12, bars: 10, length: 10 }]),
    89,
  );
  assert.equal(
    q("kg", [{ mark: "A", diameter: 12, bars: 10, length: 10 }]),
    88800,
  );
  assert.equal(q("nos.", [{ number: 2, marks: ["A", "B"] }]), 2000);
  assert.throws(() => q("nos.", [{ number: 2, marks: ["A", "A"] }]));
  assert.equal(q("LS", [{ achieved: true }]), 1000);
  const rows = [
    {
      mark: "P8",
      cutoff: 2,
      founding: -22,
      bored: 24,
      rock: 8,
      theoretical: 26,
      actual: 28,
    },
  ];
  assert.equal(q("m", rows, "Boring"), 24000);
  assert.equal(q("m", rows, "Hard rock"), 8000);
  assert.equal(q("m³", rows, "Pile"), 28000);
});
test("quantity limit, warning, tolerance and part amount", () => {
  const p = (prev, q, tol = 0) =>
    price(
      { unit: "m", rate_paise: 720000, quantity_milli: 160000 },
      q,
      prev,
      8000,
      9000,
      tol,
    );
  assert.equal(p(118000, 31000).warning, 93.13);
  assert.equal(p(0, 1000).amount, 576000);
  assert.throws(
    () => p(149000, 12000),
    /149.000 \+ 12.000 m would pass 160.000 m/,
  );
  assert.ok(p(149000, 12000, 100).pm);
});

import { db, login } from "./helpers/catchup.js";
test("real register, scoped writes, replay, edit, daily hook and signature gates", async () => {
  const api = await login("kiran.j"),
    path = "ctr/measurements",
    list = await api(path + "?projectId=LVR-A&entry=1");
  const order = list.orders.find((x) => x.reference === "WOP-0001"),
    item = order.items[1];
  const body = {
    projectId: "LVR-A",
    workOrderId: order.id,
    revision: order.revision,
    book: "MB-LVR-99",
    location: list.sites[0],
    drawing: "S1",
    drawingRevision: "C",
    from: "2026-12-01",
    to: "2026-12-17",
    lines: [
      {
        itemId: item.id,
        activityId: item.activities[0].id,
        claimMilli: 2200,
        partBp: 8000,
        reason: "Partial",
        rows: [
          { number: 1, description: "Slab", length: 2, breadth: 2, depth: 0.5 },
        ],
      },
    ],
  };
  await (
    await login("pavan.r")
  )(path, "POST", body, 403);
  const excessive = structuredClone(body);
  excessive.lines[0].rows[0].length = 900000;
  await api(path, "POST", excessive, 422);
  await api(path, "POST", { ...body, area: "Unknown pier" }, 422);
  const post = () => api(path, "POST", body, 201, "jms-draft-1");
  const m = await post(),
    url = path + "/" + m.id;
  assert.equal((await post()).id, m.id);
  assert.equal(m.lines[0].quantity_milli, 2000);
  assert.equal(m.amount_paise, 67200);
  assert.equal(m.lines[0].claim_milli, 2200);
  assert.equal((await api(url)).book_page, 1);
  assert.equal(
    (await api("ctr/measurement-books?projectId=LVR-A")).books.at(-1)
      .pages_used,
    1,
  );
  await api(url + "/send-for-signature", "POST", {}, 422);
  assert.equal(
    (await api(url + "/daily-match"))[0].status,
    "No daily rows yet",
  );
  assert.equal(
    (await api(url + "/fill-from-daily", "POST", {})).message,
    "No daily rows yet",
  );
  const next = await api(url, "PATCH", { ...body, version: m.version });
  assert.equal(next.lines[0].previous_milli, item.previous);
  await api(url, "PATCH", { ...body, version: m.version }, 409);
  db.prepare("UPDATE ctr_measurements SET state='APPROVED' WHERE id=?").run(
    m.id,
  );
  const balance = {
    ...body,
    lines: [
      {
        itemId: item.id,
        activityId: item.activities[0].id,
        balanceOf: next.lines[0].id,
      },
    ],
  };
  const paid = await api(path, "POST", balance, 201);
  assert.equal(paid.amount_paise, 16800);
  assert.equal(paid.book_page, 2);
  await api(path, "POST", balance, 422);

  const draft = await api(path, "POST", body, 201);
  const dailyUrl = path + "/" + draft.id;
  db.prepare(
    `INSERT INTO site_daily_measures(id,company_id,project_id,created_at,created_by,updated_at,updated_by,day,activity_id,location,boq_line_id,wbs_code,unit,quantity_milli,done_by,subcontractor_id,work_order_item_id,owner_id,proof_note,state)
 SELECT 'jms-day',l.company_id,l.project_id,l.created_at,l.created_by,l.updated_at,l.updated_by,'2026-12-10',l.activity_id,l.location,l.boq_line_id,l.wbs_code,l.unit,2010,'SUBCONTRACTOR',o.subcontractor_id,l.work_order_item_id,l.created_by,'Photo verified','SUBMITTED'
 FROM ctr_measurement_lines l JOIN ctr_work_orders o ON o.id=? WHERE l.id=?`,
  ).run(order.id, draft.lines[0].id);
  const match = async () => (await api(dailyUrl + "/daily-match"))[0];
  assert.equal((await match()).status, "Same");
  db.prepare(
    "UPDATE site_daily_measures SET quantity_milli=2500 WHERE id='jms-day'",
  ).run();
  assert.equal((await match()).status, "Differs");
  const filled = await api(dailyUrl + "/fill-from-daily", "POST", {});
  assert.equal(filled.lines[0].quantity_milli, 2500);
  assert.equal(filled.lines[0].daily.diff, 0);
  assert.deepEqual(filled.lines[0].working.daily, ["jms-day"]);
});
