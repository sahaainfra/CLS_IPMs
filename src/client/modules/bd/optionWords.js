// The value of an option as a person reads it.
export const inWords = ({ unit }, value, t) =>
  unit === "DAYS"
    ? value + " " + t("days")
    : unit === "PERCENT"
      ? value + " %"
      : t(value ? "On" : "Off");
