// @ts-nocheck
// Indian grouping, dates and amount in words. Money is an integer of paise.
export function inr(paise) {
  if (paise == null) return "";
  const neg = paise < 0;
  const v = BigInt(Math.abs(paise));
  const rs = (v / 100n).toString();
  const ps = (v % 100n).toString().padStart(2, "0");
  const last = rs.slice(-3);
  const rest = rs.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return (neg ? "-" : "") + (rest ? rest + "," : "") + last + "." + ps;
}
// Quantity is an integer of thousandths.
export function qty(thousandths) {
  if (thousandths == null) return "";
  const neg = thousandths < 0;
  const v = Math.abs(thousandths);
  const whole = inr(Math.floor(v / 1000) * 100).slice(0, -3);
  return (neg ? "-" : "") + whole + "." + String(v % 1000).padStart(3, "0");
}
const ONES =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function under100(n) {
  return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : "");
}
function words(n) {
  const out = [];
  const crore = Math.floor(n / 1e7);
  if (crore) out.push(words(crore) + " crore");
  const lakh = Math.floor(n / 1e5) % 100;
  if (lakh) out.push(under100(lakh) + " lakh");
  const thousand = Math.floor(n / 1e3) % 100;
  if (thousand) out.push(under100(thousand) + " thousand");
  const hundred = Math.floor(n / 100) % 10;
  if (hundred) out.push(ONES[hundred] + " hundred");
  const rest = n % 100;
  if (rest) out.push((out.length ? "and " : "") + under100(rest));
  return out.join(" ") || "zero";
}
export function amountInWords(paise) {
  const v = Math.abs(paise);
  const rs = Math.floor(v / 100);
  const ps = v % 100;
  const text =
    (paise < 0 ? "minus " : "") +
    words(rs) +
    (ps ? " and paise " + under100(ps) : "") +
    " only";
  return "Rupees " + text;
}
