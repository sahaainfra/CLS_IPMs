import { offset } from "../updates/store.js";

const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

// The opening certificate predates the ERP import. Only its last bill date
// establishes when its carried balances are known.
export function monthEnd(data, firm, day) {
  const through = offset(day.slice(0, 7) + "-01", -1);
  const by = (date) => !!date && date.slice(0, 10) <= through;
  const orders = data.orders.filter(
    (o) =>
      o.firm === firm &&
      ["APPROVED", "ISSUED", "CLOSED"].includes(o.state) &&
      by(o.source === "OPENING" ? o.ordered_on : o.approved_on) &&
      !by(o.closed_on),
  );
  const ids = new Set(orders.map((o) => o.id));
  const opening = orders.filter((o) => o.source === "OPENING");
  const items = data.items.filter((i) => ids.has(i.orderId));
  const value = sum(items, "amountPaise");
  // An opening certificate cannot be split across earlier months, and a
  // revised order needs its historical issue before a comparison is possible.
  if (orders.some((o) => o.revision)) return { through };
  if (opening.some((o) => o.last_bill_on && !by(o.last_bill_on)))
    return { through, value };
  const { s, projectId } = data.g;
  const carried = s.one(
    "SELECT coalesce(sum(certified_paise),0) amount FROM ctr_work_order_items WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND work_order_id IN (SELECT value FROM json_each(?))",
    s.c,
    projectId,
    JSON.stringify([...ids]),
  ).amount;
  const documents = data.all.filter(
    (d) =>
      ids.has(d.work_order_id) &&
      d.state === "APPROVED" &&
      by(d.approved_on || d.checked_on || d.updated_at),
  );
  const of = (kind) => documents.filter((d) => d.kind === kind);
  const bills = of("BILL");
  const adjustments = s.all(
    "SELECT code,abs(sum(amount_paise)) amount FROM ctr_bill_adjustments WHERE company_id=? AND project_id=? AND deleted_at IS NULL AND bill_id IN (SELECT value FROM json_each(?)) GROUP BY code",
    s.c,
    projectId,
    JSON.stringify(bills.map((b) => b.id)),
  );
  const adjusted = (code) =>
    adjustments.find((a) => a.code === code)?.amount ?? 0;
  const measured = carried + sum(of("MEASUREMENT"), "amount_paise");
  const billed = carried + sum(bills, "gross_paise");
  const given =
    sum(
      opening.filter((o) => by(o.advance_paid_on)),
      "advance_paid_paise",
    ) + sum(of("ADVANCE"), "amount_paise");
  const recovered =
    sum(opening, "advance_recovered_paise") + adjusted("ADVANCE");
  return {
    through,
    value,
    billed,
    measured,
    unbilled: measured - billed,
    given,
    recovered,
    left: given - recovered,
    retention:
      sum(opening, "retention_held_paise") +
      adjusted("RETENTION") -
      sum(of("RELEASE"), "amount_paise"),
    security: sum(opening, "security_held_paise"),
    approvedNotes: sum(of("NOTE"), "amount_paise"),
    payable: sum(bills, "net_paise"),
  };
}
