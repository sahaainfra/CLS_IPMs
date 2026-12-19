import { useCompanySettings } from "../../modules/core/api";
export function useLetterhead(canRead = false, companyName = "") {
  const { settings } = useCompanySettings(canRead, true);
  return canRead && settings ? settings : { name: companyName };
}
