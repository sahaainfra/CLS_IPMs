// The arithmetic of a client bill. Whole paise only, half a paisa goes up. The
// one place: deductions.js fills the figures in from their sources. Nothing here reads a record or knows a rate.
export const mulDiv = (amount, by, of) =>
  of ? Number((BigInt(amount) * BigInt(by) * 2n + BigInt(of)) / (2n * BigInt(of))) : 0;
export const shareOf = (amount, bp) => mulDiv(amount, bp, 10000);
// A quantity in thousandths at a rate in paise.
export const priced = (milli, rate) => mulDiv(milli, rate, 1000);
export const sum = (rows, key = "amountPaise") =>
  rows.reduce((n, r) => n + (r[key] ?? 0), 0);
// Retention and security deposit stop at their limit.
export const upToLimit = (gross, bp, limitPaise, heldPaise) => {
  const amount = shareOf(gross, bp);
  return limitPaise == null
    ? amount
    : Math.max(0, Math.min(amount, limitPaise - heldPaise));
};
// The part of this bill that lies between the first and the last progress of the
// recovery, both as a share of the contract value.
export function inBand({ grossPaise, billedPaise, valuePaise, fromBp, toBp }) {
  const start = shareOf(valuePaise, fromBp),
    end = shareOf(valuePaise, toBp);
  return Math.max(
    0,
    Math.min(billedPaise + grossPaise, end) - Math.max(billedPaise, start),
  );
}
// Two rules: a share of each bill, or the whole advance spread over the band.
// Never more than what is outstanding.
export function advanceRecovery({
  perBillBp,
  advancePaise,
  outstandingPaise,
  ...bill
}) {
  if (!outstandingPaise) return 0;
  const counted = inBand(bill),
    due = perBillBp
      ? shareOf(counted, perBillBp)
      : mulDiv(
          advancePaise,
          counted,
          shareOf(bill.valuePaise, bill.toBp - bill.fromBp),
        );
  return Math.min(due, outstandingPaise);
}
// Interest of a year's rate for some days, where the contract charges it.
export const interestFor = (amount, bp, days) => mulDiv(amount, bp * days, 10000 * 365);
// Materials at site that are not built in: quantity, rate and the share of the
// contract.
export const securedAdvance = (materials, bp) =>
  shareOf(sum(materials.map((m) => ({ amountPaise: priced(m.quantityMilli, m.ratePaise) }))), bp);
// What the client pays: the gross, plus what is added, less what is taken off.
export const net = (grossPaise, lines) =>
  grossPaise + lines.reduce((n, l) => n + l.sign * l.amountPaise, 0);
// The share of the contract limit that an item has used, and the word for it.
export const variance = (actual, planned) =>
  Number((BigInt(actual - planned) * 10000n) / BigInt(planned));
