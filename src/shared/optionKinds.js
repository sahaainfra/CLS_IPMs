// The kinds of value that an option may hold. The server checks a value with
// them, the settings page draws the field and says the value in words.
//   An option has one `unit`, or `parts`: several values under one switch, each
//   with its own key, label and unit.
const whole = (least, most) => (v) =>
  Number.isSafeInteger(v) && v >= least && v <= most;
const words = (v) => typeof v === "string" && !!v.trim() && v.length <= 80;
const list = (v, most, good) =>
  Array.isArray(v) && v.length <= most && v.every(good);
const alone = (rows) => new Set(rows.map((x) => JSON.stringify(x))).size === rows.length;
export const optionUnits = {
  SWITCH: { accepts: () => (v) => typeof v === "boolean" },
  PERCENT: { accepts: () => whole(0, 100), end: " %" },
  DAYS: { accepts: (o) => whole(o.least ?? 0, o.most ?? 30), end: "days" },
  HOURS: { accepts: (o) => whole(0, o.most ?? 72), end: "hours" },
  MINUTES: { accepts: (o) => whole(o.least ?? 1, o.most ?? 1440), end: "minutes" },
  METRES: { accepts: (o) => whole(0, o.most ?? 10000), end: " m" },
  DEGREES: { accepts: () => whole(-20, 60), end: " °C" },
  COUNT: { accepts: (o) => whole(o.least ?? 0, o.most ?? 100), end: "" },
  TIME: {
    accepts: () => (v) =>
      typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  },
  CHOICE: { accepts: (o) => (v) => typeof v === "string" && Object.hasOwn(o.choices, v) },
  // Some of the values of a fixed list, in its order.
  PICKS: {
    accepts: (o) => (v) =>
      list(v, o.from.length, (x) => o.from.includes(x)) &&
      alone(v) &&
      v.length >= (o.least ?? 0),
  },
  // Names that a person writes, one a line.
  NAMES: { accepts: () => (v) => list(v, 40, words) && alone(v) },
  // Rows of an own table. `columns` are options themselves.
  ROWS: {
    accepts: (o) => (v) =>
      list(
        v,
        40,
        (row) =>
          row &&
          typeof row === "object" &&
          Object.keys(row).length === o.columns.length &&
          o.columns.every((c) =>
            c.unit === "NAME" ? words(row[c.key]) : fits(c, row[c.key]),
          ),
      ) && (o.rule?.(v) ?? true),
  },
};
/** @param {any} option @param {any} value */
export function fits(option, value) {
  if (!option.parts) return optionUnits[option.unit].accepts(option)(value);
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === option.parts.length &&
    option.parts.every((p) => fits(p, value[p.key]))
  );
}
/** The value in words. @param {any} option @param {any} value @param {(k:string)=>string} t @returns {string} */
export function inWords(option, value, t) {
  if (option.words) return option.words(value, t);
  if (option.parts) {
    const [first, ...rest] = option.parts;
    if (first.unit === "SWITCH" && !value[first.key]) return t("Off");
    return (first.unit === "SWITCH" ? rest : option.parts)
      .map((p) => inWords(p, value[p.key], t))
      .join(" · ");
  }
  if (option.unit === "SWITCH") return t(value ? "On" : "Off");
  if (option.zero && value === 0) return t(option.zero);
  if (option.unit === "CHOICE") return t(option.choices[value]);
  if (["PICKS", "NAMES"].includes(option.unit))
    return value.length ? value.join(", ") + (option.end ? " " + t(option.end) : "") : t("None");
  if (option.unit === "ROWS") return value.length ? String(value.length) : t("None");
  const { end = "" } = optionUnits[option.unit];
  if (end === "days" && value === 1) return "1 " + t("day");
  return value + (/^[a-z]/.test(end) ? " " + t(end) : end);
}
// Is the option on? Only a switch says so.
/** @param {any} option @param {any} value @returns {boolean|null} */
export const isOn = (option, value) =>
  option.unit === "SWITCH"
    ? value
    : option.parts?.[0].unit === "SWITCH"
      ? value[option.parts[0].key]
      : null;
