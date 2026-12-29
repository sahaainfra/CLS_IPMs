// The bill of quantities of TDR-0027: 184 items of three schedules. The words and
// the rates are those of the demo extracts; the quantities are invented so that
// the amount with the cost index is the estimated cost of the NIT.
const parts = {
  office: "Office block",
  training: "Training block",
  site: "Site development",
};
// Before the index of 112 % the NIT stands at 22.2 crore rupees, in paise.
const whole = 22_200_000_000;
// For each discipline: its book, its share of the cost, and the number of items
// that each part of the work takes from the book. Civil works carry the rest.
const plan = [
  [
    "CPWD-DSR-CIV",
    null,
    [
      ["office", 64],
      ["training", 64],
      ["site", 14],
    ],
  ],
  [
    "CPWD-DSR-EM",
    3_820_000_000,
    [
      ["office", 28],
      ["training", 3],
    ],
  ],
  ["CPWD-HORT", 800_000_000, [["site", 11]]],
];
// Whole numbers for pieces, tenths for what is measured.
const pieces = ["each", "set", "point"];
const step = (unit) => (pieces.includes(unit) ? 1000 : 100);
const amountOf = (rows) =>
  rows.reduce((n, r) => n + Math.round((r.quantityMilli * r.rate) / 1000), 0);
function lines(rates, book, year, blocks, target) {
  const rows = blocks.flatMap(([part, count]) =>
      rates.slice(0, count).map((r, i) => ({
        part: parts[part],
        book,
        year,
        code: r.code,
        unit: r.unit,
        rate: r.rate_paise,
        weight: (3 + ((i * 7) % 11)) * (part === "office" ? 5 : 4),
      })),
    ),
    total = rows.reduce((n, r) => n + r.weight, 0);
  for (const r of rows) {
    const most = (((target * r.weight) / total / r.rate) * 1000) / step(r.unit);
    r.quantityMilli = Math.max(1, Math.round(most)) * step(r.unit);
  }
  return rows;
}
// The two cheapest measured items take the last rupees, to the last paisa.
function close(rows, target) {
  const [fine, coarse] = rows
      .filter((r) => !pieces.includes(r.unit))
      .sort((x, y) => x.rate - y.rate),
    rest = () => target - amountOf(rows);
  for (let i = 0; rest() !== 0 && i < 5000; i++) {
    if (i) coarse.quantityMilli -= 1;
    fine.quantityMilli += Math.round((rest() * 1000) / fine.rate);
  }
  if (rest() !== 0) throw Error("The BOQ of the demo does not add up");
}
export function tenderBoq(itemsOf, year = "2023") {
  const others = plan
      .slice(1)
      .map(([book, share, blocks]) =>
        lines(itemsOf(book, year), book, year, blocks, share),
      ),
    [book, , blocks] = plan[0],
    target = whole - amountOf(others.flat()),
    civil = lines(itemsOf(book, year), book, year, blocks, target);
  close(civil, target);
  return [civil, ...others]
    .flat()
    .map(({ weight: _weight, rate: _rate, unit: _unit, ...r }) => r);
}
