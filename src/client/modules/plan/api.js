import { api } from "../../platform/api/client";
import { useServerData } from "../../platform/shell/useNavigation";

export function usePlanningPage(page, scope, query, refresh) {
  const path = page === "lookahead" ? "lookahead/board" : page;
  return useServerData(
    true,
    "plan/" + path,
    scope,
    query,
    String(refresh),
    true,
  );
}

export function savePlanning(path, projectId, values) {
  return api("plan/" + path, {
    method: path.startsWith("activities/") ? "PUT" : "POST",
    body: { ...values, projectId },
  });
}
