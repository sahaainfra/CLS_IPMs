// The one arithmetic of a price variation, for the client and for the subcontractors
// (ERP-136): the value of the work, the share of the component and how far its index moved
// from the base month. `months` are the values of the index in the period; their average
// counts. Whole paise, half a paisa goes away from zero; a fall gives a minus.
export function componentPaise(valuePaise, shareBp, baseMilli, months) {
  const n = BigInt(months.length),
    base = BigInt(baseMilli) * n,
    moved = months.reduce((sum, m) => sum + BigInt(m), 0n) - base,
    top = BigInt(valuePaise) * BigInt(shareBp) * moved,
    under = base * 10000n,
    size = top < 0n ? -top : top;
  return Number((size + under / 2n) / under) * (top < 0n ? -1 : 1);
}
