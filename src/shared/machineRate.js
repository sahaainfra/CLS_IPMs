// All prices are integer paise. Round once, after converting to the requested unit.
function convert(price, multiplier, divisor) {
  if (
    ![price, multiplier, divisor].every(Number.isSafeInteger) ||
    price < 0 ||
    multiplier <= 0 ||
    divisor <= 0
  )
    throw RangeError("Invalid rate or quantity");
  const d = BigInt(divisor),
    result = Number((BigInt(price) * BigInt(multiplier) + d / 2n) / d);
  if (!Number.isSafeInteger(result)) throw RangeError("Rate out of range");
  return result;
}
export function hireToHourly(rate, basis, days, hours) {
  return convert(rate, 1, { HOUR: 1, DAY: hours, MONTH: days * hours }[basis]);
}
export function machineRate(
  machine,
  { basis = "HOUR", withDiesel = true } = {},
) {
  const {
    hoursPerDay,
    workingDays,
    agreedPaise,
    hireBasis,
    meter,
    hoursMilli,
    owningPaise,
    operatorPaise,
    repairsPaise,
    dieselPaise,
  } = machine;
  if (!["HOUR", "DAY"].includes(basis))
    throw RangeError("Choose an hourly or daily rate");
  const day = basis === "DAY";
  if (hireBasis)
    return convert(
      agreedPaise,
      day ? hoursPerDay : 1,
      { HOUR: 1, DAY: hoursPerDay, MONTH: workingDays * hoursPerDay }[
        hireBasis
      ],
    );
  const price =
    owningPaise + operatorPaise + repairsPaise + (withDiesel ? dieselPaise : 0);
  return convert(
    price,
    day && meter !== "KM" ? 1000 * hoursPerDay : 1000,
    hoursMilli,
  );
}
