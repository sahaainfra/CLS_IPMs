import { heads } from "../../../../shared/gstLedgers.js";
// The arithmetic of a month, in paise. Nothing is read or written here.
export const none = () => ({ cgst: 0, sgst: 0, igst: 0 });
export const total = (x) => heads.reduce((n, h) => n + x[h], 0);
export const plus = (a, b, sign = 1) =>
  Object.fromEntries(heads.map((h) => [h, a[h] + sign * b[h]]));
/** A tax on one head by the place of the supply. The odd paisa stays with CGST. */
export const byPlace = (paise, interstate) =>
  interstate
    ? { cgst: 0, sgst: 0, igst: paise }
    : { cgst: paise - Math.trunc(paise / 2), sgst: Math.trunc(paise / 2), igst: 0 };
/** The share n of `of` of each head, to the nearest paisa. */
export function shareOf(parts, n, of) {
  return Object.fromEntries(
    heads.map((h) => [
      h,
      of
        ? Number((BigInt(parts[h]) * BigInt(n) * 2n + BigInt(of)) / (BigInt(of) * 2n))
        : 0,
    ]),
  );
}
/** Pays the output with the credit in the steps of the rule. A step that may pay
 * two heads first fills what the own credit of each head cannot pay, so that no
 * head pays cash while credit that could pay it is left over.
 * @param {any} output @param {any} credit @param {{from:string,to:string[]}[]} order */
export function setOff(output, credit, order) {
  const owed = { ...output },
    left = { ...credit },
    used = none(),
    uses = [],
    own = (h) =>
      order.some((s) => s.from === h && s.to.includes(h)) ? left[h] : 0;
  for (const { from, to } of order) {
    const take = (h, most) => {
      const n = Math.max(0, Math.min(most, left[from], owed[h]));
      if (!n) return;
      owed[h] -= n;
      left[from] -= n;
      used[from] += n;
      const old = uses.find((u) => u.from === from && u.to === h);
      if (old) old.paise += n;
      else uses.push({ from, to: h, paise: n });
    };
    if (to.length > 1)
      for (const h of to) if (h !== from) take(h, owed[h] - own(h));
    for (const h of to) take(h, owed[h]);
  }
  return { owed, left, used, uses };
}
/** Interest by days: tax × rate × days ÷ 365, to the nearest paisa. */
export const interestOf = (paise, bp, days) =>
  days > 0 && paise > 0
    ? Number(
        (BigInt(paise) * BigInt(bp) * BigInt(days) * 2n + 3650000n) / 7300000n,
      )
    : 0;
