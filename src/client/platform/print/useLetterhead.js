import { useCompanySettings } from "../../modules/core/api";
export function useLetterhead(canRead = false) {
  return useCompanySettings(canRead).settings;
}
