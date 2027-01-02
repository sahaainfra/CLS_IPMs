import "../../../shared/words/billTerms.js";
import "./bill.css";
import "./terms.css";
import { registerRules } from "../../../shared/billTerms";
import { priceCycles, priceValues } from "../../../shared/billPrice";
import { checkLevels } from "../../../shared/billOptions";
import { fullDate } from "../../../shared/longDate";
import { cash } from "../../../shared/rupees";
// What the page of the billing terms, its form and its clauses share.
export const percent = (bp) =>
  (bp % 100 ? (bp / 100).toFixed(2) : bp / 100) + " %";
const month = (v) =>
  /^\d{4}-\d{2}$/.test(v) ? fullDate(v + "-01").replace(/^\d+ /, "") : v;
// Cement +3 %, −3 % reads as ±3 %.
const band = (r) =>
  r.plusBp === r.minusBp
    ? "±" + percent(r.plusBp)
    : [r.plusBp && "+" + percent(r.plusBp), r.minusBp && "−" + percent(r.minusBp)]
        .filter(Boolean)
        .join(", ");
// A value as lines of words, one line for most of them.
export function lines(kind, value, t) {
  if (value === null || value === undefined) return [];
  switch (kind) {
    case "MONEY":
      return [cash(value)];
    case "PERCENT":
      return [percent(value)];
    case "DAYS":
      return [value + " " + t("days")];
    case "DAY":
      return [value === 31 ? t("Last day of the month") : t("Day of the month") + ": " + value];
    case "YESNO":
      return [t(value ? "Yes" : "No")];
    case "MONTH":
      return [month(value)];
    case "REGISTERS":
      return [t(registerRules[value])];
    case "SHARES":
      return [
        Object.keys(checkLevels)
          .map((k) => k + " " + value[k] + " %")
          .join(" · "),
      ];
    case "BANDS":
      return value.map((r) => r.material + " " + band(r));
    case "COMPONENTS":
      return value.map((r) => [r.name + " " + percent(r.bp), r.index].filter(Boolean).join(" · "));
    case "PRICE_CYCLE":
      return [t(priceCycles[value])];
    case "PRICE_VALUE":
      return [t(priceValues[value])];
    case "PARTS":
      return value.map((r) => r.part);
    case "NORMS":
      return value.map((r) => r.code + ": " + r.material + " " + (r.milli ? r.milli / 1000 : t("none")));
    case "STOCK_MATERIALS":
      return value.map((r) => r.material + ": " + r.name);
    case "ITEMS":
      return value.map((r) => r.name);
    case "PART_MONEY":
      return value.map((r) => r.part + ": " + cash(r.paise));
    case "CHAIN": {
      // One line for the whole contract, one for each part that has its own.
      const parts = new Map();
      for (const r of value)
        parts.set(r.part ?? "", [
          ...(parts.get(r.part ?? "") ?? []),
          r.by + " " + t(r.word ?? (r.step === "RECOMMENDED" ? "recommends" : "certifies")),
        ]);
      return [...parts].map(([part, all]) => (part ? part + ": " : "") + all.join(", "));
    }
    default:
      return [String(value)];
  }
}
export function Lines({ kind, value, t, none = "Not entered yet" }) {
  const all = lines(kind, value, t);
  return all.length ? (
    all.map((line, i) => <span key={i}>{line}</span>)
  ) : (
    <span className="billNone">{t(none)}</span>
  );
}
// What a value of Step 11 is called when nobody wrote it down there.
export const noneOf = (source) =>
  source === "PROJECT" ? "Not in contract" : "Not entered yet";
