/** Divides paise by weights. The parts are rounded so that they make the whole to
 * the paisa. Without any weight the first part takes it all.
 * @param {number} paise @param {number[]} weights */
export function shareOut(paise, weights) {
  const whole = weights.reduce((n, w) => n + BigInt(w), 0n);
  if (whole <= 0n) return weights.map((_, i) => (i ? 0 : paise));
  const sign = paise < 0 ? -1 : 1,
    amount = BigInt(Math.abs(paise));
  let used = 0n,
    done = 0n;
  return weights.map((w) => {
    used += BigInt(w);
    const end = (amount * used * 2n + whole) / (whole * 2n),
      part = end - done;
    done = end;
    return sign * Number(part) || 0;
  });
}
