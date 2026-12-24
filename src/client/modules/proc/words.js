import { procLabels } from "../../../shared/i18n/locales/te/proc";
import { finText } from "../fin/words";
export const quantity = (milli, unit) =>
  (milli / 1000).toLocaleString("en-IN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }) +
  " " +
  unit;
export const procText = (lang) => {
  const common = finText(lang);
  return (key) => {
    if (lang !== "te") return key;
    const uses = /^Uses (.+) of (.+) in Rev (\d+)$/.exec(key);
    if (uses)
      return "Rev " + uses[3] + "లోని " + uses[2] + "లో " + uses[1] + " వాడుతుంది";
    const unit = /^The budget uses the unit (.+)$/.exec(key);
    if (unit) return "బడ్జెట్‌లో యూనిట్ " + unit[1];
    return procLabels[key] ?? common(key);
  };
};
