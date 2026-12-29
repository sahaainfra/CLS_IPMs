import { matchOptionKey, matchWords } from "../../../shared/payables.js";
import { check } from "../eng/validators.js";
import { linksOf, openMilli } from "../inv/noPo.js";
import { itemOf } from "../inv/grns.js";
import { valueOf } from "../inv/posting.js";
import { actions } from "../plant/actions.js";
import { entries } from "../plant/entries.js";
import { quote } from "../plant/rent.js";
import { optionValue } from "./options.js";
// The match of a supplier bill: material against the order and the receipt,
// machine hire against the machine log, a service against its order and the
// person who had it done. Nothing here writes. Every answer is read again from
// the papers, so that a bill is matched by itself when its order comes.
const live = "b.state NOT IN ('REJECTED','WITHDRAWN') AND b.deleted_at IS NULL";
export const orderLineOf = (s, id) =>
  id &&
  s.one(
    `SELECT l.*,o.reference,o.state order_state,o.type,o.vendor_id,o.payment_term_id,p.code vendor_code FROM proc_order_lines l
     JOIN proc_orders o ON o.id=l.order_id LEFT JOIN mdm_catalog p ON p.id=o.vendor_id WHERE l.company_id=? AND l.id=? AND l.deleted_at IS NULL AND o.deleted_at IS NULL`,
    s.c,
    id,
  );
const rateOfOrder = (x) => x.rate_paise + x.freight_paise;
/** What of a received line may be billed, part by part: what an order covers at
 * the rate of the order today, and what was closed without one at the rate that
 * the Project Director approved. `pending` still waits for its order. */
export function receivedParts(s, l) {
  const grn = s.find("inv_grns", l.grn_id),
    // What the laboratory refused is not accepted.
    refused = l.quality_state === "FAILED";
  if (grn.kind !== "AWAITED") {
    const x = orderLineOf(s, l.order_line_id);
    return {
      grn,
      pending: 0,
      parts: x
        ? [
            {
              // In the unit of the order, when the store counts in another one.
              milli: refused ? 0 : (l.order_accepted_milli ?? l.accepted_milli),
              ratePaise: rateOfOrder(x),
              order: x,
              unit: x.unit,
            },
          ]
        : [],
    };
  }
  return {
    grn,
    pending: Math.max(0, openMilli(l)),
    parts: refused
      ? []
      : [
          ...linksOf(s, l.id)
            .filter((k) => k.state === "ACTIVE")
            .map((k) => {
              const x = orderLineOf(s, k.order_line_id);
              return {
                milli: k.linked_order_milli ?? k.quantity_milli,
                ratePaise: rateOfOrder(x),
                order: x,
                unit: k.order_unit ?? l.unit,
              };
            }),
          ...s
            .all(
              "SELECT * FROM inv_grn_closes WHERE company_id=? AND grn_line_id=? AND state='APPROVED' AND deleted_at IS NULL ORDER BY created_at",
              s.c,
              l.id,
            )
            .map((c) => ({
              milli: c.quantity_milli,
              ratePaise: c.rate_paise,
              order: null,
              closed: true,
              unit: l.unit,
            })),
        ],
  };
}
// Bills that came before this one hold their quantity first, and so do the
// lines above this one on the same bill.
const linesBefore = (s, bill, line, column, id) =>
  s.all(
    `SELECT l.quantity_milli,l.taxable_paise,l.order_line_id,l.month,l.machine_id,b.invoice_no FROM fin_ap_bill_lines l JOIN fin_ap_bills b ON b.id=l.bill_id
     WHERE l.company_id=?1 AND l.${column}=?2 AND l.deleted_at IS NULL AND ${live}
     AND (?3 IS NULL OR (b.id=?3 AND l.position<?6) OR (b.id<>?3 AND (b.state='APPROVED' OR b.created_at<?4 OR (b.created_at=?4 AND b.number<?5))))
     ORDER BY b.created_at,b.number,l.position`,
    s.c,
    id,
    bill?.id ?? null,
    bill?.created_at ?? null,
    bill?.number ?? null,
    line?.position ?? 0,
  );
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
const billsOf = (rows) => [...new Set(rows.map((r) => r.invoice_no))].join(",");
export const billedOf = (s, column, id) =>
  sum(linesBefore(s, null, null, column, id), "quantity_milli");
// Takes a quantity from what is free, of one order or of all.
function take(free, wanted, orderLineId) {
  let left = wanted;
  const taken = [];
  for (const p of free) {
    if (orderLineId && p.order?.id !== orderLineId) continue;
    const milli = Math.min(p.milli, left);
    if (milli > 0) taken.push({ ...p, milli });
    p.milli -= milli;
    left -= milli;
  }
  return { taken, short: left };
}
const word = (key, more = {}) => ({ key, ...more });
function matchGoods(s, bill, l, tolerance) {
  const line = l.grn_line_id && s.find("inv_grn_lines", l.grn_line_id),
    asked = orderLineOf(s, l.order_line_id),
    base = {
      orderNo: asked?.reference ?? null,
      orderedMilli: asked?.quantity_milli ?? null,
      orderRatePaise: asked ? rateOfOrder(asked) : null,
      grnNo: null,
      receivedMilli: null,
      okPaise: 0,
      taken: [],
    };
  if (!line)
    return { ...base, words: [word(asked ? "NO_GRN" : "NOT_ON_ORDER")] };
  const { grn, parts: all, pending } = receivedParts(s, line),
    mine = (p) => !asked || p.order?.id === asked.id,
    parts = all.filter(mine),
    available = sum(parts, "milli"),
    before = linesBefore(s, bill, l, "grn_line_id", line.id),
    free = all.map((p) => ({ ...p }));
  for (const r of before) take(free, r.quantity_milli, r.order_line_id);
  const left = sum(free.filter(mine), "milli"),
    allowed = Math.round((available * tolerance.quantityBp) / 10000),
    { taken, short } = take(free, l.quantity_milli, asked?.id),
    first = taken[0] ?? parts[0],
    order = asked ?? first?.order ?? null,
    words = [];
  if (grn.state !== "POSTED") words.push(word("NO_GRN"));
  else if (l.quantity_milli > left + allowed && pending > 0)
    words.push(word("PO_NOT_READY", { by: pending }));
  // The order of a receipt can come later, and be with another supplier.
  else if (
    !parts.length ||
    taken.some((p) => p.order && p.order.vendor_code !== bill.partner_code)
  )
    words.push(word("NOT_ON_ORDER"));
  else if (!left) words.push(word("BILLED", { bills: billsOf(before) }));
  else if (l.quantity_milli > left + allowed)
    words.push(word("QUANTITY", { by: l.quantity_milli - left }));
  if (taken.length) {
    if (
      taken.some(
        (p) => Math.abs(l.rate_paise - p.ratePaise) > tolerance.ratePaise,
      )
    )
      words.push(word("RATE", { by: l.rate_paise - taken[0].ratePaise }));
    if (
      order &&
      order.gst_code &&
      l.gst_code &&
      order.gst_code !== l.gst_code
    )
      words.push(word("TAX_CODE", { order: order.gst_code }));
    const hsn = itemOf(s, line.item_id)?.hsn;
    if (hsn && l.hsn && !l.hsn.startsWith(hsn) && !hsn.startsWith(l.hsn))
      words.push(word("HSN", { order: hsn }));
  }
  // What the order and the receipt allow. A quantity inside the tolerance is
  // taken at the rate of the last part.
  const inside = words.some((w) => w.key === "QUANTITY") ? 0 : short,
    okPaise =
      taken.reduce((n, p) => n + valueOf(p.milli, p.ratePaise), 0) +
      (inside && taken.length ? valueOf(inside, taken.at(-1).ratePaise) : 0);
  return {
    ...base,
    orderNo: order?.reference ?? null,
    orderId: order?.order_id ?? null,
    orderedMilli: order?.quantity_milli ?? null,
    orderRatePaise: first?.ratePaise ?? null,
    closed: !!first?.closed,
    grnNo: grn.reference,
    grnId: grn.id,
    receivedMilli: line.order_accepted_milli ?? line.accepted_milli,
    billableMilli: left,
    billedMilli: available - left,
    pendingMilli: pending,
    okPaise,
    taken,
    words,
  };
}
// ---------- machine hire ----------
/** @type {Map<string,(x:any)=>any>} */
const sources = new Map();
/** Where the work of a hired machine is read for a basis of hire. The record of
 * trips joins here for m³ carried. */
export function registerHireSource(basis, read) {
  sources.set(basis, read);
  return () => sources.delete(basis);
}
export const hireEvidence = (basis) => sources.get(basis) ?? null;
// The approved machine log of the month, by the terms: idle hours where they
// are paid, the least hours or days, and the rate of each day.
for (const basis of ["HOUR", "DAY", "MONTH"])
  sources.set(basis, ({ s, line, order, agreement, logs }) => {
    if (agreement) return quote(s, agreement, line.month, logs());
    const w = JSON.parse(order.hire_terms ?? "{}"),
      first = order.hire_from?.slice(0, 7) === line.month;
    return quote(
      s,
      {
        id: order.id,
        project_id: order.project_id,
        machine_id: line.machine_id,
        day: order.hire_from,
        // The least period of the order is no end: the hire goes on by its rate.
        through_on: "9999-12-31",
      },
      line.month,
      logs(),
      {
        terms: { basis, fuel_included: w.fuelBy === "VENDOR", gst_code: null },
        // The order pays idle time only by its own words, which nobody guesses.
        rules: {
          paid_idle: 0,
          paid_breakdown: 0,
          minimum_milli: !first
            ? 0
            : basis === "MONTH"
              ? 31000
              : order.quantity_milli,
          mobilisation_paise: 0,
          deductions_paise: 0,
        },
        rates: [
          {
            effective_from: order.hire_from,
            rate_paise: order.rate_paise,
          },
        ],
      },
    );
  });
const units = { HOUR: "HOURS", DAY: "DAYS", MONTH: "MONTHS", M3: "VOLUME" };
export const basisOf = (s, l) => {
  const x = orderLineOf(s, l.order_line_id);
  return x
    ? (x.hire_unit ?? JSON.parse(x.hire_terms ?? "{}").basis)
    : (s.find("plant_hire_terms", l.agreement_id ?? "")?.basis ?? "DAY");
};
function matchHire(s, bill, l, tolerance, shared) {
  const order = orderLineOf(s, l.order_line_id),
    agreement =
      l.agreement_id &&
      shared.actions().find((a) => a.id === l.agreement_id && a.state === "APPROVED"),
    basis = basisOf(s, l),
    base = {
      orderNo: order?.reference ?? agreement?.number ?? null,
      orderId: order?.order_id ?? null,
      orderedMilli: order?.quantity_milli ?? null,
      orderRatePaise: order?.rate_paise ?? agreement?.rate_paise ?? null,
      basis,
      okPaise: 0,
      taken: [],
    };
  if (!order && !agreement) return { ...base, words: [word("NOT_ON_ORDER")] };
  const read = hireEvidence(basis);
  // Never passed, and never checked against hours.
  if (!read) return { ...base, words: [word("NO_TRIPS")] };
  const q = read({ s, bill, line: l, order, agreement, logs: shared.logs });
  if (!q) return { ...base, words: [word("NO_TRIPS")] };
  const words = [],
    // Machinery makes its own bill of the hire. The same month enters once.
    twice =
      agreement &&
      shared
        .actions()
        .find(
          (a) =>
            a.kind === "hire-bill" &&
            a.agreement_id === agreement.id &&
            a.day.startsWith(l.month) &&
            ["SUBMITTED", "APPROVED"].includes(a.state),
        ),
    logged = q.unitsMilli + q.extraMilli,
    // A month is counted by its working days.
    dueMilli =
      basis === "MONTH" ? Math.round(logged / (q.divisor || 1)) : logged,
    allowed = Math.round((dueMilli * tolerance.quantityBp) / 10000),
    rate = q.certified.at(-1)?.ratePaise ?? q.ratePaise,
    over = l.quantity_milli - dueMilli,
    // Bringing the machine and taking it back: a line of its own, as agreed.
    agreed = agreement
      ? [q.mobilisationPaise]
      : [
          JSON.parse(order.hire_terms ?? "{}").mobilisationPaise,
          JSON.parse(order.hire_terms ?? "{}").demobilisationPaise,
        ],
    trip = (r) => r.quantity_milli === 1000 && agreed.includes(r.taxable_paise),
    before = linesBefore(
      s,
      bill,
      l,
      l.agreement_id ? "agreement_id" : "order_line_id",
      l.agreement_id ?? l.order_line_id,
    ).filter((r) => r.machine_id === l.machine_id),
    // The month enters once, and each agreed trip of the machine once.
    other = trip(l)
      ? null
      : before.find((r) => r.month === l.month && !trip(r));
  if (trip(l) && !twice) {
    const gone = before.filter(
      (r) => trip(r) && r.taxable_paise === l.taxable_paise,
    );
    if (gone.length < agreed.filter((n) => n === l.taxable_paise).length)
      return { ...base, okPaise: l.taxable_paise, extra: true, words };
    return { ...base, words: [word("BILLED", { bills: billsOf(gone) })] };
  }
  if (twice || other)
    words.push(word("BILLED", { bills: twice?.number ?? other.invoice_no }));
  else if (over > allowed) words.push(word(units[basis] ?? "QUANTITY", { by: over }));
  // A rate that changed inside the month gives the amount of the log itself.
  if (
    l.taxable_paise !== q.rentPaise &&
    Math.abs(l.rate_paise - rate) > tolerance.ratePaise
  )
    words.push(word("RATE", { by: l.rate_paise - rate }));
  const fits = twice || other ? 0 : Math.min(l.quantity_milli, dueMilli + (over > allowed ? 0 : allowed));
  return {
    ...base,
    orderRatePaise: rate,
    receivedMilli: dueMilli,
    log: {
      month: l.month,
      hoursMilli: q.hoursMilli,
      idleMilli: q.idleMilli,
      paidIdle: q.paidIdle,
      days: q.days,
      minimumMilli: q.minimumMilli,
      waiting: q.excluded.length,
      diesel: q.diesel,
    },
    okPaise: words.length ? valueOf(fits, rate) : l.taxable_paise,
    words,
  };
}
// ---------- service ----------
function matchService(s, bill, l, tolerance) {
  const order = orderLineOf(s, l.order_line_id);
  if (!order)
    return {
      orderNo: null,
      okPaise: 0,
      taken: [],
      words: [word("NOT_ON_ORDER")],
    };
  const before = linesBefore(s, bill, l, "order_line_id", order.id),
    left = Math.max(0, order.quantity_milli - sum(before, "quantity_milli")),
    words = [],
    done = l.done_milli;
  if (!left) words.push(word("BILLED", { bills: billsOf(before) }));
  else if (l.quantity_milli > left)
    words.push(word("QUANTITY", { by: l.quantity_milli - left }));
  if (done == null) words.push(word("SERVICE_OPEN"));
  else if (l.quantity_milli > done && !words.length)
    words.push(word("QUANTITY", { by: l.quantity_milli - done }));
  if (Math.abs(l.rate_paise - order.rate_paise) > tolerance.ratePaise)
    words.push(word("RATE", { by: l.rate_paise - order.rate_paise }));
  if (order.gst_code && l.gst_code && order.gst_code !== l.gst_code)
    words.push(word("TAX_CODE", { order: order.gst_code }));
  const fits = Math.min(l.quantity_milli, left, done ?? l.quantity_milli);
  return {
    orderNo: order.reference,
    orderId: order.order_id,
    orderedMilli: order.quantity_milli,
    orderRatePaise: order.rate_paise,
    receivedMilli: done,
    okPaise: valueOf(fits, order.rate_paise),
    taken: [],
    words,
  };
}
const once = (read) => {
  let kept;
  return () => (kept ??= read());
};
/** Matches every line of a bill. `words` of a line is empty when all is equal;
 * `overPaise` is what the supplier billed above what we owe. */
export function matchBill(s, bill, lines) {
  const option = optionValue(s, matchOptionKey, { projectId: bill.project_id }),
    shared = {
      logs: once(() => entries(s, bill.project_id)),
      actions: once(() => actions(s, bill.project_id)),
    };
  return lines.map((l) => {
    if (bill.kind === "DIRECT")
      return {
        lineId: l.id,
        words: [word("NO_CHECK")],
        okPaise: l.taxable_paise,
        overPaise: 0,
        taken: [],
      };
    const m =
        bill.kind === "GOODS"
          ? matchGoods(s, bill, l, option)
          : bill.kind === "HIRE"
            ? matchHire(s, bill, l, option, shared)
            : matchService(s, bill, l, option),
      // With the option off only what would enter the books twice, or has no
      // order at all, stops the bill.
      words = option.on
        ? m.words
        : m.words.filter((w) =>
            ["BILLED", "PO_NOT_READY", "NOT_ON_ORDER", "NO_GRN", "NO_TRIPS"].includes(w.key),
          );
    check(m.okPaise >= 0, 500, "Match");
    const claim = words.some((w) => matchWords[w.key].claim);
    return {
      lineId: l.id,
      ...m,
      words: words.length ? words : [word("MATCHED")],
      overPaise: claim ? Math.max(0, l.taxable_paise - m.okPaise) : 0,
    };
  });
}
