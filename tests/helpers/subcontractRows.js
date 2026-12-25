import { identity } from "../../src/server/platform/authz/index.js";
import { store } from "../../src/server/modules/updates/store.js";
// Rows of papers whose pages come with later prompts, in the database of a test.
export function subcontractRows(db) {
  const maker = db
    .prepare("SELECT * FROM iam_users WHERE login='rajesh.b'")
    .get();
  const s = store(
    { db, config: { mode: "test", demo: true } },
    identity(db, maker),
  );
  // A work order that is in the demo already.
  const placed = (reference) =>
    db
      .prepare("SELECT * FROM ctr_work_orders WHERE reference=?")
      .get(reference);
  const itemsOf = (order) =>
    db
      .prepare(
        "SELECT * FROM ctr_work_order_items WHERE work_order_id=? AND deleted_at IS NULL ORDER BY position",
      )
      .all(order.id);
  function newOrder(like, reference, items, more = {}) {
    const id = s.save("ctr_work_orders", {
      project_id: like.project_id,
      reference,
      source: "NEGOTIATED",
      subcontractor_id: like.subcontractor_id,
      type: "ITEM_RATE",
      title: "Work of the test",
      ordered_on: "2026-12-10",
      amount_paise: items.reduce((n, i) => n + i.amount_paise, 0),
      state: "DRAFT",
      ...more,
    });
    items.forEach((i, position) =>
      s.save("ctr_work_order_items", {
        project_id: like.project_id,
        work_order_id: id,
        position,
        description: "Work of the test",
        unit: "lot",
        quantity_milli: 1000,
        rate_paise: i.amount_paise,
        ...i,
      }),
    );
    return s.find("ctr_work_orders", id);
  }
  function measured(order, reference, lines, more = {}) {
    const id = s.save("ctr_measurements", {
      project_id: order.project_id,
      reference,
      work_order_id: order.id,
      measured_to: "2026-12-15",
      amount_paise: lines.reduce((n, l) => n + l.amount_paise, 0),
      state: "APPROVED",
      ...more,
    });
    for (const l of lines)
      s.save("ctr_measurement_lines", {
        project_id: order.project_id,
        measurement_id: id,
        ...l,
      });
    return id;
  }
  function billed(order, reference, lines, more = {}) {
    const gross = lines.reduce((n, l) => n + l.amount_paise, 0),
      id = s.save("ctr_bills", {
        project_id: order.project_id,
        reference,
        work_order_id: order.id,
        running_no: Number(reference.slice(-4)),
        billed_on: "2026-12-16",
        gross_paise: gross,
        net_paise: gross,
        state: "APPROVED",
        approved_on: "2026-12-17",
        ...more,
      });
    for (const l of lines)
      s.save("ctr_bill_lines", {
        project_id: order.project_id,
        bill_id: id,
        ...l,
      });
    return id;
  }

  return { s, placed, itemsOf, newOrder, measured, billed };
}
