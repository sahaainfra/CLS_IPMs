// Amounts and output are integer paise. Rates have at most three decimals.
// Allocate an odd paise to CGST so the two shares always add to the tax.
export function splitGst(amount, ratePct, sameState) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    !Number.isFinite(ratePct) ||
    ratePct < 0 ||
    ratePct > 100
  )
    throw new RangeError("Invalid taxable amount or rate");
  const tax = Number(
    (BigInt(amount) * BigInt(Math.round(ratePct * 1000)) + 50000n) / 100000n,
  );
  if (!Number.isSafeInteger(amount + tax))
    throw new RangeError("Total too large");
  return {
    cgst: sameState ? Math.ceil(tax / 2) : 0,
    sgst: sameState ? Math.floor(tax / 2) : 0,
    igst: sameState ? 0 : tax,
    total: amount + tax,
  };
}
