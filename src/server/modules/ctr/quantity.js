import { check, valid } from "../eng/validators.js";
const good = (ok) => check(ok, 422, "Check measurement rows");
function number(x, zero = false, negative = false) {
  good(
    ["number", "string"].includes(typeof x) &&
      /^-?\d+(\.\d{1,6})?$/.test(String(x)),
  );
  const n = Number(x);
  good(Math.abs(n) < 1e9 && (negative || n > 0 || (zero && n === 0)));
  return n;
}
function count(x) {
  const n = number(x);
  good(Number.isInteger(n));
  return n;
}
export function method(item) {
  const u = item.unit.toLowerCase(),
    desc = item.description.toLowerCase();
  if (u === "m" && /rock|boring|bored|piling/.test(desc))
    return /rock/.test(desc) && !/all soils/.test(desc) ? "rock" : "bored";
  if (u === "m³" && /tremie|pile/.test(desc)) return "concrete";
  if (["m", "m²", "m³", "m2", "m3"].includes(u)) return "dimensions";
  if (["mt", "kg"].includes(u)) return "steel";
  if (["ls", "l.s.", "lump sum", "lot", "lumpsum"].includes(u))
    return "milestone";
  return "count";
}
export function measure(item, rows, weights) {
  const kind = method(item),
    marks = new Set();
  good(Array.isArray(rows) && rows.length > 0 && rows.length <= 2000);
  const parts = rows.map((r) => {
    good(r && typeof r === "object");
    if (kind === "dimensions") {
      good(valid(r.description));
      return (
        (r.deduct ? -1 : 1) *
        count(r.number) *
        number(r.length) *
        (item.unit === "m" ? 1 : number(r.breadth)) *
        (/[³3]/.test(item.unit) ? number(r.depth) : 1)
      );
    }
    if (kind === "milestone") {
      good(rows.length === 1 && r.achieved === true);
      return 1;
    }
    if (kind === "count") {
      good(Array.isArray(r.marks) && r.marks.length === count(r.number));
      for (const mark of r.marks) {
        good(valid(mark) && !marks.has(mark.trim()));
        marks.add(mark.trim());
      }
      return r.marks.length;
    }
    good(valid(r.mark) && !marks.has(r.mark.trim()));
    marks.add(r.mark.trim());
    if (kind === "steel")
      return (
        (number(weights[number(r.diameter)]) *
          count(r.bars) *
          number(r.length)) /
        (item.unit.toLowerCase() === "mt" ? 1e6 : 1000)
      );
    number(r.cutoff, true, true);
    number(r.founding, true, true);
    const bored = number(r.bored),
      rock = number(r.rock, true);
    good(rock <= bored);
    number(r.theoretical, true);
    number(r.actual, true);
    return kind === "concrete"
      ? Number(r.actual)
      : kind === "rock"
        ? rock
        : bored;
  });
  const q = Math.round(parts.reduce((a, b) => a + b, 0) * 1000);
  good(Number.isSafeInteger(q) && q > 0);
  return q;
}
export function price(item, qty, previous, bp, warn, tolerance) {
  const total = previous + qty,
    limit = item.quantity_milli,
    fmt = (n) => (n / 1000).toFixed(3);
  check(
    total <= limit + Math.floor((limit * tolerance) / 10000),
    422,
    `Needs an amendment: ${fmt(previous)} + ${fmt(qty)} ${item.unit} would pass ${fmt(limit)} ${item.unit}`,
  );
  const amount = Number(
    (BigInt(item.rate_paise) * BigInt(qty) * BigInt(bp) + 5000000n) / 10000000n,
  );
  good(Number.isSafeInteger(amount));
  return {
    amount,
    total,
    pm: total > limit,
    warning:
      total * 10000 >= warn * limit
        ? Math.round((total * 10000) / limit) / 100
        : null,
  };
}
