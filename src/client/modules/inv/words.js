import { storesLabels } from "../../../shared/i18n/locales/te/stores";
import { procText, quantity } from "../proc/words";
export { quantity };
export const storesText = (lang) => {
  const common = procText(lang);
  return (key) => {
    if (lang !== "te") return key;
    const unit = /^The item's unit is (.+)$/.exec(key);
    if (unit) return "ఈ వస్తువు యూనిట్ " + unit[1];
    return storesLabels[key] ?? common(key);
  };
};
