import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";

export function usePlanningPage(page, scope, query, refresh) {
  const path = page === "lookahead" ? "lookahead/board" : page;
  return useServerData(true, "plan/" + path, scope, query, String(refresh));
}

export function savePlanning(path, projectId, values) {
  return api("plan/" + path, {
    method: "POST",
    body: { ...values, projectId },
  });
}
