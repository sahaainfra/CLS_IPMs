const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens =
  "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function words(n) {
  if (n < 20) return small[n];
  if (n < 100)
    return tens[Math.floor(n / 10)] + (n % 10 ? "-" + small[n % 10] : "");
  const units = /** @type {Array<[number,string]>} */ ([
    [10000000, "crore"],
    [100000, "lakh"],
    [1000, "thousand"],
    [100, "hundred"],
  ]);
  for (const [base, label] of units) {
    if (n >= base)
      return (
        words(Math.floor(n / base)) +
        " " +
        label +
        (n % base ? " " + words(n % base) : "")
      );
  }
}
export function inWords(paise) {
  const text =
    words(Math.floor(paise / 100)) +
    " rupees" +
    (paise % 100 ? " and " + words(paise % 100) + " paise" : "");
  return text[0].toUpperCase() + text.slice(1);
}

// Keep the crore part together, as in the contract schedule.
export function cash(n) {
  const digits = (Math.abs(n) / 100)
    .toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
    .split(",");
  return (
    "₹" +
    (n < 0 ? "−" : "") +
    (digits.length <= 4
      ? digits.join(",")
      : [digits.slice(0, -3).join(""), ...digits.slice(-3)].join(","))
  );
}
