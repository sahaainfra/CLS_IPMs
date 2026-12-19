import { useServerData } from "../../../platform/shell/useNavigation";
export function useCompanySettings(canRead) {
  const result = useServerData(canRead, "core/company-settings", "all");
  return { ...result, settings: result.data?.company };
}
