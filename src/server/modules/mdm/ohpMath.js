import { check } from "../eng/validators.js";
// The arithmetic of overheads and profit. Percentages are in thousandths of a per
// cent, money in paise. Each line stands on the direct cost, on the cost with the
// lines above it, or on the bid value, which is the last figure of the list.
const whole = 100000n;
const rounded = (n, d) => Number((n + d / 2n) / d);
// The bid value that holds every line, worked out before the first rounding.
function bidValue(direct, lines) {
  let cost = direct,
    share = 0n,
    parts = 1n;
  for (const l of lines) {
    const p = BigInt(l.pctMilli ?? 0);
    if (l.basis === "RUNNING") {
      cost *= whole + p;
      share *= whole + p;
    } else {
      cost = cost * whole + (l.basis === "DIRECT" ? direct * p * parts : 0n);
      share = share * whole + (l.basis === "BID" ? p * parts : 0n);
    }
    parts *= whole;
  }
  check(
    share < parts,
    422,
    "The lines on the bid value leave nothing for cost",
  );
  return rounded(cost, parts - share);
}
export function waterfall(directPaise, lines) {
  check(
    Number.isSafeInteger(directPaise) && directPaise >= 0,
    422,
    "Check the direct cost",
  );
  const direct = BigInt(directPaise),
    bid = lines.some((l) => l.basis === "BID") ? bidValue(direct, lines) : 0;
  let total = directPaise;
  const steps = lines.map((l) => {
    const on = { DIRECT: directPaise, RUNNING: total, BID: bid }[l.basis],
      amountPaise = rounded(BigInt(on) * BigInt(l.pctMilli ?? 0), whole);
    total += amountPaise;
    check(Number.isSafeInteger(total), 422, "Amount too large");
    return { ...l, amountPaise, totalPaise: total };
  });
  return { directPaise, steps, totalPaise: total };
}
// All lines together as one percentage on the direct cost.
export const onDirect = (lines) =>
  rounded(BigInt(waterfall(1e10, lines).totalPaise - 1e10), 100000n);
// Interest only, on margin money, on retention and on bills that wait for payment.
export function financePercent(w) {
  const year = BigInt(w.interestMilli),
    held =
      (BigInt(w.marginMilli) * BigInt(w.marginMonths) +
        BigInt(w.retentionMilli) * BigInt(w.retentionMonths)) *
      365n;
  return rounded(
    year * (held + whole * 12n * BigInt(w.paymentDays)),
    whole * 12n * 365n,
  );
}
// A costing may take another percentage than the profile, each with its reason. The
// profile stays as it is, and the paper of the costing shows every change.
export function withChanges(lines, changes = []) {
  check(
    Array.isArray(changes) && changes.length <= 40,
    422,
    "Check the changes",
  );
  const rest = new Map(changes.map((c) => [c?.kind, c]));
  check(rest.size === changes.length, 422, "Each line changes once");
  const out = lines.map((l) => {
    const c = rest.get(l.kind);
    if (!rest.delete(l.kind)) return l;
    check(
      Number.isSafeInteger(c.pctMilli) &&
        c.pctMilli >= 0 &&
        c.pctMilli <= 100000,
      422,
      "Percentages must be between 0 and 100",
    );
    if (c.pctMilli === l.pctMilli) return l;
    const reason = String(c.reason ?? "").trim();
    check(
      reason.length >= 5 && reason.length <= 300,
      422,
      "Give a reason for each changed percentage",
    );
    return {
      ...l,
      mode: "PERCENT",
      pctMilli: c.pctMilli,
      fromMilli: l.pctMilli,
      reason,
    };
  });
  check(!rest.size, 422, "The profile has no such line");
  return out;
}
