const amount = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const scales = { en: ["L", "Cr"], te: ["లక్షలు", "కోట్లు"], hi: ["लाख", "करोड़"] };

export function money(paise, language = "en") {
  return "₹" + amount.format(paise / 100);
}

export function shortMoney(paise, language = "en") {
  if (Math.abs(paise) < 1e7) return money(paise, language);
  const crore = Math.abs(paise) >= 1e9;
  const n = Number((paise / (crore ? 1e9 : 1e7)).toFixed(2));
  return "₹" + n + " " + (scales[language] ?? scales.en)[Number(crore)];
}

export function day(date, language = "en") {
  const month = new Intl.DateTimeFormat(language + "-IN", {
    month: language === "en" ? "short" : "long",
    timeZone: "Asia/Kolkata",
  });
  const value = new Date(date);
  const india = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).formatToParts(value);
  const part = (type) => india.find((p) => p.type === type).value;
  return Number(part("day")) + " " + month.format(value) + " " + part("year");
}
