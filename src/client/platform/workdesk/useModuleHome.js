import { api } from "../api/client";
import { useEffect, useState } from "react";
export function useModuleHome(
  module,
  projectId = "all",
  view = "",
  query = "",
) {
  const [result, set] = useState(null),
    [attempt, reload] = useState(0);
  const key = JSON.stringify([module, projectId, view, query, attempt]);
  useEffect(() => {
    if (!module) return;
    const synced = () => reload((n) => n + 1);
    if (!navigator.onLine) {
      set({ key, offline: true });
      window.addEventListener("online", synced);
      return () => window.removeEventListener("online", synced);
    }
    const controller = new AbortController();
    const options = { project: projectId, signal: controller.signal };
    const load =
      view === "/home"
        ? Promise.all([
            api(module + "/home/needs-you", options),
            api(module + "/launchpad", options),
          ]).then(([feed, launchpad]) => ({
            ...feed,
            work: [...feed.items, ...feed.completedApprovals],
            modules: launchpad.modules,
          }))
        : api(
            module + "/home",
            view === "users"
              ? { ...options, query: { view } }
              : query
                ? { ...options, query: JSON.parse(query) }
                : options,
          );
    load
      .then((data) => {
        if (!controller.signal.aborted) set({ key, data });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          if (!navigator.onLine) set({ key, offline: true });
          else set({ key, error });
        }
      });
    window.addEventListener("online", synced);
    window.addEventListener("cls-files-synced", synced);
    return () => {
      controller.abort();
      window.removeEventListener("online", synced);
      window.removeEventListener("cls-files-synced", synced);
    };
  }, [key, module, projectId, query]);
  return {
    ...(result?.key === key ? result : {}),
    retry: () => reload((n) => n + 1),
  };
}
export function workRow(item) {
  return {
    ...item,
    permission: item.module,
    meta: item.detail,
    status: item.done ? "Done" : item.late ? "Late" : "Waiting",
    label: item.statusWord,
    step: item.stepBar.at,
    owner: item.project,
    date: item.due
      ? new Date(item.due).toLocaleDateString("en-IN", {
          timeZone: "Asia/Kolkata",
          day: "numeric",
          month: "short",
        })
      : "—",
  };
}
