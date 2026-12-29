import { money } from "./OrderList";
const number = (milli) =>
  (milli / 1000).toLocaleString("en-IN", { maximumFractionDigits: 3 });
// How the amount was found, in the language of the reader: "2 day × ₹18,000.00".
export const lineWorking = (l, t) =>
  l.unit === "lump sum"
    ? t(l.name)
    : l.count
      ? t("{n} people", { n: l.count }) +
        " · " +
        number(l.quantityMilli) +
        " " +
        t("day")
      : l.people
      ? t("{n} people", { n: l.people }) +
        " × " +
        number(l.daysMilli) +
        " " +
        t("day") +
        " × " +
        money(l.ratePaise)
      : number(l.quantityMilli) + " " + t(l.unit) + " × " + money(l.ratePaise);
export const working = (lines, t) =>
  (lines ?? []).map((l) => lineWorking(l, t)).join(" + ");
export const statusLine = (n, t) =>
  n.status === "On bill" && n.bill
    ? t("On {bill}", { bill: n.bill.reference ?? n.bill })
    : t(n.status);
