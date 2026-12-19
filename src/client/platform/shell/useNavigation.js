import { useEffect, useState } from "react";
import { api } from "../api/client";

export function useServerData(
  enabled,
  path,
  project = "",
  q = undefined,
  refresh = "",
) {
  const [result, set] = useState(null);
  const key = JSON.stringify([enabled, path, project, q, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const run = () =>
      api(path, {
        project,
        query: q === undefined ? undefined : { q },
        signal: controller.signal,
      })
        .then((data) => {
          if (!controller.signal.aborted) set({ key, data });
        })
        .catch((error) => {
          if (!controller.signal.aborted) set({ key, error });
        });
    const timer = setTimeout(run, q === undefined ? 0 : 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);
  return result?.key === key ? result : {};
}
export function useSearch(enabled, project, q) {
  const commands = useServerData(enabled, "ui/search/commands", project, q);
  const records = useServerData(enabled, "ui/search", project, q);
  return {
    commands: commands.data?.items ?? [],
    records: records.data?.items ?? [],
    error: commands.error || records.error,
  };
}
