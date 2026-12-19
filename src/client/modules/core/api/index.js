import { useServerData } from "../../../platform/shell/useNavigation";
export function useCompanySettings(canRead, headerOnly = false) {
  const result = useServerData(
    canRead,
    headerOnly ? "core/letterhead" : "core/company-settings",
    headerOnly ? "" : "all",
  );
  return {
    ...result,
    settings: headerOnly ? result.data : result.data?.company,
  };
}
