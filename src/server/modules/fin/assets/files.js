import { createHash } from "node:crypto";
import {
  methods,
  registerReport,
  yearDays,
} from "../../../../shared/finAssets.js";
import { fullDate } from "../../../../shared/longDate.js";
import { ownReport } from "../../core/ownedReports.js";
import { reportPaper } from "../../core/reportPaper.js";
import { check } from "../../eng/validators.js";
import { taxPage } from "./pages.js";
// The depreciation register of a year as Excel and PDF, by block or by machine,
// in the report standard of the ERP. The figures are those of the page.
const money = (key, label, width = 19) => ({ key, label, width, type: "money" }),
  words = (key, label, width) => ({ key, label, width });
const percent = (bp) => (bp / 100).toFixed(bp % 100 ? 2 : 0) + " %";
const byBlock = (d) => ({
  name: "By tax block",
  columns: [
    words("block", "Tax block", 30),
    words("rate", "Rate", 9),
    money("opening", "Opening value"),
    money("additions", "Additions"),
    money("short", "Of this at the short rate"),
    money("money", "Money received"),
    money("depreciation", "Depreciation"),
    money("closing", "Closing value"),
    words("word", "Status", 24),
    money("book", "Value in the books"),
    money("difference", "Difference of the books"),
  ],
  rows: d.blocks.map((b) => ({
    block: b.name,
    rate: percent(b.rateBp),
    opening: b.openingPaise,
    additions: b.additionsPaise,
    short: b.shortPaise,
    money: b.moneyPaise,
    depreciation: b.depreciationPaise,
    closing: b.closingPaise,
    word:
      (b.gainPaise ? "Capital gain " : b.lossPaise ? "Capital loss " : "Open") +
      (b.confirmed ? "" : ", demo rate"),
    book: b.bookPaise,
    difference: b.differencePaise,
  })),
});
const byMachine = (d) => ({
  name: "By machine",
  columns: [
    words("asset", "Asset", 34),
    words("used", "Put to use", 13),
    money("cost", "Cost"),
    words("life", "Life and method", 20),
    money("year", "Books: depreciation"),
    money("wear", "Books: accumulated"),
    money("book", "Books: value"),
    money("opening", "Tax: opening"),
    money("additions", "Tax: additions"),
    money("money", "Tax: money received"),
    money("depreciation", "Tax: depreciation"),
    money("closing", "Tax: closing"),
  ],
  rows: d.blocks.flatMap((b) => [
    ...b.rows.map((r) => ({
      asset: [r.number, r.name, r.machine].filter(Boolean).join(" · "),
      used: fullDate(r.usedOn) + (r.short ? " *" : ""),
      cost: r.costPaise,
      life: [
        r.lifeMonths && r.lifeMonths / 12 + " years",
        r.method && methods[r.method].match(/\((\w+)\)/)[1],
      ]
        .filter(Boolean)
        .join(", "),
      year: r.bookYearPaise,
      wear: r.wearPaise,
      book: r.bookPaise,
      opening: r.openingPaise,
      additions: r.additionPaise,
      money: r.moneyPaise,
      depreciation: r.depreciationPaise,
      closing: r.closingPaise,
    })),
    {
      asset: "Rest of the block: " + b.name,
      used: "",
      cost: null,
      life: "",
      year: null,
      wear: null,
      book: null,
      opening: b.rest.openingPaise,
      additions: 0,
      money: 0,
      depreciation: b.rest.depreciationPaise,
      closing: b.rest.closingPaise,
    },
  ]),
});
const keys = ["opening", "additions", "short", "money", "depreciation", "closing", "book", "difference", "cost", "year", "wear"];
export function registerSheet(deps, a, key, q = {}) {
  check(["block", "machine"].includes(q.by ?? "block"), 422, "Choose by block or by machine");
  const by = q.by ?? "block",
    d = taxPage(deps, a, { year: q.year }),
    sheet = by === "block" ? byBlock(d) : byMachine(d),
    [from, to] = yearDays(d.year),
    result = {
      key,
      logKey: key,
      title: "Depreciation register " + d.yearName,
      projectId: "all",
      asOf: to,
      from,
      to,
      filters: { by, year: String(d.year) },
      ...sheet,
      totals: {
        [sheet.columns[0].key]: "Total",
        ...Object.fromEntries(
          keys
            .filter((k) => sheet.columns.some((c) => c.key === k))
            .map((k) => [k, sheet.rows.reduce((n, r) => n + (r[k] ?? 0), 0)]),
        ),
      },
      notes:
        "Confirm with the tax adviser. The tax book is worked out for the whole year. * Used for fewer days than the block asks for, so at its short rate." +
        ([...d.classes, ...d.rates].some((r) => !r.confirmed)
          ? " Some lives and rates are demo values until the accountant confirms them."
          : ""),
    };
  return {
    ...result,
    digest: createHash("sha256").update(JSON.stringify(result)).digest("hex"),
  };
}
export function registerFile(deps, a, q) {
  check(["pdf", "xlsx"].includes(q.format), 422, "Choose Excel or PDF");
  return reportPaper(
    deps,
    a,
    registerSheet(deps, a, registerReport, q),
    { ...q, projectId: "all", id: undefined },
    // The box of the format number holds so many letters.
    "fin-dep-register",
  );
}
ownReport("fin-assets", registerSheet);
