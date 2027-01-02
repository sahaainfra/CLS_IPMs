// The Excel files of the roads schedule, made the way a department prints one: a title
// over the heading, chapters, headings with their items, long words over two rows, units
// written in several ways, and rates as words. Every figure is invented.
import { toWorkbook } from "../../../src/client/platform/print/toXlsx.js";
import { apLarge, apRoads } from "./books.js";
const grouped = (rupees) => {
  const [whole, part] = rupees.toFixed(2).split(".");
  return "Rs. " + whole.replace(/\B(?=(\d\d)*\d{3}$)/g, ",") + "." + part;
};
// What stands in the new book only: three headings and four items. Two of them are paid as per actual.
const added = {
  5: [
    ["5.09", "polymer modified mixes"],
    ["5.09.1", "bituminous concrete with PMB 40", "cum", 12486.4],
    ["5.09.2", "dense bituminous macadam with PMB 40", "cum", 10964.75],
  ],
  8: [
    ["8.08", "electronic signs"],
    ["8.08.1", "variable message sign with its gantry", "Sq.m", "0", "as per actual"],
  ],
  12: [
    ["12.11", "repairs of old structures"],
    ["12.11.1", "epoxy grouting of cracks", "cum", "0", "as per actual"],
  ],
};
const gone = "2.07";
const tabs = [
  ["Clearance and earth work", ["2", "3"]],
  ["Base and bituminous work", ["4", "5"]],
  ["Signs and structures", ["8", "12"]],
];
/** The workbook of a year: [name, bytes]. 31 rates of 2025-26 moved, six of them by more than ten percent. */
export function roadsFile(year) {
  const next = year === "2025-26";
  let small = 25,
    wrapped = 14,
    cubic = 21;
  const sheets = tabs.map(([name, chapters]) => {
    const regions = chapters.includes("3") ? ["Region 1", "Region 2"] : [],
      labels = ["S.No", "Description of item", "Unit", "Rate (Rs.)", ...regions, "Remarks"],
      rows = [["All rates are invented for the demo"], labels];
    const put = (code, words, unit = "", rate = "", byRegion = [], remark = "") => rows.push([code, words, unit, rate, ...(regions.length ? [byRegion[0] ?? "", byRegion[1] ?? ""] : []), remark]);
    for (const no of chapters) {
      const items = apRoads.filter((i) => i.chapter_id === no),
        // The words that all items of a chapter begin with stand in its heading.
        [head] = items[0].full_description.split(/, (?=[^,]*$)/),
        start = items.every((i) => i.full_description.startsWith(head + ", ")) ? head : items[0].full_description.split(", ")[0];
      put("", "CHAPTER " + no + " " + items[0].chapterTitle.toUpperCase());
      put(no, start);
      for (const i of items) {
        const words = i.full_description.slice(start.length + 2),
          move = !next ? 1 : apLarge.has(i.code) ? 1.142 : i.code !== gone && small > 0 && small-- ? 1.036 : 1,
          paise = Math.round(i.rate_paise * move),
          half = next && wrapped > 0 && words.includes(" ") ? words.lastIndexOf(" ") : -1,
          unit = next && i.unit === "sqm" ? "Sq.m" : next && i.unit === "cum" && cubic > 0 && cubic-- ? "Cu.m" : i.unit,
          rate = next && i.code === gone ? "Deleted" : next ? grouped(paise / 100) : paise / 100,
          byRegion = no === "3" ? [paise / 100, Math.round(paise * 1.06) / 100] : [];
        if (half > 0) wrapped--;
        put(i.code, half > 0 ? words.slice(0, half) : words, unit, rate, byRegion);
        if (half > 0) put("", words.slice(half + 1));
      }
      if (next) for (const [code, words, unit, rate, remark] of added[no] ?? []) put(code, words, unit ?? "", typeof rate === "number" ? grouped(rate) : rate === "0" ? 0 : "", [], remark);
    }
    return { name, columns: ["Schedule of rates " + year + ", roads and bridges (demo extract)", ...labels.slice(1).map(() => "")].map((label) => ({ label })), rows };
  });
  return {
    name: "AP_SSR_" + year + "_RB_demo.xlsx",
    bytes: Buffer.concat(toWorkbook(sheets).map((x) => Buffer.from(x))),
  };
}
