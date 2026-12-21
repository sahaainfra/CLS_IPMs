import { useState } from "react";
import { ApiState } from "../../platform/workdesk/ApiState";
import { useServerData } from "../../platform/shell/useNavigation";

export function useMasterData(
  user,
  path,
  scope,
  filters = undefined,
  version = "",
) {
  const [attempt, setAttempt] = useState(0);
  const result = useServerData(
    user,
    path,
    scope,
    filters,
    version + ":" + attempt,
  );
  return { ...result, retry: () => setAttempt((n) => n + 1) };
}

export function Pending({ error, retry, t }) {
  return error ? (
    <div className="panel padBox">
      <ApiState error={error} t={t} />
      <button type="button" onClick={retry}>
        {t("Try again")}
      </button>
    </div>
  ) : (
    <div className="setupLoading" role="status" aria-label={t("Loading")}>
      <div className="panel" />
    </div>
  );
}
