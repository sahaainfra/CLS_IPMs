import { distribute } from "./saleByWbs.js";
export const profiles = {
  EVEN: "Even spread",
  SCURVE: "S-curve",
  FRONT: "Front loaded",
  BACK: "Back loaded",
};
export function monthAt(start, i) {
  const [y, m] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m + i - 1, 1)).toISOString().slice(0, 7);
}
export function spread(amount, count, profile) {
  const curve = (t) =>
    profile === "SCURVE"
      ? t * t * (3 - 2 * t)
      : profile === "FRONT"
        ? 1 - (1 - t) ** 2
        : profile === "BACK"
          ? t * t
          : t;
  return Array.from(
    { length: count },
    (_, i) =>
      Math.round(amount * curve((i + 1) / count)) -
      Math.round(amount * curve(i / count)),
  );
}
export const lagSplit = (amount, same = 40) =>
  distribute(amount, [same, 100 - same]);
const sum = (values) => values.reduce((a, b) => a + b, 0);
export function cashFlow(input, options = {}) {
  const { months, lines, terms, parts, actual, lags } = input;
  if (!months.length) return null;
  const plan = new Map();
  function row(month) {
    if (!plan.has(month))
      plan.set(month, {
        month,
        planned: 0,
        paid: 0,
        billed: 0,
        received: 0,
        tds: 0,
        gst: 0,
        actual: actual[month] ?? null,
        actualPaid: input.actualPaid?.[month] ?? null,
        items: [],
      });
    return plan.get(month);
  }
  const first = months[0].month;
  const count = months.length + (options.extend ? 2 : 0);
  const dates = Array.from({ length: count }, (_, i) => monthAt(first, i));
  const costs = dates.map((month, i) => row(month));
  for (const l of lines) {
    const amounts = options.extend
      ? spread(l.amount, count, months[0].profile)
      : months.map((m) => m.items[l.id] || 0);
    const lag = lags.find(
      (x) => x.resource_type === l.type && x.term === l.term,
    );
    const paidSame = [
      "LABOUR",
      "PLANT_CONCRETE",
      "OVERHEAD",
      "RESERVE",
      "CONTINGENCY",
    ].includes(l.type);
    const tax = options.gst ? distribute(l.credit, amounts) : [];
    amounts.forEach((v, i) => {
      const r = costs[i];
      r.planned += v;
      if (v) r.items.push({ id: l.id, name: l.name, amount: v });
      const payment = v + (tax[i] || 0);
      if (options.same != null)
        lagSplit(payment, options.same).forEach(
          (a, j) => (row(monthAt(first, i + j)).paid += a),
        );
      else
        row(
          monthAt(
            first,
            i + (lag ? Math.round(lag.days / 30) : paidSame ? 0 : 1),
          ),
        ).paid += payment;
      r.gst -= tax[i] || 0;
    });
  }
  const weights = costs.map((x) => x.planned);
  for (const part of parts) {
    let left = part.amount;
    for (const event of part.events) {
      const amount = Math.min(left, event.amount);
      row(event.month).billed += amount;
      left -= amount;
    }
    const work = costs.map((c) =>
      sum(
        c.items.filter((x) => part.names.includes(x.id)).map((x) => x.amount),
      ),
    );
    const shares = distribute(left, sum(work) ? work : weights);
    shares.forEach((amount, i) => {
      if (amount) row(monthAt(first, i + (part.boq ? 1 : 0))).billed += amount;
    });
  }
  const advance = options.noAdvance ? 0 : terms.advance;
  if (advance) row(terms.advanceMonth).received += advance;
  const bills = [...plan.values()]
    .filter((r) => r.billed)
    .sort((a, b) => a.month.localeCompare(b.month));
  const gross = sum(bills.map((r) => r.billed));
  const allocate = (amount) =>
    distribute(
      amount,
      bills.map((r) => r.billed),
    );
  const retention = Math.round((gross * terms.retention) / 10000);
  const held = allocate(retention),
    tds = allocate(Math.round((gross * terms.tds) / 100)),
    recovery = allocate(Math.min(gross, advance));
  const gst = allocate(
      options.gst ? Math.round((gross * terms.gst) / 10000) : 0,
    ),
    gstTds = allocate(
      options.gst ? Math.round((gross * terms.gstTds) / 100) : 0,
    );
  bills.forEach((b, i) => {
    const r = row(
      monthAt(b.month, Math.ceil(terms.days / 30) + (options.delay ? 1 : 0)),
    );
    r.received +=
      b.billed - held[i] - tds[i] - recovery[i] + gst[i] - gstTds[i];
    r.tds += gstTds[i];
    b.gst += gst[i] - gstTds[i];
  });
  if (
    input.saved &&
    !options.delay &&
    !options.extend &&
    !options.noAdvance &&
    !options.gst
  ) {
    for (const r of plan.values()) {
      r.billed = 0;
      r.received = 0;
    }
    for (const b of input.saved) {
      const r = row(b.month);
      r.billed = b.billing_paise;
      r.received = b.receipt_paise;
    }
  }
  for (const month of Object.keys({ ...actual, ...input.actualPaid }))
    row(month);
  const rows = [...plan.values()].sort((a, b) =>
    a.month.localeCompare(b.month),
  );
  let cumulative = 0,
    carry = 0;
  for (const r of rows) {
    carry += r.gst;
    r.gstPaid = Math.max(0, carry);
    carry -= r.gstPaid;
    r.net = r.received - r.paid - r.gstPaid;
    cumulative += r.net;
    r.cumulative = cumulative;
  }
  const lowest = rows.reduce((a, b) => (a.cumulative <= b.cumulative ? a : b));
  return {
    rows,
    lowest,
    positive:
      lowest.cumulative < 0
        ? rows.find((r) => r.month > lowest.month && r.cumulative > 0)?.month
        : null,
    retention,
    remaining: Math.max(0, advance - sum(recovery)),
    out: sum(rows.map((x) => x.paid)),
    income: sum(rows.map((x) => x.received)),
  };
}
