import { useState } from "react";
export const companyDefaults = {
  name: "CLS Infra",
  logo: "C",
  address: "",
  gstin: "",
  pan: "",
  cin: "",
};
export function useCompanySettings(canRead) {
  const [settings, set] = useState(() =>
    canRead
      ? JSON.parse(localStorage.getItem("cls:company") || "null") ||
        companyDefaults
      : { name: companyDefaults.name },
  );
  function save(data) {
    if (canRead) {
      localStorage.setItem("cls:company", JSON.stringify(data));
      set(data);
    }
  }
  return { settings, save };
}
