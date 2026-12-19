import { api } from "../api/client";
import { useCompanySettings } from "../../modules/core/api";
export function useLetterhead(canRead = false, companyName = "") {
  const { settings } = useCompanySettings(canRead, true);
  return canRead && settings ? settings : { name: companyName };
}

export async function logoUrl(id) {
  try {
    return (await api("core/files/" + id)).downloadUrl;
  } catch (error) {
    if ([403, 404].includes(error.status)) return null;
    throw error;
  }
}
