import { useEffect, useState } from "react";
export function useModuleHome(module, projectId = "all", view = "") {
  const [result, set] = useState(null),
    [attempt, reload] = useState(0);
  const key = JSON.stringify([module, projectId, view, attempt]);
  useEffect(() => {
    if (!module) return;
    const controller = new AbortController();
    fetch(
      "/api/v1/" +
        encodeURIComponent(module) +
        "/home?" +
        new URLSearchParams({ projectId }),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw Error("Home unavailable");
        const { data } = await response.json();
        if (!controller.signal.aborted) set({ key, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) set({ key, error: true });
      });
    const synced = () => reload((n) => n + 1);
    window.addEventListener("cls-files-synced", synced);
    return () => {
      controller.abort();
      window.removeEventListener("cls-files-synced", synced);
    };
  }, [key, module, projectId]);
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
